import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { stripVTControlCharacters } from "node:util";

/** The whole file goes to the phone whenever it changes. */
const KEPT_LENGTH = 100_000;
const WRITE_DELAY_MS = 500;

/** The end of what the servers of a folder have printed, in a file that Paseo can show. */
export class LogFile {
  private readonly file: string;
  private text = "";
  private timer: NodeJS.Timeout | undefined;

  constructor(file: string) {
    this.file = file;
  }

  /** Null until there is something in it. */
  get path(): string | null {
    return this.text ? this.file : null;
  }

  add(text: string) {
    const isNew = !this.text;
    this.text += stripVTControlCharacters(text);
    if (this.text.length > KEPT_LENGTH) {
      const end = this.text.slice(-KEPT_LENGTH);
      // Starts with a whole line, unless the last one is longer than that.
      this.text = end.slice(end.indexOf("\n") + 1) || end;
    }
    if (isNew) this.write();
    else this.timer ??= setTimeout(() => this.write(), WRITE_DELAY_MS);
  }

  /** Writes at once what is left to write. */
  close() {
    if (this.timer) this.write();
  }

  private write() {
    clearTimeout(this.timer);
    this.timer = undefined;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(this.file, this.text);
    } catch (cause) {
      console.error("Cannot write the log of the language server:", cause);
    }
  }
}
