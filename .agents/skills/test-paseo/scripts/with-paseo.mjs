// Runs commands while a throwaway Paseo daemon is up, then stops it and deletes its home.
//
//   node with-paseo.mjs [--plugin DIR]... [--project DIR] [--keep] COMMAND...
//
// --plugin   a plugin's folder to load; without it, every plugin of this repository
// --project  a git repository to open in place of the small one made for the run
// --keep     leave the home and the project on disk
//
// Each COMMAND is a shell command. They run at the same time, with these variables:
//
//   TEST_PASEO_HOST       host:port, for `paseo … --host "$TEST_PASEO_HOST"`
//   TEST_PASEO_URL        the web app
//   TEST_PASEO_PROJECT    the project's folder
//   TEST_PASEO_WORKSPACE  the id of the workspace opened on it
//   TEST_PASEO_OUT        a folder for screenshots and the like, kept after the run
//   TEST_PASEO_APP_PLUGINS  the ids of the plugins that the app asks to allow (for browser.mjs)
//
// Exits with 1 when the daemon, a plugin or a command fails.
import { execFile, execFileSync, spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

const READY_MS = 45_000;
const STOP_MS = 5_000;

const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, "../../../..");
const { values: options, positionals: commands } = parseArgs({
  allowPositionals: true,
  options: {
    plugin: { type: "string", multiple: true },
    project: { type: "string" },
    keep: { type: "boolean", default: false },
  },
});
if (commands.length === 0) {
  console.error("usage: node with-paseo.mjs [--plugin DIR]... [--project DIR] [--keep] COMMAND...");
  process.exit(2);
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function pluginFolders() {
  const folders =
    options.plugin?.map((folder) => realpathSync(folder)) ??
    readdirSync(repository).map((name) => join(repository, name));
  return folders.filter((folder) => existsSync(join(folder, "paseo-plugin.json")));
}

function freePort() {
  return new Promise((done, fail) => {
    const server = createServer().on("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

/** A repository with one commit and a change on top of it. */
function makeProject(folder) {
  mkdirSync(join(folder, "src"), { recursive: true });
  writeFileSync(join(folder, "README.md"), "# Demo\n\nA project to try plugins on.\n");
  writeFileSync(join(folder, "Project.toml"), 'name = "Demo"\nversion = "0.1.0"\n');
  writeFileSync(join(folder, "src/Demo.jl"), "module Demo\n\ngreet(name) = println(\"Hello, $name\")\n\nend\n");
  const git = (...args) =>
    execFileSync("git", ["-C", folder, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args]);
  git("init", "--quiet", "--initial-branch=main");
  git("add", ".");
  git("commit", "--quiet", "--message", "Add the demo");
  writeFileSync(join(folder, "README.md"), "# Demo\n\nA project to try plugins on, with a change.\n");
}

const plugins = pluginFolders();
if (plugins.length === 0) {
  console.error("no folder with a paseo-plugin.json");
  process.exit(2);
}

const root = realpathSync(mkdtempSync(join(tmpdir(), "test-paseo-")));
const home = join(root, "home");
const out = join(root, "out");
const project = options.project ? realpathSync(options.project) : join(root, "demo");
mkdirSync(home);
mkdirSync(out);
if (!options.project) makeProject(project);

const host = `127.0.0.1:${await freePort()}`;
const pluginId = (folder) => JSON.parse(readFileSync(join(folder, "paseo-plugin.json"), "utf8")).id ?? basename(folder);
writeFileSync(
  join(home, "config.json"),
  JSON.stringify({
    version: 1,
    daemon: { listen: host, relay: { enabled: false } },
    // Voice would download its models.
    features: { webUi: { enabled: true }, dictation: { enabled: false }, voiceMode: { enabled: false } },
    pluginsEnabled: true,
    plugins: Object.fromEntries(
      plugins.map((folder) => [pluginId(folder), { source: "directory", path: folder, enabled: true }]),
    ),
    agents: {
      providers: {
        echo: {
          extends: "acp",
          label: "Echo",
          command: [process.execPath, join(here, "echo-agent.mjs"), join(out, "told.jsonl")],
          options: { supportsMcpServers: false },
          models: [{ id: "one", label: "One", isDefault: true }],
        },
      },
    },
  }),
);

// An agent that Paseo runs has variables of the user's own daemon.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("PASEO_")));
env.PASEO_HOME = home;

const daemon = spawn("paseo", ["daemon", "run", "--home", home], {
  env: { ...env, NODE_OPTIONS: `--require ${JSON.stringify(join(here, "uptime-shim.cjs"))}` },
  stdio: ["ignore", "pipe", "pipe"],
});
const log = createWriteStream(join(out, "daemon.log"));
daemon.stdout.pipe(log, { end: false });
daemon.stderr.pipe(log, { end: false });
let running = true;
const daemonEnded = new Promise((done) => {
  daemon.on("error", (error) => {
    console.error(`cannot start paseo: ${error.message}`);
    running = false;
    done();
  });
  daemon.on("exit", () => {
    running = false;
    done();
  });
});

const run = promisify(execFile);
const paseo = async (...args) => (await run("paseo", [...args, "--host", host], { env })).stdout;

async function waitForPlugins() {
  const end = Date.now() + READY_MS;
  let last = "the daemon did not answer";
  while (running && Date.now() < end) {
    try {
      last = await paseo("plugin", "ls");
      const lines = last.split("\n");
      const states = plugins.map((folder) => lines.find((line) => line.startsWith(`${pluginId(folder)} `)) ?? "");
      if (states.every((line) => / running /.test(line))) return;
      if (states.some((line) => / (error|failed) /.test(line))) break;
    } catch {
      // Not listening yet.
    }
    await sleep(300);
  }
  throw new Error(`the plugins do not run:\n${last}`);
}

const children = new Set();

function runCommand(command, variables) {
  return new Promise((done) => {
    let output = "";
    const child = spawn(command, { shell: true, env: { ...env, ...variables }, stdio: ["ignore", "pipe", "pipe"] });
    children.add(child);
    child.stdout.on("data", (data) => (output += data));
    child.stderr.on("data", (data) => (output += data));
    child.on("close", (code) => {
      children.delete(child);
      console.log(`== ${command}\n${output.trimEnd()}${code === 0 ? "" : `\nexit ${code}`}`);
      done(code === 0);
    });
  });
}

let cleaning;
/** Waited for both by the end of the run and by a signal that comes before it. */
const cleanUp = () => (cleaning ??= stopAndDelete());

async function stopAndDelete() {
  for (const child of children) child.kill("SIGTERM");
  if (running) daemon.kill("SIGTERM");
  await Promise.race([daemonEnded, sleep(STOP_MS)]);
  if (running) daemon.kill("SIGKILL");
  if (options.keep) return;
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
  if (!options.project) rmSync(project, { recursive: true, force: true, maxRetries: 5 });
}
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => void cleanUp().then(() => process.exit(130)));
}

let ok = false;
try {
  await waitForPlugins();
  const created = await paseo("workspace", "create", "--isolation", "local", "--path", project);
  const variables = {
    TEST_PASEO_HOST: host,
    TEST_PASEO_URL: `http://${host}`,
    TEST_PASEO_PROJECT: project,
    TEST_PASEO_WORKSPACE: /wks_\w+/.exec(created)[0],
    TEST_PASEO_OUT: out,
    TEST_PASEO_APP_PLUGINS: plugins
      .filter((folder) => readdirSync(folder).some((name) => name.startsWith("index.client.")))
      .map(pluginId)
      .join(" "),
  };
  ok = (await Promise.all(commands.map((command) => runCommand(command, variables)))).every(Boolean);
} catch (error) {
  console.error(String(error.stderr || error.message).trim());
}
await cleanUp();
console.log(`${ok ? "ok" : "FAILED"}, output in ${out}${options.keep ? `, home in ${home}` : ""}`);
process.exit(ok ? 0 : 1);
