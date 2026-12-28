import { stat } from "node:fs/promises";
import { join } from "node:path";
import { branchStart } from "../base.ts";
import { type Git, gitIn } from "../git.ts";

export interface FileChange {
  /** Relative to the folder. */
  path: string;
  kind: "created" | "changed" | "deleted";
}

/** The files with something that differs whenever they are written. */
type Stamps = Map<string, string>;

/**
 * The files of a folder that Git does not ignore. They are compared with how they were before,
 * since watching a folder with all that is in it works differently on each system.
 */
export class SourceFiles {
  private readonly root: string;
  private readonly patterns: string[];
  private readonly git: Git;
  private stamps: Stamps = new Map();

  /** `patterns` are pathspecs, as Git takes them. */
  constructor(root: string, patterns: string[]) {
    this.root = root;
    this.patterns = patterns;
    this.git = gitIn(root);
  }

  /** Notes how the files are now. Returns false when the folder is in no repository. */
  async start(): Promise<boolean> {
    const stamps = await this.readStamps();
    this.stamps = stamps ?? new Map();
    return stamps !== null;
  }

  /** What has changed on disk since the last call, or since the start. */
  async changes(): Promise<FileChange[]> {
    const now = await this.readStamps();
    // Git can also fail for a moment. The next call finds the changes then.
    if (now === null) return [];
    const changes = compare(this.stamps, now);
    this.stamps = now;
    return changes;
  }

  /** Whether the file was there at the last look. */
  has(path: string): boolean {
    return this.stamps.has(path);
  }

  /** The files that differ from the base of the checkout, deleted ones included. */
  async changedOnBranch(): Promise<string[]> {
    const start = await branchStart(this.git);
    const [differing, untracked] = await Promise.all([
      // A file that was moved to another package counts for both.
      start && this.list("diff", "--name-only", "--no-renames", "--relative", start),
      this.list("ls-files", "--others", "--exclude-standard"),
    ]);
    return [...(differing || []), ...(untracked ?? [])];
  }

  /** Null when Git fails. */
  private async readStamps(): Promise<Stamps | null> {
    const paths = await this.list("ls-files", "--cached", "--others", "--exclude-standard");
    if (paths === null) return null;
    const stamps: Stamps = new Map();
    await Promise.all(
      paths.map(async (path) => {
        // Git also lists the files that are gone from the disk, but not from its index.
        const stats = await stat(join(this.root, path)).catch(() => null);
        if (stats?.isFile()) stamps.set(path, `${stats.mtimeMs} ${stats.size}`);
      }),
    );
    return stamps;
  }

  private async list(...command: string[]): Promise<string[] | null> {
    const output = await this.git(...command, "-z", "--", ...this.patterns);
    return output === null ? null : output.split("\0").filter(Boolean);
  }
}

function compare(before: Stamps, now: Stamps): FileChange[] {
  const changes: FileChange[] = [];
  for (const [path, stamp] of now) {
    const last = before.get(path);
    if (last !== stamp) changes.push({ path, kind: last ? "changed" : "created" });
  }
  for (const path of before.keys()) if (!now.has(path)) changes.push({ path, kind: "deleted" });
  return changes;
}
