import assert from "node:assert/strict";
import { test } from "node:test";
import { LINE_COLORS, layOut } from "./lanes.ts";

/** Reads "c:a,b", a commit and its parents, newest first. */
const history = (...commits: string[]) =>
  commits.map((commit) => {
    const [sha, parents] = commit.split(":");
    return { sha, parents: parents ? parents.split(",") : [] };
  });

/** Each row as "dot^joining |passing >links": columns, and "^" for a line that comes down. */
const draw = (commits: string[], trunk: string | null = null, max = 9) => {
  const columns = (lanes: { column: number }[]) => lanes.map(({ column }) => column).join("");
  const { rows } = layOut(history(...commits), trunk, max);
  return rows.map(({ dot, above, joining, passing, links }) => {
    const down = above === undefined ? " " : "^";
    return `${dot.column}${down}${columns(joining)} |${columns(passing)} >${columns(links)}`;
  });
};

test("draws a line of commits in one column", () => {
  assert.deepEqual(draw(["c:b", "b:a", "a"]), ["0  | >0", "0^ | >0", "0^ | >"]);
});

test("joins a branch to the line that leads to its fork", () => {
  assert.deepEqual(draw(["f:a", "m:a", "a"]), ["0  | >0", "1  |0 >0", "0^ | >"]);
  const { rows } = layOut(history("f:a", "m:a", "a"), null, 9);
  assert.equal(rows[1].links[0].color, rows[1].dot.color);
});

test("keeps the first column for the trunk, and draws it only from where it starts", () => {
  assert.deepEqual(draw(["g:f", "f:a", "m:a", "a"], "m"), [
    "1  | >1",
    "1^ | >1",
    "0  |1 >0",
    "0^1 | >",
  ]);
  // The branch starts from the trunk's tip.
  assert.deepEqual(draw(["f:m", "m:a", "a"], "m"), ["1  | >0", "0^ | >0", "0^ | >"]);
});

test("gives a merge a line to each parent, and uses free columns again", () => {
  assert.deepEqual(draw(["m:a,b,c", "c:a", "b:a", "a"]), [
    "0  | >012",
    "2^ |01 >0",
    "1^ |0 >0",
    "0^ | >",
  ]);
  assert.deepEqual(draw(["x:a", "u", "y:a", "a"]), ["0  | >0", "1  |0 >", "1  |0 >0", "0^ | >"]);
});

test("gives lines beside each other different colors", () => {
  // One line stays while others come and go.
  const commits = ["long:end", ...Array.from({ length: 20 }, (_, i) => `short${i}`), "end"];
  const { rows } = layOut(history(...commits), null, 9);
  for (const { dot, passing } of rows) {
    assert.ok(passing.every(({ color }) => color !== dot.color));
  }
  assert.equal(new Set(rows.map(({ dot }) => dot.color)).size, LINE_COLORS);
});

test("lets the lines past the last column share it", () => {
  const commits = ["p:1", "q:2", "r:3", "s:4", "1", "2", "3", "4"];
  assert.equal(layOut(history(...commits), null, 3).columns, 3);
  assert.deepEqual(draw(commits, null, 3), [
    "0  | >0",
    "1  |0 >1",
    "2  |01 >2",
    "2^ |01 >2",
    "0^ |12 >",
    "1^ |2 >",
    "2^ | >2",
    "2^ | >",
  ]);
});
