import { realpath } from "node:fs/promises";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";

type Paseo = PluginHandlerContext["paseo"];

/** The active workspaces, those in the background included. With `cwd`, of it and the folders below. */
export async function listWorkspaces(paseo: Paseo, cwd?: string) {
  const workspaces = [];
  let cursor: string | undefined;
  do {
    const { entries, pageInfo } = await paseo.workspaces.list({
      filter: { cwd, includeBackground: true },
      page: { limit: 200, cursor },
    });
    workspaces.push(...entries);
    cursor = pageInfo.nextCursor ?? undefined;
  } while (cursor);
  return workspaces;
}

/** The workspaces of each folder, by its real path. Several can be about the same folder. */
export async function workspaceIdsByFolder(paseo: Paseo): Promise<Map<string, string[]>> {
  const byFolder = new Map<string, string[]>();
  await Promise.all(
    (await listWorkspaces(paseo)).map(async ({ id, workspaceDirectory }) => {
      const folder = await realpath(workspaceDirectory).catch(() => workspaceDirectory);
      byFolder.set(folder, [...(byFolder.get(folder) ?? []), id]);
    }),
  );
  return byFolder;
}
