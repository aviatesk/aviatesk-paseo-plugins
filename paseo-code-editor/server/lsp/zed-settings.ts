import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { ServerCommand } from "./language-server.ts";

const SETTINGS_FILE = join(".zed", "settings.json");

const ServerSettingsSchema = z.object({
  binary: z
    .object({
      path: z.string().optional(),
      arguments: z.array(z.string()).optional(),
      env: z.record(z.string(), z.string()).optional(),
    })
    .optional(),
  initialization_options: z.unknown().optional(),
  settings: z.unknown().optional(),
});

const ZedSettingsSchema = z.object({ lsp: z.record(z.string(), z.unknown()).optional() });

/**
 * Starts the server as Zed does in this project, if the project has settings for that. A language
 * server that is developed in the project itself needs it, as JETLS does.
 */
export async function withZedSettings(root: string, server: ServerCommand): Promise<ServerCommand> {
  const text = await readFile(join(root, SETTINGS_FILE), "utf8").catch(() => null);
  if (text === null) return server;
  try {
    const all = ZedSettingsSchema.parse(JSON.parse(plainJson(text))).lsp ?? {};
    const { binary, initialization_options, settings } = ServerSettingsSchema.parse(
      all[server.id] ?? {},
    );
    return {
      ...server,
      command: binary?.path ?? server.command,
      args: binary?.arguments ?? server.args,
      env: binary?.env,
      initializationOptions: initialization_options,
      settings,
    };
  } catch (cause) {
    throw new Error(
      `${SETTINGS_FILE} cannot be read: ${cause instanceof Error ? cause.message : cause}`,
    );
  }
}

/** Leaves out the comments and the commas before a closing bracket, which Zed allows. */
function plainJson(text: string): string {
  const keepStrings = (match: string) => (match.startsWith('"') ? match : "");
  return text
    .replace(/"(?:\\.|[^"\\])*"|\/\/.*|\/\*[^]*?\*\//g, keepStrings)
    .replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/g, keepStrings);
}
