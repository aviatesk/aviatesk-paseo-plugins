import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { execCommand } from "@getpaseo/plugin/server";
import type { Commit, CommitList } from "../shared/commits";
import { FORMAT, parseLog } from "./log";

/** Paseo's diff of a commit works only for commits in its own list, which has 10 from the base. */
const BASE_COMMITS = 10;
/** A fork that left its base long ago can have thousands. */
const BRANCH_COMMITS = 200;
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
/** Listing commits must not start the repository's helpers, write to it or ask for a password. */
const READ_ONLY = ["-c", "core.fsmonitor=false"];
const READ_ONLY_ENV = { GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" };
const DEFAULT_BRANCHES = ["main", "master", "trunk", "develop"];

class Git {
  constructor(private readonly cwd: string) {}

  async run(...args: string[]): Promise<string> {
    const { stdout } = await execCommand("git", [...READ_ONLY, ...args], {
      cwd: this.cwd,
      env: { ...process.env, ...READ_ONLY_ENV },
      maxBuffer: MAX_OUTPUT_BYTES,
      timeout: TIMEOUT_MS,
    });
    return stdout.trimEnd();
  }

  /** Null when Git fails or prints nothing. */
  async ask(...args: string[]): Promise<string | null> {
    return this.run(...args).then(
      (output) => output || null,
      () => null,
    );
  }

  resolve(revision: string): Promise<string | null> {
    return this.ask("rev-parse", "--verify", "--quiet", "--end-of-options", `${revision}^{commit}`);
  }
}

/** The commits that Paseo's own list has, so that each of them has a diff to open. */
export async function readCommits(cwd: string): Promise<CommitList> {
  const git = new Git(cwd);
  // Fails outside a repository, with a message that says so.
  const gitDir = await git.run("rev-parse", "--absolute-git-dir");
  const [head, branch, stored] = await Promise.all([
    git.resolve("HEAD"),
    git.ask("symbolic-ref", "--quiet", "HEAD").then((ref) => ref ?? readRebased(gitDir)),
    readStoredBase(gitDir),
  ]);
  if (!head) return { branch: [], truncated: false, base: [], baseName: null, diffs: "available" };

  // Paseo refuses to list commits when the branch it noted is gone, as after a merge, but not when
  // a tag is.
  const isMissing = stored?.startsWith("refs/") && !(await git.resolve(stored));
  const baseIsGone = isMissing && !stored?.startsWith("refs/tags/");
  const base =
    branch && !baseIsGone
      ? await baseOf(git, isMissing ? null : stored, shortName(branch))
      : null;
  const fork = base ? await git.ask("merge-base", base, head) : head;
  const [own, shared, unpushed] = await Promise.all([
    base ? log(git, `${base}..${head}`, BRANCH_COMMITS + 1) : [],
    fork ? log(git, fork, BASE_COMMITS) : [],
    git.run("rev-list", head, "--not", "--remotes"),
  ]);
  const local = new Set(unpushed.split("\n"));
  const mark = (commit: Omit<Commit, "pushed">) => ({ ...commit, pushed: !local.has(commit.sha) });
  return {
    branch: own.slice(0, BRANCH_COMMITS).map(mark),
    truncated: own.length > BRANCH_COMMITS,
    base: shared.map(mark),
    baseName: shortName(baseIsGone ? stored : base),
    diffs: !branch ? "no-branch" : baseIsGone ? "no-base" : "available",
  };
}

function shortName<Ref extends string | null>(ref: Ref): Ref {
  return (ref && ref.replace(/^refs\/(heads|remotes|tags)\//, "")) as Ref;
}

async function log(git: Git, revision: string, count: number) {
  const options = ["-z", `--format=${FORMAT}`, `--max-count=${count}`, "--no-show-signature"];
  return parseLog(await git.run("log", ...options, revision, "--"));
}

/**
 * The ref that Paseo compares the branch with: what it made the worktree from, else the default
 * branch. Null when that is the branch itself.
 */
async function baseOf(git: Git, stored: string | null, branch: string): Promise<string | null> {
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
async function upstreamOf(git: Git, name: string): Promise<string | null> {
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
async function readStoredBase(gitDir: string): Promise<string | null> {
  try {
    const note = JSON.parse(await readFile(join(gitDir, "paseo", "worktree.json"), "utf8"));
    return note.baseRef ?? note.baseRefName ?? null;
  } catch {
    return null;
  }
}

/** The branch that a rebase which stopped, as at a conflict, will move. */
async function readRebased(gitDir: string): Promise<string | null> {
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
