import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { suite, test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import type { Diagnostic, DiagnosticsOfFile, Status } from "../../shared/diagnostics.ts";
import { Workspaces } from "./workspaces.ts";

const fakeServer = fileURLToPath(new URL("testing/fake-jetls.mjs", import.meta.url));
const identity = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
const TIMEOUT_MS = 8_000;

interface Message {
  method?: string;
  id?: string;
  params?: any;
  result?: unknown;
}

/** A repository on `main` with the package Demo, whose changes the test makes on a branch. */
function project(
  t: TestContext,
  { idleMs, startMs = 0 }: { idleMs?: number; startMs?: number } = {},
) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "lsp-")));
  const folder = join(root, "Demo");
  const log = join(root, "log");
  const workspaces = new Workspaces(join(root, "logs"), idleMs);
  t.after(async () => {
    await workspaces.close();
    assert.ok(!existsSync(join(root, "logs")));
    rmSync(root, { recursive: true });
  });
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  };
  const git = (...args: string[]) =>
    execFileSync("git", [...identity, ...args], {
      cwd: folder,
      stdio: "ignore",
      env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" },
    });
  const command = {
    path: fakeServer,
    arguments: [],
    env: { FAKE_LOG: log, FAKE_START_MS: `${startMs}` },
  };
  write(".zed/settings.json", JSON.stringify({ lsp: { jetls: { binary: command } } }));
  write(".gitignore", ".zed\n*.log.jl\n");
  write("Project.toml", 'name = "Demo"\n');
  write("src/Demo.jl", "module Demo\nend\n");
  const commit = () => {
    git("init", "--initial-branch=main");
    git("add", "-A");
    git("commit", "-m", "base");
    git("switch", "--create", "feature");
  };

  /** What the server was told, with paths instead of URIs. */
  const told = (): Message[] =>
    (existsSync(log) ? readFileSync(log, "utf8") : "")
      .replaceAll(`file://${folder}/`, "")
      .split("\n")
      .slice(0, -1)
      .map((line) => JSON.parse(line));
  const opened = () =>
    told()
      .filter(({ method }) => method === "textDocument/didOpen")
      .map(({ params }) => params.textDocument.uri);
  const count = (wanted: string) => told().filter(({ method }) => method === wanted).length;
  return { folder, workspaces, write, git, commit, told, opened, count };
}

/** Looks at the folder as the tab does. */
async function view(t: TestContext, workspaces: Workspaces, folder: string) {
  const files = new Map<string, Diagnostic[]>();
  const statuses: Status[] = [];
  const leave = await workspaces.watch(folder, (event) => {
    if (event.complete) files.clear();
    for (const { path, diagnostics } of event.files) {
      if (diagnostics.length > 0) files.set(path, diagnostics);
      else files.delete(path);
    }
    statuses.push(event.status);
  });
  t.after(leave);
  const messages = () =>
    [...files].flatMap(([path, list]) => list.map(({ message }) => `${path}: ${message}`)).sort();
  return { files, statuses, leave, messages, status: () => statuses.at(-1)! };
}

/** Looks at one file as the editor does. */
async function edit(t: TestContext, workspaces: Workspaces, folder: string, path: string) {
  const events: DiagnosticsOfFile[] = [];
  const leave = await workspaces.watchFile(folder, join(folder, path), (event) => {
    events.push(event);
  });
  t.after(leave);
  const messages = () =>
    events
      .at(-1)!
      .diagnostics.map(({ message }) => message)
      .join();
  return { events, leave, messages };
}

