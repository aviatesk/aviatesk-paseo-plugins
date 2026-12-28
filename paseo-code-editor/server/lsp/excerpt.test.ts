import assert from "node:assert/strict";
import { test } from "node:test";
import type { Diagnostic, DiagnosticsEvent } from "../../shared/diagnostics.ts";
import { excerptAt, withoutExcerpts } from "./excerpt.ts";

const lines = ["module A", "    function f(x)", "        g(x, 日本)", "", "    end", "end", ""];

/** The range from one line and column to another, all counted from 0. */
function at(line: number, character: number, endLine: number, endCharacter: number) {
  const range = {
    start: { line, character },
    end: { line: endLine, character: endCharacter },
  };
  return excerptAt(lines, range);
}

test("shows the line with its neighbors, without the indentation they share", () => {
  assert.deepEqual(at(2, 13, 2, 15), {
    firstLine: 2,
    lines: [
      { text: "function f(x)", marked: null },
      { text: "    g(x, 日本)", marked: [9, 11] },
      { text: "", marked: null },
    ],
  });
});

test("stays within the file", () => {
  assert.deepEqual(at(0, 0, 0, 6), {
    firstLine: 1,
    lines: [
      { text: "module A", marked: [0, 6] },
      { text: "    function f(x)", marked: null },
    ],
  });
  assert.deepEqual(at(5, 0, 5, 3), {
    firstLine: 5,
    lines: [
      { text: "    end", marked: null },
      { text: "end", marked: [0, 3] },
    ],
  });
  // Something is missing at the end of the file.
  assert.deepEqual(at(6, 0, 6, 0), {
    firstLine: 6,
    lines: [
      { text: "end", marked: null },
      { text: "", marked: null },
    ],
  });
  assert.equal(at(9, 0, 9, 1), undefined);
});

test("marks a range over several lines without their indentation", () => {
  assert.deepEqual(at(1, 4, 4, 7)?.lines, [
    { text: "module A", marked: null },
    { text: "    function f(x)", marked: [4, 17] },
    { text: "        g(x, 日本)", marked: [8, 16] },
  ]);
  // It ends where the next line starts.
  assert.equal(at(1, 4, 2, 0)?.lines[2].marked, null);
});

test("marks a character where the range is empty", () => {
  assert.deepEqual(at(5, 0, 5, 0)?.lines[1], { text: "end", marked: [0, 1] });
  assert.deepEqual(at(5, 3, 5, 3)?.lines[1], { text: "end", marked: null });
});

test("does not cut a character in two", () => {
  const point = { line: 0, character: 1 };
  assert.deepEqual(excerptAt(["?𝐲"], { start: point, end: point })?.lines[0].marked, [1, 3]);
  const long = excerptAt(["x".repeat(199) + "𝐲"], { start: point, end: point });
  assert.equal(long?.lines[0].text, "x".repeat(199));
});

test("cuts long lines", () => {
  const range = { start: { line: 0, character: 190 }, end: { line: 0, character: 250 } };
  assert.deepEqual(excerptAt(["x".repeat(300)], range)?.lines, [
    { text: "x".repeat(200), marked: [190, 200] },
  ]);
});

test("leaves the excerpts out for those who do not show them", () => {
  const place = { line: 1, lineEnd: 1, column: 1 };
  const diagnostic: Diagnostic = { ...place, severity: "error", message: "m", code: "" };
  const event = (diagnostics: Diagnostic[]): DiagnosticsEvent => ({
    status: { phase: "ready", detail: null, prompts: [], log: null },
    complete: true,
    files: [{ path: "a.jl", diagnostics }],
  });
  const excerpt = at(0, 0, 0, 6);
  assert.deepEqual(withoutExcerpts(event([{ ...diagnostic, excerpt }])), event([diagnostic]));
});
