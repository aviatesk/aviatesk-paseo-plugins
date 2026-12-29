import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnProcess, terminateProcess } from "@getpaseo/plugin/server";
import { type Diagnostic, SEVERITIES, type Status } from "../../shared/diagnostics.ts";
import type { SymbolInfo } from "../../shared/symbols.ts";
import { Connection } from "./connection.ts";
import { excerptAt, type Position } from "./excerpt.ts";
import { pathInside } from "./path-inside.ts";
import type { FileChange } from "./source-files.ts";
import { definitionsOf, docsOf, NOTHING, splitLines } from "./symbols.ts";

export interface ServerCommand {
  /** Its key in the settings of editors, and the section of its own settings. */
  id: string;
  name: string;
  command: string;
  args: string[];
  /** In addition to the environment of the daemon. */
  env?: Record<string, string>;
  /** What the protocol calls the language. */
  languageId: string;
  initializationOptions?: unknown;
  settings?: unknown;
}

export interface ServerEvents {
  /** The diagnostics of the file at `path` have changed, or something else if there is none. */
  changed(path?: string): void;
  /** The server has printed the text, or it is about the server. */
  logged(text: string): void;
  /** The server could not start or has ended by itself. */
  failed(reason: string): void;
}

interface ServerDiagnostic {
  range: { start: Position; end: Position };
  severity?: number;
  code?: number | string;
  codeDescription?: { href: string };
  message: string;
}

interface PublishDiagnosticsParams {
  uri: string;
  diagnostics: ServerDiagnostic[];
}

interface ProgressParams {
  token: number | string;
  value: { kind: "begin" | "report" | "end"; title?: string; message?: string };
}

interface ShowMessageParams {
  type: number;
  message: string;
  actions?: { title: string }[];
}

interface Prompt {
  message: string;
  actions: string[];
  answer(action: string | null): void;
}

const EXIT_TIMEOUT_MS = 3000;
const KEPT_LOG_LENGTH = 10_000;
const SHOWN_LOG_LENGTH = 1000;
const SYNC_KINDS = { created: 1, changed: 2, deleted: 3 };
const WARNING = 2;

const CAPABILITIES = {
  window: { workDoneProgress: true, showMessage: {} },
  workspace: { configuration: true, didChangeWatchedFiles: { dynamicRegistration: true } },
  textDocument: {
    synchronization: { didSave: true },
    publishDiagnostics: { codeDescriptionSupport: true },
    hover: { contentFormat: ["markdown", "plaintext"] },
    definition: {},
  },
};

/** One run of a language server for the folder `root`. All other paths are relative to it. */
export class LanguageServer {
  readonly diagnostics = new Map<string, Diagnostic[]>();
  /** A piece of work that the server reported has ended, which the first analysis is. */
  hasFinishedWork = false;
  private readonly root: string;
  private readonly server: ServerCommand;
  private readonly events: ServerEvents;
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly connection: Connection;
  /** The open documents as the server knows them. */
  private readonly documents = new Map<string, { version: number; text: string }>();
  /** The diagnostics as the server has sent them. */
  private readonly published = new Map<string, ServerDiagnostic[]>();
  private readonly work = new Map<number | string, { title: string; message?: string }>();
  private readonly openPrompts = new Map<string, Prompt>();
  private log = "";
  /** Only a server that is ready takes anything but the end of it. */
  private state: "starting" | "ready" | "over" = "starting";
  private readonly closed: Promise<void>;

  constructor(root: string, server: ServerCommand, events: ServerEvents) {
    this.root = root;
    this.server = server;
    this.events = events;
    this.child = spawnProcess(server.command, server.args, {
      cwd: root,
      env: { ...process.env, ...server.env },
      stdio: "pipe",
    });
    this.connection = new Connection(this.child.stdout, this.child.stdin, {
      request: (method, params) => this.handleRequest(method, params),
      notification: (method, params) => this.handleNotification(method, params),
      broken: (cause) => this.end(`${server.name} sent something that cannot be read: ${cause}`),
    });
    this.closed = new Promise((resolve) => this.child.once("close", () => resolve()));
    // Sweden writes dates as in 2026-12-28 22:50:11.
    const time = new Date().toLocaleString("sv-SE");
    events.logged(`${time} ${[server.command, ...server.args].join(" ")}\n`);
    this.child.stderr.setEncoding("utf8").on("data", (text: string) => {
      process.stderr.write(text);
      events.logged(text);
      this.log = (this.log + text).slice(-KEPT_LOG_LENGTH);
    });
    this.child.on("error", (cause: NodeJS.ErrnoException) =>
      this.end(
        cause.code === "ENOENT"
          ? `\`${server.command}\` is not on the PATH of the Paseo daemon.`
          : cause.message,
      ),
    );
    this.child.once("close", (code, signal) => {
      this.end(
        `${server.name} ended (${signal ?? `exit code ${code}`}).\n\n${this.lastWords()}`.trim(),
      );
      this.connection.close();
    });
  }

