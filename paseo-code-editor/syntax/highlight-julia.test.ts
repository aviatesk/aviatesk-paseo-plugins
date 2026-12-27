import assert from "node:assert/strict";
import { test } from "node:test";
import { highlightJulia } from "./highlight-julia.ts";

const code = `# Größe 😀
module A
"""
    area(r::Real) -> Float64
"""
area(r::Real) = π * r^2 # half
@show area(2.0), "r = $(1 + 1)", :sym
end`;

function role(text: string): string | undefined {
  const piece = highlightJulia(code).find((each) => each.text === text);
  assert(piece, `no piece "${text}"`);
  return piece.role;
}

test("keeps the whole code", () => {
  for (const text of [code, "", "\n", "f(", 'julia> x = "unfinished', "a\r\nb"]) {
    assert.equal(
      highlightJulia(text)
        .map((piece) => piece.text)
        .join(""),
      text,
    );
  }
});

test("tells the parts of the code apart", () => {
  assert.equal(role("# Größe 😀"), "comment");
  assert.equal(role("module"), "keyword");
  assert.equal(role("area"), "function");
  assert.equal(role("Real"), "type");
  assert.equal(role("2.0"), "constant");
  assert.equal(role("@show"), "function");
});

test("gives a piece one role", () => {
  const roles = highlightJulia("struct A{T<:Real} end; x::Vector{Int}; :(a + b); r\"a\"i").map(
    (piece) => piece.role,
  );
  assert(roles.every((each) => !each?.includes(" ")));
});
