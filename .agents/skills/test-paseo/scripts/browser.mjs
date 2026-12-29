// Drives Paseo's web app in a headless Chromium. For scripts that with-paseo.mjs runs.
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const {
  TEST_PASEO_URL: url,
  TEST_PASEO_WORKSPACE: workspace,
  TEST_PASEO_OUT: out,
  TEST_PASEO_APP_PLUGINS: appPlugins,
} = process.env;

const devices = {
  phone: { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  mac: { viewport: { width: 1400, height: 860 }, deviceScaleFactor: 1 },
};

/** A page of the size of `device` ("phone" or "mac"), which prints the errors of its console. */
export async function launch(device, { colorScheme = "dark" } = {}) {
  const browser = await chromium.launch({
    // Claude Code's sandbox on macOS refuses the Mach service for Chromium's child processes, and
    // writes to /var/folders.
    args: process.platform === "darwin" ? ["--single-process"] : [],
    env: { ...process.env, MAC_CHROMIUM_TMPDIR: tmpdir() },
  });
  const context = await browser.newContext({ ...devices[device], colorScheme });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("console", (message) => {
    if (message.type() === "error") console.log("console:", message.text().slice(0, 300));
  });
  page.on("pageerror", (error) => console.log("pageerror:", error.message.slice(0, 300)));
  return { browser, page };
}

/** Paseo asks once per browser for each plugin that has code for the app. */
async function allowPlugins(page) {
  const ids = appPlugins.split(" ").filter(Boolean);
  const asked = page.getByText(new RegExp(`\\((${ids.join("|")})\\)$`)).filter({ visible: true });
  for (let left = ids.length; left > 0; left--) {
    const name = await asked.first().textContent();
    await visible(page, "Allow").click();
    await visible(page, name).waitFor({ state: "hidden" });
  }
}

/** Allows the plugins' code in this browser, then opens the workspace. */
export async function openWorkspace(page, id = workspace) {
  await page.goto(url);
  await allowPlugins(page);
  await page.waitForURL(/serverId=/);
  const server = new URL(page.url()).searchParams.get("serverId");
  await page.goto(`${url}/h/${server}/workspace/${id}`);
  await page.getByTestId("workspace-explorer-toggle").first().waitFor();
}

/** Shows the Explorer (a sheet on the phone) at the tab named `tab`, adding it with `+` when it has none. */
export async function openExplorer(page, tab = "Files") {
  const files = visible(page, "Files");
  if (!(await files.count())) await page.getByTestId("workspace-explorer-toggle").first().click();
  await files.last().waitFor();
  if (await visible(page, tab).count()) {
    await visible(page, tab).last().click();
    return;
  }
  // The last of these buttons is the Explorer's, the one before it the main pane's.
  await page.getByTestId("workspace-new-tab-button").filter({ visible: true }).last().click();
  await page.getByRole("menuitem").filter({ hasText: tab }).last().click();
}

/** What shows the text `text`, leaving out the hidden copies that Paseo keeps mounted. */
export const visible = (page, text, { exact = true } = {}) =>
  page.getByText(text, { exact }).filter({ visible: true });

/** Saves a screenshot, and returns its path. */
export async function shot(page, name) {
  const path = join(out, `${name}.png`);
  await page.screenshot({ path });
  return path;
}
