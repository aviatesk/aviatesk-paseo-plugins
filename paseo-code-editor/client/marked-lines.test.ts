import assert from "node:assert/strict";
import { test } from "node:test";
import { type MarkedPiece, markedLines } from "./marked-lines.ts";

/** Each line as text, with its colored pieces as `role(text)` and the marked ones in brackets. */
const shown = (lines: MarkedPiece[][]) =>
  lines.map((pieces) =>
    pieces
      .map(({ text, role, isMarked }) => {
        const colored = role ? `${role}(${text})` : text;
        return isMarked ? `[${colored}]` : colored;
      })
      .join(""),
  );

test("cuts the pieces at the ends of the lines and of the mark", () => {
  const pieces = [
    { text: "f(x) = " },
    { text: '"""a\nbcd\n"""', role: "string" as const },
    { text: "\n" },
    { text: "end", role: "keyword" as const },
  ];
  const lines = markedLines(pieces, [
    { text: 'f(x) = """a', marked: [2, 9] },
    { text: "bcd", marked: [1, 2] },
    { text: '"""', marked: null },
    { text: "end", marked: [0, 3] },
  ]);
  assert.deepEqual(shown(lines), [
    'f([x) = ][string("")]string("a)',
    "string(b)[string(c)]string(d)",
    'string(""")',
    "[keyword(end)]",
  ]);
});

test("keeps an empty line", () => {
  const empty = { text: "", marked: null };
  assert.deepEqual(markedLines([{ text: "\na" }], [empty, { text: "a", marked: null }]), [
    [],
    [{ text: "a", role: undefined, isMarked: false }],
  ]);
  assert.deepEqual(markedLines([], [empty]), [[]]);
});
