import { StringStream, type StreamParser } from "@codemirror/streamparser";
import type { Parser } from "@lezer/common";
import { highlightTree, Tag, tagHighlighter, tags } from "@lezer/highlight";
import type { CodePiece, Highlight, SyntaxRole } from "../shared/syntax";
import { syntaxRoles } from "./roles.ts";

const TAB_SIZE = 4;
const INDENT_UNIT = 2;

const highlighter = tagHighlighter(syntaxRoles.map(({ tag, role }) => ({ tag, class: role })));

/** For the grammars of Lezer, on which CodeMirror's own languages are built. */
export function lezerHighlight(parser: Parser): Highlight {
  return (code) =>
    inPieces(code, (paint) => {
      highlightTree(parser.parse(code), highlighter, (from, to, roles) => {
        paint(from, to, strongest(roles));
      });
    });
}

/**
 * For the grammars of `@codemirror/legacy-modes`, which read line by line. CodeMirror's own
 * `StreamLanguage` for them would bring the whole editor along.
 */
export function legacyHighlight<State>(parser: StreamParser<State>): Highlight {
  return (code) =>
    inPieces(code, (paint) => {
      const state = parser.startState?.(INDENT_UNIT) as State;
      // Without the line breaks, "\r" included: the TOML grammar never gets past one in a string.
      for (const { 0: line, index } of code.matchAll(/^.*/gm)) {
        const stream = new StringStream(line, TAB_SIZE, INDENT_UNIT);
        if (stream.eol()) parser.blankLine?.(state, INDENT_UNIT);
        while (!stream.eol()) {
          stream.start = stream.pos;
          const name = parser.token(stream, state);
          const role = name && roleOf(name);
          if (role) paint(index + stream.start, index + stream.pos, role);
        }
      }
    });
}

type Paint = (from: number, to: number, role: SyntaxRole) => void;

/** The pieces make up the whole code: what is not painted is plain. */
function inPieces(code: string, highlight: (paint: Paint) => void): CodePiece[] {
  const pieces: CodePiece[] = [];
  let end = 0;
  highlight((from, to, role) => {
    if (from > end) pieces.push({ text: code.slice(end, from) });
    pieces.push({ text: code.slice(from, to), role });
    end = to;
  });
  if (end < code.length) pieces.push({ text: code.slice(end) });
  return pieces;
}

/** Of several roles the last one in the list counts, as in the editor's style sheet. */
function strongest(roles: string): SyntaxRole {
  if (!roles.includes(" ")) return roles as SyntaxRole;
  const names = roles.split(" ");
  return syntaxRoles.findLast(({ role }) => names.includes(role))!.role;
}

/** The names of legacy modes that are not those of Lezer's tags. */
const legacyTags: Record<string, Tag> = { property: tags.propertyName };

function roleOf(name: string): SyntaxRole | null {
  const tag = legacyTags[name] ?? (tags as Record<string, unknown>)[name];
  return tag instanceof Tag ? (highlighter.style([tag]) as SyntaxRole | null) : null;
}
