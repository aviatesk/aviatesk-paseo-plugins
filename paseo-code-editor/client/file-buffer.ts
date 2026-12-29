import {
  type PluginFile,
  PluginFileConflictError,
  PluginFileDeletedError,
} from "@getpaseo/plugin/client";

/** The same as in Paseo's own editor. */
export const SAVE_DELAY_MS = 800;

export interface BufferState {
  /** Grows when the editor has to show `text` anew. 0 until the file has been read. */
  version: number;
  /** The disk does not have the text yet, or not for sure. */
  modified: boolean;
  /** Why saving has stopped: the file changed on disk under unsaved edits, or it is gone. */
  conflict: "changed" | "deleted" | null;
  /** Why the last read or save failed otherwise. */
  error: string | null;
}

/**
 * The text of an open file. Edits are saved after a pause, and changes on disk are taken over.
 * When both happen at once, neither is lost: saving stops until `reload` or `overwrite`.
 */
export class FileBuffer {
  /** As it is written to the file, with the file's own line breaks. */
  text = "";
  private state: BufferState = { version: 0, modified: false, conflict: null, error: null };
  /** What the edits are based on. Null when the disk has another text than that. */
  private saved: string | null = null;
  /** A text whose write has not been answered. If the connection broke, it may be on disk or not. */
  private unconfirmed: string | null = null;
  private lineBreak = "\n";
  private isOpen = false;
  /** The disk may have a text that was not compared with this one yet. */
  private stale = false;
  private reading: Promise<void> | null = null;
  private writing: Promise<void> | null = null;
  /** The next text read replaces the edits. */
  private discardEdits = false;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly file: PluginFile;
  private readonly listeners = new Set<() => void>();

  constructor(file: PluginFile) {
    this.file = file;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = () => this.state;

  /** Reads the file and follows it until the returned function is called. */
  open(): () => void {
    this.isOpen = true;
    const unwatch = this.file.watch((event) => {
      if (event.type === "deleted") this.update({ conflict: "deleted", error: null });
      else void this.read();
    });
    void this.read();
    return () => {
      unwatch();
      // Opening the tab with another panel must not lose the last edit.
      if (this.canSave()) {
        this.file.writeText(this.text).catch((cause) => {
          console.warn(`The last edit of ${this.file.name} was not saved: ${messageOf(cause)}`);
        });
      }
      this.isOpen = false;
    };
  }

  /** Takes the editor's text, whose line breaks are "\n", after an edit of `version`. */
  edit(text: string, version: number) {
    this.text = text.replaceAll("\n", this.lineBreak);
    this.discardEdits = false;
    if (version === this.state.version) {
      this.update({ modified: this.isModified() });
      this.saveLater();
    } else {
      // Typed just before the editor got a newer text from the disk, which has replaced the edit.
      this.saved = null;
      this.update({ version: this.state.version + 1, modified: true, conflict: "changed" });
    }
  }

  /** Saves without waiting for the pause. If reading the file has failed, it does that first. */
  save() {
    if (!this.isOpen) return;
    if (this.stale) void this.read();
    else if (this.canSave() && !this.writing) void this.write(false);
  }

  /**
   * Saves without waiting for the pause. Tells whether the disk has the text then that the editor
   * shows now.
   */
  async settle(): Promise<boolean> {
    const { version } = this.state;
    await this.reading;
    // This can be the write of an older text.
    await this.writing;
    if (this.isOpen && this.canSave()) await (this.writing ?? this.write(false));
    if (this.stale || this.reading || this.state.version !== version) return false;
    return !this.state.modified && this.state.conflict === null;
  }

  /** Settles a conflict with the text on disk. */
  reload() {
    this.discardEdits = true;
    void this.read();
  }

  /** Settles a conflict with the text in the editor. */
  overwrite() {
    // A read that is under way may still return the text from before.
    this.stale = this.reading !== null;
    void this.write(true);
  }

  private isModified() {
    return this.unconfirmed !== null || this.text !== this.saved;
  }

  /**
   * A write replaces whatever was read last, even if the user has not seen it. So nothing is saved
   * between reading a text and comparing it.
   */
  private canSave() {
    const compared = !this.stale && !this.reading;
    return compared && this.state.modified && this.state.conflict === null;
  }

  private saveLater() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), SAVE_DELAY_MS);
  }

  private read(): Promise<void> {
    this.stale = true;
    this.reading ??= this.readText();
    return this.reading;
  }

  private async readText() {
    let text = "";
    try {
      // The file may change again while it is being read.
      while (this.stale) {
        this.stale = false;
        text = await this.file.readText();
      }
      this.compare(text);
      this.saveLater();
    } catch (cause) {
      this.stale = true;
      this.update({ error: messageOf(cause) });
    }
    this.reading = null;
    this.discardEdits = false;
  }

  private compare(disk: string) {
    if (disk === this.unconfirmed) this.saved = disk;
    this.unconfirmed = null;
    if (disk === this.saved && !this.discardEdits) {
      this.update({ modified: this.isModified(), conflict: null, error: null });
    } else if (!this.state.modified || this.discardEdits || disk === this.text) {
      this.text = this.saved = disk;
      this.lineBreak = /\r\n?|\n/.exec(disk)?.[0] ?? "\n";
      const version = this.state.version + 1;
      this.update({ version, modified: false, conflict: null, error: null });
    } else {
      this.update({ conflict: "changed", error: null });
    }
  }

  private write(force: boolean): Promise<void> {
    const writing = this.writeText(force).then(() => {
      if (this.writing === writing) this.writing = null;
    });
    this.writing = writing;
    return writing;
  }

  private async writeText(force: boolean) {
    const { text } = this;
    this.unconfirmed = text;
    try {
      await this.file.writeText(text, { force });
      this.saved = text;
      this.unconfirmed = null;
      this.update({ modified: this.isModified(), conflict: null, error: null });
      this.saveLater();
    } catch (cause) {
      if (cause instanceof PluginFileConflictError || cause instanceof PluginFileDeletedError) {
        this.unconfirmed = null;
        const conflict = cause instanceof PluginFileConflictError ? "changed" : "deleted";
        this.update({ modified: this.isModified(), conflict });
      } else {
        this.stale = true;
        this.update({ error: messageOf(cause) });
      }
    }
  }

  private update(change: Partial<BufferState>) {
    const keys = Object.keys(change) as (keyof BufferState)[];
    if (keys.every((key) => change[key] === this.state[key])) return;
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
