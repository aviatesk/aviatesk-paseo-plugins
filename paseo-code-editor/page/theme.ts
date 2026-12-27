import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { PageTheme } from "../shared/messages";

// Paseo does not tell plugins its syntax colors. These are GitHub's, which it uses by default.
const lightColors = {
  keyword: "#cf222e",
  comment: "#6e7781",
  string: "#0a3069",
  constant: "#0550ae",
  function: "#8250df",
  type: "#953800",
  tag: "#116329",
  match: "#ffdf5d66",
  currentMatch: "#ffb02ecc",
};
const darkColors: typeof lightColors = {
  keyword: "#ff7b72",
  comment: "#8b949e",
  string: "#a5d6ff",
  constant: "#79c0ff",
  function: "#d2a8ff",
  type: "#ffa657",
  tag: "#7ee787",
  match: "#e3b34140",
  currentMatch: "#b8780099",
};

function highlightStyle(colors: typeof lightColors) {
  return HighlightStyle.define([
    { tag: tags.keyword, color: colors.keyword },
    { tag: [tags.comment, tags.meta], color: colors.comment },
    { tag: [tags.string, tags.regexp], color: colors.string },
    {
      tag: [
        tags.literal,
        tags.atom,
        tags.null,
        tags.escape,
        tags.operator,
        tags.propertyName,
        tags.special(tags.bracket),
      ],
      color: colors.constant,
    },
    {
      tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.macroName],
      color: colors.function,
    },
    { tag: [tags.typeName, tags.className], color: colors.type },
    { tag: tags.tagName, color: colors.tag },
  ]);
}

/** Paseo's colors come as any CSS color, so the browser has to resolve them. */
function isDark(color: string): boolean {
  const canvas = document.createElement("canvas").getContext("2d")!;
  canvas.fillStyle = color;
  canvas.fillRect(0, 0, 1, 1);
  const [red, green, blue] = canvas.getImageData(0, 0, 1, 1).data;
  return 0.299 * red + 0.587 * green + 0.114 * blue < 128;
}

export function editorTheme(theme: PageTheme): Extension {
  const dark = isDark(theme.background);
  const colors = dark ? darkColors : lightColors;
  return [
    EditorView.theme(
      {
        "&": {
          height: "100%",
          backgroundColor: theme.background,
          color: theme.foreground,
          fontSize: `${theme.fontSize}px`,
        },
        ".cm-scroller": {
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          lineHeight: "1.45",
        },
        "&.cm-focused": { outline: "none" },
        ".cm-content": { padding: "8px 0 calc(env(safe-area-inset-bottom) + 32px)" },
        ".cm-gutters": {
          backgroundColor: theme.background,
          color: theme.mutedForeground,
          borderRight: `1px solid ${theme.border}`,
        },
        ".cm-revealed": { backgroundColor: theme.highlight },
        ".cm-match": { backgroundColor: colors.match },
        ".cm-match-current, .cm-match-current .cm-match": { backgroundColor: colors.currentMatch },
        ".cm-panels": { backgroundColor: theme.background, color: theme.foreground },
        ".cm-panels-top": { borderBottom: `1px solid ${theme.border}` },
        ".cm-bar": {
          display: "flex",
          alignItems: "center",
          height: "40px",
          padding: "0 4px",
          font: "14px system-ui, sans-serif",
        },
        ".cm-bar-label": {
          padding: "0 8px",
          color: theme.mutedForeground,
          fontVariantNumeric: "tabular-nums",
          whiteSpace: "nowrap",
        },
        ".cm-bar-label:first-child": { flex: 1 },
        ".cm-bar input": {
          flex: 1,
          minWidth: 0,
          height: "30px",
          boxSizing: "border-box",
          padding: "0 8px",
          border: "none",
          borderRadius: "6px",
          outline: "none",
          backgroundColor: theme.highlight,
          color: "inherit",
          font: "inherit",
        },
        ".cm-bar input::placeholder": { color: theme.mutedForeground, opacity: 1 },
        ".cm-bar button": {
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flex: "none",
          width: "40px",
          height: "100%",
          padding: 0,
          border: "none",
          background: "none",
          color: theme.mutedForeground,
          // Tapping twice in a row would zoom in.
          touchAction: "manipulation",
        },
      },
      { dark },
    ),
    syntaxHighlighting(highlightStyle(colors)),
  ];
}
