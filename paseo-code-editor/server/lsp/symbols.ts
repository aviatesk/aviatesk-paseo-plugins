import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Definition, SymbolInfo } from "../../shared/symbols.ts";
import type { Position } from "./excerpt.ts";
import { pathInside } from "./path-inside.ts";

interface Range {
  start: Position;
  end: Position;
}

/** The older form of a text comes with the language of code, or as plain Markdown. */
type MarkedText = string | { language: string; value: string };

export type Hover = { contents: { value: string } | MarkedText | MarkedText[] } | null;

type Location = { uri: string; range: Range } | { targetUri: string; targetSelectionRange: Range };

export type Locations = Location | Location[] | null;

export const NOTHING: SymbolInfo = { docs: "", definitions: [] };

export function docsOf(hover: Hover): string {
  if (!hover) return "";
  const parts = Array.isArray(hover.contents) ? hover.contents : [hover.contents];
  return parts
    .map((part) => {
      if (typeof part === "string") return part;
      return "language" in part ? `\`\`\`${part.language}\n${part.value}\n\`\`\`` : part.value;
    })
    .join("\n\n---\n\n")
    .trim();
}

/**
 * The places in the files of the disk, each line once. `path` is the file in `root` that was asked
 * about, at `position`.
 */
export async function definitionsOf(
  root: string,
  path: string,
  position: Position,
  locations: Locations,
): Promise<Definition[]> {
  const files = new Map<string, Promise<string[]>>();
  const read = (file: string) => {
    const lines = files.get(file) ?? readFile(file, "utf8").then(splitLines, () => []);
    files.set(file, lines);
    return lines;
  };
  const places = new Map<string, Promise<Definition | null>>();
  for (const location of locations ? [locations].flat() : []) {
    const uri = "uri" in location ? location.uri : location.targetUri;
    const range = "range" in location ? location.range : location.targetSelectionRange;
    // Code that was never saved has another scheme.
    if (!uri.startsWith("file:")) continue;
    const file = fileURLToPath(uri);
    const { line, character } = range.start;
    const place = `${file}:${line}`;
    if (places.has(place)) continue;
    const inside = pathInside(root, file);
    const isHere = inside === path;
    places.set(
      place,
      read(file).then((lines) => {
        // The server can still know a file that is gone by now, or was longer.
        if (lines[line] === undefined) return null;
        return {
          path: inside ?? file,
          line: line + 1,
          column: character + 1,
          code: lines[line].trim(),
          isHere,
          isAsked: isHere && contains(range, position),
        };
      }),
    );
  }
  return (await Promise.all(places.values())).filter((place) => place !== null);
}

function contains({ start, end }: Range, position: Position): boolean {
  return !isBefore(position, start) && isBefore(position, end);
}

function isBefore(a: Position, b: Position): boolean {
  return a.line < b.line || (a.line === b.line && a.character < b.character);
}

export function splitLines(text: string): string[] {
  return text.split(/\r\n?|\n/);
}
