import assert from "node:assert/strict";
import { test } from "node:test";
import type { Definition, SymbolInfo } from "../shared/symbols.ts";
import { becomes, diagnose, numberedLines, onDevices, stays } from "./editor.ts";

const code = `area(c) = 3 * c.radius^2

# about demo
function demo(c)
  return area(c) + labl
end
${numberedLines(80).join("\n")}
last = area(x1)
`;
const lines = code.split("\n");

function definition(line: number, column = 1, place: Partial<Definition> = {}): Definition {
  const code = lines[line - 1];
  return { path: "src/Demo.jl", line, column, code, isHere: true, isAsked: false, ...place };
}
const elsewhere = { path: "src/other.jl", code: "area(::Square)", isHere: false };

/** The word that starts at the place that was asked about. */
function wordAt({ line, column }: { line: number; column: number }): string {
  return /^\w*/.exec(lines[line - 1].slice(column - 1))![0];
}

function answers(definitions: Record<string, Definition[]> = {}) {
  return (question: { line: number; column: number }): SymbolInfo => {
    const word = wordAt(question);
    return { docs: word && `About ${word}`, definitions: definitions[word] ?? [] };
  };
}

onDevices(["phone", "desktop"], (editor) => {
  const { allowLookUps, pointAt, popups, posted, send, show } = editor;

  test("shows what the server knows about a name, below the messages", async () => {
    await show(code);
    await send({
      type: "diagnose",
      found: { text: code, diagnostics: [diagnose(code, "labl", "error", "Not defined")] },
    });
    await allowLookUps(answers());
    await pointAt("labl");
    await becomes(async () => (await popups()).flat(), ["Not defined", "About labl"]);
  });

  test("goes to a definition in the file, and back", async () => {
    await show(code);
    await allowLookUps(answers({ demo: [definition(40, 3)] }));
    assert.equal(await editor.button("Back to where the jump started").isVisible(), false);
    await pointAt("demo(c)");
    await becomes(popups, [["About demo", "Go to definition\nsrc/Demo.jl:40"]]);
    await editor.frame().getByRole("button", { name: "Go to definition" }).click();
    await becomes(editor.line, 40);
    await becomes(popups, []);
    await becomes(async () => (await editor.visible(".cm-revealed")).length, 1);
    await stays(editor.isEditing, false);

    await editor.press("Back to where the jump started");
    await becomes(editor.line, 4);
    await becomes(() => editor.visible(".cm-revealed"), ["function demo(c)"]);
    assert.equal(await editor.button("Back to where the jump started").isVisible(), false);
  });

  test("lets the user choose among several definitions", async () => {
    await show(code);
    await allowLookUps(
      answers({
        demo: [
          definition(4, 1, { isAsked: true }),
          definition(1),
          definition(7, 1, { ...elsewhere, path: "/julia/share/julia/base/array.jl" }),
        ],
      }),
    );
    await pointAt("demo(c)");
    // Without the one where the name is.
    await becomes(popups, [["About demo", "Show 2 definitions"]]);
    await editor.frame().getByRole("button", { name: "Show 2 definitions" }).click();
    await becomes(popups, [
      ["area(c) = 3 * c.radius^2\nsrc/Demo.jl:1\narea(::Square)\n…/julia/base/array.jl:7"],
    ]);
    await editor.frame().getByRole("button", { name: "area(::Square)" }).click();
    await becomes(
      () => posted("open"),
      [{ type: "open", path: "/julia/share/julia/base/array.jl", line: 7 }],
    );
    // For when the user comes back.
    await becomes(popups, []);
  });

  test("draws the documentation", async () => {
    await show(code);
    const docs = [
      "```julia\nf(x::Int) :: Int\n```\n\n---\n",
      '# Title\n\nSome *plain* and `code` <b>here</b> with a [`link`](@ref "x").\n',
      "> **Note**\n>\n> First.\n>\n> ```julia\n> g(1)\n> ```\n\nAfter it.\n",
      "- one\n- two\n\n| a | b |\n| - | - |\n| 1 | 2 |\n",
    ].join("\n");
    await allowLookUps(() => ({ docs, definitions: [] }));
    await pointAt("demo(c)");
    await becomes(async () => (await popups()).length, 1);
    const parts = await editor
      .frame()
      .evaluate(() =>
        [...document.querySelector(".cm-docs")!.children].map(
          ({ tagName, textContent }) => `${tagName}: ${textContent}`,
        ),
      );
    assert.deepEqual(parts, [
      "PRE: f(x::Int) :: Int",
      "HR: ",
      "H4: Title",
      "P: Some plain and code <b>here</b> with a link.",
      "BLOCKQUOTE: NoteFirst.g(1)",
      "P: After it.",
      "UL: onetwo",
      "PRE: | a | b |\n| - | - |\n| 1 | 2 |",
    ]);
    // The code has the colors of the editor.
    const colored = editor.frame().locator(".cm-docs pre span[class]");
    assert.ok((await colored.count()) > 0);
  });

  for (const messageLines of [0, 1, 100]) {
    test(`long texts leave the way to the definition in sight (${messageLines})`, async () => {
      await show(code);
      const message = numberedLines(messageLines).join("\n");
      const diagnostics = message ? [diagnose(code, "labl", "error", message)] : [];
      await send({ type: "diagnose", found: { text: code, diagnostics } });
      const docs = numberedLines(200).join("\n\n");
      await allowLookUps(() => ({ docs, definitions: [definition(40)] }));
      await pointAt("labl");
      await becomes(async () => (await popups()).flat().length, message ? 3 : 2);
      await becomes(
        () => editor.visible(".cm-definition-link"),
        ["Go to definitionsrc/Demo.jl:40"],
      );
      const docsHeight = await editor
        .frame()
        .evaluate(() => document.querySelector(".cm-docs")!.clientHeight);
      assert.ok(docsHeight > 60, `The documentation is ${docsHeight} px high`);
      // It is not covered either.
      await editor.frame().getByRole("button", { name: "Go to definition" }).click();
      await becomes(editor.line, 40);
    });
  }

  test("takes no answer to a question from before the page was loaded anew", async () => {
    await show(code);
    await allowLookUps();
    await pointAt("labl");
    await becomes(async () => (await posted("look up")).length, 1);
    const [{ id }] = await posted("look up");
    await editor.load();
    await show(code);
    await allowLookUps();
    await pointAt("demo(c)");
    await becomes(async () => (await posted("look up")).length, 1);
    await send({ type: "looked up", id, info: { docs: "About labl", definitions: [] } });
    await stays(popups, []);
  });

  test("asks nothing while no server can answer", async () => {
    await show(code);
    await pointAt("demo(c)");
    await stays(() => posted("look up"), []);
  });

  test("shows a file that is only there to be read", async () => {
    await send({ type: "lock", isLocked: true });
    await show(code);
    const readOnly = editor.frame().getByText("Read-only");
    assert.equal(await readOnly.isVisible(), true);
    await editor.click("x5 = 5");
    await editor.keyboard().insertText("typed");
    await editor.keyboard().press("Enter");
    await stays(() => posted("edited"), []);
    await editor.press("Find");
    await editor.keyboard().type("last");
    await becomes(() => editor.visible(".cm-match-current"), ["last"]);
    await editor.press("Close");

    await send({ type: "lock", isLocked: false });
    assert.equal(await readOnly.isVisible(), false);
    await editor.click("last");
    await editor.keyboard().insertText("typed");
    await becomes(async () => (await posted("edited")).length, 1);
  });
});

