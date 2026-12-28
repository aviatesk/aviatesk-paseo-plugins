import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { History } from "../shared/history";
import type { Git } from "./git";

const DEFAULT_BRANCHES = ["main", "master", "trunk", "develop"];

export interface Checkout {
  head: string | null;
  /** The ref of the branch, also while it is being rebased. */
  branch: string | null;
  /** The ref that Paseo compares the branch with. */
  base: string | null;
  diffs: History["diffs"];
}

/** Chooses the base as Paseo does, so that it is known which commits its diff can show. */
export async function readCheckout(git: Git, gitDir: string): Promise<Checkout> {
  const [head, branch, stored] = await Promise.all([
    git.resolve("HEAD"),
    git.ask("symbolic-ref", "--quiet", "HEAD").then((ref) => ref ?? readRebased(gitDir)),
    readStoredBase(gitDir),
  ]);
  if (!head || !branch) return { head, branch, base: null, diffs: head ? "no-branch" : "available" };

  // Paseo refuses to list commits when the branch it noted is gone, as after a merge, but not when
  // a tag is.
  const isMissing = stored?.startsWith("refs/") && !(await git.resolve(stored));
  if (isMissing && !stored?.startsWith("refs/tags/")) {
    return { head, branch, base: null, diffs: "no-base" };
  }
  const base = await baseOf(git, isMissing ? null : stored, shortName(branch));
  return { head, branch, base, diffs: "available" };
}

export function shortName(ref: string): string {
  return ref.replace(/^refs\/(heads|remotes|tags)\//, "");
}

/**
 * The ref that Paseo compares the branch with: what it made the worktree from, else the default
 * branch. Null when that is the branch itself.
 */
export async function baseOf(git: Git, stored: string | null, branch: string): Promise<string | null> {
  if (stored?.startsWith("refs/")) return stored;
  for (const candidate of [stored, await defaultBranch(git)]) {
    const name = candidate?.replace(/^origin\//, "");
    if (name === branch) return null;
    const ref = name && (await refOf(git, name));
    if (ref) return ref;
  }
  return null;
}

/** Where a branch is the furthest: here or on the remote. */
async function refOf(git: Git, name: string): Promise<string | null> {
  const local = `refs/heads/${name}`;
  const origin = `refs/remotes/origin/${name}`;
  // A base that follows another remote, such as a fork's "upstream", is compared as it is there.
  const upstream = await upstreamOf(git, name);
  if (upstream && upstream !== origin && upstream.endsWith(`/${name}`)) return upstream;
  const [hasLocal, hasOrigin] = await Promise.all([git.resolve(local), git.resolve(origin)]);
  if (!hasLocal && !hasOrigin) return (await remoteWith(git, name)) ?? git.resolve(name);
  if (!hasLocal || !hasOrigin) return hasLocal ? local : origin;
  const ahead = await git.run("rev-list", "--left-right", "--count", `${local}...${origin}`);
  const [localOnly, originOnly] = ahead.split(/\s+/).map(Number);
  return originOnly > localOnly ? origin : local;
}

/** The remote branch that a local one follows. */
export async function upstreamOf(git: Git, name: string): Promise<string | null> {
  const ref = await git.ask("for-each-ref", "--format=%(upstream)", `refs/heads/${name}`);
  return ref?.startsWith("refs/remotes/") && (await git.resolve(ref)) ? ref : null;
}

/** The branch on origin, or on the only remote that has it. */
async function remoteWith(git: Git, name: string): Promise<string | null> {
  const found = await git.ask("for-each-ref", "--format=%(refname)", `refs/remotes/*/${name}`);
  const refs = (found?.split("\n") ?? []).filter(isOrdinary);
  const origin = refs.find((ref) => ref.startsWith("refs/remotes/origin/"));
  return origin ?? (refs.length === 1 ? refs[0] : null);
}

/** Paseo adds a remote of its own for each pull request from a fork, which is no base. */
function isOrdinary(ref: string): boolean {
  return ref.startsWith("refs/remotes/") && !ref.startsWith("refs/remotes/paseo-pr-");
}

/** Paseo's note on a worktree it made. Older ones have only the branch's name. */
export async function readStoredBase(gitDir: string): Promise<string | null> {
  try {
    const note = JSON.parse(await readFile(join(gitDir, "paseo", "worktree.json"), "utf8"));
    return note.baseRef ?? note.baseRefName ?? null;
  } catch {
    return null;
  }
}

/** The branch that a rebase which stopped, as at a conflict, will move. */
export async function readRebased(gitDir: string): Promise<string | null> {
  for (const folder of ["rebase-merge", "rebase-apply"]) {
    const name = await readFile(join(gitDir, folder, "head-name"), "utf8").catch(() => "");
    if (name.startsWith("refs/heads/")) return name.trim();
  }
  return null;
}

async function defaultBranch(git: Git): Promise<string | null> {
  const heads = await git.ask("for-each-ref", "--format=%(symref)", "refs/remotes/*/HEAD");
  const targets = (heads?.split("\n") ?? []).filter(isOrdinary);
  const target =
    targets.find((ref) => ref.startsWith("refs/remotes/origin/")) ??
    targets.find((ref) => ref.startsWith("refs/remotes/upstream/")) ??
    targets[0];
  if (target) return target.split("/").slice(3).join("/");
  for (const name of DEFAULT_BRANCHES) {
    if ((await upstreamOf(git, name)) ?? (await remoteWith(git, name))) return name;
  }
  for (const name of DEFAULT_BRANCHES) if (await git.resolve(`refs/heads/${name}`)) return name;
  return null;
}
