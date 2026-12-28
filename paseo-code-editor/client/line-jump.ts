export interface Lines {
  lineStart: number;
  lineEnd: number;
}

/** By the absolute path of the file. */
const waiting = new Map<string, Lines>();

/**
 * Leaves the lines for the editor, which takes them when it shows the file. Paseo opens a file with
 * a line in its own viewer, so the file has to be opened without one.
 */
export function leaveLines(path: string, lines: Lines) {
  waiting.set(path, lines);
}

export function takeLines(path: string): Lines | undefined {
  const lines = waiting.get(path);
  waiting.delete(path);
  return lines;
}
