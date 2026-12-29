import { createHash } from "node:crypto";
import { realpath, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { ProjectMatches } from "../../shared/attachments.ts";
import type {
  Diagnostic,
  DiagnosticsEvent,
  DiagnosticsOfFile,
  Status,
} from "../../shared/diagnostics.ts";
import type { SymbolInfo } from "../../shared/symbols.ts";
import { Analysis } from "./analysis.ts";
import type { Position } from "./excerpt.ts";
import { FileViewer } from "./file-viewer.ts";
import { LogFile } from "./log-file.ts";
import { pathInside } from "./path-inside.ts";
import { type AnalyzedFolder, searchFolder } from "./search.ts";
import { NOTHING } from "./symbols.ts";

/** Opening the tab again soon must not start all over. */
const IDLE_MS = 10 * 60_000;
/** A finished analysis publishes many files at once. */
const PUSH_DELAY_MS = 200;

type Push = (event: DiagnosticsEvent) => void;

/** The analyzed folders. Each has one language server for all who look at it. */
export class Workspaces {
  private readonly open = new Map<string, Workspace>();
  private readonly closing = new Set<Promise<void>>();
  /** Those of folders that are not analyzed as well, since the analysis can start later. */
  private readonly fileViewers = new Set<FileViewer>();
  /** These outlive the workspaces, so that a crash can be read about after a restart. */
  private readonly logs = new Map<string, LogFile>();
  private readonly logFolder: string;
  private readonly idleMs: number;

  /** Keeps the logs of the servers in the folder `logFolder` until `close`. */
  constructor(logFolder: string, idleMs = IDLE_MS) {
    this.logFolder = logFolder;
    this.idleMs = idleMs;
  }

  /** Sends all diagnostics of the folder, and then what changes, until the result is called. */
  async watch(cwd: string, push: Push): Promise<() => void> {
    const root = await realpath(cwd);
    let workspace = this.open.get(root);
    if (!workspace) {
      workspace = new Workspace(root, this.logOf(root), this.idleMs, (closed) => {
        this.open.delete(root);
        this.closing.add(closed);
        void closed.finally(() => this.closing.delete(closed));
      });
      this.open.set(root, workspace);
      for (const viewer of this.fileViewers) {
        if (viewer.root === root) workspace.addFileViewer(viewer);
      }
    }
    return workspace.watch(push);
  }

  /**
   * Sends what there is about the file, and then every change, until the result is called. Starts no
   * analysis, but takes part in the one that `watch` starts, now or later.
   */
  async watchFile(
    cwd: string,
    path: string,
    push: (event: DiagnosticsOfFile) => void,
  ): Promise<() => void> {
    const root = await realpath(cwd);
    const file = await fileIn(root, path);
    if (file === null) return () => {};
    const viewer = new FileViewer(root, file, push);
    this.fileViewers.add(viewer);
    const workspace = this.open.get(root);
    if (workspace) workspace.addFileViewer(viewer);
    else viewer.show();
    return () => {
      this.fileViewers.delete(viewer);
      this.open.get(root)?.removeFileViewer(viewer);
    };
  }

  /** Asks the server of the folder, if there is one, about the place in the file, in a line `code`. */
  async lookUp(cwd: string, path: string, position: Position, code: string): Promise<SymbolInfo> {
    const root = await realpath(cwd);
    const file = await fileIn(root, path);
    if (file === null) return NOTHING;
    return this.open.get(root)?.lookUp(file, position, code) ?? NOTHING;
  }

  async restart(cwd: string) {
    this.open.get(await realpath(cwd))?.restart();
  }

  async answer(cwd: string, id: string, action: string | null) {
    this.open.get(await realpath(cwd))?.answer(id, action);
  }

  /** Stops the server of the folder, which can be gone already, without waiting for the idle time. */
  async closeFolder(cwd: string) {
    const root = await realpath(cwd).catch(() => cwd);
    this.open.get(root)?.close();
  }

  /** What the picker of a prompt can offer, for each analyzed folder. */
  search(query: string): (Omit<ProjectMatches, "workspaceIds"> & { root: string })[] {
    return Array.from(this.open.values(), (workspace) => ({
      root: workspace.root,
      hasDiagnostics: workspace.diagnostics.size > 0,
      items: searchFolder(workspace, query),
    }));
  }

  /** The name is what the tab with the log shows. */
  private logOf(root: string): LogFile {
    const id = createHash("sha256").update(root).digest("hex").slice(0, 8);
    const log = this.logs.get(root) ?? new LogFile(join(this.logFolder, id, "language-server.log"));
    this.logs.set(root, log);
    return log;
  }

  async close() {
    for (const workspace of this.open.values()) workspace.close();
    await Promise.all(this.closing);
    await rm(this.logFolder, { recursive: true, force: true });
  }
}

/** The path relative to the folder, or null for a file outside of it. */
async function fileIn(root: string, path: string): Promise<string | null> {
  // Git lists a link to a file by its own name, but nothing behind a link to a folder.
  return pathInside(root, join(await realpath(dirname(path)), basename(path)));
}

/** Shares an analysis between its viewers, and stops it some time after the last one has left. */
class Workspace implements AnalyzedFolder {
  readonly root: string;
  private readonly log: LogFile;
  private readonly idleMs: number;
  private readonly onClose: (closed: Promise<void>) => void;
  private readonly viewers = new Set<Push>();
  private readonly fileViewers = new Set<FileViewer>();
  private readonly changedFiles = new Set<string>();
  private analysis: Analysis;
  /** Settles when the analyses that were replaced have ended. */
  private replaced: Promise<unknown> = Promise.resolve();
  private pushTimer: NodeJS.Timeout | undefined;
  private idleTimer: NodeJS.Timeout | undefined;

  constructor(
    root: string,
    log: LogFile,
    idleMs: number,
    onClose: (closed: Promise<void>) => void,
  ) {
    this.root = root;
    this.log = log;
    this.idleMs = idleMs;
    this.onClose = onClose;
    this.analysis = this.start();
  }

  watch(push: Push): () => void {
    clearTimeout(this.idleTimer);
    this.viewers.add(push);
    push(this.everything());
    return () => {
      // After `close` the folder can have another workspace, which this must not end.
      if (this.viewers.delete(push)) this.closeLater();
    };
  }

  addFileViewer(viewer: FileViewer) {
    clearTimeout(this.idleTimer);
    this.fileViewers.add(viewer);
    this.analysis.view(viewer.path);
    this.update(viewer);
  }

  removeFileViewer(viewer: FileViewer) {
    if (this.fileViewers.delete(viewer)) this.closeLater();
  }

  /** Leaves the start to the next viewer if there is none. */
  restart() {
    if (!this.isWatched) {
      this.close();
      return;
    }
    this.replaced = Promise.all([this.replaced, this.analysis.stop()]);
    this.analysis = this.start();
    for (const push of this.viewers) push(this.everything());
    for (const viewer of this.fileViewers) {
      this.analysis.view(viewer.path);
      this.update(viewer);
    }
  }

  answer(id: string, action: string | null) {
    this.analysis.answer(id, action);
  }

  lookUp(path: string, position: Position, code: string): Promise<SymbolInfo> {
    return this.analysis.lookUp(path, position, code);
  }

  close() {
    this.viewers.clear();
    for (const viewer of this.fileViewers) viewer.show();
    this.fileViewers.clear();
    clearTimeout(this.idleTimer);
    clearTimeout(this.pushTimer);
    const ended = Promise.all([this.replaced, this.analysis.stop()]);
    this.onClose(ended.then(() => this.log.close()));
  }

  get diagnostics(): ReadonlyMap<string, Diagnostic[]> {
    return this.analysis.diagnostics;
  }

  private get status(): Status {
    return { ...this.analysis.status, log: this.log.path };
  }

  private get isWatched(): boolean {
    return this.viewers.size > 0 || this.fileViewers.size > 0;
  }

  private closeLater() {
    if (this.isWatched) return;
    // Does not keep the process alive when the plugin stops.
    this.idleTimer = setTimeout(() => this.closeIdle(), this.idleMs).unref();
  }

  private closeIdle() {
    // Otherwise the next viewer would start it again, instead of learning that it has failed.
    if (this.analysis.status.phase !== "failed") this.close();
  }

  private start(): Analysis {
    clearTimeout(this.pushTimer);
    this.pushTimer = undefined;
    this.changedFiles.clear();
    const analysis = new Analysis(this.root, {
      changed: (path) => {
        // A server that was replaced can have something left to say.
        if (analysis !== this.analysis) return;
        if (path !== undefined) this.changedFiles.add(path);
        this.pushTimer ??= setTimeout(() => this.pushChanges(), PUSH_DELAY_MS);
      },
      logged: (text) => this.log.add(text),
    });
    return analysis;
  }

  private pushChanges() {
    this.pushTimer = undefined;
    const event = {
      status: this.status,
      complete: false,
      files: this.filesAt(this.changedFiles),
    };
    this.changedFiles.clear();
    for (const push of this.viewers) push(event);
    for (const viewer of this.fileViewers) this.update(viewer);
  }

  /** What a server has left behind when it failed stays in the list, but nothing corrects it. */
  private update(viewer: FileViewer) {
    const { path } = viewer;
    if (this.analysis.status.phase === "failed") viewer.show();
    else viewer.show(this.diagnostics.get(path), this.analysis.canLookUp(path));
  }

  private everything(): DiagnosticsEvent {
    const files = this.filesAt(this.diagnostics.keys());
    return { status: this.status, complete: true, files };
  }

  private filesAt(paths: Iterable<string>): DiagnosticsEvent["files"] {
    const { diagnostics } = this;
    return Array.from(paths, (path) => ({ path, diagnostics: diagnostics.get(path) ?? [] }));
  }
}