  /** Fails when the server ends before it is ready. */
  async initialize(): Promise<void> {
    const uri = this.uriOf("");
    await this.connection.request("initialize", {
      // The server ends by itself once this process is gone.
      processId: process.pid,
      clientInfo: { name: "Paseo code editor" },
      rootUri: uri,
      workspaceFolders: [{ uri, name: basename(this.root) }],
      capabilities: CAPABILITIES,
      initializationOptions: this.server.initializationOptions,
    });
    if (this.state !== "starting") return;
    this.state = "ready";
    this.connection.notify("initialized", {});
  }

  /** What the server does right now, by its own account. */
  get activity(): string | null {
    const work = [...this.work.values()].at(-1);
    return work ? [work.title, work.message].filter(Boolean).join(": ") : null;
  }

  get prompts(): Status["prompts"] {
    return [...this.openPrompts].map(([id, { message, actions }]) => ({ id, message, actions }));
  }

  answer(id: string, action: string | null) {
    this.openPrompts.get(id)?.answer(action);
  }

  /** Opens the file, unless that is done already, and keeps it open. */
  async open(path: string) {
    if (this.documents.has(path)) return;
    const text = await this.read(path);
    if (text === null || this.state !== "ready") return;
    this.documents.set(path, { version: 1, text });
    this.connection.notify("textDocument/didOpen", {
      textDocument: {
        uri: this.uriOf(path),
        languageId: this.server.languageId,
        version: 1,
        text,
      },
    });
    this.events.changed();
  }

  /** Whether the server can be asked about the file. */
  hasOpen(path: string): boolean {
    return this.state === "ready" && this.documents.has(path);
  }

  /**
   * What the server knows about the place in an open file, as the files are on disk now. The place is
   * somewhere else by then if its line does not say `code` any more.
   */
  async lookUp(path: string, position: Position, code: string): Promise<SymbolInfo> {
    const refresh = async (path: string) => {
      const text = await this.read(path);
      if (text !== null && this.hasOpen(path)) this.replace(path, text);
    };
    // The definition can be in any of them.
    await Promise.all([...this.documents.keys()].map(refresh));
    if (!this.hasOpen(path)) return NOTHING;
    if (splitLines(this.documents.get(path)!.text)[position.line] !== code) return NOTHING;
    const params = { textDocument: { uri: this.uriOf(path) }, position };
    const ask = (method: string) =>
      this.connection.request(`textDocument/${method}`, params).catch((cause) => {
        if (this.state === "ready") this.events.logged(`${method} failed: ${cause.message}\n`);
        return null;
      });
    const [hover, locations] = await Promise.all([ask("hover"), ask("definition")]);
    const definitions = await definitionsOf(this.root, path, position, locations);
    return { docs: docsOf(hover), definitions };
  }

  /** Tells the server what has changed on disk. */
  async sync(changes: FileChange[]) {
    const opened = changes.filter(({ path }) => this.documents.has(path));
    const texts = await Promise.all(opened.map(({ path }) => this.read(path)));
    if (this.state !== "ready") return;
    this.connection.notify("workspace/didChangeWatchedFiles", {
      changes: changes.map(({ path, kind }) => ({ uri: this.uriOf(path), type: SYNC_KINDS[kind] })),
    });
    opened.forEach(({ path }, i) => {
      const text = texts[i];
      if (text === null) this.closeDocument(path);
      else this.replace(path, text);
    });
    // The server does not send a file again whose diagnostics stay the same, but its code is shown.
    for (const { path } of changes) if (this.published.has(path)) this.updateDiagnostics(path);
  }

  private closeDocument(path: string) {
    this.documents.delete(path);
    this.connection.notify("textDocument/didClose", { textDocument: { uri: this.uriOf(path) } });
    this.events.changed();
  }

  /** Gives the server the text of an open file, as if an editor had saved it. */
  private replace(path: string, text: string) {
    const last = this.documents.get(path)!;
    // Changed before it was opened, or written again as it was.
    if (last.text === text) return;
    const uri = this.uriOf(path);
    const version = last.version + 1;
    this.documents.set(path, { version, text });
    this.connection.notify("textDocument/didChange", {
      textDocument: { uri, version },
      contentChanges: [{ text }],
    });
    this.connection.notify("textDocument/didSave", { textDocument: { uri }, text });
  }

  /** Ends the server, by force if it takes too long. */
  async stop() {
    const wasReady = this.state === "ready";
    this.state = "over";
    if (wasReady) {
      const exit = () => this.connection.notify("exit");
      this.connection.request("shutdown").then(exit, exit);
    }
    const timer = setTimeout(
      () => void terminateProcess(this.child),
      wasReady ? EXIT_TIMEOUT_MS : 0,
    );
    await this.closed;
    clearTimeout(timer);
  }

