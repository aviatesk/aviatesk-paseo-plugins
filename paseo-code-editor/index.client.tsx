import type { PluginClientContribution } from "@getpaseo/plugin/client";
import { blockLanguages } from "./client/block-languages.gen";
import { CodeBlock } from "./client/code-block";
import { CodePanel } from "./client/code-panel";
import { extensions } from "./client/page.gen";

/** Parsing Julia, the slowest grammar, blocks the app for about 10 ms per 1,000 characters. */
const MAX_COLORED_LENGTH = 10_000;

const contribute: PluginClientContribution = (client) => {
  const removePanel = client.addFilePanel({
    id: "code",
    title: "Code editor",
    icon: "FileCode",
    files: { extensions },
    Component: CodePanel,
  });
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
    removePanel();
    for (const remove of removeBlocks) remove?.();
  };
};

export default contribute;
