import { highlightingFor, language } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { highlightCode } from "@lezer/highlight";
import { lexer, type Token, type Tokens } from "marked";

/** What documentation calls code in the language of the file. A "jldoctest" shows a session. */
const OWN_CODE = /^(julia|jl|jldoctest)\b/;

/** Draws the Markdown. Links are only text, since Paseo lets a page open none. */
export function drawMarkdown(text: string, state: EditorState): Node[] {
  return drawAll(lexer(text), state);
}

function drawAll(tokens: Token[], state: EditorState): Node[] {
  return tokens.flatMap((token) => draw(token, state));
}

function draw(token: Token, state: EditorState): Node[] {
  const inside = () => drawAll((token as Tokens.Generic).tokens ?? [], state);
  switch (token.type) {
    case "space":
    case "def":
      return [];
    case "heading":
      return [element("h4", ...inside())];
    case "paragraph":
      return [element("p", ...inside())];
    case "blockquote":
      return [element("blockquote", ...inside())];
    case "hr":
      return [element("hr")];
    case "code":
      return [element("pre", ...drawCode(token as Tokens.Code, state))];
    case "list": {
      const { ordered, start, items } = token as Tokens.List;
      const list = element(ordered ? "ol" : "ul");
      if (ordered && start) (list as HTMLOListElement).start = start;
      list.append(...items.map((item) => element("li", ...drawAll(item.tokens, state))));
      return [list];
    }
    case "strong":
    case "em":
    case "del":
      return [element(token.type, ...inside())];
    case "codespan":
      return [element("code", token.text)];
    case "br":
      return [element("br")];
    case "link":
      return inside();
    case "text":
    case "escape":
      return (token as Tokens.Text).tokens ? inside() : [document.createTextNode(token.text)];
    case "table":
      return [element("pre", token.raw.trimEnd())];
    default:
      return [document.createTextNode(token.raw)];
  }
}

function drawCode({ text, lang }: Tokens.Code, state: EditorState): (Node | string)[] {
  const parser = state.facet(language)?.parser;
  if (!parser || !OWN_CODE.test(lang ?? "")) return [text];
  const pieces: (Node | string)[] = [];
  const highlighter = {
    style: (tags: Parameters<typeof highlightingFor>[1]) => highlightingFor(state, tags),
  };
  const put = (text: string, classes: string) => {
    const piece = element("span", text);
    piece.className = classes;
    pieces.push(classes ? piece : text);
  };
  highlightCode(text, parser.parse(text), highlighter, put, () => pieces.push("\n"));
  return pieces;
}

function element(name: string, ...content: (Node | string)[]): HTMLElement {
  const element = document.createElement(name);
  element.append(...content);
  return element;
}