  /** Leaves the process to `stop`, if it is still there. */
  private end(reason: string) {
    if (this.state === "over") return;
    this.state = "over";
    this.work.clear();
    this.openPrompts.clear();
    this.events.failed(reason);
  }

  /** The end of the log, or its last error, which a long stack trace may follow. */
  private lastWords(): string {
    const error = this.log.lastIndexOf("ERROR: ");
    if (error < 0) return this.log.slice(-SHOWN_LOG_LENGTH);
    return this.log.slice(error, error + SHOWN_LOG_LENGTH);
  }

  private handleNotification(method: string, params: any) {
    if (this.state === "over") return;
    if (method === "textDocument/publishDiagnostics") this.publish(params);
    else if (method === "$/progress") this.progress(params);
    else if (method === "window/showMessage") this.show(params);
    else if (method === "window/logMessage") this.events.logged(`${params.message}\n`);
  }

  private handleRequest(method: string, params: any): unknown {
    switch (method) {
      case "window/showMessageRequest":
        return this.ask(params);
      case "workspace/configuration":
        return params.items.map(({ section }: { section?: string }) =>
          section === this.server.id ? this.server.settings : null,
        );
      case "window/workDoneProgress/create":
      // Every change to the files of the language is reported anyway.
      case "client/registerCapability":
      case "client/unregisterCapability":
        return null;
      default:
        throw new Error(`${method} is not supported`);
    }
  }

  private publish({ uri, diagnostics }: PublishDiagnosticsParams) {
    const path = this.pathOf(uri);
    if (path === null) return;
    this.published.set(path, diagnostics);
    this.updateDiagnostics(path);
  }

  private updateDiagnostics(path: string) {
    const diagnostics = this.published.get(path) ?? [];
    const lines = diagnostics.length > 0 ? this.linesOf(path) : [];
    const list = diagnostics.map(
      ({ range: { start, end }, severity = 1, code, codeDescription, message }): Diagnostic => ({
        severity: SEVERITIES[severity - 1],
        line: start.line + 1,
        // A range that ends where a line starts does not include that line.
        ...(end.line > start.line && end.character === 0
          ? { lineEnd: end.line }
          : { lineEnd: end.line + 1, columnEnd: end.character + 1 }),
        column: start.character + 1,
        message,
        code: String(code ?? ""),
        url: codeDescription?.href,
        excerpt: excerptAt(lines, { start, end }),
      }),
    );
    list.sort((a, b) => a.line - b.line || a.column - b.column);
    // Servers publish a file again though nothing has changed.
    if (JSON.stringify(list) === JSON.stringify(this.diagnostics.get(path) ?? [])) return;
    if (list.length > 0) this.diagnostics.set(path, list);
    else this.diagnostics.delete(path);
    this.events.changed(path);
  }

  private progress({ token, value }: ProgressParams) {
    if (value.kind === "end") {
      this.work.delete(token);
      this.hasFinishedWork = true;
    } else {
      const title = value.title ?? this.work.get(token)?.title ?? "";
      this.work.set(token, { title, message: value.message });
    }
    this.events.changed();
  }

  private show({ type, message }: ShowMessageParams) {
    const isKnown = [...this.openPrompts.values()].some((prompt) => prompt.message === message);
    if (type <= WARNING && !isKnown) void this.ask({ type, message });
  }

  /** Shows the message until someone answers. The answer is null when it was dismissed. */
  private ask({ message, actions = [] }: ShowMessageParams): Promise<{ title: string } | null> {
    const text = message.trim();
    return new Promise((resolve) => {
      const id = randomUUID();
      this.openPrompts.set(id, {
        message: text,
        actions: actions.map(({ title }) => title),
        answer: (action) => {
          this.openPrompts.delete(id);
          resolve(actions.find(({ title }) => title === action) ?? null);
          this.events.changed();
        },
      });
      this.events.changed();
    });
  }

  private read(path: string): Promise<string | null> {
    return readFile(join(this.root, path), "utf8").catch(() => null);
  }

  /** At once, so that the diagnostics stay in the order in which they came. */
  private linesOf(path: string): string[] {
    try {
      return splitLines(readFileSync(join(this.root, path), "utf8"));
    } catch {
      return [];
    }
  }

  private uriOf(path: string): string {
    return pathToFileURL(join(this.root, path)).href;
  }

  /** Null for a file outside the folder, such as one of a dependency. */
  private pathOf(uri: string): string | null {
    return uri.startsWith("file:") ? pathInside(this.root, fileURLToPath(uri)) : null;
  }
}
