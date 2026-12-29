/** Messages between the panel, which runs in the app, and the editor's page in its HtmlFrame. */
import type { DiagnosticsOfFile, Severity } from "./diagnostics";

export interface PageTheme {
  background: string;
  foreground: string;
  mutedForeground: string;
  border: string;
  /** Behind the lines a link or a search result points at. */
  highlight: string;
  /** Paseo's own sizes, which follow its settings. */
  fontSize: { code: number; base: number; sm: number };
}

export type MessageToPage =
  /**
   * The file's text, which replaces what the page shows, edits included. `topLine` only counts for
   * a page that shows nothing yet.
   */
  | {
      type: "show";
      fileExtension: string;
      text: string;
      version: number;
      theme: PageTheme;
      topLine: number;
    }
  /** The text to mark changes against. Null marks none. */
  | { type: "compare"; base: string | null }
  | { type: "diagnose"; found: DiagnosticsOfFile }
  /** The kinds of diagnostics to leave out. */
  | { type: "hide"; severities: Severity[] }
  | { type: "restyle"; theme: PageTheme }
  | { type: "reveal"; lineStart: number; lineEnd: number };

export type MessageFromPage =
  /** The page can take messages. iOS drops a hidden panel's page and loads it anew, so this repeats. */
  | { type: "ready" }
  | { type: "shown" }
  | { type: "scrolled"; topLine: number }
  /** The whole text after an edit, and the version that was edited. */
  | { type: "edited"; text: string; version: number }
  /** The user is done with an edit. */
  | { type: "save" }
  /** The user has shown or hidden a kind of diagnostics. These are all that are hidden now. */
  | { type: "hidden"; severities: Severity[] };
