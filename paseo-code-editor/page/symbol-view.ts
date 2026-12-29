import type { EditorView } from "@codemirror/view";
import type { Definition, SymbolInfo } from "../shared/symbols";
import { drawMarkdown } from "./markdown";
import { goToDefinition } from "./trail";

/** The definitions to go to, without the one where the user is already. */
export function targetsOf({ definitions }: SymbolInfo): Definition[] {
  return definitions.filter(({ isAsked }) => !isAsked);
}

/** The documentation of what is at `origin`, with a way to its definitions below. */
export function symbolView(
  view: EditorView,
  info: SymbolInfo,
  origin: number,
  onList: () => void,
): HTMLElement[] {
  const targets = targetsOf(info);
  const parts = [];
  if (info.docs) {
    const docs = box("cm-docs");
    docs.append(...drawMarkdown(info.docs, view.state));
    parts.push(docs);
  }
  if (targets.length === 1) {
    const [target] = targets;
    const go = row(() => goToDefinition(view, target, origin), "Go to definition", placeOf(target));
    go.classList.add("cm-definition-link");
    parts.push(go);
  } else if (targets.length > 1) {
    const show = row(onList, `Show ${targets.length} definitions`);
    show.classList.add("cm-definition-link");
    parts.push(show);
  }
  return parts;
}

export function definitionList(
  view: EditorView,
  targets: Definition[],
  origin: number,
): HTMLElement {
  const list = box("cm-definitions");
  for (const target of targets) {
    const go = row(() => goToDefinition(view, target, origin), target.code, placeOf(target));
    list.append(go);
  }
  return list;
}

/** Such as "src/Demo.jl:12". Of a path outside the folder only the end tells something. */
function placeOf({ path, line }: Definition): string {
  const parts = path.split("/");
  const isLong = path.startsWith("/") && parts.length > 4;
  return `${isLong ? `…/${parts.slice(-3).join("/")}` : path}:${line}`;
}

function row(onPress: () => void, title: string, detail?: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.append(box("cm-definition-title", title));
  if (detail) button.append(box("cm-definition-place", detail));
  // Leaves the focus, and with it the keyboard, where it is.
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("click", () => {
    // Without the focus, the page would not get the keys pressed next.
    if (!document.hasFocus()) window.focus();
    onPress();
  });
  return button;
}

function box(className: string, text = ""): HTMLElement {
  const box = document.createElement("div");
  box.className = className;
  box.textContent = text;
  return box;
}
