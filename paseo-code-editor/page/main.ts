import { diff } from "@codemirror/merge";
import { Annotation, Compartment, EditorState, type ChangeSpec } from "@codemirror/state";
import { EditorView, lineNumbers } from "@codemirror/view";
import type { MessageFromPage, MessageToPage } from "../shared/messages";
import { bar } from "./bar";
import { changes, setBase } from "./changes";
import { changeForGood, editing } from "./editing";
import { languages } from "./languages";
import { lineAt, reveal, revealedLines } from "./reveal";
import { editorTheme } from "./theme";

const SCROLL_REPORT_DELAY_MS = 100;

const themeSlot = new Compartment();
/** Marks a change that comes from the panel, which must not go back there as an edit. */
const fromPanel = Annotation.define<true>();
let editor: EditorView | null = null;
let version = 0;
/** What the file was at the base, which may arrive before the file itself. */
let base: string | null = null;

function post(message: MessageFromPage) {
  window.parent.postMessage(message, "*");
}

type ShowMessage = Extract<MessageToPage, { type: "show" }>;

function createEditor({ fileExtension, text, theme, topLine }: ShowMessage): EditorView {
  const language = languages.find(({ extensions }) => extensions.includes(fileExtension));
  const state = EditorState.create({
    doc: text,
    extensions: [
      editing(() => post({ type: "save" })),
      bar(),
      EditorView.updateListener.of(({ docChanged, state, transactions }) => {
        if (!docChanged || transactions.some((each) => each.annotation(fromPanel))) return;
        post({ type: "edited", text: state.doc.toString(), version });
      }),
      EditorView.lineWrapping,
      lineNumbers(),
      changes,
      revealedLines,
      themeSlot.of(editorTheme(theme)),
      language ? language.support() : [],
    ],
  });
  const scrollTo = EditorView.scrollIntoView(lineAt(state, topLine).from, { y: "start", yMargin: 0 });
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

/** Only the parts that differ, so that the lines on screen stay in place when the file changes. */
function difference(before: string, after: string): ChangeSpec {
  // A `scanLimit` would give up on a few edits far apart, such as a rename, however small they are.
  return diff(before, after, { timeout: 50 }).map(({ fromA, toA, fromB, toB }) => ({
    from: fromA,
    to: toA,
    insert: after.slice(fromB, toB),
  }));
}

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
      editor.dispatch({ effects: setBase.of(base) });
      post({ type: "shown" });
    }
  } else if (message.type === "compare") {
    base = message.base;
    editor?.dispatch({ effects: setBase.of(base) });
  } else if (!editor) {
    return;
  } else if (message.type === "restyle") {
    editor.dispatch({ effects: themeSlot.reconfigure(editorTheme(message.theme)) });
  } else {
    editor.dispatch(reveal(editor.state, message.lineStart, message.lineEnd));
  }
});

post({ type: "ready" });
