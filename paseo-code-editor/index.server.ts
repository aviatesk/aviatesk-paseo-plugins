import type { PluginServerContribution } from "@getpaseo/plugin/server";
import { readBaseText } from "./server/base";
import { fileBase } from "./shared/base";

const contribute: PluginServerContribution = (server) => {
  server.handle(fileBase, async ({ path }) => ({ text: await readBaseText(path) }));
  return () => {};
};

export default contribute;
