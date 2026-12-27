import { type Tag, tags } from "@lezer/highlight";
import type { SyntaxRole } from "../shared/syntax";

/** What the grammars' tags mean for the color, in the editor as in the chat. */
export const syntaxRoles: { tag: Tag | readonly Tag[]; role: SyntaxRole }[] = [
  { tag: tags.keyword, role: "keyword" },
  { tag: [tags.comment, tags.meta], role: "comment" },
  { tag: [tags.string, tags.regexp], role: "string" },
  {
    tag: [
      tags.literal,
      tags.atom,
      tags.null,
      tags.escape,
      tags.propertyName,
      tags.special(tags.bracket),
    ],
    role: "constant",
  },
  {
    tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.macroName],
    role: "function",
  },
  { tag: [tags.typeName, tags.className], role: "type" },
  { tag: tags.tagName, role: "tag" },
  { tag: tags.operator, role: "operator" },
];
