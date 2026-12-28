import assert from "node:assert/strict";
import { test } from "node:test";
import { reflow } from "./reflow.ts";

const same = (message: string) => assert.equal(reflow(message), message);

test("joins the lines of a wrapped paragraph", () => {
  const wrapped = `The panel read the list once and kept it, so a commit that an agent made
afterwards was missing until the tab was closed and opened again. Read it
again while it is on screen.

Closes the last gap.`;
  assert.equal(
    reflow(wrapped),
    `The panel read the list once and kept it, so a commit that an agent made afterwards was missing until the tab was closed and opened again. Read it again while it is on screen.

Closes the last gap.`,
  );
});

test("joins the lines of a list item, not the items", () => {
  const wrapped = `- The first item is long enough that it had to be wrapped at the usual width
  and goes on here, on a line that is also long enough to have been wrapped
  once more
- The second item`;
  assert.equal(
    reflow(wrapped),
    `- The first item is long enough that it had to be wrapped at the usual width and goes on here, on a line that is also long enough to have been wrapped once more
- The second item`,
  );
});

test("keeps short lines, trailers and code", () => {
  same("First line\nSecond line");
  same(`${"word ".repeat(14)}end\nCo-Authored-By: Someone With A Name <someone@example.com>`);
  for (const indent of ["  ", "    ", "\t"]) {
    same(`How to test:\n\n${indent}${"code ".repeat(14)}end\n${indent}${"more ".repeat(14)}end`);
  }
  same(`\`\`\`\n${"code ".repeat(14)}end\n${"more ".repeat(14)}end\n\`\`\``);
});

test("keeps the breaks of Japanese text", () => {
  same(`${"長い行。".repeat(20)}\n${"次の行。".repeat(20)}`);
});
