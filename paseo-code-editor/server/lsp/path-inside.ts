import { relative, sep } from "node:path";

/** The path as seen from the folder, or null when it leads out of it. */
export function pathInside(folder: string, path: string): string | null {
  const inside = relative(folder, path);
  return inside === ".." || inside.startsWith(`..${sep}`) ? null : inside;
}
