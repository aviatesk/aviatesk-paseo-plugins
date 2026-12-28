import type { PluginServerContribution } from "@getpaseo/plugin/server";
import { readCommits } from "./server/commits";
import { commitList } from "./shared/commits";

const contribute: PluginServerContribution = (server) => {
  server.handle(commitList, ({ cwd }) => readCommits(cwd));
  return () => {};
};

export default contribute;
