import { toml } from "@codemirror/legacy-modes/mode/toml";
import { legacyHighlight } from "../highlight.ts";

export const highlight = legacyHighlight(toml);
