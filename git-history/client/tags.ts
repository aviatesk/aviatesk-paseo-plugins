/** The HTML that Paseo draws. Only in lower case, as the "<A>" of "List<A>" is a type. */
const DRAWN =
  "a|article|b|blockquote|br|code|details|div|em|h[1-6]|i|img|li|ol|p|pre|section|strong|summary|table|tbody|td|th|thead|tr|ul";
/** Not the start of a link such as <someone@example.com> or <https://example.com>. */
const TAG = `(?<!\\\\)<(?=/?(?!(?:${DRAWN})[\\s/>])[A-Za-z][A-Za-z0-9-]*[\\s/>])`;
const INLINE_CODE = "(?<!`)(`+)(?!`)(?:(?!\\n\\s*\\n)[^])*?[^`]\\1(?!`)";
const INLINE_CODE_OR_TAG = new RegExp(`${INLINE_CODE}|${TAG}`, "g");

const FENCE = /^(`{3,}(?!.*`)|~{3,})/;
const BULLET = /^([-*+]|\d+[.)])\s+/;

/**
 * Escapes what looks like a tag but is none, such as the "<T>" of "Array<T>". Paseo takes it for
 * HTML that it does not know, and leaves it out.
 */
export function escapeTags(markdown: string): string {
  return splitCode(markdown)
    .map(({ code, text }) =>
      code ? text : text.replace(INLINE_CODE_OR_TAG, (found) => (found === "<" ? "\\<" : found)),
    )
    .join("\n");
}

interface Part {
  code: boolean;
  text: string;
}

/** Tells the lines of code blocks from the others. */
function splitCode(markdown: string): Part[] {
  const parts: Part[] = [];
  /** The columns where the texts of the open list items start. */
  let items: number[] = [];
  let fence = "";
  let code = false;
  let afterBlank = true;
  for (const line of markdown.split("\n")) {
    const text = line.trimStart();
    if (fence) {
      if (text.startsWith(fence)) fence = "";
    } else if (text) {
      const indent = line.slice(0, -text.length).replace(/\t/g, "    ").length;
      const bullet = BULLET.exec(text);
      if (afterBlank || bullet) items = items.filter((column) => column <= indent);
      // Four spaces make code, but not within a paragraph, and in a list they count from its text.
      code = (afterBlank || code) && indent - (items.at(-1) ?? 0) >= 4;
      if (!code) {
        fence = FENCE.exec(text)?.[0] ?? "";
        code = fence !== "";
        if (bullet) items.push(indent + bullet[0].length);
      }
    }
    afterBlank = !text;
    const last = parts.at(-1);
    if (last?.code === code) last.text += `\n${line}`;
    else parts.push({ code, text: line });
  }
  return parts;
}
