import { ChangeSet, type Line, Text } from "@codemirror/state";
import type { Diagnostic, DiagnosticsOfFile } from "../shared/diagnostics";
import { difference } from "./difference.ts";

/** Where a diagnostic applies, which is never empty. */
export interface Place {
  diagnostic: Diagnostic;
  from: number;
  to: number;
}

/** The diagnostics as they came, and the text that they are about. */
export interface Findings {
  text: string;
  places: readonly Place[];
}

export function findingsOf({ diagnostics, text }: DiagnosticsOfFile): Findings {
  const doc = Text.of(text.split(/\r\n?|\n/));
  const normalized = doc.toString();
  const places = diagnostics.flatMap((diagnostic) => {
    const { line, lineEnd, column, columnEnd } = diagnostic;
    if (lineEnd > doc.lines) return [];
    const from = positionIn(doc.line(line), column);
    const to = positionIn(doc.line(lineEnd), columnEnd);
    const range = from < to ? { from, to } : characterAt(normalized, from);
    return range ? [{ diagnostic, ...range }] : [];
  });
  return { text: normalized, places };
}

/** Finds the places again in the text that `doc` has now. What was deleted has none. */
export function placesIn(doc: Text, { text, places }: Findings): readonly Place[] {
  if (places.length === 0) return places;
  const changes = ChangeSet.of(difference(text, doc.toString()), text.length);
  return places
    .map(({ diagnostic, from, to }) => ({
      diagnostic,
      // What is typed right before or after a place does not belong to it.
      from: changes.mapPos(from, 1),
      to: changes.mapPos(to, -1),
    }))
    .filter(({ from, to }) => from < to);
}

function positionIn({ from, to }: Line, column?: number): number {
  return column === undefined ? to : Math.min(from + column - 1, to);
}

/** The character at the position, or the last one before it when a line or the text ends there. */
function characterAt(text: string, position: number): { from: number; to: number } | null {
  const [next] = /^./su.exec(text.slice(position, position + 2)) ?? [];
  if (next && next !== "\n") return { from: position, to: position + next.length };
  const before = text.slice(0, position).trimEnd();
  const [last] = /.$/su.exec(before.slice(-2)) ?? [];
  return last ? { from: before.length - last.length, to: before.length } : null;
}
