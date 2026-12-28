import type { PluginClientContribution } from "@getpaseo/plugin/client";
import { CommitsPanel } from "./client/commits-panel";

const contribute: PluginClientContribution = (client) =>
  client.addWorkspacePanel({
    id: "commits",
    title: "Commits",
    icon: "GitCommitHorizontal",
    locations: ["explorer"],
    Component: CommitsPanel,
  });

export default contribute;
