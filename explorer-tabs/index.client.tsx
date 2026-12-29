import type { PluginClientContribution, PluginWorkspaceLayout } from "@getpaseo/plugin/client";

/** Shows the Explorer's tab `step` places from the current one, going around at the ends. */
function switchTab(layout: PluginWorkspaceLayout, step: 1 | -1) {
  const explorer = layout.get().panes.find((pane) => pane.kind === "explorer");
  if (!explorer) {
    // A hidden Explorer is not among the panes. It comes back at the tab it had.
    layout.explorer.show();
    return;
  }
  const { tabIds, activeTabId } = explorer;
  if (tabIds.length === 0) return;
  const current = Math.max(0, tabIds.findIndex((id) => id === activeTabId));
  layout.focus(tabIds[(current + step + tabIds.length) % tabIds.length]);
}

const contribute: PluginClientContribution = (client) => {
  const removers = [
    client.addAction({
      id: "previous",
      title: "Previous Explorer tab",
      icon: "PanelRight",
      context: "workspace",
      run: ({ workspaceLayout }) => switchTab(workspaceLayout, -1),
    }),
    client.addAction({
      id: "next",
      title: "Next Explorer tab",
      icon: "PanelRight",
      context: "workspace",
      run: ({ workspaceLayout }) => switchTab(workspaceLayout, 1),
    }),
    client.addKeybinding({ action: "previous", combo: "Alt+Shift+Tab" }),
    client.addKeybinding({ action: "next", combo: "Alt+Tab" }),
    client.addCommandCenterItem({ id: "previous", action: "previous" }),
    client.addCommandCenterItem({ id: "next", action: "next" }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
};

export default contribute;
