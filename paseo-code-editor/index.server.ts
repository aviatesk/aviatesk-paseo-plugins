import type { PluginServerContribution } from "@getpaseo/plugin/server";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isInRepository, readBaseText } from "./server/base";
import { withoutExcerpts } from "./server/lsp/excerpt";
import { Workspaces } from "./server/lsp/workspaces";
import { listWorkspaces, workspaceIdsByFolder } from "./server/paseo-workspaces";
import { searchDiagnostics } from "./shared/attachments";
import { fileBase, fileInRepository } from "./shared/base";
import {
  answerPrompt,
  fileDiagnostics,
  projectDiagnostics,
  restartServer,
} from "./shared/diagnostics";
import { lookUpSymbol } from "./shared/symbols";

const contribute: PluginServerContribution = (server) => {
  // Paseo 0.22.4 and older have no folder for the data of plugins.
  const logFolder = mkdtempSync(join(realpathSync(tmpdir()), "paseo-code-editor-"));
  const workspaces = new Workspaces(logFolder);
  server.handle(fileBase, async ({ path }) => ({ text: await readBaseText(path) }));
  server.handle(fileInRepository, async ({ path }) => ({
    isInRepository: await isInRepository(path),
  }));
  server.handle(projectDiagnostics, ({ cwd, withExcerpts }, { push }) =>
    workspaces.watch(cwd, (event) => void push(withExcerpts ? event : withoutExcerpts(event))),
  );
  server.handle(fileDiagnostics, ({ cwd, path }, { push }) =>
    workspaces.watchFile(cwd, path, (event) => void push(event)),
  );
  server.handle(lookUpSymbol, ({ cwd, path, line, column, code }) =>
    workspaces.lookUp(cwd, path, { line: line - 1, character: column - 1 }, code),
  );
  server.handle(restartServer, async ({ cwd }) => {
    await workspaces.restart(cwd);
    return {};
  });
  server.handle(answerPrompt, async ({ cwd, id, action }) => {
    await workspaces.answer(cwd, id, action);
    return {};
  });
  server.handle(searchDiagnostics, async ({ query }, { paseo }) => {
    const byFolder = await workspaceIdsByFolder(paseo);
    const projects = workspaces.search(query).map(({ root, ...matches }) => ({
      ...matches,
      workspaceIds: byFolder.get(root) ?? [],
    }));
    return { projects };
  });
  server.addHook("workspace.archive.after", async ({ workspace: { cwd } }, { paseo }) => {
    // Several workspaces can be about the same folder. The archived one is not listed any more, but
    // those of the folders below are.
    const left = await listWorkspaces(paseo, cwd);
    const isNeeded = left.some(({ workspaceDirectory }) => workspaceDirectory === cwd);
    if (!isNeeded) await workspaces.closeFolder(cwd);
  });
  return () => workspaces.close();
};

export default contribute;
