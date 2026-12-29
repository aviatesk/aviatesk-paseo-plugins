import { Annotation, Compartment, EditorState } from "@codemirror/state";
import { EditorView, lineNumbers } from "@codemirror/view";
import type { DiagnosticsInText, Severity } from "../shared/diagnostics";
import type { MessageFromPage, MessageToPage } from "../shared/messages";
import type { SymbolInfo } from "../shared/symbols";
import { bar } from "./bar";
import { changes, setBase } from "./changes";
import { diagnosticJumps } from "./diagnostic-jumps";
import { hiddenIn, setDiagnostics, setHidden } from "./diagnostics";
import { difference } from "./difference";
import { changeForGood, editing, locked } from "./editing";
import { languages } from "./languages";
import { panel, setLookUps } from "./look-up";
import { popups } from "./popup";
import { goToLines, lineAt, revealedLines } from "./reveal";
import { editorTheme } from "./theme";

const SCROLL_REPORT_DELAY_MS = 100;

const themeSlot = new Compartment();
const lockSlot = new Compartment();
/** Marks a change that comes from the panel, which must not go back there as an edit. */
const fromPanel = Annotation.define<true>();
let editor: EditorView | null = null;
let version = 0;
/** What the file was at the base, which may arrive before the file itself. */
let base: string | null = null;
/** These may arrive early as well. */
let found: DiagnosticsInText = { diagnostics: [], text: "" };
let hidden: Severity[] = [];
let canLookUp = false;
let isLocked = false;
/** The questions that the panel has not answered. */
const questions = new Map<number, (info: SymbolInfo) => void>();
/** An answer can come after iOS has loaded the page anew, and must not fit a question of this one. */
let lastQuestion = Date.now();

function post(message: MessageFromPage) {
  window.parent.postMessage(message, "*");
}

function lookUp(line: number, column: number, code: string): Promise<SymbolInfo> {
  const id = ++lastQuestion;
  post({ type: "look up", id, line, column, code });
  return new Promise((resolve) => questions.set(id, resolve));
}

type ShowMessage = Extract<MessageToPage, { type: "show" }>;

function createEditor({ fileExtension, text, theme, topLine }: ShowMessage): EditorView {
  const language = languages.find(({ extensions }) => extensions.includes(fileExtension));
  const state = EditorState.create({
    doc: text,
    extensions: [
      editing(() => post({ type: "save" })),
      bar(),
      EditorView.updateListener.of(({ docChanged, startState, state, transactions }) => {
        if (transactions.some((each) => each.annotation(fromPanel))) return;
        if (docChanged) post({ type: "edited", text: state.doc.toString(), version });
        const severities = hiddenIn(state);
        if (severities !== hiddenIn(startState)) post({ type: "hidden", severities });
      }),
      EditorView.lineWrapping,
      lineNumbers(),
      changes,
      popups(),
      diagnosticJumps(),
      panel.of({ lookUp, open: ({ path, line }) => post({ type: "open", path, line }) }),
      lockSlot.of(isLocked ? locked : []),
      revealedLines,
      themeSlot.of(editorTheme(theme)),
      language ? language.support() : [],
    ],
  });
  const scrollTo = EditorView.scrollIntoView(lineAt(state, topLine).from, {
    y: "start",
    yMargin: 0,
  });
  const view = new EditorView({
    parent: document.body,
    state,
    // Scrolling to the first line would hide the padding above it.
    scrollTo: topLine > 1 ? scrollTo : undefined,
  });
  let timer: number | undefined;
  view.scrollDOM.addEventListener("scroll", () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => reportScroll(view), SCROLL_REPORT_DELAY_MS);
  });
  return view;
}

function reportScroll(view: EditorView) {
  const top = view.lineBlockAtHeight(view.scrollDOM.getBoundingClientRect().top - view.documentTop);
  post({ type: "scrolled", topLine: view.state.doc.lineAt(top.from).number });
}

/** Leaves alone what stays the same, so that the lines on screen keep their place. */
function replaceText(view: EditorView, text: string) {
  const before = view.state.doc.toString();
  // The document holds its line breaks as "\n", whatever the file has.
  const after = view.state.toText(text).toString();
  if (before === after) return;
  changeForGood(view, { changes: difference(before, after), annotations: fromPanel.of(true) });
}

window.addEventListener("message", (event: MessageEvent<MessageToPage>) => {
  if (event.source !== window.parent) return;
  const message = event.data;
  if (message.type === "show") {
    version = message.version;
    if (editor) {
      replaceText(editor, message.text);
    } else {
      editor = createEditor(message);
      editor.dispatch({
        effects: [
          setBase.of(base),
          setDiagnostics.of(found),
          setHidden.of(hidden),
          setLookUps.of(canLookUp),
        ],
        annotations: fromPanel.of(true),
      });
      post({ type: "shown" });
    }
  } else if (message.type === "compare") {
    base = message.base;
    editor?.dispatch({ effects: setBase.of(base) });
  } else if (message.type === "diagnose") {
    found = message.found;
    editor?.dispatch({ effects: setDiagnostics.of(found) });
  } else if (message.type === "hide") {
    hidden = message.severities;
    editor?.dispatch({ effects: setHidden.of(hidden), annotations: fromPanel.of(true) });
  } else if (message.type === "allow") {
    canLookUp = message.lookUps;
    editor?.dispatch({ effects: setLookUps.of(canLookUp) });
  } else if (message.type === "looked up") {
    questions.get(message.id)?.(message.info);
    questions.delete(message.id);
  } else if (message.type === "lock") {
    isLocked = message.isLocked;
    editor?.dispatch({ effects: lockSlot.reconfigure(isLocked ? locked : []) });
  } else if (!editor) {
    return;
  } else if (message.type === "restyle") {
    editor.dispatch({ effects: themeSlot.reconfigure(editorTheme(message.theme)) });
  } else {
    goToLines(editor, message.lineStart, message.lineEnd);
  }
});

post({ type: "ready" });
