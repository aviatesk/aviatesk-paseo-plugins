import type { PluginClientContribution } from "@getpaseo/plugin/client";
import { HistoryPanel } from "./client/history-panel";

const contribute: PluginClientContribution = (client) => {
  const removers = [
    client.addWorkspacePanel({
      id: "history",
      title: "History",
      icon: "GitGraph",
      locations: ["explorer"],
      Component: HistoryPanel,
    }),
    client.addAction({
      id: "history",
      title: "Show history",
      icon: "GitGraph",
      context: "workspace",
      run: ({ workspaceLayout }) => void workspaceLayout.open({ panelId: "history" }),
    }),
    client.addKeybinding({ action: "history", combo: "Ctrl+Alt+G" }),
    client.addCommandCenterItem({ id: "history", action: "history", keywords: ["git", "graph"] }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
};

export default contribute;
