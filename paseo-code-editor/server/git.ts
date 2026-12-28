import { execCommand } from "@getpaseo/plugin/server";

const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
/** Reading for the editor must not start the repository's helpers, write to it or ask for a password. */
const READ_ONLY = ["-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const READ_ONLY_ENV = { GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" };

/** Runs Git and returns what it prints, or null when it fails. */
export type Git = (...args: string[]) => Promise<string | null>;

export function gitIn(cwd: string): Git {
  return (...args) =>
    execCommand("git", [...READ_ONLY, ...args], {
      cwd,
      env: { ...process.env, ...READ_ONLY_ENV },
      maxBuffer: MAX_OUTPUT_BYTES,
      timeout: TIMEOUT_MS,
    }).then(
      ({ stdout }) => stdout,
      () => null,
    );
}
