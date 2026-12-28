/** The narrowest width that messages are commonly wrapped at. */
const WRAP_WIDTH = 72;
const BULLET = /^\s*([-*+•]|\d+[.)])\s+/;
/** A line such as "Co-Authored-By: …", which stands on its own. */
const TRAILER = /^[A-Za-z][\w-]*: /;
const FENCE = /^\s*(```|~~~)/;
/** Japanese and Chinese lines have no spaces, so where they were wrapped cannot be told. */
const CJK = /[\u3000-\u9fff\uff00-\uffef]/;

/**
 * Joins the lines that were broken only to keep the message within 72 columns or more, as they
 * would break a second time on a phone. Lists, code and short lines keep their breaks.
 */
export function reflow(message: string): string {
  const lines: string[] = [];
  let previous = "";
  let indent = 0;
  let code = false;
  let fenced = false;
  for (const line of message.split("\n").map((text) => text.trimEnd())) {
    const fence = FENCE.test(line);
    if (!fenced && !fence && !code && continues(previous, line, indent)) {
      lines[lines.length - 1] += ` ${line.trimStart()}`;
    } else {
      lines.push(line);
      const bullet = BULLET.exec(line);
      indent = (bullet ?? /^\s*/.exec(line))![0].length;
      // Commands and other examples are indented, often by only two spaces.
      code = !bullet && indent > 0;
    }
    if (fence) fenced = !fenced;
    previous = fence ? "" : line;
  }
  return lines.join("\n");
}

/** Whether `line` goes on with the text of `previous`, whose block is indented by `indent`. */
function continues(previous: string, line: string, indent: number): boolean {
  if (!previous || !line || BULLET.test(line) || TRAILER.test(line)) return false;
  const text = line.trimStart();
  if (line.length - text.length !== indent) return false;
  if (CJK.test(previous.slice(-1)) || CJK.test(text[0])) return false;
  // The next word did not fit any more: the break is there because of the width.
  return previous.length + 1 + text.split(" ", 1)[0].length > WRAP_WIDTH;
}
