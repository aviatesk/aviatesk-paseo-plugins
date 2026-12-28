import { access, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ServerCommand } from "./language-server.ts";

/** The language server for Julia: https://github.com/aviatesk/JETLS.jl */
export const jetls: ServerCommand = {
  id: "jetls",
  name: "JETLS",
  command: "jetls",
  args: ["serve", "--stdio"],
  languageId: "julia",
};

/**
 * What JETLS wants to be told about, as pathspecs, and the files that make a folder a package, which
 * it ignores.
 */
export const juliaFiles = ["*.jl", ":(glob)**/.JETLSConfig.toml", "*Project.toml"];

const PROJECT_FILES = ["JuliaProject.toml", "Project.toml"];

/**
 * JETLS analyzes a package once a file of it is open. These are the ones to open for the package in
 * `root` itself and for the packages that `files` belong to. All paths are relative to `root`.
 */
export async function entryFiles(root: string, files: string[]): Promise<string[]> {
  const mainFiles = new Map<string, Promise<string | null>>();
  const mainFileIn = (folder: string) => {
    const known = mainFiles.get(folder);
    if (known) return known;
    const found = findMainFile(root, folder);
    mainFiles.set(folder, found);
    return found;
  };

  const entries = new Set([await mainFileIn(".")]);
  for (const file of files) {
    for (let folder = dirname(file); ; folder = dirname(folder)) {
      const mainFile = await mainFileIn(folder);
      if (mainFile) {
        entries.add(mainFile);
        if (file.startsWith(join(folder, "test/"))) {
          entries.add(await existing(root, join(folder, "test", "runtests.jl")));
        }
        break;
      }
      if (folder === ".") break;
    }
  }
  return [...entries].filter((entry) => entry !== null);
}

/** `src/Name.jl` of the package in this very folder, or null if there is none. */
async function findMainFile(root: string, folder: string): Promise<string | null> {
  for (const projectFile of PROJECT_FILES) {
    const text = await readFile(join(root, folder, projectFile), "utf8").catch(() => null);
    if (text === null) continue;
    // The name comes before the tables. An environment, such as the one for the tests, has none.
    const [top] = text.split(/^\s*\[/m, 1);
    const name = /^\s*name\s*=\s*["']([^"']+)["']/m.exec(top)?.[1];
    return name ? existing(root, join(folder, "src", `${name}.jl`)) : null;
  }
  return null;
}

function existing(root: string, path: string): Promise<string | null> {
  return access(join(root, path)).then(
    () => path,
    () => null,
  );
}
