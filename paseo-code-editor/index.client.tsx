import type { PluginClientContribution } from "@getpaseo/plugin/client";
import { JuliaBlock } from "./client/code-block";
import { CodePanel } from "./client/code-panel";
import { extensions } from "./client/page.gen";

/** Parsing blocks the app for about 10 ms per 1,000 characters. */
const MAX_COLORED_LENGTH = 10_000;

const contribute: PluginClientContribution = (client) => {
  const removePanel = client.addFilePanel({
    id: "code",
    title: "Code editor",
    icon: "FileCode",
    files: { extensions },
    Component: CodePanel,
  });
  // Paseo 0.22.4 and older cannot replace code blocks.
  const removeBlocks = client.addCodeBlockRenderer?.({
    id: "julia",
    languages: ["julia", "jl"],
    render({ code, phase, layout, theme }) {
      // The desktop and web apps color Julia themselves. A block that is still being written would
      // be parsed again for every word.
      if (layout.platform === "web" || phase === "streaming") return null;
      if (code.length > MAX_COLORED_LENGTH) return null;
      return <JuliaBlock code={code} theme={theme} />;
    },
  });
  return () => {
    removePanel();
    removeBlocks?.();
  };
};

export default contribute;
