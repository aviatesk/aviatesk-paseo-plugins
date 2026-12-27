// The build packs this into `client/julia.gen.ts`.
import { highlightTree, tagHighlighter } from "@lezer/highlight";
import { parser } from "@plutojl/lezer-julia";
import type { CodePiece, SyntaxRole } from "../shared/syntax";
import { juliaCalls } from "./julia.ts";
import { syntaxRoles } from "./roles.ts";

const juliaParser = parser.configure({ props: [juliaCalls] });
const highlighter = tagHighlighter(syntaxRoles.map(({ tag, role }) => ({ tag, class: role })));

/** Of several roles the last one in the list counts, as in the editor's style sheet. */
function strongest(roles: string): SyntaxRole {
  if (!roles.includes(" ")) return roles as SyntaxRole;
  const names = roles.split(" ");
  return syntaxRoles.findLast(({ role }) => names.includes(role))!.role;
}

/** The pieces make up the whole code. */
export function highlightJulia(code: string): CodePiece[] {
  const pieces: CodePiece[] = [];
  let end = 0;
  highlightTree(juliaParser.parse(code), highlighter, (from, to, roles) => {
    if (from > end) pieces.push({ text: code.slice(end, from) });
    pieces.push({ text: code.slice(from, to), role: strongest(roles) });
    end = to;
  });
  if (end < code.length) pieces.push({ text: code.slice(end) });
  return pieces;
}
