import type { Excerpt } from "../shared/diagnostics.ts";
import type { CodePiece } from "../shared/syntax.ts";

export interface MarkedPiece extends CodePiece {
  isMarked: boolean;
}

/** The colored pieces of an excerpt line by line, cut where the mark of the line starts and ends. */
export function markedLines(
  pieces: readonly CodePiece[],
  lines: Excerpt["lines"],
): MarkedPiece[][] {
  const result: MarkedPiece[][] = lines.map(() => []);
  let line = 0;
  let column = 0;
  for (const { text, role } of pieces) {
    text.split("\n").forEach((part, i) => {
      if (i > 0) {
        line++;
        column = 0;
      }
      const [from, to] = (lines[line].marked ?? [0, 0]).map((end) => Math.max(end - column, 0));
      const cut = [part.slice(0, from), part.slice(from, to), part.slice(to)];
      cut.forEach((each, j) => {
        if (each) result[line].push({ text: each, role, isMarked: j === 1 });
      });
      column += part.length;
    });
  }
  return result;
}
