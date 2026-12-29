import {
  EditorSelection,
  type EditorState,
  type Extension,
  StateEffect,
  StateField,
  type Transaction,
} from "@codemirror/state";
import {
  closeHoverTooltips,
  Decoration,
  EditorView,
  getTooltip,
  hoverTooltip,
  keymap,
  showTooltip,
  type Tooltip,
  tooltips,
} from "@codemirror/view";
import type { SymbolInfo } from "../shared/symbols";
import { changesDiagnostics, diagnosticsField, messageList, placesBetween } from "./diagnostics";
import { lookUp, lookUps, nameAt, type Span, symbolAt } from "./look-up";
import type { Place } from "./places";
import { isJump, isOnScreen } from "./reveal";
import { definitionList, symbolView, targetsOf } from "./symbol-view";
import { goBack, goToDefinition, isLeaving, trail } from "./trail";

/** How far beside the text of a diagnostic a finger still hits it. */
const FINGER_WIDTH = 14;
/** The same for a name. Names are everywhere, and next to them a tap has to edit the text. */
const NAME_MARGIN = 6;

/** What a tap, a jump or a key has opened about a place. It stays, unlike what the mouse shows. */
interface Popup {
  places: readonly Place[];
  /** What the server was asked about. It is marked in the text, at once. */
  symbol: Span | null;
  /** Null as long as there is nothing to show. */
  tooltip: Tooltip | null;
}

const setPopup = StateEffect.define<Popup | null>();

const popupField = StateField.define<Popup | null>({
  create: () => null,
  update(popup, transaction) {
    for (const effect of transaction.effects) if (effect.is(setPopup)) return effect.value;
    if (!popup || movesOn(transaction)) return null;
    return popup.places.length > 0 && changesDiagnostics(transaction) ? null : popup;
  },
  provide: (field) => [
    showTooltip.from(field, (popup) => popup?.tooltip ?? null),
    EditorView.decorations.from(field, (popup) => {
      if (!popup?.symbol) return Decoration.none;
      const { from, to } = popup.symbol;
      return Decoration.set(Decoration.mark({ class: "cm-asked" }).range(from, to));
    }),
  ],
});

/** What was shown about a place can be wrong or out of sight then, or has done its part. */
function movesOn(transaction: Transaction): boolean {
  return transaction.docChanged || isJump(transaction) || isLeaving(transaction);
}

/**
 * Shows the parts about the spans, all of them at once. The spans can begin far before the position,
 * which is on the screen, so the parts are never shown before it.
 */
function tooltipAt(
  state: EditorState,
  position: number,
  spans: readonly Span[],
  parts: (view: EditorView) => HTMLElement[],
): Tooltip {
  return {
    pos: Math.max(position, Math.min(...spans.map(({ from }) => from))),
    end: Math.min(state.doc.lineAt(position).to, Math.max(...spans.map(({ to }) => to))),
    create(view) {
      const dom = document.createElement("div");
      dom.className = "cm-popup";
      dom.append(...parts(view));
      return { dom };
    },
  };
}

/** Where the row on the screen begins, of which a long line has several. */
function startOfRow(view: EditorView, position: number): number {
  return view.moveToLineBoundary(EditorSelection.cursor(position), false).head;
}

/** Shows the messages about the places next to the position. */
export function openMessages(state: EditorState, position: number, places: Place[]) {
  return setPopup.of(popupAt(state, position, places));
}

function popupAt(state: EditorState, position: number, places: readonly Place[]): Popup {
  const tooltip =
    places.length > 0 ? tooltipAt(state, position, places, () => [messageList(places)]) : null;
  return { places, symbol: null, tooltip };
}

type Goal = "docs" | "definition";

/**
 * Shows the messages about the places, and what the server knows about the symbol as soon as it has
 * answered. With the goal "definition", it goes there instead, unless there are several.
 */
