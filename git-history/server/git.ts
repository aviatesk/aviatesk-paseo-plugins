import { execCommand } from "@getpaseo/plugin/server";

const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
/** Reading must not start the repository's helpers, write to it or ask for a password. */
const READ_ONLY = ["-c", "core.fsmonitor=false"];
const READ_ONLY_ENV = { GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" };

export class Git {
  constructor(private readonly cwd: string) {}

  async run(...args: string[]): Promise<string> {
    const { stdout } = await execCommand("git", [...READ_ONLY, ...args], {
      cwd: this.cwd,
      env: { ...process.env, ...READ_ONLY_ENV },
      maxBuffer: MAX_OUTPUT_BYTES,
      timeout: TIMEOUT_MS,
    });
    return stdout.trimEnd();
  }

  /** Null when Git fails or prints nothing. */
  async ask(...args: string[]): Promise<string | null> {
    return this.run(...args).then(
      (output) => output || null,
      () => null,
    );
  }

  /** The commits that `git rev-list` prints. */
  async list(...args: string[]): Promise<Set<string>> {
    const output = await this.run("rev-list", ...args, "--");
    return new Set(output ? output.split("\n") : []);
  }

  resolve(revision: string): Promise<string | null> {
    return this.ask("rev-parse", "--verify", "--quiet", "--end-of-options", `${revision}^{commit}`);
  }
}
