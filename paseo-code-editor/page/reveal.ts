import { StateEffect, StateField, type EditorState, type TransactionSpec } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";

const setRevealed = StateEffect.define<DecorationSet>();
const revealedLine = Decoration.line({ class: "cm-revealed" });

/** Marks the lines revealed last, until the file changes. */
export const revealedLines = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(lines, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setRevealed)) return effect.value;
    }
    return transaction.docChanged ? Decoration.none : lines;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** The file may be shorter than the opener believes. */
export function lineAt(state: EditorState, number: number) {
  return state.doc.line(Math.min(Math.max(number, 1), state.doc.lines));
}

/** Marks the lines and scrolls to the first one. */
export function reveal(state: EditorState, lineStart: number, lineEnd: number): TransactionSpec {
  const first = lineAt(state, lineStart);
  const last = lineAt(state, Math.max(lineStart, lineEnd));
  const marks = [];
  for (let number = first.number; number <= last.number; number++) {
    marks.push(revealedLine.range(state.doc.line(number).from));
  }
  return {
    effects: [
      setRevealed.of(Decoration.set(marks)),
      EditorView.scrollIntoView(first.from, { y: "center" }),
    ],
  };
}