async function until(done: () => boolean) {
  const start = Date.now();
  while (!done()) {
    if (Date.now() - start > TIMEOUT_MS) assert.fail(`Timed out waiting for ${done}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

// Each waits for the disk to be looked at, so they run side by side.
suite("diagnostics", { concurrency: true }, () => {
  test("opens the packages that the branch has changed, besides the one in the folder", async (t) => {
    const { folder, workspaces, write, git, commit, opened } = project(t);
    for (const name of ["Changed", "Tested", "From", "To", "Same"]) {
      write(`${name}/Project.toml`, `# a comment\nname = "${name}"\n[deps]\nname = "x"\n`);
      write(`${name}/src/${name}.jl`, "");
      write(`${name}/src/part.jl`, `# the part of ${name}\n`);
      write(`${name}/test/Project.toml`, "[deps]\n");
      write(`${name}/test/runtests.jl`, "");
    }
    commit();
    write("Changed/src/part.jl", "f() = 1\n");
    write("Tested/test/new.jl", "");
    write("Same/src/ignored.log.jl", "");
    git("mv", "From/src/part.jl", "To/src/moved.jl");
    await view(t, workspaces, folder);
    const all = ["Changed", "From", "Tested", "To"].map((name) => `${name}/src/${name}.jl`);
    all.splice(3, 0, "Tested/test/runtests.jl");
    all.push("src/Demo.jl");
    await until(() => opened().length >= all.length);
    assert.deepEqual(opened().sort(), all);

    // An agent goes on to another package.
    write("Same/src/part.jl", "f() = 1\n");
    await until(() => opened().includes("Same/src/Same.jl"));
  });

  test("shows the diagnostics, and follows the files on disk", async (t) => {
    const { folder, workspaces, write, commit, told } = project(t);
    commit();
    write("src/Demo.jl", "# problem: second\n\nf() = 1 # problem: first\n");
    const { files, status, messages } = await view(t, workspaces, folder);
    await until(() => status().phase === "ready" && messages().length === 2);
    const found = files.get("src/Demo.jl")!;
    const kind = { severity: "warning", code: "a/b", url: "https://example.com/a/b" };
    assert.deepEqual(
      found.map(({ excerpt: _, ...diagnostic }) => diagnostic),
      [
        // Without `columnEnd`, as it goes on to the end of the line.
        { ...kind, line: 1, lineEnd: 1, column: 3, message: "second" },
        { ...kind, line: 3, lineEnd: 3, column: 3, message: "first" },
      ],
    );
    assert.deepEqual(found[1].excerpt, {
      firstLine: 2,
      lines: [
        { text: "", marked: null },
        { text: "f() = 1 # problem: first", marked: [2, 24] },
      ],
    });

    // The code around it can change alone, which the server says nothing about.
    write("src/Demo.jl", "# problem: second\ng() = 1\nf() = 1 # problem: first\n");
    await until(() => files.get("src/Demo.jl")![1].excerpt!.lines[0].text === "g() = 1");

    write("src/Demo.jl", "# problem: 日本語\n");
    write("src/new.jl", "");
    await until(() => messages().join() === "src/Demo.jl: 日本語");
    rmSync(join(folder, "src/new.jl"));
    write("src/Demo.jl", "");
    await until(() => files.size === 0);
    const synced = told().filter(({ method }) => method === "workspace/didChangeWatchedFiles");
    const [created, changed, deleted] = [1, 2, 3];
    assert.deepEqual(
      synced
        .flatMap(({ params }) => params.changes.map(({ uri, type }: any) => `${uri} ${type}`))
        .sort(),
      [
        ...Array(3).fill(`src/Demo.jl ${changed}`),
        `src/new.jl ${created}`,
        `src/new.jl ${deleted}`,
      ],
    );
    const versions = told()
      .filter(({ method }) => method === "textDocument/didChange")
      .map(({ params }) => params.textDocument.version);
    assert.deepEqual(versions, [2, 3, 4]);
  });

  test("shows an editor its file, and analyzes the package of it", async (t) => {
    const { folder, workspaces, write, commit, opened, count } = project(t, { idleMs: 200 });
    for (const name of ["Viewed", "Brief", "Ignored.log.jl"]) {
      write(`${name}/Project.toml`, `name = "Inner"\n`);
      write(`${name}/src/Inner.jl`, "");
      write(`${name}/src/part.jl`, "\nf() # problem: viewed\n");
    }
    commit();
    const editor = await edit(t, workspaces, folder, "Viewed/src/part.jl");
    const ignored = await edit(t, workspaces, folder, "Ignored.log.jl/src/part.jl");
    const outside = await edit(t, workspaces, folder, "../Other.jl");
    assert.deepEqual(outside.events, []);
    // Only the tab starts a server.
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(count("initialize"), 0);
    assert.deepEqual([...editor.events], [{ diagnostics: [], text: "", canLookUp: false }]);

    const tab = await view(t, workspaces, folder);
    // Files that were on screen only for a moment count, too.
    (await edit(t, workspaces, folder, "Brief/src/part.jl")).leave();
    await until(() => editor.messages() === "viewed");
    const first = editor.events.at(-1)!;
    const [{ line, column, message, excerpt }] = first.diagnostics;
    assert.deepEqual(
      { line, column, message, excerpt },
      {
        ...{ line: 2, column: 3, message: "viewed" },
        excerpt: undefined,
      },
    );
    assert.equal(first.text, "\nf() # problem: viewed\n");
    const files = ["Brief", "Viewed"].flatMap((name) => [
      `${name}/src/Inner.jl`,
      `${name}/src/part.jl`,
    ]);
    files.push("src/Demo.jl");
    await until(() => opened().length >= files.length);
    assert.deepEqual(opened().sort(), files);

    // The editor keeps the server running, and is told when it starts anew.
    ignored.leave();
    tab.leave();
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(count("exit"), 0);
    await workspaces.restart(folder);
    assert.equal(editor.messages(), "");
    await until(() => editor.messages() === "viewed");

    // Nothing new was found in this text, whose places are still the ones from before.
    const before = editor.events.length;
    write("Viewed/src/part.jl", "g()\nf() # problem: viewed\n");
    await until(() => count("textDocument/didSave") === 1);
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(editor.events.length, before);
    write("Viewed/src/part.jl", "f() # problem: viewed\n");
    await until(() => editor.events.length > before);
    const last = editor.events.at(-1)!;
    assert.equal(last.text, "f() # problem: viewed\n");
    assert.equal(last.diagnostics[0].line, 1);

    const late = await edit(t, workspaces, folder, "Viewed/src/part.jl");
    assert.deepEqual(late.events, [last]);
    late.leave();
    editor.leave();
    await until(() => count("exit") === 2);
    assert.equal(count("initialize"), 2);
  });

  test("looks up names, in the text that is on disk by then", async (t) => {
    const { folder, workspaces, write, commit } = project(t);
    write("src/part.jl", "  part = 1 # defines: part\n");
    write("src/other.jl", "\n\n  part = 2 # defines: part\n");
    commit();
    const editor = await edit(t, workspaces, folder, "src/part.jl");
    const other = await edit(t, workspaces, folder, "src/other.jl");
    const canLookUp = () => [editor, other].every(({ events }) => events.at(-1)!.canLookUp);
    /** Asks as an editor does that shows what is on disk. */
    const lookUp = (line: number, character: number, path = "src/part.jl") => {
      const file = join(folder, path);
      const code = existsSync(file) ? readFileSync(file, "utf8").split("\n")[line] : "";
      return workspaces.lookUp(folder, file, { line, character }, code);
    };
    const nothing = { docs: "", definitions: [] };
    assert.deepEqual(await lookUp(0, 2), nothing);

    const tab = await view(t, workspaces, folder);
    await until(canLookUp);
    const definitions = [
      { path: "src/part.jl", line: 1, code: "part = 1 # defines: part", isHere: true },
      { path: "src/other.jl", line: 3, code: "part = 2 # defines: part", isHere: false },
    ].map((place) => ({ ...place, column: 3, isAsked: false }));
    assert.deepEqual(await lookUp(0, 4), { docs: "part", definitions });
    // The start of the name, which is all that the server gives as the place.
    definitions[0].isAsked = true;
    assert.deepEqual(await lookUp(0, 2), { docs: "part", definitions });

    // Asked right after a change, before the next look at the disk.
    write("src/part.jl", "fail\nhang\nnew(part)\n");
    assert.deepEqual(await lookUp(2, 0), { docs: "new", definitions: [] });
    assert.deepEqual(await lookUp(2, 5), { docs: "part", definitions: [definitions[1]] });
    write("src/other.jl", "  part = 2 # defines: part\n");
    const moved = { ...definitions[1], line: 1 };
    assert.deepEqual(await lookUp(2, 5), { docs: "part", definitions: [moved] });
    // The editor does not show the change yet.
    const place = { line: 2, character: 5 };
    const file = join(folder, "src/part.jl");
    assert.deepEqual(await workspaces.lookUp(folder, file, place, "old(part)"), nothing);
    assert.deepEqual(await lookUp(2, 9), nothing);
    assert.deepEqual(await lookUp(0, 0), nothing);
    const log = tab.status().log!;
    await until(() => readFileSync(log, "utf8").includes("hover failed: I do not know"));
    assert.deepEqual(await lookUp(0, 0, "src/unopened.jl"), nothing);
    assert.deepEqual(await lookUp(0, 0, "../Other.jl"), nothing);

    // The end of the server answers what is left.
    const left = lookUp(1, 0);
    await workspaces.restart(folder);
    assert.equal(canLookUp(), false);
    assert.deepEqual(await left, nothing);
    assert.doesNotMatch(readFileSync(log, "utf8"), /has ended/);
    await until(canLookUp);

    rmSync(join(folder, "src/part.jl"));
    await until(() => !editor.events.at(-1)!.canLookUp);
    assert.deepEqual(await lookUp(0, 0), nothing);
    assert.equal(other.events.at(-1)!.canLookUp, true);
  });

  test("passes on what the server asks", async (t) => {
    const { folder, workspaces, write, commit, told } = project(t);
    write("src/Demo.jl", "# ask: Really?\n# ask: Sure?\n");
    commit();
    const first = await view(t, workspaces, folder);
    const second = await view(t, workspaces, folder);
    await until(() => second.status().prompts.length === 2);
    const [really, sure] = second.status().prompts;
    assert.deepEqual(really, { id: really.id, message: "Really?", actions: ["Yes", "No"] });
    await workspaces.answer(folder, really.id, "Yes");
    await workspaces.answer(folder, sure.id, null);
    await until(() => first.status().prompts.length === 0 && second.status().prompts.length === 0);
    const answers = () =>
      told().filter(({ id, method }) => !method && String(id).startsWith("ask"));
    await until(() => answers().length === 2);
    assert.deepEqual(
      answers().map(({ result }) => result),
      [{ title: "Yes" }, null],
    );

    // A viewer can still show the prompts from before a restart.
    await workspaces.restart(folder);
    await until(() => first.status().prompts.length === 2);
    const [again] = first.status().prompts;
    assert.notEqual(again.id, really.id);
    await workspaces.answer(folder, really.id, "Yes");
    await workspaces.answer(folder, again.id, "No");
    await until(() => answers().length === 3);
    assert.deepEqual(answers()[2].result, { title: "No" });
  });

  test("starts anew only when asked to, after a crash too", async (t) => {
    const { folder, workspaces, write, commit, count } = project(t, { idleMs: 100 });
    commit();
    write("src/Demo.jl", "# problem: early\n");
    const first = await view(t, workspaces, folder);
    const editor = await edit(t, workspaces, folder, "src/Demo.jl");
    await until(() => first.status().phase === "ready" && editor.messages() === "early");
    write(
      "src/Demo.jl",
      `# problem: early\n# crash: ${"much ado ".repeat(200)}ERROR: out of luck${" and so on".repeat(200)}\n`,
    );
    await until(() => first.status().phase === "failed");
    assert.match(
      first.status().detail!,
      /^JETLS ended \(exit code 3\)\.\n\nERROR: out of luck( and so on)+/,
    );
    assert.ok(first.status().detail!.length < 1100);
    // The list keeps what was found, but in the editor it would stay for good.
    assert.deepEqual(first.messages(), ["src/Demo.jl: early"]);
    await until(() => editor.messages() === "");
    const late = await edit(t, workspaces, folder, "src/Demo.jl");
    assert.equal(late.messages(), "");
    late.leave();
    editor.leave();
    const readLog = () => readFileSync(first.status().log!, "utf8");
    await until(() => readLog().endsWith("\nJETLS ended (exit code 3).\n"));
    const log = readLog();
    assert.match(log, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d .*fake-jetls\.mjs\n(much ado )+ERROR/);

    write("src/Demo.jl", "# problem: fixed\n");
    first.leave();
    await new Promise((resolve) => setTimeout(resolve, 300));
    const { status, statuses, messages } = await view(t, workspaces, folder);
    assert.equal(status().phase, "failed");
    assert.equal(count("initialize"), 1);
    await workspaces.restart(folder);
    assert.equal(status().phase, "starting");
    await until(() => status().phase === "ready" && messages().length === 1);

    // The server is replaced while it runs, and what it says at the end does not count.
    const before = statuses.length;
    await workspaces.restart(folder);
    assert.deepEqual(messages(), []);
    await until(() => status().phase === "ready" && messages().length === 1);
    assert.equal(count("initialize"), 3);
    // The log goes on after the crash.
    await until(() => readLog().split("fake-jetls.mjs\n").length === 4);
    assert.ok(readLog().startsWith(log));
    assert.ok(statuses.slice(before).every(({ phase }) => phase !== "failed"));
  });

  test("shares one server, which outlives the viewers for some time", async (t) => {
    const { folder, workspaces, commit, count } = project(t, { idleMs: 500 });
    commit();
    const first = await view(t, workspaces, folder);
    const second = await view(t, workspaces, folder);
    await until(() => first.status().phase === "ready" && second.status().phase === "ready");
    first.leave();
    second.leave();
    const again = await view(t, workspaces, folder);
    assert.equal(again.status().phase, "ready");
    await new Promise((resolve) => setTimeout(resolve, 700));
    assert.equal(count("exit"), 0);
    again.leave();
    await until(() => count("exit") === 1);
    assert.equal(count("initialize"), 1);
    const later = await view(t, workspaces, folder);
    await until(() => later.status().phase === "ready");
    assert.equal(count("initialize"), 2);

    // Without a viewer, nothing starts before the next one comes.
    later.leave();
    await workspaces.restart(folder);
    await until(() => count("exit") === 2);
    const last = await view(t, workspaces, folder);
    await until(() => last.status().phase === "ready");
    assert.equal(count("initialize"), 3);
    // The log is about all of them.
    const starts = () => readFileSync(last.status().log!, "utf8").split("fake-jetls.mjs\n").length;
    await until(() => starts() === 4);
  });

  test("stops at once for a folder that is not needed any more", async (t) => {
    const { folder, workspaces, commit, count } = project(t, { idleMs: 200 });
    commit();
    const first = await view(t, workspaces, folder);
    await until(() => first.status().phase === "ready");
    await workspaces.closeFolder(folder);
    await until(() => count("exit") === 1);

    // The first viewer leaves late, which is not about the server of the second one.
    const second = await view(t, workspaces, folder);
    first.leave();
    await until(() => second.status().phase === "ready");
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(count("exit"), 1);

    // As with an archived worktree.
    rmSync(folder, { recursive: true });
    await workspaces.closeFolder(folder);
    await until(() => count("exit") === 2);
    assert.equal(count("initialize"), 2);
  });

  test("waits for a replaced server too when it closes", async (t) => {
    const { folder, workspaces, commit } = project(t);
    commit();
    const { status } = await view(t, workspaces, folder);
    await until(() => status().phase === "ready");
    const log = status().log!;
    await workspaces.restart(folder);
    await workspaces.close();
    // Longer than it takes to write what the server has printed at the end.
    await new Promise((resolve) => setTimeout(resolve, 700));
    assert.ok(!existsSync(log));
  });

  test("copes with a server that takes its time", async (t) => {
    const { folder, workspaces, write, commit, told, count } = project(t, { startMs: 400 });
    commit();
    const { status, messages } = await view(t, workspaces, folder);
    await until(() => count("initialize") === 1);
    await workspaces.restart(folder);
    await until(() => count("initialize") === 2);
    write("src/Demo.jl", "# problem: early\n");
    await until(() => status().phase === "ready" && messages().length === 1);
    await until(() => count("workspace/didChangeWatchedFiles") === 1);
    assert.deepEqual(
      told().map(({ method }) => method),
      [
        ...["initialize", "initialize", "initialized", "textDocument/didOpen"],
        "workspace/didChangeWatchedFiles",
      ],
    );
  });

  test("survives a server that prints where only the protocol belongs", async (t) => {
    const { folder, workspaces, write, commit } = project(t);
    write("src/Demo.jl", "# print: hello\n");
    commit();
    const { status } = await view(t, workspaces, folder);
    await until(() => status().phase === "failed");
    assert.match(status().detail!, /^JETLS sent something that cannot be read: SyntaxError/);
  });

  test("waits for a package", async (t) => {
    const { folder, workspaces, write, commit, opened, count } = project(t);
    rmSync(join(folder, "Project.toml"));
    commit();
    const { status } = await view(t, workspaces, folder);
    await until(() => status().phase === "idle");
    write("New/src/New.jl", "");
    // Longer than it takes to notice the file.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    assert.equal(count("initialize"), 0);
    write("New/Project.toml", 'name = "New"\n');
    await until(() => status().phase === "ready");
    assert.deepEqual(opened(), ["New/src/New.jl"]);
  });

  test("analyzes a file in no package once an editor shows it", async (t) => {
    const { folder, workspaces, write, commit, opened } = project(t);
    rmSync(join(folder, "Project.toml"));
    write("run.jl", "# problem: in a script\n");
    commit();
    const { status } = await view(t, workspaces, folder);
    await until(() => status().phase === "idle");
    const { messages } = await edit(t, workspaces, folder, "run.jl");
    await until(() => messages() === "in a script");
    assert.deepEqual(opened(), ["run.jl"]);
  });

  test("tells why there is no server", async (t) => {
    const { folder, workspaces, write, commit } = project(t);
    const { status } = await view(t, workspaces, folder);
    await until(() => status().phase === "failed");
    assert.match(status().detail!, /no Git repository/);

    commit();
    const failure = async (settings: string) => {
      write(".zed/settings.json", settings);
      await workspaces.restart(folder);
      await until(() => status().phase === "failed");
      return status().detail;
    };
    assert.match((await failure("{"))!, /^\.zed\/settings\.json cannot be read: /);
    assert.equal(
      // With a comment, a comma at the end and "//" in a string, as in Zed.
      await failure('{\n// How to start\n"lsp": {"jetls": {"binary": {"path": "no//such",},},},}'),
      "`no//such` is not on the PATH of the Paseo daemon.",
    );
  });
});
