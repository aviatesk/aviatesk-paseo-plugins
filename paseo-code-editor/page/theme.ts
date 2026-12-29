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

/** Paseo's own colors for these are made for text, and look gray in so thin a line. */
const severityColors = {
  light: { error: "#e5261f", warning: "#d98c00" },
  dark: { error: "#f4606c", warning: "#e5b567" },
};

const monospace = "ui-monospace, SFMono-Regular, Menlo, monospace";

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
  const { error, warning } = severityColors[appearance];
  const colors = syntaxColors[appearance];
  return [
    EditorView.theme(
      {
        "&": {
          height: "100%",
          backgroundColor: theme.background,
          color: colors.plain,
          fontSize: `${theme.fontSize.code}px`,
        },
        ".cm-scroller": {
          fontFamily: monospace,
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
        ".cm-diagnostic": {
          textDecorationLine: "underline",
          textDecorationStyle: "wavy",
          textDecorationThickness: "1px",
          textDecorationSkipInk: "none",
          textDecorationColor: theme.mutedForeground,
        },
        ".cm-diagnostic-error": { textDecorationColor: error },
        ".cm-diagnostic-warning": { textDecorationColor: warning },
        ".cm-diagnostic-hint": { textDecorationStyle: "dotted" },
        ".cm-tooltip": {
          border: `1px solid ${theme.border}`,
          borderRadius: "6px",
          backgroundColor: theme.background,
          color: theme.foreground,
          boxShadow: "0 2px 8px #00000033",
        },
        ".cm-asked": { borderRadius: "3px", backgroundColor: theme.highlight },
        // Where there is less room, the texts get shorter, and the way to the definition stays.
        ".cm-popup, .cm-tooltip-hover": {
          display: "flex",
          flexDirection: "column",
          boxSizing: "border-box",
          maxWidth: "min(92vw, 520px)",
          font: `${theme.fontSize.base}px/1.4 system-ui, sans-serif`,
          overflowWrap: "anywhere",
        },
        // What the mouse shows about a place comes in several of them, which share the room.
        ".cm-popup.cm-tooltip-section": { display: "contents" },
        ".cm-popup > *": { boxSizing: "border-box", flexShrink: 0, padding: "8px 12px" },
        ".cm-popup > :not(:first-child), .cm-tooltip-section:not(:first-child) > :first-child": {
          borderTop: `1px solid ${theme.border}`,
        },
        ".cm-popup > .cm-messages, .cm-popup > .cm-docs, .cm-popup > .cm-definitions": {
          flexShrink: 1,
          maxHeight: "40vh",
          overflowY: "auto",
        },
        ".cm-popup > .cm-docs": { flexShrink: 1000 },
        // Leaves room for the documentation.
        ".cm-popup:has(.cm-docs) .cm-messages, .cm-tooltip-hover:has(.cm-docs) .cm-messages": {
          maxHeight: "20vh",
        },
        ".cm-messages": { whiteSpace: "pre-wrap" },
        ".cm-note": { color: theme.mutedForeground },
        ".cm-docs > :first-child": { marginTop: 0 },
        ".cm-docs > :last-child": { marginBottom: 0 },
        ".cm-docs p, .cm-docs ul, .cm-docs ol, .cm-docs pre, .cm-docs blockquote": {
          margin: "8px 0",
        },
        ".cm-docs h4": { margin: "12px 0 8px", fontSize: "inherit" },
        ".cm-docs ul, .cm-docs ol": { paddingLeft: "20px" },
        ".cm-docs li > p": { margin: "4px 0" },
        ".cm-docs blockquote": {
          paddingLeft: "10px",
          borderLeft: `2px solid ${theme.border}`,
        },
        ".cm-docs hr": { border: "none", borderTop: `1px solid ${theme.border}` },
        ".cm-docs code, .cm-docs pre, .cm-definitions .cm-definition-title": {
          fontFamily: monospace,
          fontSize: `${theme.fontSize.code}px`,
        },
        ".cm-docs code": { backgroundColor: theme.highlight, borderRadius: "3px" },
        // Long signatures wrap, and sessions and tables scroll.
        ".cm-docs pre": { whiteSpace: "pre", overflowX: "auto" },
        ".cm-docs pre:first-child": { whiteSpace: "pre-wrap" },
        ".cm-definitions": { padding: "4px 0" },
        ".cm-popup button": {
          display: "block",
          boxSizing: "border-box",
          width: "100%",
          padding: "6px 12px",
          border: "none",
          background: "none",
          color: "inherit",
          font: "inherit",
          textAlign: "left",
          touchAction: "manipulation",
        },
        ".cm-popup .cm-definition-link": {
          display: "flex",
          justifyContent: "space-between",
          gap: "12px",
          padding: "10px 12px",
          color: colors.function,
        },
        ".cm-definition-title": {
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        },
        ".cm-definition-link .cm-definition-title": { flex: "none" },
        ".cm-definition-place": {
          minWidth: 0,
          color: theme.mutedForeground,
          fontSize: `${theme.fontSize.sm}px`,
        },
        ".cm-message-code": { color: theme.mutedForeground, fontSize: `${theme.fontSize.sm}px` },
        ".cm-message:not(:first-child)": { marginTop: "8px" },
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
          lineHeight: 1.4,
          whiteSpace: "nowrap",
        },
        // Where there is little room, the number of lines goes first, then the buttons get narrower,
        // then the line goes, and last the counts, of which the worst stay. What goes wraps out of
        // sight, whole.
        ".cm-bar-position, .cm-bar-counts": {
          display: "flex",
          flexWrap: "wrap",
          minWidth: 0,
          // The focus could scroll to what is out of sight otherwise, and leave it there.
          overflow: "clip",
        },
        ".cm-bar-position": { flex: "1 1000 auto", height: "1.4em", columnGap: "0.3em" },
        // Without anything before it, the line would stay, cut off.
        ".cm-bar-position::before": { content: "''", height: "1.4em", marginRight: "-0.3em" },
        // What the counts leave free goes to the left, away from their buttons.
        ".cm-bar-counts": {
          flex: "0 1 auto",
          justifyContent: "flex-end",
          height: "100%",
          padding: "0 4px",
        },
        // Goes before a count does when a fraction of a pixel is missing.
        ".cm-bar-counts::after": { content: "''", width: "1px" },
        ".cm-bar-group": { display: "contents" },
        ".cm-bar [hidden]": { display: "none" },
        ".cm-bar-group::after": {
          content: "''",
          flex: "none",
          width: "1px",
          height: "16px",
          margin: "0 4px",
          backgroundColor: theme.border,
        },
        ".cm-bar-error svg": { color: error },
        ".cm-bar-warning svg": { color: warning },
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
        ".cm-bar .cm-bar-group button": { flexShrink: 1000000, minWidth: "32px" },
        ".cm-bar button:disabled, .cm-bar button[aria-pressed=false]": { opacity: 0.35 },
        ".cm-bar .cm-bar-group .cm-bar-count": {
          flexShrink: 0,
          gap: "3px",
          width: "auto",
          minWidth: 0,
          padding: "0 4px",
          font: "inherit",
          fontVariantNumeric: "tabular-nums",
          lineHeight: 1.4,
        },
        ".cm-bar svg": { width: "18px", height: "18px", strokeWidth: 1.75 },
        ".cm-bar .cm-bar-count svg": { width: "14px", height: "14px" },
        // The sizes of Paseo's own toolbars where there is a mouse.
        "@media (pointer: fine)": {
          ".cm-bar": { height: "36px", padding: "0 5px 0 4px" },
          ".cm-bar input": { height: "26px", fontSize: "inherit" },
          ".cm-bar button": { width: "21px" },
          ".cm-bar .cm-bar-group button": { minWidth: "21px" },
          ".cm-bar svg": { width: "14px", height: "14px", strokeWidth: 1.5 },
          ".cm-popup .cm-definition-link": { padding: "6px 12px" },
          ".cm-popup button:hover": { backgroundColor: theme.highlight },
        },
      },
      { dark },
    ),
    syntaxHighlighting(highlightStyle(colors)),
  ];
}
