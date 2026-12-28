import assert from "node:assert/strict";
import { test } from "node:test";
import type { Diagnostic, Severity } from "../../shared/diagnostics.ts";
import { searchFolder } from "./search.ts";

function diagnostic(line: number, severity: Severity, code: string, message: string): Diagnostic {
  return { line, lineEnd: line, column: 5, severity, code, message };
}

const url = "https://example.com/unused";
const demo = {
  root: "/work/Demo",
  diagnostics: new Map([
    [
      "src/Demo.jl",
      [
        { ...diagnostic(3, "info", "binding/unused", "Unused `a`"), url },
        diagnostic(7, "error", "call/no-method", "MethodError: f(1)\n\nClosest: f()"),
      ],
    ],
    ["src/part.jl", [{ ...diagnostic(1, "info", "binding/unused", "Unused `b`"), url }]],
  ]),
};

const labels = (query: string) =>
  searchFolder(demo, query).map(
    ({ identifier, title, subtitle }) => `${identifier} ${title} (${subtitle})`,
  );

test("offers the codes first, and the worst before the others", () => {
  assert.deepEqual(labels(""), [
    "call/no-method 1 diagnostic (work/Demo)",
    "binding/unused 2 diagnostics (work/Demo)",
    "Demo.jl:7 MethodError: f(1) (work/Demo/src/Demo.jl)",
    "Demo.jl:3 Unused `a` (work/Demo/src/Demo.jl)",
    "part.jl:1 Unused `b` (work/Demo/src/part.jl)",
  ]);
});

test("finds what has every word", () => {
  assert.deepEqual(labels("UNUSED part"), ["part.jl:1 Unused `b` (work/Demo/src/part.jl)"]);
  assert.equal(labels("demo").length, 5);
  assert.deepEqual(labels("nothing"), []);
});

test("tells the agent where each one is", () => {
  const [method, unused] = searchFolder(demo, "");
  assert.equal(
    method.text,
    [
      "Diagnostics of the language server in /work/Demo",
      "src/Demo.jl:7:5: error [call/no-method]\nMethodError: f(1)\nClosest: f()",
    ].join("\n\n"),
  );
  assert.match(unused.text, /src\/Demo\.jl:3:5: .*\n.*`a`\n\nsrc\/part\.jl:1:5: .*\n.*`b`$/);
  assert.equal(unused.url, url);
  assert.match(method.url, /^https:/);
});
