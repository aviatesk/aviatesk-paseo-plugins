const BLANK_LINES = /^(\s*\n)+/;

/** What follows the subject, which is the first paragraph. Empty when nothing does. */
export function bodyOf(message: string): string {
  const [subject] = message.replace(BLANK_LINES, "").split(/\n\s*\n/, 1);
  const rest = message.slice(message.indexOf(subject) + subject.length);
  // Keeps the spaces before the first line, which can be code.
  return rest.replace(BLANK_LINES, "");
}
