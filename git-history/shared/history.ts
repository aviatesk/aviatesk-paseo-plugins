import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const RefSchema = z.object({
  kind: z.enum(["branch", "remote", "tag", "head"]),
  /** Without "refs/heads/" and the like. A remote's branch keeps the remote: "origin/main". */
  name: z.string(),
  /** Whether this is what is checked out. */
  current: z.boolean(),
  /** For a branch: the remotes whose branch of that name is at the same commit. */
  remotes: z.array(z.string()),
});

const CommitSchema = z.object({
  sha: z.string(),
  shortSha: z.string(),
  parents: z.array(z.string()),
  author: z.string(),
  /** ISO 8601. */
  date: z.string(),
  /** The first paragraph of the message, on one line. */
  subject: z.string(),
  refs: z.array(RefSchema),
  /** Whether a remote has it. */
  pushed: z.boolean(),
  /** Whether Paseo's own diff can show it. */
  hasDiff: z.boolean(),
});

const HistorySchema = z.object({
  /** Changes whenever a ref does. */
  version: z.string(),
  /** Children before their parents. */
  commits: z.array(CommitSchema),
  /** Whether there are older commits. */
  more: z.boolean(),
  /** The commit whose line belongs at the left edge: the tip of the base, or else of the branch. */
  trunk: z.string().nullable(),
  /** Whether Paseo can show diffs of commits. It cannot without a branch or without its base. */
  diffs: z.enum(["available", "no-branch", "no-base"]),
});

export type Ref = z.infer<typeof RefSchema>;
export type Commit = z.infer<typeof CommitSchema>;
export type History = z.infer<typeof HistorySchema>;

/** "branch" has the commits of what is checked out, and of its base when the two differ. */
export const ViewSchema = z.enum(["branch", "all"]);
export type View = z.infer<typeof ViewSchema>;

export const MAX_COMMITS = 10_000;

/** Lists commits. The answer is null when `known` is still the version. */
export const readHistory = defineRpc({
  name: "history.read",
  input: z.object({
    cwd: z.string(),
    view: ViewSchema,
    limit: z.number().int().min(1).max(MAX_COMMITS),
    known: z.string().nullable(),
  }),
  output: HistorySchema.nullable(),
});

/** The whole message of a commit, as it was written. */
export const readMessage = defineRpc({
  name: "commit.message",
  input: z.object({ cwd: z.string(), sha: z.string().regex(/^[0-9a-f]{40,64}$/) }),
  output: z.object({ message: z.string() }),
});
