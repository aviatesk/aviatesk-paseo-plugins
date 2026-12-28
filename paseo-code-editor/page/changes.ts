import {
  type EditorState,
  type Range,
  RangeSet,
  StateEffect,
  StateField,
  type Text,
} from "@codemirror/state";
import { type EditorView, gutter, GutterMarker, keymap } from "@codemirror/view";
import { type LineChange, lineChanges } from "./line-changes";
import { goToLines, startOnScreen } from "./reveal";

class ChangeMarker extends GutterMarker {
  constructor(readonly elementClass: string) {
    super();
  }
}

const lineMarkers = {
  added: new ChangeMarker("cm-added"),
  modified: new ChangeMarker("cm-modified"),
};
const deletedAbove = new ChangeMarker("cm-deleted-above");
const deletedBelow = new ChangeMarker("cm-deleted-below");

interface Changes {
  base: readonly string[] | null;
  list: readonly LineChange[];
  markers: RangeSet<GutterMarker>;
}

/** Sets the text to compare with. Without one, no line is marked. */
export const setBase = StateEffect.define<string | null>();

const changesField = StateField.define<Changes>({
  create: () => ({ base: null, list: [], markers: RangeSet.empty }),
  update(changes, transaction) {
    let { base } = changes;
    let current = !transaction.docChanged;
    for (const effect of transaction.effects) {
      if (!effect.is(setBase)) continue;
      base = effect.value?.split(/\r\n?|\n/) ?? null;
      current = false;
    }
    if (current) return changes;
    const doc = transaction.newDoc;
    const list = base ? lineChanges(base, doc.toJSON()) : [];
    return { base, list, markers: markersFor(list, doc) };
  },
});

function markersFor(list: readonly LineChange[], doc: Text): RangeSet<GutterMarker> {
  const markers: Range<GutterMarker>[] = [];
  const mark = (marker: GutterMarker, index: number) => {
    markers.push(marker.range(doc.line(index + 1).from));
  };
  for (const { kind, from, to } of list) {
    if (kind !== "deleted") {
      for (let index = from; index < to; index++) mark(lineMarkers[kind], index);
    } else if (from < doc.lines) mark(deletedAbove, from);
    else mark(deletedBelow, doc.lines - 1);
  }
  return RangeSet.of(markers);
}

/** A new list whenever the text or the base changes. */
export function changesIn(state: EditorState): readonly LineChange[] {
  return state.field(changesField).list;
}

/** Goes to the next change, and from the last one to the first. */
export function nextChange(view: EditorView) {
  goToChange(view, (places, line) => places.find(({ first }) => first > line) ?? places[0]);
}

/** Goes to the change before the one the cursor is in, and from the first one to the last. */
export function previousChange(view: EditorView) {
  goToChange(view, (places, line) => places.findLast(({ last }) => last < line) ?? places.at(-1));
}

/** The lines of a change, counted from 1. */
interface Place {
  first: number;
  last: number;
}

function goToChange(
  view: EditorView,
  choose: (places: Place[], line: number) => Place | undefined,
) {
  const { doc } = view.state;
  const places = changesIn(view.state).map(({ from, to }) => {
    // Lines deleted at the end of the file have none after them.
    const first = Math.min(from + 1, doc.lines);
    return { first, last: Math.max(first, to) };
  });
  const place = choose(places, doc.lineAt(startOnScreen(view)).number);
  if (place) goToLines(view, place.first, place.last);
}

/** By the place of the key: with Option, a Mac gives no letter for "N". */
function changeKeys(view: EditorView, event: KeyboardEvent): boolean {
  if (!event.ctrlKey || !event.altKey || event.metaKey || event.shiftKey) return false;
  if (event.code === "KeyN") nextChange(view);
  else if (event.code === "KeyP") previousChange(view);
  else return false;
  return true;
}

/** Marks the lines that differ from the base, next to their numbers, with keys to go to them. */
export const changes = [
  changesField,
  gutter({ class: "cm-changes", markers: (view) => view.state.field(changesField).markers }),
  keymap.of([{ any: changeKeys, scope: "editor bar" }]),
];
