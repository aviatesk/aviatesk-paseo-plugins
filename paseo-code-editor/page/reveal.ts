import {
  StateEffect,
  StateField,
  type EditorState,
  type Transaction,
  type TransactionSpec,
} from "@codemirror/state";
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

/** Whether it goes elsewhere in the text without the user having moved the cursor there. */
export function isJump(transaction: Transaction): boolean {
  if (transaction.effects.some((effect) => effect.is(setRevealed))) return true;
  return transaction.selection !== undefined && !transaction.isUserEvent("select");
}

/** The file may be shorter than the opener believes. */
export function lineAt(state: EditorState, number: number) {
  return state.doc.line(Math.min(Math.max(number, 1), state.doc.lines));
}

/** Where the cursor is, or the top of the screen when the cursor is not on it. */
export function startOnScreen(view: EditorView): number {
  const { head } = view.state.selection.main;
  if (isOnScreen(view, head)) return head;
  const { left, top } = view.scrollDOM.getBoundingClientRect();
  return view.posAtCoords({ x: left, y: top }, false);
}

export function isOnScreen(view: EditorView, position: number): boolean {
  const { top, bottom } = view.scrollDOM.getBoundingClientRect();
  const place = view.coordsAtPos(position);
  return place !== null && place.top >= top && place.bottom <= bottom;
}

/** Reveals the lines and moves the cursor there. */
export function goToLines(view: EditorView, lineStart: number, lineEnd: number) {
  const selection = { anchor: lineAt(view.state, lineStart).from };
  view.dispatch(reveal(view.state, lineStart, lineEnd), { selection });
}

/** Marks the lines and scrolls to the first one, or to a place in it, as a long one wraps. */
export function reveal(
  state: EditorState,
  lineStart: number,
  lineEnd: number,
  place?: number,
): TransactionSpec {
  const first = lineAt(state, lineStart);
  const last = lineAt(state, Math.max(lineStart, lineEnd));
  const marks = [];
  for (let number = first.number; number <= last.number; number++) {
    marks.push(revealedLine.range(state.doc.line(number).from));
  }
  return {
    effects: [
      setRevealed.of(Decoration.set(marks)),
      EditorView.scrollIntoView(place ?? first.from, { y: "center" }),
    ],
  };
}
