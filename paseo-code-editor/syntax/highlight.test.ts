import assert from "node:assert/strict";
import { test } from "node:test";
import { StreamLanguage } from "@codemirror/language";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { toml as tomlMode } from "@codemirror/legacy-modes/mode/toml";
import type { Highlight } from "../shared/syntax";
import { blockLanguages } from "./block-languages.ts";
import { highlight as julia } from "./grammars/julia.ts";
import { highlight as toml } from "./grammars/toml.ts";
import { legacyHighlight, lezerHighlight } from "./highlight.ts";

const juliaCode = `# Größe 😀
module A
"""
    area(r::Real) -> Float64
"""
area(r::Real) = π * r^2 # half
@show area(2.0), "r = $(1 + 1)", :sym
end`;

const tomlCode = `# Größe 😀
name = "Foo"
"quoted key" = 'literal'

[deps]
JSON = "682c06a0" # comment

[[extras]]
versions = ["1.2", 3, -4.5, true]
date = 2026-12-27T00:00:00Z
text = """
first "line"

last"""
after = false
`;

function role(highlight: Highlight, code: string, text: string): string | undefined {
  const piece = highlight(code).find((each) => each.text === text);
  assert(piece, `no piece "${text}"`);
  return piece.role;
}

function rolesOfCharacters(highlight: Highlight, code: string) {
  return highlight(code).flatMap(({ text, role }) =>
    Array.from({ length: text.length }, () => role ?? "plain"),
  );
}

test("keeps the whole code, in every language", async () => {
  const codes = [juliaCode, tomlCode, "", "\n", "f(", 'julia> x = "unfinished', "a\r\nb", "[a"];
  codes.push('a = """\r\nb\r\n\r\n"""\r\n', "a = '''\nunfinished");
  for (const { grammar } of blockLanguages) {
    const { highlight } = (await import(`../${grammar}`)) as { highlight: Highlight };
    for (const code of codes) {
      const text = highlight(code)
        .map((piece) => piece.text)
        .join("");
      assert.equal(text, code);
    }
  }
});

test("tells the parts of Julia code apart", () => {
  assert.equal(role(julia, juliaCode, "# Größe 😀"), "comment");
  assert.equal(role(julia, juliaCode, "module"), "keyword");
  assert.equal(role(julia, juliaCode, "area"), "function");
  assert.equal(role(julia, juliaCode, "Real"), "type");
  assert.equal(role(julia, juliaCode, "2.0"), "constant");
  assert.equal(role(julia, juliaCode, "@show"), "function");
});

test("gives a piece one role", () => {
  const code = "struct A{T<:Real} end; x::Vector{Int}; :(a + b); r\"a\"i";
  const roles = julia(code).map((piece) => piece.role);
  assert(roles.every((each) => !each?.includes(" ")));
});

test("colors TOML as the editor does", () => {
  const editor = lezerHighlight(StreamLanguage.define(tomlMode).parser);
  assert.equal(role(toml, tomlCode, '"682c06a0"'), "string");
  assert.equal(role(toml, tomlCode, "[deps]"), "constant");
  assert.deepEqual(rolesOfCharacters(toml, tomlCode), rolesOfCharacters(editor, tomlCode));
});

test("leaves tokens plain whose names mean no color", () => {
  const code = 'echo "hello" # comment';
  const editor = lezerHighlight(StreamLanguage.define(shell).parser);
  assert.deepEqual(
    rolesOfCharacters(legacyHighlight(shell), code),
    rolesOfCharacters(editor, code),
  );
});
