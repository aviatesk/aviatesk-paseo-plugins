import assert from "node:assert/strict";
import { test } from "node:test";
import type { BlockLanguage } from "../shared/syntax";
import { highlighted } from "./highlight.ts";

function fakeLanguage(label: string) {
  const calls: string[] = [];
  const language: BlockLanguage = {
    names: [label],
    label,
    loadHighlight() {
      calls.push("load");
      return (code) => {
        calls.push(code);
        return [{ text: `${label}: ${code}` }];
      };
    },
  };
  return { language, calls };
}

test("sets a grammar up once, and parses a block once", () => {
  const { language, calls } = fakeLanguage("a");
  const first = highlighted(language, "x");
  highlighted(language, "y");
  assert.equal(highlighted(language, "x"), first);
  assert.deepEqual(calls, ["load", "x", "y"]);
});

test("keeps the same code in two languages apart", () => {
  const b = fakeLanguage("b");
  const c = fakeLanguage("c");
  assert.deepEqual(highlighted(b.language, "x"), [{ text: "b: x" }]);
  assert.deepEqual(highlighted(c.language, "x"), [{ text: "c: x" }]);
});

test("forgets the block that was not shown for the longest time", () => {
  const { language, calls } = fakeLanguage("d");
  for (let i = 0; i < 50; i++) highlighted(language, `${i}`);
  highlighted(language, "0");
  highlighted(language, "50");
  calls.length = 0;
  highlighted(language, "0");
  highlighted(language, "1");
  assert.deepEqual(calls, ["1"]);
});
