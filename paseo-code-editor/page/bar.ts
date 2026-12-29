import type { Extension } from "@codemirror/state";
import {
  type Command,
  type EditorView,
  getPanel,
  keymap,
  type Panel,
  runScopeHandlers,
  showPanel,
  type ViewUpdate,
} from "@codemirror/view";
import type { Severity } from "../shared/diagnostics";
import { changesIn, nextChange, previousChange } from "./changes";
import { nextDiagnostic, previousDiagnostic } from "./diagnostic-jumps";
import { diagnosticsIn, hiddenIn, toggleSeverity } from "./diagnostics";
import type { LineChange } from "./line-changes";
import { goToLines, startOnScreen } from "./reveal";
import { currentMatch, nextMatch, previousMatch, search, searchResults } from "./search";
import { canGoBack, goBack } from "./trail";

type Mode = "position" | "search" | "line";

interface Bar extends Panel {
  open(mode: Mode): void;
}

/** What the bar holds in one of its modes. */
interface Content {
  elements: HTMLElement[];
  input?: HTMLInputElement;
  update?(update: ViewUpdate): void;
}

/** The line above the text: where the cursor is, or a field to search the file or go to a line. */
export function bar(): Extension {
  return [
    searchResults,
    showPanel.of(createBar),
    keymap.of([
      { key: "Mod-f", scope: "editor bar", run: openIn("search") },
      { key: "Ctrl-g", scope: "editor bar", run: openIn("line") },
    ]),
  ];
}

function openIn(mode: Mode): Command {
  return (view) => {
    (getPanel(view, createBar) as Bar).open(mode);
    return true;
  };
}

const contents: Record<Mode, (view: EditorView, open: (mode: Mode) => void) => Content> = {
  position: positionContent,
  search: searchContent,
  line: lineContent,
};

function createBar(view: EditorView): Bar {
  const dom = document.createElement("div");
  dom.className = "cm-bar";
  let content = positionContent(view, open);
  dom.append(...content.elements);

  function open(mode: Mode) {
    const before = content;
    content = contents[mode](view, open);
    dom.append(...content.elements);
    // The keyboard stays when the focus goes straight from one field to the next.
    content.input?.focus();
    content.input?.select();
    for (const element of before.elements) element.remove();
    if (mode !== "search") search(view, "", 0);
  }

  // The editor only sees the keys pressed in its text.
  window.addEventListener("keydown", (event) => {
    if (view.contentDOM.contains(event.target as Node)) return;
    if (runScopeHandlers(view, event, "bar")) event.preventDefault();
  });

  return { dom, top: true, open, update: (update) => content.update?.(update) };
}

/** Shortens thousands, as Paseo does in its diff. */
const shortCount = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

function shorten(count: number): string {
  return shortCount.format(count).toLowerCase();
}

function positionContent(view: EditorView, open: (mode: Mode) => void): Content {
  const back = button("Back to where the jump started", icons.back, () => goBack(view));
  const readOnly = label();
  readOnly.textContent = "Read-only";

  const line = label("");
  const lines = label("");
  const position = label("cm-bar-label cm-bar-position");
  position.append(line, " ", lines);

  const kinds = severityIcons.map(([severity, icon]) => {
    const toggle = button("", icon, () => toggleSeverity(view, severity));
    toggle.className = `cm-bar-count cm-bar-${severity}`;
    const count = label("");
    toggle.append(count);
    return { severity, toggle, count };
  });
  const found = label("cm-bar-counts");
  found.append(...kinds.map(({ toggle }) => toggle));
  const jumps = [
    button("Previous diagnostic", icons.previousDiagnostic, () => previousDiagnostic(view)),
    button("Next diagnostic", icons.nextDiagnostic, () => nextDiagnostic(view)),
  ];
  const forDiagnostics = group(found, ...jumps);

  const added = label("cm-bar-added");
  const deleted = label("cm-bar-deleted");
  const changed = label();
  changed.append(added, " ", deleted);
  const forChanges = group(
    changed,
    button("Previous change", icons.previous, () => previousChange(view)),
    button("Next change", icons.next, () => nextChange(view)),
  );

  function showPosition() {
    const { doc, selection } = view.state;
    line.textContent = `Ln ${doc.lineAt(selection.main.head).number}`;
    lines.textContent = `/ ${doc.lines}`;
  }
  function showAccess() {
    back.hidden = !canGoBack(view.state);
    readOnly.hidden = !view.state.readOnly;
  }
  function showDiagnostics() {
    const places = diagnosticsIn(view.state);
    const hidden = hiddenIn(view.state);
    for (const { severity, toggle, count } of kinds) {
      const total = places.filter(({ diagnostic }) => diagnostic.severity === severity).length;
      toggle.title = toggle.ariaLabel = `${severity}: ${total}`;
      toggle.ariaPressed = `${!hidden.includes(severity)}`;
      toggle.hidden = total === 0;
      count.textContent = shorten(total);
    }
    const isEmpty = places.every(({ diagnostic }) => hidden.includes(diagnostic.severity));
    for (const jump of jumps) jump.disabled = isEmpty;
    forDiagnostics.hidden = places.length === 0;
  }
  function showChanges() {
    const changes = changesIn(view.state);
    const total = (count: (change: LineChange) => number) =>
      shorten(changes.reduce((sum, change) => sum + count(change), 0));
    added.textContent = `+${total(({ from, to }) => to - from)}`;
    deleted.textContent = `-${total((change) => change.deleted)}`;
    forChanges.hidden = changes.length === 0;
  }
  showPosition();
  showAccess();
  showDiagnostics();
  showChanges();
  return {
    elements: [
      back,
      position,
      readOnly,
      forDiagnostics,
      forChanges,
      button("Find", icons.search, () => open("search")),
    ],
    update: ({ docChanged, selectionSet, startState, state }) => {
      if (docChanged || selectionSet) showPosition();
      showAccess();
      if (diagnosticsIn(startState) !== diagnosticsIn(state)) showDiagnostics();
      if (changesIn(startState) !== changesIn(state)) showChanges();
    },
  };
}

