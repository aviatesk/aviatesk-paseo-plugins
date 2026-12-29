import { type EditorState, StateEffect, StateField, type Transaction } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { Definition } from "../shared/symbols";
import { panel } from "./look-up";
import { lineAt, reveal } from "./reveal";

const setTrail = StateEffect.define<readonly number[]>();
const setLeaving = StateEffect.define<null>();

/** From where the user has jumped to definitions in this file, and not gone back yet. */
export const trail = StateField.define<readonly number[]>({
  create: () => [],
  update(places, { changes, docChanged, effects }) {
    for (const effect of effects) if (effect.is(setTrail)) return effect.value;
    return docChanged ? places.map((place) => changes.mapPos(place)) : places;
  },
});

export function canGoBack(state: EditorState): boolean {
  return state.field(trail).length > 0;
}

/** Whether another file is shown after it, on top of this one. */
export function isLeaving({ effects }: Transaction): boolean {
  return effects.some((effect) => effect.is(setLeaving));
}

/** Goes to the definition of what is at `origin`. */
export function goToDefinition(view: EditorView, definition: Definition, origin: number) {
  const { state } = view;
  if (!definition.isHere) {
    view.dispatch({ effects: setLeaving.of(null) });
    state.facet(panel).open(definition);
    return;
  }
  const line = lineAt(state, definition.line);
  // The definition has moved on disk, and the new text is about to come here.
  if (line.text.trim() !== definition.code) return;
  const place = Math.min(line.from + definition.column - 1, line.to);
  goTo(view, place, [...state.field(trail), origin]);
}

/** Goes back to where the last jump in this file has started. */
export function goBack(view: EditorView): boolean {
  const places = view.state.field(trail);
  const last = places.at(-1);
  if (last === undefined) return false;
  goTo(view, last, places.slice(0, -1));
  return true;
}

function goTo(view: EditorView, place: number, places: readonly number[]) {
  const { number } = view.state.doc.lineAt(place);
  view.dispatch(reveal(view.state, number, number, place), {
    selection: { anchor: place },
    effects: setTrail.of(places),
  });
}
