import type { PluginServerContribution } from "@getpaseo/plugin/server";
import * as history from "./server/history";
import { readHistory, readMessage } from "./shared/history";

const contribute: PluginServerContribution = (server) => {
  server.handle(readHistory, history.readHistory);
  server.handle(readMessage, async ({ cwd, sha }) => ({
    message: await history.readMessage(cwd, sha),
  }));
  return () => {};
};

export default contribute;
