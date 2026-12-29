import { syntaxTree } from "@codemirror/language";
import { type EditorState, Facet, StateEffect, StateField } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { Definition, SymbolInfo } from "../shared/symbols";

export interface Span {
  from: number;
  to: number;
}

/** What the page cannot do by itself. */
export interface Panel {
  lookUp(line: number, column: number, code: string): Promise<SymbolInfo>;
  open(definition: Definition): void;
}

export const panel = Facet.define<Panel, Panel>({ combine: ([panel]) => panel });

/** Says whether there is a server to ask. */
export const setLookUps = StateEffect.define<boolean>();

export const lookUps = StateField.define<boolean>({
  create: () => false,
  update(isPossible, { effects }) {
    for (const effect of effects) if (effect.is(setLookUps)) return effect.value;
    return isPossible;
  },
});

const NAME = /(Identifier|Name)$/;

/** The name that the position is in or, with "touching", at the end of. */
export function nameAt(state: EditorState, position: number, touching = false): Span | null {
  for (const side of touching ? ([1, -1] as const) : ([1] as const)) {
    const { name, from, to } = syntaxTree(state).resolveInner(position, side);
    if (NAME.test(name) && from <= position && position <= to) return { from, to };
  }
  return null;
}

/**
 * The name at the position, or what else is there, such as an operator or a keyword, which can have
 * documentation as well.
 */
export function symbolAt(state: EditorState, position: number, touching = false): Span | null {
  const name = nameAt(state, position, touching);
  if (name) return name;
  const node = syntaxTree(state).resolveInner(position, 1);
  const [character] = /^\S/u.exec(state.sliceDoc(position, position + 2)) ?? [];
  if (!character || /Comment/.test(node.name)) return null;
  const isWord = !node.firstChild && !/\s/.test(state.sliceDoc(node.from, node.to));
  return isWord
    ? { from: node.from, to: node.to }
    : { from: position, to: position + character.length };
}

export function lookUp({ state }: EditorView, { from }: Span): Promise<SymbolInfo> {
  const line = state.doc.lineAt(from);
  return state.facet(panel).lookUp(line.number, from - line.from + 1, line.text);
}
