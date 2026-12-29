import {
  type EditorState,
  type Range,
  StateEffect,
  StateField,
  type Text,
  type Transaction,
} from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import type { DiagnosticsInText, Severity } from "../shared/diagnostics";
import { type Findings, findingsOf, type Place, placesIn } from "./places";

interface Diagnostics {
  findings: Findings;
  hidden: Severity[];
  places: readonly Place[];
  /** The places that are not of a hidden kind. */
  shown: readonly Place[];
  marks: DecorationSet;
}

/** Replaces the diagnostics. */
export const setDiagnostics = StateEffect.define<DiagnosticsInText>();

/** Replaces the kinds of diagnostics that are left out. */
export const setHidden = StateEffect.define<Severity[]>();

/** Underlines what the language server has found. */
export const diagnosticsField = StateField.define<Diagnostics>({
  create: () => ({
    findings: { text: "", places: [] },
    hidden: [],
    places: [],
    shown: [],
    marks: Decoration.none,
  }),
  update(diagnostics, { effects, docChanged, newDoc }) {
    let { findings, hidden } = diagnostics;
    for (const effect of effects) {
      if (effect.is(setDiagnostics)) findings = findingsOf(effect.value);
      else if (effect.is(setHidden)) hidden = effect.value;
    }
    const isSame = findings === diagnostics.findings && hidden === diagnostics.hidden;
    if (isSame && !docChanged) return diagnostics;
    const places = placesIn(newDoc, findings);
    const shown = places.filter(({ diagnostic }) => !hidden.includes(diagnostic.severity));
    const marks = shown.flatMap((place) => marksFor(newDoc, place));
    return { findings, hidden, places, shown, marks: Decoration.set(marks, true) };
  },
  provide: (field) => EditorView.decorations.from(field, ({ marks }) => marks),
});

/**
 * All of them, those of hidden kinds included. A new list whenever the diagnostics or the hidden
 * kinds change, or the text that has some.
 */
export function diagnosticsIn(state: EditorState): readonly Place[] {
  return state.field(diagnosticsField).places;
}

/** Those that are not of a hidden kind. */
export function shownIn(state: EditorState): readonly Place[] {
  return state.field(diagnosticsField).shown;
}

export function hiddenIn(state: EditorState): Severity[] {
  return state.field(diagnosticsField).hidden;
}

/** Shows or hides a kind of diagnostics. */
export function toggleSeverity(view: EditorView, severity: Severity) {
  const hidden = hiddenIn(view.state);
  const others = hidden.filter((each) => each !== severity);
  const isHidden = others.length < hidden.length;
  view.dispatch({ effects: setHidden.of(isHidden ? others : [...hidden, severity]) });
}

/** One for each line, without its indentation. */
function marksFor(doc: Text, { diagnostic, from, to }: Place): Range<Decoration>[] {
  const mark = Decoration.mark({ class: `cm-diagnostic cm-diagnostic-${diagnostic.severity}` });
  const marks: Range<Decoration>[] = [];
  for (let line = doc.lineAt(from); ; line = doc.line(line.number + 1)) {
    const start = Math.max(from, line.from + /^\s*/.exec(line.text)![0].length);
    const end = Math.min(to, line.to);
    if (start < end) marks.push(mark.range(start, end));
    if (to <= line.to) return marks;
  }
}

/** What is shown about the text between the two positions. */
export function placesBetween(state: EditorState, from: number, to: number): Place[] {
  return shownIn(state).filter((place) => place.from < to && place.to > from);
}

/** Whether other diagnostics can be shown after it. */
export function changesDiagnostics({ effects }: Transaction): boolean {
  return effects.some((effect) => effect.is(setDiagnostics) || effect.is(setHidden));
}

/** What the diagnostics say. */
export function messageList(places: readonly Place[]): HTMLElement {
  const list = document.createElement("div");
  list.className = "cm-messages";
  const add = (className: string, text: string) => {
    const element = document.createElement("div");
    element.className = className;
    element.textContent = text;
    list.append(element);
  };
  for (const { diagnostic } of places) {
    add("cm-message", diagnostic.message.trim());
    if (diagnostic.code) add("cm-message-code", diagnostic.code);
  }
  return list;
}
