import type { BlockLanguage, CodePiece, Highlight } from "../shared/syntax";

const REMEMBERED_BLOCKS = 50;

const loaded = new Map<BlockLanguage, Highlight>();
const remembered = new Map<string, CodePiece[]>();

/** Paseo mounts a block again whenever it is scrolled back into view: parse it only once. */
export function highlighted(language: BlockLanguage, code: string): CodePiece[] {
  const key = `${language.label}\n${code}`;
  const pieces = remembered.get(key) ?? highlightOf(language)(code);
  remembered.delete(key);
  remembered.set(key, pieces);
  if (remembered.size > REMEMBERED_BLOCKS) {
    const [oldest] = remembered.keys();
    remembered.delete(oldest);
  }
  return pieces;
}

/** Setting up a grammar takes a moment, so it waits for the first block in the language. */
function highlightOf(language: BlockLanguage): Highlight {
  let highlight = loaded.get(language);
  if (!highlight) {
    highlight = language.loadHighlight();
    loaded.set(language, highlight);
  }
  return highlight;
}
