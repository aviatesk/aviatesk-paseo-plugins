import { defineAttachmentSource } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { useEffect } from "react";
import { searchDiagnostics } from "../shared/attachments";
import { itemsForPrompt } from "./prompt-projects";

export const SOURCE_ID = "diagnostics";

/** "Diagnostics" in the `+` menu of a prompt. */
export function diagnosticsSource(client: PluginClientContext) {
  return defineAttachmentSource({
    id: SOURCE_ID,
    title: "Diagnostics",
    icon: "ListChecks",
    pickerTitle: "Attach diagnostics",
    searchPlaceholder: "Search by code, file or message",
    search: {
      ...searchDiagnostics,
      // Paseo reads the answer with this on the device of the prompt.
      output: searchDiagnostics.output.transform(({ projects }) => ({
        items: itemsForPrompt(client, projects, newWorkspaceScreens > 0),
      })),
    },
  });
}

let newWorkspaceScreens = 0;

/** Goes into the New workspace screen and shows nothing. */
export function NewWorkspaceItem() {
  useEffect(() => {
    newWorkspaceScreens += 1;
    return () => {
      newWorkspaceScreens -= 1;
    };
  }, []);
  return null;
}
