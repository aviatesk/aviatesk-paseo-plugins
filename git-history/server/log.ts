import type { Commit, Ref } from "../shared/history";

/** Every field ends with a NUL, which none can contain: the last one by `git log -z`. */
const FORMAT = ["%H", "%h", "%P", "%an", "%aI", "%D", "%s"].join("%x00");
const FIELDS = 7;

export const LOG_OPTIONS = [
  "-z",
  "--decorate=full",
  "--no-show-signature",
  `--format=${FORMAT}`,
];

export type LoggedCommit = Omit<Commit, "pushed" | "hasDiff">;

/** Reads what `git log` prints with `LOG_OPTIONS`. */
export function parseLog(output: string): LoggedCommit[] {
  const fields = output.split("\0");
  const commits = [];
  for (let i = 0; i + FIELDS <= fields.length; i += FIELDS) {
    const [sha, shortSha, parents, author, date, refs, subject] = fields.slice(i, i + FIELDS);
    commits.push({
      sha,
      shortSha,
      parents: parents ? parents.split(" ") : [],
      author,
      date,
      subject,
      refs: parseRefs(refs),
    });
  }
  return commits;
}

const HEAD = "HEAD";
const HEAD_AT = "HEAD -> ";
const KINDS: [prefix: string, kind: Ref["kind"]][] = [
  ["refs/heads/", "branch"],
  ["refs/remotes/", "remote"],
  ["tag: refs/tags/", "tag"],
];

/** Reads "HEAD -> refs/heads/main, tag: refs/tags/v1, refs/remotes/origin/main". */
export function parseRefs(decoration: string): Ref[] {
  const refs: Ref[] = [];
  for (const entry of decoration ? decoration.split(", ") : []) {
    if (entry === HEAD) {
      refs.push({ kind: "head", name: HEAD, current: true, remotes: [] });
      continue;
    }
    const current = entry.startsWith(HEAD_AT);
    const ref = current ? entry.slice(HEAD_AT.length) : entry;
    const [prefix, kind] = KINDS.find(([prefix]) => ref.startsWith(prefix)) ?? [];
    // Leaves out the stash and what tools keep in folders of their own.
    if (prefix && kind) refs.push({ kind, name: ref.slice(prefix.length), current, remotes: [] });
  }
  return joinRemotes(refs).sort(byImportance);
}

const ORDER: Ref["kind"][] = ["head", "branch", "tag", "remote"];

function byImportance(a: Ref, b: Ref): number {
  return Number(b.current) - Number(a.current) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind);
}

/** Notes a remote's branch on the local one of the same name, rather than listing both. */
function joinRemotes(refs: Ref[]): Ref[] {
  const branches = new Map(refs.filter((ref) => ref.kind === "branch").map((ref) => [ref.name, ref]));
  return refs.filter((ref) => {
    if (ref.kind !== "remote") return true;
    const slash = ref.name.indexOf("/");
    const name = ref.name.slice(slash + 1);
    // Only says which branch is the remote's default.
    if (name === HEAD) return false;
    const branch = branches.get(name);
    branch?.remotes.push(ref.name.slice(0, slash));
    return !branch;
  });
}