onDevices(["phone"], (editor) => {
  const { allowLookUps, click, isEditing, popups, posted, show } = editor;
  const marked = () => editor.visible(".cm-asked");

  test("a tap on a name asks about it, and a second one edits", async () => {
    await show(code);
    await allowLookUps();
    await click("radius");
    // At once, since the answer can take a moment.
    await becomes(marked, ["radius"]);
    await stays(popups, []);
    assert.equal(await isEditing(), false);
    await click("radius");
    await becomes(isEditing, true);
    await becomes(marked, []);

    // While editing, a tap moves the cursor.
    await click("demo(c)");
    await becomes(editor.line, 4);
    await stays(async () => (await posted("look up")).length, 1);
  });

  test("a tap on anything else edits at once", async () => {
    await show(code);
    await allowLookUps(answers());
    for (const [text, right] of [
      ["function", 0],
      ["about demo", 0],
      ["+ labl", 60],
      ["3 * c", -16],
    ] as const) {
      await click(text, { right });
      await becomes(isEditing, true);
      await editor.frame().evaluate(() => (document.activeElement as HTMLElement).blur());
    }
    assert.deepEqual(await posted("look up"), []);
  });

  test("goes from name to name, and closes with a tap beside them", async () => {
    await show(code);
    await allowLookUps(answers());
    await click("radius");
    await becomes(popups, [["About radius"]]);
    await click("labl");
    await becomes(popups, [["About labl"]]);
    await click("function");
    await becomes(popups, []);
    await stays(isEditing, false);
  });

  test("says so when nothing is known", async () => {
    await show(code);
    await allowLookUps(() => ({ docs: "", definitions: [] }));
    await click("radius");
    await becomes(popups, [["Nothing is known about this."]]);
  });

  test("a late answer does not come back to what was closed", async () => {
    await show(code);
    await allowLookUps();
    await click("radius");
    await becomes(marked, ["radius"]);
    await click("function");
    await becomes(marked, []);
    const [{ id }] = await posted("look up");
    await editor.send({ type: "looked up", id, info: { docs: "Late", definitions: [] } });
    await stays(popups, []);
  });

  test("a tap edits after the name that was asked about has scrolled away", async () => {
    await show(code);
    await allowLookUps();
    await click("radius");
    await becomes(marked, ["radius"]);
    await editor.scrollTo(700);
    await click("= 50", { right: 60 });
    await becomes(isEditing, true);
  });
});

