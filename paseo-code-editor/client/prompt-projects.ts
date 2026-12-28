import type { PluginAttachmentItem } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { MAX_ITEMS, type ProjectMatches } from "../shared/attachments.ts";

type Screen = Pick<PluginClientContext, "composers" | "workspaceLayout">;

/** What the picker offers in the prompt that is in use. */
export function itemsForPrompt(
  screen: Screen,
  projects: readonly ProjectMatches[],
  isNewWorkspace: boolean,
): PluginAttachmentItem[] {
  const near = projectsOfPrompt(screen, projects, isNewWorkspace);
  if (near.length === 0) {
    throw new Error("Open the Diagnostics tab of the project first, which starts the analysis.");
  }
  if (near.every(({ hasDiagnostics }) => !hasDiagnostics)) {
    throw new Error("There are no diagnostics so far.");
  }
  // Leaves room for each of them.
  const maxItems = Math.ceil(MAX_ITEMS / near.length);
  return near.flatMap(({ items }) => items.slice(0, maxItems));
}

/**
 * Paseo tells which agent's prompt is in use, and with it the project. About a chat that has not
 * started it tells nothing. As that is the tab in front, it can only be in a workspace with such a
 * tab in front, of which there can be several, since the others keep their tabs while hidden.
 */
function projectsOfPrompt(
  screen: Screen,
  projects: readonly ProjectMatches[],
  isNewWorkspace: boolean,
): readonly ProjectMatches[] {
  const [inUse] = screen.composers({ focused: true });
  // The prompt for a new workspace can be about any project.
  if (!inUse && isNewWorkspace) return projects;
  return projects.filter(({ workspaceIds }) =>
    workspaceIds.some((workspaceId) => {
      const { tabs, focusedTabId } = screen.workspaceLayout(workspaceId).get();
      return tabs.some(({ id, panelId, params }) =>
        inUse
          ? panelId === "paseo/agent" &&
            screen.composers({ agentId: String(params.agentId) })[0] === inUse
          : panelId === "paseo/draft" && id === focusedTabId,
      );
    }),
  );
}
