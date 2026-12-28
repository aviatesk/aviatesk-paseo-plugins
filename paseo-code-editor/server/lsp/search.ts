import type { PluginAttachmentItem } from "@getpaseo/plugin";
import {
  allWithCode,
  attachmentOf,
  type Found,
  MAX_ITEMS,
  onlyThis,
} from "../../shared/attachments.ts";
import { type Diagnostic, SEVERITIES } from "../../shared/diagnostics.ts";

export interface AnalyzedFolder {
  root: string;
  diagnostics: ReadonlyMap<string, readonly Diagnostic[]>;
}

/** All diagnostics of each code, and then each by itself, that have every word of the query. */
export function searchFolder(
  { root, diagnostics }: AnalyzedFolder,
  query: string,
): PluginAttachmentItem[] {
  const words = query.toLowerCase().split(/\s+/);
  const groups: PluginAttachmentItem[] = [];
  const single: PluginAttachmentItem[] = [];
  const matches = (text: string) => words.every((word) => text.toLowerCase().includes(word));
  const all = [...diagnostics].flatMap(([path, list]) =>
    list.map((diagnostic): Found => ({ path, diagnostic })),
  );
  all.sort((a, b) => rankOf(a) - rankOf(b));
  for (const code of new Set(all.map(({ diagnostic }) => diagnostic.code))) {
    if (code && matches(`${code} ${root}`)) {
      groups.push(attachmentOf(root, allWithCode(code, all)));
    }
  }
  for (const found of all) {
    const { path, diagnostic } = found;
    if (matches(`${diagnostic.code} ${root}/${path} ${diagnostic.message}`)) {
      const item = attachmentOf(root, onlyThis(found));
      single.push({ ...item, subtitle: `${item.subtitle}/${path}` });
    }
  }
  return [...groups, ...single].slice(0, MAX_ITEMS);
}

function rankOf({ diagnostic }: Found): number {
  return SEVERITIES.indexOf(diagnostic.severity);
}
