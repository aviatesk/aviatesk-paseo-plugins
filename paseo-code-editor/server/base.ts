import { readFile, realpath } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { type Git, gitIn } from "./git.ts";

const DEFAULT_BRANCHES = ["main", "master", "trunk", "develop"];

/**
 * The file's text where the checkout left its base, which is what Paseo's "All changes" compares
 * with. Empty for a new file, null for a file that Git ignores or that is in no repository.
 */
export async function readBaseText(path: string): Promise<string | null> {
  const file = await realpath(path);
  const git = gitIn(dirname(file));
  const prefix = await git("rev-parse", "--show-prefix");
  const start = await branchStart(git);
  if (prefix === null || !start) return null;

  const name = prefix.trimEnd() + basename(file);
  if (await exists(git, `${start}:${name}`)) return git("cat-file", "blob", `${start}:${name}`);
  const listed = await git(
    ...["--literal-pathspecs", "ls-files", "-t", "--cached", "--others", "--exclude-standard"],
    ...["--", basename(file)],
  );
  if (!listed) return null;
  // Only a file that Git tracks can be a renamed one, and looking for that takes longer.
  return listed.startsWith("?") ? "" : readRenamed(git, start, name);
}

/** Whether the file, or the one that it links to, is in the checkout of a repository. */
export async function isInRepository(path: string): Promise<boolean> {
  const git = gitIn(dirname(await realpath(path)));
  return (await git("rev-parse", "--is-inside-work-tree"))?.trim() === "true";
}

/** The commit where the checkout and its base part, or the base itself if they share none. */
export async function branchStart(git: Git): Promise<string | null> {
  const gitDir = await git("rev-parse", "--absolute-git-dir");
  if (gitDir === null) return null;
  const base = await baseOf(git, gitDir.trimEnd());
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
