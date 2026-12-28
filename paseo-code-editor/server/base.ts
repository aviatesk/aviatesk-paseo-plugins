import { readFile, realpath } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { execCommand } from "@getpaseo/plugin/server";

const MAX_FILE_BYTES = 64 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
/** Reading for the editor must not start the repository's helpers, write to it or ask for a password. */
const READ_ONLY = ["-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const READ_ONLY_ENV = { GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" };
const DEFAULT_BRANCHES = ["main", "master", "trunk", "develop"];

/** Runs Git and returns what it prints, or null when it fails. */
type Git = (...args: string[]) => Promise<string | null>;

/**
 * The file's text where the checkout left its base, which is what Paseo's "All changes" compares
 * with. Empty for a new file, null for a file that Git ignores or that is in no repository.
 */
export async function readBaseText(path: string): Promise<string | null> {
  const file = await realpath(path);
  const cwd = dirname(file);
  const git: Git = (...args) =>
    execCommand("git", [...READ_ONLY, ...args], {
      cwd,
      env: { ...process.env, ...READ_ONLY_ENV },
      maxBuffer: MAX_FILE_BYTES,
      timeout: TIMEOUT_MS,
    }).then(
      ({ stdout }) => stdout,
      () => null,
    );

  const place = await git("rev-parse", "--absolute-git-dir", "--show-prefix");
  if (place === null) return null;
  const [gitDir, prefix] = place.split("\n");
  const start = await branchStart(git, gitDir);
  if (!start) return null;

  const name = prefix + basename(file);
  if (await exists(git, `${start}:${name}`)) return git("cat-file", "blob", `${start}:${name}`);
  const listed = await git(
    ...["--literal-pathspecs", "ls-files", "-t", "--cached", "--others", "--exclude-standard"],
    ...["--", basename(file)],
  );
  if (!listed) return null;
  // Only a file that Git tracks can be a renamed one, and looking for that takes longer.
  return listed.startsWith("?") ? "" : readRenamed(git, start, name);
}

/** The commit where the checkout and its base part, or the base itself if they share none. */
async function branchStart(git: Git, gitDir: string): Promise<string | null> {
  const base = await baseOf(git, gitDir);
  const commit = (await git("merge-base", base, "HEAD")) ?? (await resolve(git, base));
  return commit && commit.trim();
}

/**
 * Paseo's choice: what it made the worktree from, else the default branch, else the current one. A
 * branch counts as it is on the remote, if it is there.
 */
async function baseOf(git: Git, gitDir: string): Promise<string> {
  const { baseRef, baseRefName } = await readWorktree(gitDir);
  if (baseRef) return baseRef;
  const remoteHead = await git("symbolic-ref", "--quiet", "refs/remotes/origin/HEAD");
  let branches = DEFAULT_BRANCHES;
  if (baseRefName) branches = [baseRefName];
  else if (remoteHead) branches = [remoteHead.trim().slice("refs/remotes/origin/".length)];
  for (const branch of branches) {
    const refs = [`${branch}@{upstream}`, `refs/remotes/origin/${branch}`, `refs/heads/${branch}`];
    for (const ref of refs) if (await exists(git, ref)) return ref;
  }
  return (await exists(git, "@{upstream}")) ? "@{upstream}" : "HEAD";
}

/** Paseo's notes on a worktree it made. Some have only the branch's name. */
async function readWorktree(gitDir: string): Promise<{ baseRef?: string; baseRefName?: string }> {
  try {
    return JSON.parse(await readFile(join(gitDir, "paseo", "worktree.json"), "utf8"));
  } catch {
    return {};
  }
}

async function exists(git: Git, object: string): Promise<boolean> {
  return (await resolve(git, object)) !== null;
}

function resolve(git: Git, object: string): Promise<string | null> {
  return git("rev-parse", "--verify", "--quiet", "--end-of-options", object);
}

/** The text of a file that was not in the base under this name: empty unless it was renamed. */
async function readRenamed(git: Git, start: string, name: string): Promise<string | null> {
  const renames = await git("diff", "-M", "--diff-filter=R", "--name-status", "-z", start);
  if (renames === null) return null;
  // Each rename is a score, the old name and the new name.
  const fields = renames.split("\0");
  for (let i = 0; i + 2 < fields.length; i += 3) {
    if (fields[i + 2] === name) return git("cat-file", "blob", `${start}:${fields[i + 1]}`);
  }
  return "";
}
