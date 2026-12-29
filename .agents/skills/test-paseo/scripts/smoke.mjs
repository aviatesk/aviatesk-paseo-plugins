// Checks that the app comes up with the plugins, and serves as a sample of a script for with-paseo.mjs:
//
//   node with-paseo.mjs "node smoke.mjs phone" "node smoke.mjs mac"
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { launch, openExplorer, openWorkspace, shot, visible } from "./browser.mjs";

const { TEST_PASEO_HOST: host, TEST_PASEO_OUT: out, TEST_PASEO_PROJECT: project } = process.env;
const [device = "phone"] = process.argv.slice(2);

function check(name, ok) {
  console.log(ok ? "ok  " : "FAIL", name);
  if (!ok) process.exitCode = 1;
}

const paseo = (...args) => execFileSync("paseo", [...args, "--host", host], { encoding: "utf8" });

// A workspace of its own: scripts that run at the same time would open each other's chats.
const workspace = /wks_\w+/.exec(paseo("workspace", "create", "--isolation", "local", "--path", project))[0];
const prompt = `say: Hello from the ${device}`;
paseo("run", "--provider", "echo", "--title", device, "--workspace", workspace, prompt);
check("the agent got the prompt", readFileSync(join(out, "told.jsonl"), "utf8").includes(prompt));

const { browser, page } = await launch(device);
try {
  await openWorkspace(page, workspace);
  await visible(page, `Hello from the ${device}`).waitFor();
  check("the chat shows the answer", true);
  await shot(page, `smoke-${device}-chat`);
  await openExplorer(page);
  await visible(page, "README.md").last().waitFor();
  check("the Explorer lists the files", true);
  await shot(page, `smoke-${device}-files`);
} catch (error) {
  check(String(error).slice(0, 500), false);
  await shot(page, `smoke-${device}-error`);
} finally {
  await browser.close();
}
