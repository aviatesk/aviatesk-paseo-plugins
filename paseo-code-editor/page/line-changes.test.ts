import assert from "node:assert/strict";
import { test } from "node:test";
import { lineChanges } from "./line-changes.ts";

function changed(base: string, text: string) {
  const changes = lineChanges(base.split("\n"), text.split("\n"));
  return changes.map(({ kind, from, to }) => `${kind} ${from}-${to}`);
}

test("tells added, modified and deleted lines apart", () => {
  assert.deepEqual(changed("a\nb\nc", "a\nb\nc"), []);
  assert.deepEqual(changed("a\nb\n", "a\nb"), ["modified 1-2"]);
  assert.deepEqual(changed("a\nb\nc", "a\nx\ny\nb\nc"), ["added 1-3"]);
  assert.deepEqual(changed("a\nb\nc", "a\nB\nc"), ["modified 1-2"]);
  assert.deepEqual(changed("a\nb\nc", "a\nc"), ["deleted 1-1"]);
  assert.deepEqual(changed("a\nb\nc\n", "a\n"), ["deleted 1-1"]);
  assert.deepEqual(changed("a\nb\nc\nd\ne\n", "b\nc\nD\ne\nf\n"), [
    "deleted 0-0",
    "modified 2-3",
    "added 4-5",
  ]);
});

test("counts the lines that are gone or were replaced", () => {
  const deleted = (base: string, text: string) =>
    lineChanges(base.split("\n"), text.split("\n")).map((change) => change.deleted);
  assert.deepEqual(deleted("a\nb\nc\nd\ne\n", "b\nC\nD\nD\ne\nf\n"), [1, 2, 0]);
  assert.deepEqual(deleted("a\nb\n", ""), [2]);
});

test("marks all of a new file", () => {
  assert.deepEqual(changed("", "a\nb\n"), ["added 0-2"]);
  assert.deepEqual(changed("", "a"), ["added 0-1"]);
});

test("compares whole lines", () => {
  assert.deepEqual(changed("f(x)\nend", "g(x)\nend\nf(x)\nend"), ["added 0-2"]);
});

test("starts with the first line of a new or deleted function", () => {
  const two = "f()\nend\n\nh()\nend\n";
  const three = "f()\nend\n\ng()\nend\n\nh()\nend\n";
  assert.deepEqual(changed(two, three), ["added 3-6"]);
  assert.deepEqual(changed(three, two), ["deleted 3-3"]);
  assert.deepEqual(changed("f()\nend\n", "f()\nend\n\ng()\nend\n"), ["added 2-5"]);
});

test("lists no empty changes when repetitive entries are sorted", () => {
  const names = ["cache", "debug", "git", "backup", "format", "auth", "email"];
  const json = (names: string[]) =>
    JSON.stringify(names.map((name) => ({ name, enabled: true })), null, 2);
  const changes = lineChanges(json(names).split("\n"), json(names.toSorted()).split("\n"));
  assert.ok(changes.length > 0);
  assert.ok(changes.every(({ kind, from, to }) => kind === "deleted" || from < to));
});

test("compares more lines than there are characters before the surrogates", () => {
  const lines = Array.from({ length: 60_000 }, (_, i) => `line ${i}`);
  const edited = [...lines];
  edited[57_000] = "edited";
  edited.splice(100, 1);
  assert.deepEqual(changed(lines.join("\n"), edited.join("\n")), [
    "deleted 100-100",
    "modified 56999-57000",
  ]);
});
