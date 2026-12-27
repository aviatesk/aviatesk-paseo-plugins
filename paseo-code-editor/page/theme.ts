import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { PageTheme } from "../shared/messages";
import { syntaxColors, type SyntaxRole } from "../shared/syntax";
import { syntaxRoles } from "../syntax/roles";

/** Some syntax colors can hardly be read on the background of the current match. */
const matchColors = {
  light: { match: "#ffdf5d66", current: "#ffb02ecc", currentText: "#000000" },
  dark: { match: "#e3b34140", current: "#b8780099", currentText: "#ffffff" },
};

function highlightStyle(colors: Record<SyntaxRole, string>) {
  return HighlightStyle.define(syntaxRoles.map(({ tag, role }) => ({ tag, color: colors[role] })));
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
  const appearance = dark ? "dark" : "light";
  return [
    EditorView.theme(
      {
        "&": {
          height: "100%",
          backgroundColor: theme.background,
          color: syntaxColors[appearance].plain,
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
        ".cm-match": { backgroundColor: matchColors[appearance].match },
        ".cm-match-current, .cm-match-current .cm-match": {
          backgroundColor: matchColors[appearance].current,
        },
        ".cm-match-current, .cm-match-current *": { color: matchColors[appearance].currentText },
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
    syntaxHighlighting(highlightStyle(syntaxColors[appearance])),
  ];
}
