import { createHash } from "node:crypto";
import type { History, View } from "../shared/history";
import {
  baseOf,
  type Checkout,
  readCheckout,
  readRebased,
  readStoredBase,
  shortName,
  upstreamOf,
} from "./base";
import { Git } from "./git";
import { LOG_OPTIONS, type LoggedCommit, parseLog } from "./log";

/** Paseo's diff of a commit works only for commits in its own list, which has 10 from the base. */
const BASE_COMMITS = 10;
const ALL_REFS = ["--branches", "--remotes", "--tags"];
const REF_FOLDERS = ["refs/heads", "refs/remotes", "refs/tags"];
const REF_FORMAT = "%(objectname) %(refname) %(symref) %(upstream)";

interface HistoryRequest {
  cwd: string;
  view: View;
  limit: number;
  known: string | null;
}

export async function readHistory(request: HistoryRequest): Promise<History | null> {
  const { cwd, view, limit, known } = request;
  const git = new Git(cwd);
  // Fails outside a repository, with a message that says so.
  const gitDir = await git.run("rev-parse", "--absolute-git-dir");
  const version = await readVersion(git, gitDir);
  if (version === known) return null;

  const checkout = await readCheckout(git, gitDir);
  const { head, diffs } = checkout;
  // On a new branch without commits, the others can have some.
  if (!head && view === "branch") {
    return { version, commits: [], more: false, trunk: null, diffs };
  }
  const base = await graphBase(git, checkout);
  const [{ commits, trunk }, unpushed, withDiff] = await Promise.all([
    head && view === "branch"
      ? logBranch(git, limit + 1, checkout, head, base)
      : logAll(git, limit + 1, head, base),
    git.list(...localTips(view, head, base), "--not", "--remotes"),
    commitsWithDiff(git, checkout),
  ]);
  return {
    version,
    commits: commits.slice(0, limit).map((commit) => ({
      ...commit,
      pushed: !unpushed.has(commit.sha),
      hasDiff: withDiff.has(commit.sha),
    })),
    more: commits.length > limit,
    trunk,
    diffs,
  };
}

export async function readMessage(cwd: string, sha: string): Promise<string> {
  return new Git(cwd).run("log", "-1", "--no-show-signature", "--format=%B", sha, "--");
}

function localTips(view: View, head: string | null, base: string | null): string[] {
  return view === "all" ? ["--branches", "--tags", ...given(head)] : given(head, base);
}

function given(...revisions: (string | null)[]): string[] {
  return revisions.filter((revision) => revision !== null);
}

/** A digest of all that the history depends on, which is much faster to read. */
async function readVersion(git: Git, gitDir: string): Promise<string> {
  const parts = await Promise.all([
    git.run("for-each-ref", `--format=${REF_FORMAT}`, ...REF_FOLDERS),
    git.ask("rev-parse", "HEAD"),
    git.ask("symbolic-ref", "--quiet", "HEAD"),
    readRebased(gitDir),
    readStoredBase(gitDir),
  ]);
  return createHash("sha1").update(JSON.stringify(parts)).digest("hex");
}

/** The base to draw. Unlike Paseo's, it is there without a branch or when the noted one is gone. */
async function graphBase(git: Git, checkout: Checkout): Promise<string | null> {
  const { head, branch, base, diffs } = checkout;
  if (head && diffs === "available") return base;
  return baseOf(git, null, branch ? shortName(branch) : "");
}

interface Log {
  commits: LoggedCommit[];
  trunk: string | null;
}

/**
 * All branches, by date. In topological order, a branch that is never merged back, such as one for
 * releases, would come whole before the trunk, with a line waiting beside it for each merge.
 */
async function logAll(
  git: Git,
  count: number,
  head: string | null,
  base: string | null,
): Promise<Log> {
  const [commits, trunk] = await Promise.all([
    log(git, count, "--date-order", ...ALL_REFS, ...given(head)),
    base && git.resolve(base),
  ]);
  return { commits, trunk: trunk ?? head };
}

/**
 * The commits of what is checked out, then those of its branch on the remote and of its base. So
 * the newest one here comes first, however far the others have moved on. They are left out when
 * there is nothing here that they lack.
 */
async function logBranch(
  git: Git,
  count: number,
  { branch }: Checkout,
  head: string,
  base: string | null,
): Promise<Log> {
  const upstream = branch && (await upstreamOf(git, shortName(branch)));
  const tips = [head];
  for (const ref of new Set([upstream, base])) {
    if (ref && (await git.list("--max-count=1", head, `^${ref}`)).size > 0) tips.push(ref);
  }
  const commits: LoggedCommit[] = [];
  for (const [index, tip] of tips.entries()) {
    const later = tips.slice(index + 1).map((ref) => `^${ref}`);
    if (commits.length < count) {
      commits.push(...(await log(git, count - commits.length, "--topo-order", tip, ...later)));
    }
  }
  return { commits, trunk: base && tips.includes(base) ? await git.resolve(base) : head };
}

async function log(
  git: Git,
  count: number,
  order: "--date-order" | "--topo-order",
  ...revisions: string[]
): Promise<LoggedCommit[]> {
  return parseLog(
    await git.run("log", ...LOG_OPTIONS, order, `--max-count=${count}`, ...revisions, "--"),
  );
}

/** The commits in Paseo's own list, which are the only ones that its diff can show. */
async function commitsWithDiff(git: Git, { head, base, diffs }: Checkout): Promise<Set<string>> {
  if (!head || diffs !== "available") return new Set();
  const fork = base ? await git.ask("merge-base", base, head) : head;
  const [own, shared] = await Promise.all([
    base ? git.list(`${base}..${head}`) : [],
    fork ? git.list(`--max-count=${BASE_COMMITS}`, fork) : [],
  ]);
  return new Set([...own, ...shared]);
}
