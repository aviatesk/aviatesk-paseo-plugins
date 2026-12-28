import { diff } from "@codemirror/merge";

/** Lines that differ from the base, counted from 0. Deleted lines were before the line `from`. */
export interface LineChange {
  kind: "added" | "modified" | "deleted";
  from: number;
  to: number;
  /** How many lines of the base are gone or were replaced. */
  deleted: number;
}

/**
 * Compares whole lines, as Git does. `diff` compares characters, so every different line gets a
 * character of its own.
 */
export function lineChanges(base: readonly string[], lines: readonly string[]): LineChange[] {
  const characters = new Map<string, string>();
  function encode(line: string): string {
    let character = characters.get(line);
    if (character === undefined) {
      const index = characters.size;
      // Not the surrogates, half of a character each, which `diff` would keep together.
      character = String.fromCharCode(index < 0xd800 ? index : index + 0x800);
      characters.set(line, character);
    }
    return character;
  }
  const before = gitLines(base).map(encode).join("");
  const after = gitLines(lines).map(encode).join("");
  // Runs on every edit: where more than this many lines differ, a rough result has to do.
  const changes = diff(before, after, { scanLimit: 1000 })
    // Lines in a new order may leave a change of nothing into nothing.
    .filter(({ fromA, toA, fromB, toB }) => fromA !== toA || fromB !== toB);
  return changes.map(({ fromA, toA, fromB, toB }, index) => {
    const deleted = toA - fromA;
    if (fromA !== toA && fromB !== toB) return { kind: "modified", from: fromB, to: toB, deleted };
    const kind = fromA === toA ? "added" : "deleted";
    const [text, from, to] = kind === "added" ? [after, fromB, toB] : [before, fromA, toA];
    const room = (changes[index + 1]?.fromB ?? after.length) - toB;
    const down = slide(text, from, to, room);
    return { kind, from: fromB + down, to: toB + down, deleted };
  });
}

/**
 * What follows the last line break is a line to the editor. To Git it is none if it is empty, and
 * otherwise a line unlike the same one with a line break.
 */
function gitLines(lines: readonly string[]): readonly string[] {
  const last = lines.at(-1);
  return last ? [...lines.slice(0, -1), `${last}\n`] : lines.slice(0, -1);
}

/**
 * How far down the lines can go with the same result. Git moves them down too: a new function then
 * starts with its first line, not with the end of the function before it.
 */
function slide(text: string, from: number, to: number, room: number): number {
  let down = 0;
  while (down < room && text[from + down] === text[to + down]) down++;
  return down;
}
