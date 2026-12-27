import { EditorSelection, StateEffect, StateField, type EditorState, type Text } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";

interface Match {
  from: number;
  to: number;
}

interface Search {
  query: string;
  matches: readonly Match[];
  marks: DecorationSet;
}

const setQuery = StateEffect.define<string>();
const matchMark = Decoration.mark({ class: "cm-match" });
const currentMatchMark = Decoration.mark({ class: "cm-match-current" });

/** What the search bar looks for, and where the text has it. */
export const searchResults = StateField.define<Search>({
  create: ({ doc }) => find(doc, ""),
  update(search, transaction) {
    let { query } = search;
    for (const effect of transaction.effects) {
      if (effect.is(setQuery)) query = effect.value;
    }
    if (query === search.query && !transaction.docChanged) return search;
    return find(transaction.newDoc, query);
  },
  provide: (field) => [
    EditorView.decorations.from(field, ({ marks }) => marks),
    EditorView.decorations.compute([field, "selection"], (state) => {
      const match = currentMatch(state);
      return match ? Decoration.set(currentMatchMark.range(match.from, match.to)) : Decoration.none;
    }),
  ],
});

/** Upper and lower case count as the same. */
function find(doc: Text, query: string): Search {
  if (query === "") return { query, matches: [], marks: Decoration.none };
  const pattern = new RegExp(query.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"), "giu");
  const matches = Array.from(doc.toString().matchAll(pattern), ({ index, 0: text }) => ({
    from: index,
    to: index + text.length,
  }));
  return { query, matches, marks: Decoration.set(matches.map(({ from, to }) => matchMark.range(from, to))) };
}

/** The match that is selected, as going to one leaves it. */
export function currentMatch(state: EditorState): Match | undefined {
  const { from, to } = state.selection.main;
  return state.field(searchResults).matches.find((match) => match.from === from && match.to === to);
}

function goTo(view: EditorView, match: Match | undefined) {
  if (!match) return;
  const range = EditorSelection.range(match.from, match.to);
  // Little is left above the keyboard when the phone lies on its side.
  const yMargin = Math.min(100, view.scrollDOM.clientHeight / 4);
  view.dispatch({
    selection: range,
    effects: EditorView.scrollIntoView(range, { yMargin }),
  });
}

/** Marks the matches and goes to the first one after `start`. */
export function search(view: EditorView, query: string, start: number) {
  view.dispatch({ effects: setQuery.of(query) });
  const { matches } = view.state.field(searchResults);
  goTo(view, matches.find(({ from }) => from >= start) ?? matches[0]);
}

export function nextMatch(view: EditorView) {
  const { matches } = view.state.field(searchResults);
  const { to } = view.state.selection.main;
  goTo(view, matches.find(({ from }) => from >= to) ?? matches[0]);
}

export function previousMatch(view: EditorView) {
  const { matches } = view.state.field(searchResults);
  const { from } = view.state.selection.main;
  goTo(view, matches.findLast(({ to }) => to <= from) ?? matches.at(-1));
}
