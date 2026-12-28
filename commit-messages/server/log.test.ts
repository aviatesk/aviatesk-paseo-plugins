import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { FORMAT, parseLog } from "./log.ts";

test("reads what Git prints, whatever the messages contain", () => {
  const cwd = mkdtempSync(join(tmpdir(), "commit-messages-"));
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=A · B", "-c", "user.email=a@example.com", ...args], {
      cwd,
      encoding: "utf8",
    });
  const commit = (message: string) =>
    git("-c", "commit.gpgSign=false", "commit", "--allow-empty", "--no-verify", "-q", "-m", message);
  try {
    git("init", "-q");
    commit("Subject only");
    commit("日本語の件名\n\nFirst paragraph\n\n- item\n\n\x1e odd byte");
    commit("A subject\nof two lines\n\n    code first\n\nBody");
    const commits = parseLog(git("log", "-z", `--format=${FORMAT}`));
    assert.deepEqual(
      commits.map(({ author, subject, message }) => [author, subject, message]),
      [
        ["A · B", "A subject of two lines", "A subject\nof two lines\n\n    code first\n\nBody"],
        ["A · B", "日本語の件名", "日本語の件名\n\nFirst paragraph\n\n- item\n\n\x1e odd byte"],
        ["A · B", "Subject only", "Subject only"],
      ],
    );
    assert.equal(commits[0].sha, git("rev-parse", "HEAD").trim());
  } finally {
    rmSync(cwd, { recursive: true });
  }
  assert.deepEqual(parseLog(""), []);
});
