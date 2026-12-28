import type { PluginClientContribution } from "@getpaseo/plugin/client";
import { HistoryPanel } from "./client/history-panel";

const contribute: PluginClientContribution = (client) =>
  client.addWorkspacePanel({
    id: "history",
    title: "History",
    icon: "GitGraph",
    locations: ["explorer"],
    Component: HistoryPanel,
  });

export default contribute;
