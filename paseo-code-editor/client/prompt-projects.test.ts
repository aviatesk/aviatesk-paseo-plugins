import assert from "node:assert/strict";
import { test } from "node:test";
import type { PluginComposerSelector } from "@getpaseo/plugin/client";
import { MAX_ITEMS, type ProjectMatches } from "../shared/attachments.ts";
import { itemsForPrompt } from "./prompt-projects.ts";

type Screen = Parameters<typeof itemsForPrompt>[0];

/** The tabs of each workspace, the one in front first. Those of agents have the agent's name. */
function screen(tabs: Record<string, string[]>, agentInUse?: string): Screen {
  const composers = new Map<string, object>();
  const composerOf = (agentId: string) => {
    if (!composers.has(agentId)) composers.set(agentId, { agentId });
    return [composers.get(agentId)];
  };
  return {
    composers: (selector: PluginComposerSelector) => {
      if ("agentId" in selector) return composerOf(selector.agentId);
      return agentInUse ? composerOf(agentInUse) : [];
    },
    workspaceLayout: (workspaceId: string) => ({
      get: () => ({
        focusedTabId: tabs[workspaceId]?.length ? `${workspaceId}:0` : null,
        tabs: (tabs[workspaceId] ?? []).map((name, index) => ({
          id: `${workspaceId}:${index}`,
          panelId: ["draft", "file"].includes(name) ? `paseo/${name}` : "paseo/agent",
          params: { agentId: name },
        })),
      }),
    }),
  } as unknown as Screen;
}

function project(name: string, workspaceIds: string[], count = 1): ProjectMatches {
  const items = Array.from({ length: count }, (_, index) => ({
    id: `${name}:${index}`,
    identifier: name,
    title: "",
    url: "https://example.com",
    text: "",
    resourceType: "diagnostics",
  }));
  return { workspaceIds, hasDiagnostics: count > 0, items };
}

const projects = [project("Demo", ["demo", "demo-2"]), project("Other", ["other"])];

const offered = (on: Screen, isNewWorkspace = false, from = projects) =>
  itemsForPrompt(on, from, isNewWorkspace).map(({ identifier }) => identifier);

test("offers only the project of the agent whose prompt is in use", () => {
  const tabs = { demo: ["ann", "file"], other: ["bob"] };
  assert.deepEqual(offered(screen(tabs, "ann")), ["Demo"]);
  assert.deepEqual(offered(screen(tabs, "bob")), ["Other"]);
  assert.deepEqual(offered(screen({ "demo-2": ["file", "eve"] }, "eve")), ["Demo"]);
  // A screen for a new workspace that is behind changes nothing.
  assert.deepEqual(offered(screen(tabs, "ann"), true), ["Demo"]);
});

test("offers the projects with a new chat in front when that is all there is to go by", () => {
  assert.deepEqual(offered(screen({ demo: ["ann", "draft"], other: ["draft"] })), ["Other"]);
  assert.deepEqual(offered(screen({ demo: ["draft"], other: ["draft"] })), ["Demo", "Other"]);
});

test("offers every project for a new workspace", () => {
  assert.deepEqual(offered(screen({ other: ["draft"] }), true), ["Demo", "Other"]);
  const many = [project("Demo", ["demo"], MAX_ITEMS), project("Other", ["other"], MAX_ITEMS)];
  const names = offered(screen({}), true, many);
  assert.equal(names.length, MAX_ITEMS);
  assert.equal(names.filter((name) => name === "Other").length, MAX_ITEMS / 2);
});

test("says why there is nothing, but not when a search has no match", () => {
  const elsewhere = screen({ demo: ["ann"], third: ["zoe"] }, "zoe");
  assert.throws(() => offered(elsewhere), /Open the Diagnostics tab/);
  const here = screen({ demo: ["ann"] }, "ann");
  assert.throws(() => offered(here, false, [project("Demo", ["demo"], 0)]), /no diagnostics/);
  const unmatched = { ...project("Demo", ["demo"], 0), hasDiagnostics: true };
  assert.deepEqual(offered(here, false, [unmatched]), []);
});
