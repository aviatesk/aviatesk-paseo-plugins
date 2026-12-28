import assert from "node:assert/strict";
import { test } from "node:test";
import { Text } from "@codemirror/state";
import { findingsOf, placesIn } from "./places.ts";

/** Marks the places of diagnostics, given as [line, column, lineEnd, columnEnd], in `now`. */
function marked(text: string, ranges: [number, number, number, number?][], now = text): string[] {
  const diagnostics = ranges.map(([line, column, lineEnd, columnEnd]) => ({
    ...{ line, column, lineEnd, columnEnd },
    ...{ severity: "error" as const, message: "", code: "" },
  }));
  const doc = Text.of(now.split("\n"));
  return placesIn(doc, findingsOf({ diagnostics, text })).map(({ from, to }) => {
    const all = doc.toString();
    return `${all.slice(0, from)}[${all.slice(from, to)}]${all.slice(to)}`;
  });
}

test("finds the places in the text they are about", () => {
  assert.deepEqual(marked("a\nfoo(x)\nb", [[2, 5, 2, 6]]), ["a\nfoo([x])\nb"]);
  assert.deepEqual(marked("a\nfoo(x)\nb", [[1, 1, 2]]), ["[a\nfoo(x)]\nb"]);
  assert.deepEqual(marked("a\r\nfoo\r\n", [[2, 1, 2, 4]], "a\nfoo\n"), ["a\n[foo]\n"]);
});

test("marks a character where a place is empty", () => {
  assert.deepEqual(marked("a b", [[1, 2, 1, 2]]), ["a[ ]b"]);
  assert.deepEqual(marked("𝐲 = 1", [[1, 1, 1, 1]]), ["[𝐲] = 1"]);
  // Something is missing at the end of the line or of the file.
  assert.deepEqual(marked("f(\nb", [[1, 3, 1, 3]]), ["f[(]\nb"]);
  assert.deepEqual(marked("if 𝐲\n\n", [[3, 1, 3, 1]]), ["if [𝐲]\n\n"]);
  assert.deepEqual(marked("", [[1, 1, 1, 1]]), []);
});

test("follows the edits since then", () => {
  const text = "a\nfoo(x)\nb";
  const place: [number, number, number, number] = [2, 1, 2, 7];
  assert.deepEqual(marked(text, [place], "new\na\nfoo(x)\nb"), ["new\na\n[foo(x)]\nb"]);
  assert.deepEqual(marked(text, [place], "a\n  foo(x) + 1\nb"), ["a\n  [foo(x)] + 1\nb"]);
  assert.deepEqual(marked(text, [place], "a\nfoo(y, z)\nb"), ["a\n[foo(y, z)]\nb"]);
  assert.deepEqual(marked(text, [place], "a\nb"), []);
  // Two edits, before and after it.
  assert.deepEqual(marked(text, [place], "aa\nfoo(x)\nB"), ["aa\n[foo(x)]\nB"]);
});

test("ignores what does not fit the text", () => {
  assert.deepEqual(marked("a", [[3, 1, 3, 2]]), []);
  assert.deepEqual(marked("abc", [[1, 2, 1, 9]]), ["a[bc]"]);
});