onDevices(["desktop"], (editor) => {
  const { allowLookUps, click, keyboard, movePointerAway, pointAt, popups, posted, show } = editor;

  test("shows the documentation while the mouse is on a name", async () => {
    await show(code);
    await allowLookUps(answers());
    await pointAt("labl");
    await becomes(popups, [["About labl"]]);
    await movePointerAway();
    await becomes(popups, []);
    await pointAt("about demo");
    await stays(popups, []);
  });

  test("a click with the modifier goes to the definition", async () => {
    await show(code);
    await allowLookUps(answers({ area: [definition(8)], labl: [definition(9, 2, elsewhere)] }));
    await keyboard().down("ControlOrMeta");
    await click("area(c) +");
    await becomes(editor.line, 8);
    await click("labl");
    await keyboard().up("ControlOrMeta");
    await becomes(() => posted("open"), [{ type: "open", path: "src/other.jl", line: 9 }]);
    await keyboard().press("Control+Alt+ArrowLeft");
    await becomes(editor.line, 5);
  });

  test("keys ask about the name at the cursor", async () => {
    await show(code);
    await allowLookUps(answers({ labl: [definition(1), definition(4)] }));
    await click("labl");
    await movePointerAway();
    // Also right after the name.
    await keyboard().press("End");
    for (const key of ["F12", "Alt+Enter"]) {
      await keyboard().press(key);
      await becomes(popups, [
        ["area(c) = 3 * c.radius^2\nsrc/Demo.jl:1\nfunction demo(c)\nsrc/Demo.jl:4"],
      ]);
      await keyboard().press("Escape");
      await becomes(popups, []);
    }
    await click("area(c) = 3");
    await movePointerAway();
    await keyboard().press("ArrowDown");
    await keyboard().press("F12");
    await stays(popups, []);
  });

  test("does not go to another line than the definition is in", async () => {
    await show(code);
    await allowLookUps(answers({ labl: [definition(40, 1, { code: "labl = 1" })] }));
    await click("labl");
    await movePointerAway();
    await keyboard().press("F12");
    await becomes(async () => (await posted("look up")).length > 0, true);
    await stays(editor.line, 5);
    // The text from the disk has the line where the server found it.
    await show(code.replace("x34 = 34", "labl = 1"));
    await becomes(() => editor.visible(".cm-asked"), []);
    await keyboard().press("F12");
    await becomes(editor.line, 40);
  });

  test("goes to a definition in the same line, but not to where it is already", async () => {
    await show(code);
    await allowLookUps(({ line, column, code }) => {
      assert.deepEqual([line, code], [1, lines[0]]);
      return { docs: "", definitions: [definition(1, 6, { isAsked: column === 6 })] };
    });
    // In "c.radius".
    await click("c.", { right: -4 });
    await movePointerAway();
    await keyboard().press("F12");
    await becomes(() => editor.visible(".cm-revealed"), [lines[0]]);
    await keyboard().press("F12");
    await becomes(popups, [["The definition is in this line."]]);
  });
});
