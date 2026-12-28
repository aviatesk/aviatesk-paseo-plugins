import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LOG_OPTIONS, parseLog, parseRefs } from "./log.ts";

test("reads what Git prints", () => {
  const cwd = mkdtempSync(join(tmpdir(), "git-history-"));
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=A · B", "-c", "user.email=a@example.com", ...args], {
      cwd,
      encoding: "utf8",
    }).trim();
  const commit = (message: string) =>
    git("-c", "commit.gpgSign=false", "commit", "--allow-empty", "--no-verify", "-q", "-m", message);
  try {
    git("init", "-q", "-b", "main");
    commit("日本語の件名\n\n\x1e odd byte");
    commit("A subject\nof two lines\n\nBody");
    git("tag", "v1,0");
    const [second, first, ...others] = parseLog(git("log", ...LOG_OPTIONS));
    assert.deepEqual(others, []);
    assert.deepEqual([second.author, second.subject], ["A · B", "A subject of two lines"]);
    assert.deepEqual([second.sha, second.parents], [git("rev-parse", "HEAD"), [first.sha]]);
    assert.deepEqual(second.refs.map(({ kind, name, current }) => [kind, name, current]), [
      ["branch", "main", true],
      ["tag", "v1,0", false],
    ]);
    assert.deepEqual([first.subject, first.parents, first.refs], ["日本語の件名", [], []]);
  } finally {
    rmSync(cwd, { recursive: true });
  }
  assert.deepEqual(parseLog(""), []);
});

test("lists a remote's branch with the local one of its name", () => {
  const refs = parseRefs(
    "refs/remotes/fork/fix/a, tag: refs/tags/v1, HEAD -> refs/heads/main, refs/remotes/origin/main, " +
      "refs/remotes/origin/HEAD, refs/heads/fix/a, refs/remotes/origin/other, refs/stash",
  );
  assert.deepEqual(
    refs.map(({ kind, name, current, remotes }) => [kind, name, current, ...remotes]),
    [
      ["branch", "main", true, "origin"],
      ["branch", "fix/a", false, "fork"],
      ["tag", "v1", false],
      ["remote", "origin/other", false],
    ],
  );
  assert.deepEqual(parseRefs("HEAD").map(({ kind, current }) => [kind, current]), [["head", true]]);
});
