import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Diagnostic, DiagnosticsOfFile } from "../../shared/diagnostics.ts";
import { withoutExcerpt } from "./excerpt.ts";

/** Someone who looks at a single file. */
export class FileViewer {
  readonly root: string;
  /** Relative to `root`. */
  readonly path: string;
  private readonly push: (event: DiagnosticsOfFile) => void;
  /** What was sent last. */
  private shown: string | undefined;

  constructor(root: string, path: string, push: (event: DiagnosticsOfFile) => void) {
    this.root = root;
    this.path = path;
    this.push = push;
  }

  /**
   * Sends the diagnostics if they are new. For the ones from before, the server has not looked at
   * the text of now yet, so they stay with the text that they were sent with.
   */
  show(diagnostics: readonly Diagnostic[] = []) {
    const list = diagnostics.map(withoutExcerpt);
    const shown = JSON.stringify(list);
    if (shown === this.shown) return;
    this.shown = shown;
    this.push({ diagnostics: list, text: list.length > 0 ? this.read() : "" });
  }

  private read(): string {
    try {
      return readFileSync(join(this.root, this.path), "utf8");
    } catch {
      return "";
    }
  }
}