async function open(
  view: EditorView,
  position: number,
  places: readonly Place[],
  symbol: Span | null,
  goal: Goal = "docs",
) {
  const popup = { ...popupAt(view.state, position, places), symbol };
  view.dispatch({ effects: setPopup.of(popup) });
  if (!symbol) return;
  const info = await lookUp(view, symbol);
  const { state } = view;
  if (state.field(popupField) !== popup) return;
  const show = (spans: readonly Span[], parts: (view: EditorView) => HTMLElement[]) => {
    const tooltip = tooltipAt(state, position, spans, parts);
    view.dispatch({ effects: setPopup.of({ places, symbol, tooltip }) });
  };
  if (goal === "docs") {
    show([...places, symbol], (view) => [
      ...(places.length > 0 ? [messageList(places)] : []),
      ...(isEmpty(info)
        ? [note("Nothing is known about this.")]
        : symbolView(view, info, symbol.from, () => list(view, position, places, symbol, info))),
    ]);
    return;
  }
  const targets = targetsOf(info);
  if (targets.length === 1) goToDefinition(view, targets[0], symbol.from);
  else if (targets.length > 1) list(view, position, places, symbol, info);
  else {
    // The place of a definition can be its whole line, which can mention the name again.
    const isHere = info.definitions.length > 0;
    const text = isHere ? "The definition is in this line." : "No definition was found.";
    show([symbol], () => [note(text)]);
  }
}

/** Lets the user choose among the definitions, in place of what is shown about the symbol. */
function list(
  view: EditorView,
  position: number,
  places: readonly Place[],
  symbol: Span,
  info: SymbolInfo,
) {
  const tooltip = tooltipAt(view.state, position, [symbol], (view) => [
    definitionList(view, targetsOf(info), symbol.from),
  ]);
  view.dispatch({ effects: [setPopup.of({ places, symbol, tooltip }), closeHoverTooltips] });
}

function isEmpty(info: SymbolInfo): boolean {
  return info.docs === "" && targetsOf(info).length === 0;
}

function note(text: string): HTMLElement {
  const note = document.createElement("div");
  note.className = "cm-note";
  note.textContent = text;
  return note;
}

function close(view: EditorView): boolean {
  if (!view.state.field(popupField)) return false;
  view.dispatch({ effects: setPopup.of(null) });
  return true;
}

/** Nobody sees it, though it would come back with its place. */
function closeScrolledAway(view: EditorView) {
  const { tooltip, symbol } = view.state.field(popupField) ?? {};
  if (tooltip) {
    // CodeMirror moves a tooltip far above the page while its place is off the screen.
    const box = getTooltip(view, tooltip)?.dom.getBoundingClientRect();
    if (box && box.bottom <= 0) close(view);
  } else if (symbol && !isOnScreen(view, symbol.from)) {
    close(view);
  }
}

function isSame(a: Span | null | undefined, b: Span): boolean {
  return a?.from === b.from && a.to === b.to;
}

/**
 * Shows what there is to know where a finger taps, and leaves the keyboard away for that. A second
 * tap in the same place goes on to edit the text, and one elsewhere only closes what is open. While
 * the user is editing, a tap on a name only moves the cursor.
 */