function searchContent(view: EditorView, open: (mode: Mode) => void): Content {
  const { start, selected } = startingPoint(view);
  const input = field("Find", () =>
    search(view, input.value, currentMatch(view.state)?.from ?? start),
  );
  input.enterKeyHint = "search";
  // Opened again during a search, it goes on with that one.
  input.value = selected || view.state.field(searchResults).query;
  onKeys(input, {
    Enter: ({ shiftKey }) => (shiftKey ? previousMatch(view) : nextMatch(view)),
    Escape: () => close(view, open),
  });
  const count = label();
  search(view, input.value, start);

  function update() {
    const { query, matches } = view.state.field(searchResults);
    const match = currentMatch(view.state);
    const position = match ? matches.indexOf(match) + 1 : matches.length === 0 ? 0 : "–";
    count.textContent = query ? `${position}/${matches.length}` : "";
  }
  update();
  return {
    elements: [
      button("Go to line", icons.line, () => open("line")),
      input,
      count,
      button("Previous match", icons.previous, () => previousMatch(view)),
      button("Next match", icons.next, () => nextMatch(view)),
      button("Close", icons.close, () => open("position")),
    ],
    input,
    update,
  };
}

function lineContent(view: EditorView, open: (mode: Mode) => void): Content {
  // The number keyboard of the iPhone has no return key, so every digit counts at once.
  const input = field(`Line 1–${view.state.doc.lines}`, () => {
    // A Japanese input method may give full-width digits.
    const number = Number.parseInt(input.value.normalize("NFKC"), 10);
    if (Number.isNaN(number)) return;
    goToLines(view, number, number);
  });
  input.inputMode = "numeric";
  const leave = () => close(view, open);
  onKeys(input, { Enter: leave, Escape: leave });
  return {
    elements: [
      button("Find", icons.search, () => open("search")),
      input,
      button("Close", icons.close, () => open("position")),
    ],
    input,
  };
}

/** Closes the field from the keyboard, to go on typing in the text. */
function close(view: EditorView, open: (mode: Mode) => void) {
  open("position");
  view.focus();
}

/** A search starts with the selected text if there is any, and otherwise from the cursor. */
function startingPoint(view: EditorView): { start: number; selected: string } {
  const { from, to, head } = view.state.selection.main;
  const start = startOnScreen(view);
  if (start !== head) return { start, selected: "" };
  const selected = view.state.sliceDoc(from, to);
  // The other end of a longer selection may be far off the screen.
  if (selected.includes("\n")) return { start: head, selected: "" };
  return { start: from, selected };
}

function label(className = "cm-bar-label"): HTMLElement {
  const label = document.createElement("span");
  label.className = className;
  return label;
}

/** Numbers along with the buttons that go through what they count. */
function group(...elements: HTMLElement[]): HTMLElement {
  const group = label("cm-bar-group");
  group.append(...elements);
  return group;
}

function field(placeholder: string, onInput: () => void): HTMLInputElement {
  const input = document.createElement("input");
  input.placeholder = placeholder;
  input.ariaLabel = placeholder;
  input.autocomplete = "off";
  input.autocapitalize = "off";
  input.spellcheck = false;
  input.setAttribute("autocorrect", "off");
  input.addEventListener("input", onInput);
  return input;
}

function onKeys(input: HTMLInputElement, keys: Record<string, (event: KeyboardEvent) => void>) {
  input.addEventListener("keydown", (event) => {
    // A key that belongs to an input method; WebKit only tells by the code 229.
    if (event.isComposing || event.keyCode === 229) return;
    const run = keys[event.key];
    if (!run) return;
    event.preventDefault();
    run(event);
  });
}

function button(name: string, icon: string, onPress: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.title = name;
  button.ariaLabel = name;
  button.innerHTML = svg(icon);
  // Leaves the focus, and with it the keyboard, where it is.
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("click", () => {
    // Without the focus, the page would not get the keys pressed next.
    if (!document.hasFocus()) window.focus();
    onPress();
  });
  return button;
}

function svg(icon: string): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="${icon}"/></svg>`;
}

/** Drawn like Paseo's own, which are Lucide's. */
const icons = {
  search: "M3 11a8 8 0 1 0 16 0a8 8 0 1 0-16 0M21 21l-4.3-4.3",
  line: "M4 9h16M4 15h16M10 3 8 21M16 3l-2 18",
  previous: "m5 12 7-7 7 7M12 19V5",
  next: "M12 5v14M19 12l-7 7-7-7",
  // Unlike the arrows, which go through the changes.
  previousDiagnostic: "m18 15-6-6-6 6",
  nextDiagnostic: "m6 9 6 6 6-6",
  back: "m12 19-7-7 7-7M19 12H5",
  close: "M18 6 6 18M6 6l12 12",
};

/** The same as in the "Diagnostics" tab, the worst first. */
const severityIcons: [Severity, string][] = [
  ["error", "M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M15 9l-6 6M9 9l6 6"],
  [
    "warning",
    "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01",
  ],
  ["info", "M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M12 16v-4M12 8h.01"],
  [
    "hint",
    "M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4",
  ],
];
