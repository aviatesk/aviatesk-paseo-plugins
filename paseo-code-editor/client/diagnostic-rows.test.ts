import assert from "node:assert/strict";
import { test } from "node:test";
import type { Diagnostic, DiagnosticsEvent, Severity } from "../shared/diagnostics.ts";
import { applyEvent, countBySeverity, type Files, listRows } from "./diagnostic-rows.ts";

const status = { phase: "ready" as const, detail: null, prompts: [], log: null };
const problem = (severity: Severity, line = 1): Diagnostic => ({
  severity,
  line,
  lineEnd: line,
  column: 1,
  message: severity,
  code: "",
});
const event = (complete: boolean, files: Record<string, Diagnostic[]>): DiagnosticsEvent => ({
  status,
  complete,
  files: Object.entries(files).map(([path, diagnostics]) => ({ path, diagnostics })),
});
const all: Files = new Map([
  ["a.jl", [problem("hint")]],
  ["b.jl", [problem("info"), problem("warning", 2)]],
  ["c.jl", [problem("warning")]],
  ["d.jl", [problem("error")]],
]);

test("follows the events", () => {
  let files = applyEvent(all, event(false, { "a.jl": [], "e.jl": [problem("info")] }));
  assert.deepEqual([...files.keys()], ["b.jl", "c.jl", "d.jl", "e.jl"]);
  files = applyEvent(files, event(true, { "a.jl": [problem("hint")] }));
  assert.deepEqual([...files.keys()], ["a.jl"]);
  assert.equal(all.size, 4);
});

test("counts all, hidden ones too", () => {
  assert.deepEqual(countBySeverity(all), { error: 1, warning: 2, info: 1, hint: 1 });
});

test("lists the files with the worst diagnostics first", () => {
  const list = (hidden: Severity[]) =>
    listRows(all, hidden).map(({ key, diagnostic }) => (diagnostic ? diagnostic.severity : key));
  assert.deepEqual(list(["hint"]), [
    ...["d.jl", "error"],
    ...["b.jl", "info", "warning"],
    ...["c.jl", "warning"],
  ]);
  assert.deepEqual(list(["warning", "error"]), ["b.jl", "info", "a.jl", "hint"]);
  assert.deepEqual(list(["error", "warning", "info", "hint"]), []);
});
