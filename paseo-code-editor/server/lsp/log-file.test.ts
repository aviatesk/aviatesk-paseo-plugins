import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LogFile } from "./log-file.ts";

test("keeps the end of the log, in whole lines and without colors", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "log-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const log = new LogFile(join(folder, "logs", "a.log"));
  assert.equal(log.path, null);
  log.add("\u001b[32mfirst\u001b[39m\n");
  assert.equal(readFileSync(log.path!, "utf8"), "first\n");

  for (let i = 0; i < 20_000; i++) log.add(`line ${i}\n`);
  log.close();
  const kept = readFileSync(log.path!, "utf8");
  assert.match(kept, /^line \d+\n/);
  assert.ok(kept.endsWith("\nline 19999\n"));
  assert.ok(kept.length > 99_000 && kept.length <= 100_000);

  // A huge value that the server prints on one line.
  for (let i = 0; i < 6; i++) log.add("x".repeat(20_000));
  log.add("\n");
  log.close();
  assert.equal(readFileSync(log.path!, "utf8"), `${"x".repeat(99_999)}\n`);
});
