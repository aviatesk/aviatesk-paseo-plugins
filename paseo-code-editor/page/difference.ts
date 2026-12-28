import { diff } from "@codemirror/merge";
import type { ChangeSpec } from "@codemirror/state";

/** The changes that make one text of the other, only where they differ. */
export function difference(before: string, after: string): ChangeSpec {
  // A `scanLimit` would give up on a few edits far apart, such as a rename, however small they are.
  return diff(before, after, { timeout: 50 }).map(({ fromA, toA, fromB, toB }) => ({
    from: fromA,
    to: toA,
    insert: after.slice(fromB, toB),
  }));
}
