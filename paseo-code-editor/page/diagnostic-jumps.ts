import type { Extension } from "@codemirror/state";
import { type EditorView, keymap } from "@codemirror/view";
import { placesBetween, shownIn } from "./diagnostics";
import type { Place } from "./places";
import { openMessages } from "./popup";
import { reveal, startOnScreen } from "./reveal";

/** Keys to go from one diagnostic to the next. */
export function diagnosticJumps(): Extension {
  return keymap.of([
    { mac: "Ctrl-Cmd-n", scope: "editor bar", run: nextDiagnostic },
    { mac: "Ctrl-Cmd-p", scope: "editor bar", run: previousDiagnostic },
    { key: "F8", scope: "editor bar", run: nextDiagnostic, shift: previousDiagnostic },
  ]);
}

/** Goes to the next diagnostic, and from the last one to the first. */
export function nextDiagnostic(view: EditorView): boolean {
  return goToDiagnostic(
    view,
    (places, start) => places.find(({ from }) => from > start) ?? places[0],
  );
}

/** Goes to the previous diagnostic, and from the first one to the last. */
export function previousDiagnostic(view: EditorView): boolean {
  return goToDiagnostic(
    view,
    (places, start) => places.findLast(({ from }) => from < start) ?? places.at(-1),
  );
}

function goToDiagnostic(
  view: EditorView,
  choose: (places: Place[], start: number) => Place | undefined,
): boolean {
  const { state } = view;
  const places = [...shownIn(state)].sort((a, b) => a.from - b.from);
  const place = choose(places, startOnScreen(view));
  if (place) {
    const { from } = place;
    const { number } = state.doc.lineAt(from);
    view.dispatch(reveal(state, number, number, from), {
      selection: { anchor: from },
      effects: openMessages(state, from, placesBetween(state, from, from + 1)),
    });
  }
  return true;
}
