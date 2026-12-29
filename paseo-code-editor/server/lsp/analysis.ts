import { setTimeout as wait } from "node:timers/promises";
import type { Diagnostic, Status } from "../../shared/diagnostics.ts";
import type { SymbolInfo } from "../../shared/symbols.ts";
import type { Position } from "./excerpt.ts";
import { entryFiles, jetls, juliaFiles } from "./julia.ts";
import { LanguageServer } from "./language-server.ts";
import { SourceFiles } from "./source-files.ts";
import { NOTHING } from "./symbols.ts";
import { withZedSettings } from "./zed-settings.ts";

/** How often the disk is compared. For a project of 1,000 files it takes about 30 ms. */
const LOOK_MS = 2000;

export interface AnalysisEvents {
  /** The diagnostics of the file at `path` have changed, or something else if there is none. */
  changed(path?: string): void;
  /** There is something to add to the log. */
  logged(text: string): void;
}

/**
 * Runs the language server for a folder, and keeps it up to date with the disk until it is stopped
 * or fails. The disk is all that counts: unsaved edits are not sent.
 */
export class Analysis {
  private readonly root: string;
  private readonly events: AnalysisEvents;
  private readonly files: SourceFiles;
  private readonly over = new AbortController();
  /** The files that an editor has shown. */
  private readonly viewed = new Set<string>();
  private server: LanguageServer | null = null;
  private isIdle = false;
  private failure: string | null = null;

  constructor(root: string, events: AnalysisEvents) {
    this.root = root;
    this.events = events;
    this.files = new SourceFiles(root, juliaFiles);
    this.run().catch((cause) => this.fail(cause instanceof Error ? cause.message : String(cause)));
  }

  get diagnostics(): ReadonlyMap<string, Diagnostic[]> {
    return this.server?.diagnostics ?? new Map();
  }

  get status(): Omit<Status, "log"> {
    const { failure, server } = this;
    if (failure !== null) return { phase: "failed", detail: failure, prompts: [] };
    if (!server) return { phase: this.isIdle ? "idle" : "starting", detail: null, prompts: [] };
    const phase = server.hasFinishedWork ? "ready" : "starting";
    return { phase, detail: server.activity, prompts: server.prompts };
  }

  /** Has the file and its package analyzed as well, from the next look at the disk on. */
  view(path: string) {
    this.viewed.add(path);
  }

  /** Whether the server can be asked about the names in the file. */
  canLookUp(path: string): boolean {
    return this.server?.hasOpen(path) ?? false;
  }

  async lookUp(path: string, position: Position, code: string): Promise<SymbolInfo> {
    return this.server?.lookUp(path, position, code) ?? NOTHING;
  }

  answer(id: string, action: string | null) {
    this.server?.answer(id, action);
  }

  async stop() {
    this.over.abort();
    await this.server?.stop();
  }

  private async run() {
    const { root, files } = this;
    const { signal } = this.over;
    if (!(await files.start())) {
      throw new Error("This folder is in no Git repository, which tells the files of the project.");
    }
    let changed = await files.changedOnBranch();
    while (!signal.aborted) {
      const viewed = [...this.viewed].filter((path) => files.has(path));
      const entries = await entryFiles(root, [...changed, ...viewed]);
      if (signal.aborted) return;
      // JETLS checks types again when a file is saved that is open.
      const opened = [...entries, ...viewed];
      if (opened.length > 0) await this.startServer();
      else if (!this.server) this.setIdle();
      for (const path of opened) await this.server?.open(path);

      await wait(LOOK_MS, undefined, { signal });
      const changes = await files.changes();
      if (changes.length > 0) await this.server?.sync(changes);
      changed = changes.map(({ path }) => path);
    }
  }

  private async startServer() {
    if (this.server) return;
    const command = await withZedSettings(this.root, jetls);
    if (this.over.signal.aborted) return;
    this.server = new LanguageServer(this.root, command, {
      changed: (path) => this.events.changed(path),
      logged: (text) => this.events.logged(text),
      failed: (reason) => this.fail(reason),
    });
    this.events.changed();
    await this.server.initialize();
  }

  private setIdle() {
    if (this.isIdle) return;
    this.isIdle = true;
    this.events.changed();
  }

  private fail(reason: string) {
    if (this.over.signal.aborted) return;
    void this.stop();
    this.failure = reason;
    // The rest repeats what the server has printed.
    this.events.logged(`\n${reason.split("\n", 1)[0]}\n`);
    this.events.changed();
  }
}
