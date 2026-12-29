import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { isInRepository, readBaseText } from "./base.ts";

const identity = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
const long = Array.from({ length: 20 }, (_, i) => `line ${i}\n`).join("");

/** A repository with `src/a[1].jl` committed on `main`, and helpers to work in it. */
function repository(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "base-"));
  t.after(() => rmSync(root, { recursive: true }));
  const main = join(root, "main");
  const at = (cwd: string) => ({
    file: join(cwd, "src", "a[1].jl"),
    git: (...args: string[]) =>
      execFileSync("git", [...identity, ...args], {
        cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" },
      }).trim(),
    commit(text: string) {
      writeFileSync(join(cwd, "src", "a[1].jl"), text);
      this.git("add", "-A");
      this.git("commit", "-m", text.slice(0, 20));
    },
  });
  mkdirSync(join(main, "src"), { recursive: true });
  const repo = at(main);
  repo.git("init", "--initial-branch=main");
  writeFileSync(join(main, ".gitignore"), "*.log\n");
  repo.commit("base\n");
  return { ...repo, root, main, at };
}

test("compares a branch with where it left the default branch", async (t) => {
  const repo = repository(t);
  repo.git("switch", "--create", "feature");
  repo.commit("committed on the branch\n");
  writeFileSync(repo.file, "not committed\n");
  repo.git("branch", "other", "main");
  assert.equal(await readBaseText(repo.file), "base\n");
});

test("compares the default branch with the remote's", async (t) => {
  const repo = repository(t);
  repo.git("clone", "--quiet", repo.main, "../clone");
  const clone = repo.at(join(repo.root, "clone"));
  clone.commit("not pushed\n");
  assert.equal(await readBaseText(clone.file), "base\n");
});

test("compares the only branch with its last commit", async (t) => {
  const repo = repository(t);
  repo.git("branch", "--move", "topic");
  repo.commit("committed\n");
  writeFileSync(repo.file, "not committed\n");
  assert.equal(await readBaseText(repo.file), "committed\n");
});

test("compares a branch of another name with its remote's", async (t) => {
  const repo = repository(t);
  repo.git("branch", "--move", "dev");
  repo.git("clone", "--quiet", repo.main, "../clone");
  const clone = repo.at(join(repo.root, "clone"));
  clone.git("remote", "set-head", "origin", "--delete");
  clone.commit("not pushed\n");
  assert.equal(await readBaseText(clone.file), "base\n");
});

test("takes the base that Paseo recorded for a worktree", async (t) => {
  const repo = repository(t);
  repo.git("switch", "--create", "release");
  repo.commit("release\n");
  repo.git("worktree", "add", "-b", "fix", "../fix", "release");
  const fix = repo.at(join(repo.root, "fix"));
  fix.commit("fix\n");
  assert.equal(await readBaseText(fix.file), "base\n");
  const paseo = join(fix.git("rev-parse", "--absolute-git-dir"), "paseo");
  mkdirSync(paseo);
  for (const base of ['"baseRef":"refs/heads/release"', '"baseRefName":"release"']) {
    writeFileSync(join(paseo, "worktree.json"), `{"version":1,${base}}`);
    assert.equal(await readBaseText(fix.file), "release\n");
  }
});

test("finds a renamed file", async (t) => {
  const repo = repository(t);
  repo.commit(long);
  repo.git("switch", "--create", "feature");
  repo.git("mv", "src/a[1].jl", "src/b.jl");
  writeFileSync(join(repo.main, "src", "b.jl"), `${long}more\n`);
  assert.equal(await readBaseText(join(repo.main, "src", "b.jl")), long);
});

test("tells a new file from one that Git does not follow", async (t) => {
  const repo = repository(t);
  const write = (path: string) => {
    writeFileSync(path, "text\n");
    return path;
  };
  assert.equal(await readBaseText(write(join(repo.main, "src", "new[2].jl"))), "");
  assert.equal(await readBaseText(write(join(repo.main, "src", "debug.log"))), null);
  assert.equal(await readBaseText(write(join(repo.root, "outside.jl"))), null);
  renameSync(join(repo.main, ".git"), join(repo.root, "git"));
  assert.equal(await readBaseText(repo.file), null);
});

test("does not take a file whose old text cannot be read for a new one", async (t) => {
  const repo = repository(t);
  const blob = repo.git("rev-parse", "main:src/a[1].jl");
  writeFileSync(repo.file, "changed\n");
  rmSync(join(repo.main, ".git", "objects", blob.slice(0, 2), blob.slice(2)));
  assert.equal(await readBaseText(repo.file), null);
});

test("leaves the repository alone", async (t) => {
  const repo = repository(t);
  const monitor = join(repo.root, "monitor");
  repo.git("config", "core.fsmonitor", `touch ${monitor}; false`);
  writeFileSync(join(repo.main, "src", "new.jl"), "text\n");
  repo.git("add", "src/new.jl");
  rmSync(monitor, { force: true });
  // The same text at another time: Git would note that in its index.
  utimesSync(repo.file, 1, 1);
  const index = join(repo.main, ".git", "index");
  const before = readFileSync(index);
  assert.equal(await readBaseText(join(repo.main, "src", "new.jl")), "");
  assert.deepEqual(readFileSync(index), before);
  assert.equal(existsSync(monitor), false);
});

test("tells whether a file is in a repository, also behind a link", async (t) => {
  const { root, main, file } = repository(t);
  const outside = join(root, "outside.jl");
  writeFileSync(outside, "");
  symlinkSync(join(main, "src"), join(root, "linked"));
  writeFileSync(join(main, "ignored.log"), "");
  assert.equal(await isInRepository(file), true);
  assert.equal(await isInRepository(join(main, "ignored.log")), true);
  assert.equal(await isInRepository(join(root, "linked", "a[1].jl")), true);
  assert.equal(await isInRepository(outside), false);
});
