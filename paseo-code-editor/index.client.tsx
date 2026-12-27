import type { PluginClientContext } from "@getpaseo/plugin/client";
import { CodePanel } from "./client/code-panel";
import { extensions } from "./client/page.gen";

export default function contribute(client: PluginClientContext) {
  return client.addFilePanel({
    id: "code",
    title: "Code editor",
    icon: "FileCode",
    files: { extensions },
    Component: CodePanel,
  });
}
