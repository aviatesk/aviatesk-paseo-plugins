import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const CommitSchema = z.object({
  sha: z.string(),
  shortSha: z.string(),
  author: z.string(),
  /** ISO 8601. */
  date: z.string(),
  /** The first paragraph of the message, on one line. */
  subject: z.string(),
  /** The whole message, as it was written. */
  message: z.string(),
  /** Whether a remote has it. */
  pushed: z.boolean(),
});

const CommitListSchema = z.object({
  /** The commits of this branch that its base does not have, newest first. */
  branch: z.array(CommitSchema),
  /** Whether `branch` leaves out older commits. */
  truncated: z.boolean(),
  /** The latest commits that the branch shares with its base. */
  base: z.array(CommitSchema),
  /** The base's name, or null when the branch is the base itself. */
  baseName: z.string().nullable(),
  /** Whether Paseo can show diffs of commits. It cannot without a branch or without its base. */
  diffs: z.enum(["available", "no-branch", "no-base"]),
});

export type Commit = z.infer<typeof CommitSchema>;
export type CommitList = z.infer<typeof CommitListSchema>;

/** Lists the commits of a checkout. See `readCommits`. */
export const commitList = defineRpc({
  name: "commits.list",
  input: z.object({ cwd: z.string() }),
  output: CommitListSchema,
});
