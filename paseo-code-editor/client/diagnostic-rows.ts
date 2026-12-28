import {
  type Diagnostic,
  type DiagnosticsEvent,
  SEVERITIES,
  type Severity,
} from "../shared/diagnostics.ts";

/** The diagnostics by the path of their file. No file has an empty list. */
export type Files = ReadonlyMap<string, readonly Diagnostic[]>;

export type Row =
  | { key: string; path: string; count: number; diagnostic?: undefined }
  | { key: string; path: string; diagnostic: Diagnostic };

export function applyEvent(before: Files, { complete, files }: DiagnosticsEvent): Files {
  const after = new Map(complete ? [] : before);
  for (const { path, diagnostics } of files) {
    if (diagnostics.length > 0) after.set(path, diagnostics);
    else after.delete(path);
  }
  return after;
}

export function countBySeverity(files: Files): Record<Severity, number> {
  const counts = { error: 0, warning: 0, info: 0, hint: 0 };
  for (const diagnostics of files.values()) {
    for (const { severity } of diagnostics) counts[severity]++;
  }
  return counts;
}

/** A row for each file and one for each of its diagnostics. Files with the worst ones come first. */
export function listRows(files: Files, hidden: readonly Severity[]): Row[] {
  const shown = [...files].flatMap(([path, all]) => {
    const diagnostics = all.filter(({ severity }) => !hidden.includes(severity));
    const worst = Math.min(...diagnostics.map(({ severity }) => SEVERITIES.indexOf(severity)));
    return diagnostics.length > 0 ? [{ path, diagnostics, worst }] : [];
  });
  shown.sort((a, b) => a.worst - b.worst || (a.path < b.path ? -1 : 1));
  return shown.flatMap(({ path, diagnostics }): Row[] => [
    { key: path, path, count: diagnostics.length },
    ...diagnostics.map((diagnostic, i) => ({ key: `${path}:${i}`, path, diagnostic })),
  ]);
}
