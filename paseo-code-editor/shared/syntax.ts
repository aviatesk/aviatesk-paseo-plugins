/** What a piece of code is, as far as its color goes. */
export type SyntaxRole =
  | "keyword"
  | "comment"
  | "string"
  | "constant"
  | "function"
  | "type"
  | "tag"
  | "operator";

/** A piece of code in one color. Without a role it is plain. */
export interface CodePiece {
  text: string;
  role?: SyntaxRole;
}

export type Highlight = (code: string) => CodePiece[];

/** A language whose code blocks in the chat the plugin draws. */
export interface BlockLanguage {
  /** What a block's fence may say. */
  names: string[];
  label: string;
  loadHighlight: () => Highlight;
}

// Paseo does not tell plugins its syntax colors. These are those of "One", its default.
export const syntaxColors: Record<"light" | "dark", Record<SyntaxRole | "plain", string>> = {
  light: {
    plain: "#383a42",
    keyword: "#a626a4",
    comment: "#a0a1a7",
    string: "#50a14f",
    constant: "#986801",
    function: "#4078f2",
    type: "#c18401",
    tag: "#e45649",
    operator: "#0184bc",
  },
  dark: {
    plain: "#abb2bf",
    keyword: "#c678dd",
    comment: "#5c6370",
    string: "#98c379",
    constant: "#d19a66",
    function: "#61afef",
    type: "#e5c07b",
    tag: "#e06c75",
    operator: "#56b6c2",
  },
};
