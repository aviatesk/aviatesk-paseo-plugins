import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { definitionsOf, docsOf } from "./symbols.ts";

test("takes documentation in every form of the protocol", () => {
  assert.equal(docsOf(null), "");
  assert.equal(docsOf({ contents: { value: "\n*Adds*\n" } }), "*Adds*");
  assert.equal(docsOf({ contents: "Adds" }), "Adds");
  assert.equal(
    docsOf({ contents: [{ language: "julia", value: "f(x)" }, "Adds"] }),
    "```julia\nf(x)\n```\n\n---\n\nAdds",
  );
});

test("lists every place once, with what its line says", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "symbols-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const root = join(folder, "root");
  mkdirSync(root);
  writeFileSync(join(root, "a.jl"), "\r\n  f(x) = 1\r\n");
  writeFileSync(join(folder, "b c.jl"), "f(y) = 2\n");
  const at = (path: string, line: number, character: number) => ({
    uri: pathToFileURL(join(folder, path)).href,
    range: { start: { line, character }, end: { line, character: character + 1 } },
  });
  const { uri: targetUri, range: targetSelectionRange } = at("b c.jl", 0, 0);

  const start = { line: 1, character: 2 };
  assert.deepEqual(await definitionsOf(root, "a.jl", start, null), []);
  const place = { path: "a.jl", line: 2, column: 3, code: "f(x) = 1" };
  const outside = join(folder, "b c.jl");
  assert.deepEqual(
    await definitionsOf(root, "other.jl", start, [
      { targetUri, targetSelectionRange },
      at("root/a.jl", 1, 2),
      at("root/a.jl", 1, 7),
      { ...at("root/a.jl", 0, 0), uri: "untitled:Untitled-1" },
      // From before a file was deleted, and another one got shorter.
      at("root/gone.jl", 0, 0),
      at("root/a.jl", 5, 0),
    ]),
    [
      { path: outside, line: 1, column: 1, code: "f(y) = 2", isHere: false, isAsked: false },
      { ...place, isHere: false, isAsked: false },
    ],
  );

  const isAsked = async (character: number, end: { line: number; character: number }) => {
    const { uri } = at("root/a.jl", 0, 0);
    const position = { line: 1, character };
    const location = { uri, range: { start, end } };
    const [found, ...rest] = await definitionsOf(root, "a.jl", position, location);
    assert.deepEqual([found, ...rest], [{ ...place, isHere: true, isAsked: found.isAsked }]);
    return found.isAsked;
  };
  const name = { line: 1, character: 3 };
  assert.equal(await isAsked(2, name), true);
  // Another place in the line, such as where an argument is used.
  assert.equal(await isAsked(3, name), false);
  assert.equal(await isAsked(1, name), false);
  const wholeLine = { line: 2, character: 0 };
  assert.equal(await isAsked(9, wholeLine), true);
});
