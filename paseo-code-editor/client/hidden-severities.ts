import { useSyncExternalStore } from "react";
import type { Severity } from "../shared/diagnostics";

/** Kept until the app restarts, as the phone makes a new panel for each file. */
let hidden: Severity[] = [];
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The kinds of diagnostics that the editor leaves out, the same in every file. */
export function useHiddenSeverities(): Severity[] {
  return useSyncExternalStore(subscribe, () => hidden);
}

export function hideSeverities(severities: Severity[]) {
  hidden = severities;
  for (const listener of listeners) listener();
}
