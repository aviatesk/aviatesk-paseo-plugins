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

const changeColors = {
  light: { added: "#50a14f", modified: "#4078f2", deleted: "#e45649" },
  dark: { added: "#98c379", modified: "#61afef", deleted: "#e06c75" },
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
  const { added, modified, deleted } = changeColors[appearance];
  return [
    EditorView.theme(
      {
        "&": {
          height: "100%",
          backgroundColor: theme.background,
          color: syntaxColors[appearance].plain,
          fontSize: `${theme.fontSize.code}px`,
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
        ".cm-changes": { width: "6px" },
        ".cm-changes .cm-gutterElement": { position: "relative" },
        ".cm-added": { borderLeft: `3px solid ${added}` },
        ".cm-modified": { borderLeft: `3px solid ${modified}` },
        // A triangle that points at the place between two lines where others were.
        ".cm-deleted-above::before, .cm-deleted-below::after": {
          content: "''",
          position: "absolute",
          left: 0,
          border: "4px solid transparent",
          borderLeft: `6px solid ${deleted}`,
          borderRight: "none",
        },
        ".cm-deleted-above::before": { top: "-4px" },
        ".cm-deleted-below::after": { bottom: "-4px" },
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
          font: `${theme.fontSize.sm}px system-ui, sans-serif`,
        },
        ".cm-bar-label": {
          padding: "0 8px",
          color: theme.mutedForeground,
          fontVariantNumeric: "tabular-nums",
          whiteSpace: "nowrap",
        },
        ".cm-bar-label:first-child": { flex: 1 },
        ".cm-bar-added": { color: added },
        ".cm-bar-deleted": { color: deleted },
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
          fontSize: `${theme.fontSize.base}px`,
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
        ".cm-bar svg": { width: "18px", height: "18px", strokeWidth: 1.75 },
        // The sizes of Paseo's own toolbars where there is a mouse.
        "@media (pointer: fine)": {
          ".cm-bar": { height: "36px", padding: "0 5px 0 4px" },
          ".cm-bar input": { height: "26px", fontSize: "inherit" },
          ".cm-bar button": { width: "21px" },
          ".cm-bar svg": { width: "14px", height: "14px", strokeWidth: 1.5 },
        },
      },
      { dark },
    ),
    syntaxHighlighting(highlightStyle(syntaxColors[appearance])),
  ];
}
