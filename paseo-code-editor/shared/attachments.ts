import { defineRpc, type PluginAttachmentItem, PluginAttachmentItemSchema } from "@getpaseo/plugin";
import { z } from "zod";
import type { Diagnostic } from "./diagnostics.ts";

/** Paseo wants a page for each attachment, which a tap opens. */
const DIAGNOSTICS_PAGE = "https://aviatesk.github.io/JETLS.jl/release/diagnostic/";

/** More than anyone reads, before they type another word. */
export const MAX_ITEMS = 100;

const ProjectMatchesSchema = z.object({
  workspaceIds: z.array(z.string()),
  /** Whether there are any to search in. */
  hasDiagnostics: z.boolean(),
  items: z.array(PluginAttachmentItemSchema),
});

/** What the picker of a prompt can offer about one project. */
export type ProjectMatches = z.infer<typeof ProjectMatchesSchema>;

/**
 * Searches in every analyzed project, since Paseo does not tell the daemon which one the prompt is
 * about. The client takes its own from the answer.
 */
export const searchDiagnostics = defineRpc({
  name: "diagnostics.search",
  input: z.object({ query: z.string() }),
  output: z.object({ projects: z.array(ProjectMatchesSchema) }),
});

export interface Found {
  /** Relative to the folder. */
  path: string;
  diagnostic: Diagnostic;
}

/** Diagnostics that go to an agent as one attachment. */
export interface Selection {
  id: string;
  identifier: string;
  title: string;
  found: readonly Found[];
}

export function onlyThis(found: Found): Selection {
  const { path, diagnostic } = found;
  const { line, column, code, message } = diagnostic;
  return {
    id: [path, line, column, code, message].join(":"),
    identifier: `${nameOf(path)}:${line}`,
    title: message.split("\n", 1)[0],
    found: [found],
  };
}

export function allWithCode(code: string, all: readonly Found[]): Selection {
  const found = all.filter(({ diagnostic }) => diagnostic.code === code);
  return { id: `code:${code}`, identifier: code, title: numberOf(found), found };
}

export function allInFile(path: string, all: readonly Found[]): Selection {
  const found = all.filter((each) => each.path === path);
  return { id: `file:${path}`, identifier: nameOf(path), title: numberOf(found), found };
}

export function allOf(all: readonly Found[]): Selection {
  return { id: "all", identifier: "Diagnostics", title: numberOf(all), found: all };
}

/** The attachment holds the diagnostics as they are now. */
export function attachmentOf(cwd: string, selection: Selection): PluginAttachmentItem {
  const { id, identifier, title, found } = selection;
  const [{ diagnostic }] = found;
  const isOneCode = found.every((each) => each.diagnostic.code === diagnostic.code);
  return {
    id: `${cwd}:${id}`,
    identifier,
    title,
    // Worktrees of two projects can have the same name.
    subtitle: cwd.split("/").slice(-2).join("/"),
    url: (isOneCode && diagnostic.url) || DIAGNOSTICS_PAGE,
    text: textOf(cwd, found),
    resourceType: "diagnostics",
  };
}

function textOf(cwd: string, found: readonly Found[]): string {
  const entries = found.map(({ path, diagnostic }) => {
    const { severity, line, column, code, message } = diagnostic;
    const place = `${path}:${line}:${column}: ${severity}${code ? ` [${code}]` : ""}`;
    return `${place}\n${message.replace(/\n\s*\n/g, "\n").trim()}`;
  });
  return [`Diagnostics of the language server in ${cwd}`, ...entries].join("\n\n");
}

function numberOf(found: readonly Found[]): string {
  return found.length === 1 ? "1 diagnostic" : `${found.length} diagnostics`;
}

function nameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}
