import {
  EditorSelection,
  type EditorState,
  type Extension,
  type Range,
  StateEffect,
  StateField,
  type Text,
  type Transaction,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  getTooltip,
  hoverTooltip,
  keymap,
  showTooltip,
  type Tooltip,
  tooltips,
} from "@codemirror/view";
import type { DiagnosticsOfFile } from "../shared/diagnostics";
import { type Findings, findingsOf, type Place, placesIn } from "./places";
import { isJump, reveal, startOnScreen } from "./reveal";

/** How far beside the text of a diagnostic a finger still hits it. */
const FINGER_WIDTH = 14;

interface Diagnostics {
  findings: Findings;
  places: readonly Place[];
  marks: DecorationSet;
}

/** Replaces the diagnostics. */
export const setDiagnostics = StateEffect.define<DiagnosticsOfFile>();

const diagnosticsField = StateField.define<Diagnostics>({
  create: () => ({ findings: { text: "", places: [] }, places: [], marks: Decoration.none }),
  update(diagnostics, { effects, docChanged, newDoc }) {
    let { findings } = diagnostics;
    for (const effect of effects) {
      if (effect.is(setDiagnostics)) findings = findingsOf(effect.value);
    }
    if (findings === diagnostics.findings && !docChanged) return diagnostics;
    const places = placesIn(newDoc, findings);
    const marks = places.flatMap((place) => marksFor(newDoc, place));
    return { findings, places, marks: Decoration.set(marks, true) };
  },
  provide: (field) => EditorView.decorations.from(field, ({ marks }) => marks),
});

/** A new list whenever the diagnostics change, or the text that has some. */
export function diagnosticsIn(state: EditorState): readonly Place[] {
  return state.field(diagnosticsField).places;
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

interface Messages extends Tooltip {
  places: readonly Place[];
}

/** The diagnostics of the text between the two positions. */
function placesBetween(state: EditorState, from: number, to: number): Place[] {
  return diagnosticsIn(state).filter((place) => place.from < to && place.to > from);
}

/**
 * The messages about the places, all of them at once. The places can begin far before the position,
 * which is on the screen, so the messages are never shown before it.
 */
function messagesAt(state: EditorState, position: number, places: Place[]): Messages | null {
  if (places.length === 0) return null;
  return {
    places,
    pos: Math.max(position, Math.min(...places.map((place) => place.from))),
    end: Math.min(state.doc.lineAt(position).to, Math.max(...places.map((place) => place.to))),
    create: () => ({ dom: messageList(places) }),
  };
}

/** Where the row on the screen begins, of which a long line has several. */
function startOfRow(view: EditorView, position: number): number {
  return view.moveToLineBoundary(EditorSelection.cursor(position), false).head;
}

function messageList(places: Place[]): HTMLElement {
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

/** The messages on screen can be about something else then. */
function isOutdatedBy(transaction: Transaction): boolean {
  if (transaction.docChanged || isJump(transaction)) return true;
  return transaction.effects.some((effect) => effect.is(setDiagnostics));
}

const setOpened = StateEffect.define<Messages | null>();

/** The messages that a tap or a jump has opened. They stay, unlike those under the mouse. */
const openedMessages = StateField.define<Messages | null>({
  create: () => null,
  update(messages, transaction) {
    for (const effect of transaction.effects) if (effect.is(setOpened)) return effect.value;
    return isOutdatedBy(transaction) ? null : messages;
  },
  provide: (field) => showTooltip.from(field),
});

/** Leaves out the places whose messages are open and have not been scrolled away. */
function withoutMessages(view: EditorView, places: Place[]): Place[] {
  const opened = view.state.field(openedMessages);
  // CodeMirror moves messages far above the page while their place is off the screen.
  const isOnScreen = opened && getTooltip(view, opened)!.dom.getBoundingClientRect().bottom > 0;
  return isOnScreen ? places.filter((place) => !opened.places.includes(place)) : places;
}

function closeMessages(view: EditorView): boolean {
  if (!view.state.field(openedMessages)) return false;
  view.dispatch({ effects: setOpened.of(null) });
  return true;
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
  const places = [...diagnosticsIn(state)].sort((a, b) => a.from - b.from);
  const place = choose(places, startOnScreen(view));
  if (place) {
    const { from } = place;
    const { number } = state.doc.lineAt(from);
    view.dispatch(reveal(state, number, number, from), {
      selection: { anchor: from },
      effects: setOpened.of(messagesAt(state, from, placesBetween(state, from, from + 1))),
    });
  }
  return true;
}

/**
 * Shows the messages where a finger taps, and leaves the keyboard away for that. A second tap in
 * the same place goes on to edit the text, and one elsewhere only closes the messages.
 */
function tap(event: MouseEvent, view: EditorView): boolean {
  const { state } = view;
  const range = textUnder(view, event.clientX, event.clientY);
  const places = range ? placesBetween(state, ...range) : [];
  if (places.length === 0 && !state.field(openedMessages)) return false;
  const isSecond = places.length > 0 && withoutMessages(view, places).length === 0;
  const messages =
    range && !isSecond ? messagesAt(state, startOfRow(view, range[0]), places) : null;
  view.dispatch({ effects: setOpened.of(messages) });
  if (isSecond || view.hasFocus) return false;
  event.preventDefault();
  return true;
}

/** Null where there is no text, such as after the end of a line. */
function textUnder(view: EditorView, x: number, y: number): [number, number] | null {
  const left = x - FINGER_WIDTH;
  const from = view.posAtCoords({ x: left, y }, false);
  const to = view.posAtCoords({ x: x + FINGER_WIDTH, y }, false);
  const end = view.coordsAtPos(from, -1);
  if (!end || left > end.right + FINGER_WIDTH || y > end.bottom + FINGER_WIDTH) return null;
  return [from, Math.max(to, from + 1)];
}

/**
 * Underlines what the language server has found, with the messages under the mouse or on a tap, and
 * keys to go from one to the next.
 */
export function diagnostics(): Extension {
  const hasMouse = window.matchMedia("(hover: hover)").matches;
  return [
    diagnosticsField,
    openedMessages,
    keymap.of([
      { mac: "Ctrl-Cmd-n", scope: "editor bar", run: nextDiagnostic },
      { mac: "Ctrl-Cmd-p", scope: "editor bar", run: previousDiagnostic },
      { key: "F8", scope: "editor bar", run: nextDiagnostic, shift: previousDiagnostic },
      { key: "Escape", scope: "editor bar", run: closeMessages },
    ]),
    // Not below the keyboard, for which the editor makes room.
    tooltips({ tooltipSpace: (view) => view.scrollDOM.getBoundingClientRect() }),
    hasMouse
      ? [
          hoverTooltip(
            (view, position, side) => {
              const from = side < 0 ? position - 1 : position;
              const places = withoutMessages(view, placesBetween(view.state, from, from + 1));
              return messagesAt(view.state, startOfRow(view, from), places);
            },
            { hideOn: isOutdatedBy },
          ),
          EditorView.domEventHandlers({ mousedown: (_, view) => void closeMessages(view) }),
        ]
      : EditorView.domEventHandlers({ mousedown: tap }),
  ];
}
