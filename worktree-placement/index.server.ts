import { execFile } from "node:child_process";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import type { PluginServerContext } from "@getpaseo/plugin/server";

const run = promisify(execFile);

// Put new worktrees where Zed puts them: ../worktrees/<repo>/<slug>/<repo>, from the main repository.
export default function contribute(server: PluginServerContext) {
  return server.addHook("worktree.create.before", async ({ request }) => {
    // Resolve the main repo even when the source checkout is itself a linked worktree.
    const { stdout } = await run("git", [
      "-C", request.sourceCheckout,
      "rev-parse", "--path-format=absolute", "--git-common-dir",
    ]);
    const main = dirname(stdout.trim());
    const repo = basename(main);
    return {
      ...request,
      path: join(dirname(main), "worktrees", repo, request.slug, repo),
    };
  });
}
