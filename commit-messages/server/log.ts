import type { Commit } from "../shared/commits";

/** Every field ends with a NUL, which no message can contain: the last one by `git log -z`. */
export const FORMAT = ["%H", "%h", "%an", "%aI", "%s", "%B"].join("%x00");
const FIELDS = 6;

/** Reads what `git log -z` prints with `FORMAT`. */
export function parseLog(output: string): Omit<Commit, "pushed">[] {
  const fields = output.split("\0");
  const commits = [];
  for (let i = 0; i + FIELDS <= fields.length; i += FIELDS) {
    const [sha, shortSha, author, date, subject, message] = fields.slice(i, i + FIELDS);
    commits.push({ sha, shortSha, author, date, subject, message: message.trimEnd() });
  }
  return commits;
}
