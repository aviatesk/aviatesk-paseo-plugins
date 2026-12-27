import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { python } from "@codemirror/lang-python";
import { yaml } from "@codemirror/lang-yaml";
import { indentNodeProp, indentUnit, StreamLanguage } from "@codemirror/language";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import type { Extension } from "@codemirror/state";
import { styleTags, tags } from "@lezer/highlight";
import { juliaLanguage } from "@plutojl/lang-julia";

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
  // lang-julia 1.2.0 leaves called functions plain: its rule for them names a node it does not have.
  const calls = styleTags({
    "CallExpression/Identifier": tags.function(tags.variableName),
    "CallExpression/FieldExpression/Field/Identifier": tags.function(tags.propertyName),
  });
  // By convention, what is in a module starts in the module's own column.
  const modules = indentNodeProp.add({ ModuleDefinition: (context) => context.baseIndent });
  return [juliaLanguage.configure({ props: [calls, modules] }), fourSpaces];
}
