import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, indentOnInput } from "@codemirror/language";
import { Compartment, EditorState, type Extension, type TransactionSpec } from "@codemirror/state";
import { EditorView, keymap, ViewPlugin } from "@codemirror/view";
import { currentMatch } from "./search";

const BLUR_DELAY_MS = 100;

const historySlot = new Compartment();

/** Editing with undo and the usual keys. Leaving the text, as by closing the keyboard, saves it. */
export function editing(onSave: () => void): Extension {
  return [
    historySlot.of(history()),
    indentOnInput(),
    bracketMatching(),
    keymap.of([
      { key: "Mod-s", run: () => (onSave(), true) },
      indentWithTab,
      ...defaultKeymap,
      ...historyKeymap,
    ]),
    EditorView.domEventHandlers({
      // The last word of an input method may arrive after the focus has gone.
      blur: () => void setTimeout(onSave, BLUR_DELAY_MS),
    }),
    aboveKeyboard,
  ];
}

/** Leaves the text to be read, searched and copied, with the keys for that but no keyboard. */
export const locked: Extension = [
  EditorState.readOnly.of(true),
  EditorView.editable.of(false),
  EditorView.contentAttributes.of({ tabindex: "0" }),
];

/**
 * Changes the text without a way back. Undoing the edits from before would take back pieces of text
 * that may not be there any more.
 */
export function changeForGood(view: EditorView, change: TransactionSpec) {
  view.dispatch(change, { effects: historySlot.reconfigure([]) });
  view.dispatch({ effects: historySlot.reconfigure(history()) });
}

/** iOS lays its keyboard over the page, so the editor has to shrink to what is left. */
const aboveKeyboard = ViewPlugin.define((view) => {
  const visible = window.visualViewport!;
  let height = 0;

  function fit() {
    const left = Math.round(visible.height * visible.scale);
    if (left === height) return;
    height = left;
    view.dom.style.height = `${height}px`;
    // The keyboard is up for the text or for a search, which has to keep its match in sight.
    if (!view.hasFocus && !currentMatch(view.state)) return;
    const cursor = view.state.selection.main.head;
    view.dispatch({ effects: EditorView.scrollIntoView(cursor, { yMargin: 40 }) });
  }

  visible.addEventListener("resize", fit);
  return { destroy: () => visible.removeEventListener("resize", fit) };
});
