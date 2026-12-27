import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { python } from "@codemirror/lang-python";
import { yaml } from "@codemirror/lang-yaml";
import { indentNodeProp, indentUnit, StreamLanguage } from "@codemirror/language";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import type { Extension } from "@codemirror/state";
import { juliaLanguage } from "@plutojl/lang-julia";
import { juliaCalls } from "../syntax/julia.ts";

interface Language {
  /** Without the dot, in lowercase. */
  extensions: string[];
  support: () => Extension;
}

const fourSpaces = indentUnit.of("    ");

/** The files the editor opens. The build registers their extensions with Paseo. */
export const languages: Language[] = [
  { extensions: ["jl"], support: julia },
  { extensions: ["toml"], support: () => StreamLanguage.define(toml) },
  { extensions: ["json"], support: json },
  { extensions: ["yaml", "yml"], support: yaml },
  { extensions: ["sh", "bash", "zsh"], support: () => StreamLanguage.define(shell) },
  { extensions: ["py"], support: () => [python(), fourSpaces] },
  { extensions: ["js", "mjs", "cjs", "jsx"], support: () => javascript({ jsx: true }) },
  { extensions: ["ts", "mts", "cts"], support: () => javascript({ typescript: true }) },
  { extensions: ["tsx"], support: () => javascript({ jsx: true, typescript: true }) },
];

function julia() {
  // By convention, what is in a module starts in the module's own column.
  const modules = indentNodeProp.add({ ModuleDefinition: (context) => context.baseIndent });
  return [juliaLanguage.configure({ props: [juliaCalls, modules] }), fourSpaces];
}
