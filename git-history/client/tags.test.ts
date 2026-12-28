import assert from "node:assert/strict";
import { test } from "node:test";
import { escapeTags } from "./tags.ts";

const same = (markdown: string) => assert.equal(escapeTags(markdown), markdown);

test("escapes what only looks like a tag", () => {
  assert.equal(
    escapeTags("Return Array<T>, not <name>.\n<T>\n\n- Close </Panel> and <Row key={1} />"),
    "Return Array\\<T>, not \\<name>.\n\\<T>\n\n- Close \\</Panel> and \\<Row key={1} />",
  );
  assert.equal(escapeTags("- item\n    goes on with <T>"), "- item\n    goes on with \\<T>");
  assert.equal(escapeTags("a ` b\n\n<T> ` c"), "a ` b\n\n\\<T> ` c");
  assert.equal(escapeTags("From List<A> to List<B>"), "From List\\<A> to List\\<B>");
});

test("tells the paragraphs of a list item from code", () => {
  assert.equal(
    escapeTags("1. Fetch it.\n\n    git fetch <remote>\n\n    - or <this>\n\nThen:\n\n    run <that>"),
    "1. Fetch it.\n\n    git fetch \\<remote>\n\n    - or \\<this>\n\nThen:\n\n    run <that>",
  );
  same("- Fetch it:\n\n      git fetch <remote>\n\n  ```\n  git fetch <remote>\n  ```");
});

test("keeps links, comparisons and the HTML that Paseo draws", () => {
  same("Co-Authored-By: Someone <some.one@example.com>\nSee <https://example.com/a>.");
  same("a < b, Vector{<:Integer} and \\<T>");
  same("<details><summary>More</summary>\n\nText<br/>\n\n</details>");
});

test("keeps code", () => {
  same("Use `Array<T>` and ``a ` <T>``.");
  same("```ts\nconst a: Array<T> = [];\n```");
  same("~~~\n<T>\n\n<T>");
  same("    git show <sha>\n    git diff <sha>\n\n    git log <sha>");
  assert.equal(escapeTags("```\n<T>\n```\n<T>"), "```\n<T>\n```\n\\<T>");
});
