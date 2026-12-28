import type { Diagnostic, DiagnosticsEvent, Excerpt } from "../../shared/diagnostics.ts";

/** How many lines are shown on each side of the one where the diagnostic starts. */
const CONTEXT = 1;
/** More than fits beside each other, except on a very wide window. */
const MAX_LENGTH = 200;

export interface Position {
  line: number;
  character: number;
}

/**
 * The code around the start of the range, moved to the left as far as it is indented. `lines` ends
 * with an empty one if the file ends with a newline.
 */
export function excerptAt(
  lines: readonly string[],
  { start, end }: { start: Position; end: Position },
): Excerpt | undefined {
  const first = Math.max(0, start.line - CONTEXT);
  const texts = lines.slice(first, start.line + CONTEXT + 1);
  // Not a line of its own, except for something that is missing at the end of the file.
  const isPastEnd = first + texts.length === lines.length && texts.at(-1) === "";
  if (isPastEnd && start.line < lines.length - 1) texts.pop();
  if (texts.length === 0) return undefined;
  const indents = texts.filter((text) => text.trim()).map(indentOf);
  const indent = indents.length > 0 ? Math.min(...indents) : 0;

  const excerpt = texts.map((text, i) => {
    const line = first + i;
    // Without the first half of a character that is cut in two.
    const shown = text.slice(indent, indent + MAX_LENGTH).replace(/[\ud800-\udbff]$/, "");
    let marked: [number, number] | null = null;
    if (line >= start.line && line <= end.line) {
      const from = line === start.line ? start.character : indentOf(text);
      let to = line === end.line ? end.character : text.length;
      // An empty range still has a place, such as where something is missing.
      if (start.line === end.line) to = Math.max(to, from + widthAt(text, from));
      const limit = (column: number) => Math.min(Math.max(column - indent, 0), shown.length);
      if (limit(from) < limit(to)) marked = [limit(from), limit(to)];
    }
    return { text: shown, marked };
  });
  return { firstLine: first + 1, lines: excerpt };
}

/** The event for those who do not show the code. */
export function withoutExcerpts(event: DiagnosticsEvent): DiagnosticsEvent {
  const files = event.files.map(({ path, diagnostics }) => ({
    path,
    diagnostics: diagnostics.map(withoutExcerpt),
  }));
  return { ...event, files };
}

export function withoutExcerpt({ excerpt: _, ...diagnostic }: Diagnostic): Diagnostic {
  return diagnostic;
}

/** Some characters, such as `𝐲`, take two units. */
function widthAt(text: string, index: number): number {
  return (text.codePointAt(index) ?? 0) > 0xffff ? 2 : 1;
}

function indentOf(text: string): number {
  return text.length - text.trimStart().length;
}