function tap(event: MouseEvent, view: EditorView): boolean {
  closeScrolledAway(view);
  const { state } = view;
  const popup = state.field(popupField);
  const range = textUnder(view, event.clientX, event.clientY);
  const places = range ? placesBetween(state, ...range) : [];
  const name = view.hasFocus ? null : nameUnder(view, event.clientX, event.clientY);
  if (places.length === 0 && !name) {
    if (!close(view)) return false;
  } else {
    const isSecond =
      places.every((place) => popup?.places.includes(place)) &&
      (!name || isSame(popup?.symbol, name));
    if (isSecond) {
      close(view);
      return false;
    }
    void open(view, startOfRow(view, name ? name.from : range![0]), places, name);
  }
  if (view.hasFocus) return false;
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

/** The name that a finger hits, if the server can be asked about it. */
function nameUnder(view: EditorView, x: number, y: number): Span | null {
  const { state } = view;
  if (!state.field(lookUps)) return null;
  const name = nameAt(state, view.posAtCoords({ x, y }, false), true);
  const start = name && view.coordsAtPos(name.from, 1);
  const end = name && view.coordsAtPos(name.to, -1);
  if (!start || !end || y < start.top || y > end.bottom) return null;
  // One that wraps begins and ends in different rows.
  const isBeside = x < start.left - NAME_MARGIN || x > end.right + NAME_MARGIN;
  return isBeside && start.top === end.top ? null : name;
}

/** What the mouse points at: the messages, and what the server knows, one below the other. */
function hover(): Extension {
  return [
    hoverTooltip(
      (view, position, side) => {
        closeScrolledAway(view);
        const { state } = view;
        const from = side < 0 ? position - 1 : position;
        const opened = state.field(popupField)?.places ?? [];
        const places = placesBetween(state, from, from + 1).filter(
          (place) => !opened.includes(place),
        );
        if (places.length === 0) return null;
        return tooltipAt(state, startOfRow(view, from), places, () => [messageList(places)]);
      },
      { hideOn: (transaction) => movesOn(transaction) || changesDiagnostics(transaction) },
    ),
    hoverTooltip(
      async (view, position, side) => {
        const { state } = view;
        const from = side < 0 ? position - 1 : position;
        const symbol = state.field(lookUps) && symbolAt(state, from);
        if (!symbol || isSame(state.field(popupField)?.symbol, symbol)) return null;
        const info = await lookUp(view, symbol);
        if (view.state.doc !== state.doc || isEmpty(info)) return null;
        const row = startOfRow(view, symbol.from);
        return tooltipAt(state, row, [symbol], (view) =>
          symbolView(view, info, symbol.from, () => list(view, row, [], symbol, info)),
        );
      },
      { hideOn: movesOn },
    ),
  ];
}

const isMac = /Mac/.test(navigator.platform);

/** Goes to the definition of what is clicked with Cmd, or Ctrl outside macOS. */
function click(event: MouseEvent, view: EditorView): boolean {
  close(view);
  if (event.button !== 0 || !(isMac ? event.metaKey : event.ctrlKey)) return false;
  const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
  if (position === null || !openAt(view, position, "definition")) return false;
  event.preventDefault();
  // The keys pressed next, such as the ones to go back, would go elsewhere otherwise.
  view.focus();
  return true;
}

function atCursor(goal: Goal) {
  return (view: EditorView) => openAt(view, view.state.selection.main.head, goal);
}

function openAt(view: EditorView, position: number, goal: Goal): boolean {
  const { state } = view;
  const symbol = state.field(lookUps) && symbolAt(state, position, true);
  if (!symbol) return false;
  const places = goal === "docs" ? placesBetween(state, symbol.from, symbol.to) : [];
  void open(view, startOfRow(view, symbol.from), places, symbol, goal);
  return true;
}

/**
 * Shows the messages about what is underlined and what the language server knows about the names,
 * under the mouse or on a tap, and goes to their definitions.
 */
export function popups(): Extension {
  const hasMouse = window.matchMedia("(hover: hover)").matches;
  return [
    diagnosticsField,
    lookUps,
    trail,
    popupField,
    keymap.of([
      { key: "Escape", scope: "editor bar", run: close },
      { key: "F12", run: atCursor("definition") },
      { key: "Alt-Enter", run: atCursor("definition") },
      { mac: "Ctrl-Cmd-h", run: atCursor("docs") },
      { key: "Ctrl-Alt-ArrowLeft", scope: "editor bar", run: goBack },
    ]),
    // Not below the keyboard, for which the editor makes room.
    tooltips({ tooltipSpace: (view) => view.scrollDOM.getBoundingClientRect() }),
    hasMouse
      ? [hover(), EditorView.domEventHandlers({ mousedown: click })]
      : EditorView.domEventHandlers({ mousedown: tap }),
  ];
}
