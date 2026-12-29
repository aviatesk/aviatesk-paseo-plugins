import type { PluginClientContribution } from "@getpaseo/plugin/client";
import { blockLanguages } from "./client/block-languages.gen";
import { CodeBlock } from "./client/code-block";
import { CodePanel } from "./client/code-panel";
import { DiagnosticsPanel } from "./client/diagnostics-panel";
import { NewChatItem } from "./client/new-chats";
import { extensions } from "./client/page.gen";
import { diagnosticsSource, NewWorkspaceItem } from "./client/picker";
import { restartServer } from "./shared/diagnostics";

/** Parsing Julia, the slowest grammar, blocks the app for about 10 ms per 1,000 characters. */
const MAX_COLORED_LENGTH = 10_000;

const contribute: PluginClientContribution = (client) => {
  const removers = [
    client.addFilePanel({
      id: "code",
      title: "Code editor",
      icon: "FileCode",
      files: { extensions },
      Component: CodePanel,
    }),
    client.addWorkspacePanel({
      id: "diagnostics",
      title: "Diagnostics",
      icon: "ListChecks",
      locations: ["explorer"],
      Component: DiagnosticsPanel,
    }),
    client.addAttachmentSource(diagnosticsSource(client)),
    client.addNewWorkspaceItem({ id: "new-workspace", Component: NewWorkspaceItem }),
    client.addComposerItem({ id: "new-chat", Component: NewChatItem }),
    client.addAction({
      id: "diagnostics",
      title: "Show diagnostics",
      icon: "ListChecks",
      context: "workspace",
      run: ({ workspaceLayout }) => void workspaceLayout.open({ panelId: "diagnostics" }),
    }),
    client.addKeybinding({ action: "diagnostics", combo: "Ctrl+Alt+D" }),
    client.addCommandCenterItem({ id: "diagnostics", action: "diagnostics", keywords: ["lsp"] }),
    client.addCommandCenterItem({
      id: "restart-server",
      title: "Restart language server",
      icon: "RotateCw",
      keywords: ["diagnostics", "lsp", "jetls"],
      context: "workspace",
      async onSelect({ rpc, workspace, workspaceLayout }) {
        await rpc(restartServer, { cwd: workspace.directory });
        // Starts the server if none was running.
        workspaceLayout.open({ panelId: "diagnostics" });
      },
    }),
  ];
  const removeBlocks = blockLanguages.map((language) =>
    // Paseo 0.22.4 and older cannot replace code blocks.
    client.addCodeBlockRenderer?.({
      id: language.names[0],
      languages: language.names,
      render({ code, phase, layout, theme }) {
        // The desktop and web apps color these languages themselves. A block that is still being
        // written would be parsed again for every word.
        if (layout.platform === "web" || phase === "streaming") return null;
        if (code.length > MAX_COLORED_LENGTH) return null;
        return <CodeBlock language={language} code={code} theme={theme} />;
      },
    }),
  );
  return () => {
    for (const remove of [...removers, ...removeBlocks]) remove?.();
  };
};

export default contribute;
