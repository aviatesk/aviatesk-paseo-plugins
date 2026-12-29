import type { PluginWorkspaceLayout } from "@getpaseo/plugin/client";
import { extensions } from "./page.gen";

export interface Lines {
  lineStart: number;
  lineEnd: number;
}

/** By the absolute path of the file. */
const waiting = new Map<string, Lines>();

/**
 * Opens the file at the lines, in the editor if it is for such files. Paseo opens a file with a line
 * in its own viewer, so this opens the file without one, and leaves the lines for the editor, which
 * takes them when it shows the file.
 */
export function openAtLines(
  layout: PluginWorkspaceLayout,
  cwd: string,
  path: string,
  lines: Lines,
) {
  const extension = /\.([^./]+)$/.exec(path)?.[1].toLowerCase() ?? "";
  const isForEditor = extensions.includes(extension);
  if (isForEditor) waiting.set(path.startsWith("/") ? path : `${cwd}/${path}`, lines);
  layout.open({ panelId: "paseo/file", params: { path, ...(isForEditor ? {} : lines) } });
}

export function takeLines(path: string): Lines | undefined {
  const lines = waiting.get(path);
  waiting.delete(path);
  return lines;
}
