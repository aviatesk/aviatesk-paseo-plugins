import assert from "node:assert/strict";
import { test } from "node:test";
import { becomes, numberedLines, onDevices } from "./editor.ts";

const lines = numberedLines(400);
for (const number of [50, 150, 250, 350]) lines[number - 1] = `x${number} = Foo.bar(x)`;
const code = lines.join("\n");

onDevices(["phone", "desktop"], (editor) => {
  const { frame, keyboard, press, show, visible } = editor;

  const input = () => frame().locator(".cm-bar input");
  const position = () => frame().locator(".cm-bar .cm-bar-label").first().textContent();
  const matches = () => frame().locator(".cm-match").count();
  const isSearching = () => input().evaluate((field) => field === document.activeElement);
  /** The lines with the current match, as far as it can be seen. */
  const current = async () => {
    const shown = await visible(".cm-line:has(.cm-match-current)");
    return shown.map((line) => line.split(" ")[0]);
  };

  test("finds as typed, in upper or lower case, and not as a pattern", async () => {
    await show(code);
    await press("Find");
    await becomes(isSearching, true);
    await keyboard().type("foo.BAR(");
    await becomes(current, ["x50"]);
    await becomes(position, "1/4");
    await keyboard().type("?");
    await becomes(position, "0/0");
    assert.deepEqual(await editor.posted("edited"), []);
  });

  test("goes through the matches and around", async () => {
    await show(code);
    await press("Find");
    await keyboard().type("foo");
    await press("Next match");
    await becomes(current, ["x150"]);
    await press("Previous match");
    await press("Previous match");
    await becomes(current, ["x350"]);
    await becomes(position, "4/4");
    await keyboard().press("Enter");
    await becomes(current, ["x50"]);
    await keyboard().press("Shift+Enter");
    await becomes(current, ["x350"]);
    // The field keeps the focus, and with it the keyboard of the phone.
    assert.ok(await isSearching());
  });

  test("keeps the match in sight when the keyboard comes up", async () => {
    await show(code);
    await press("Find");
    await keyboard().type("foo");
    await becomes(current, ["x50"]);
    await editor.resize(393, 300);
    await becomes(current, ["x50"]);
  });

  test("starts from what is on the screen", async () => {
    await show(code);
    await editor.scrollTo(2300);
    await press("Find");
    await keyboard().type("foo");
    await becomes(current, ["x150"]);
  });

  test("counts again when the file changes", async () => {
    await show("a = 1\nb = a\n");
    await press("Find");
    await keyboard().type("a");
    await becomes(position, "1/2");
    await show("a = 1\nb = a\nc = a\n");
    await becomes(position, "1/3");
    await press("Close");
    await becomes(matches, 0);
    await becomes(position, "Ln 1 / 4");
  });

  test("goes to a line while its number is typed", async () => {
    await show(code);
    await press("Find");
    await press("Go to line");
    await becomes(isSearching, true);
    assert.equal(await input().getAttribute("inputmode"), "numeric");
    await keyboard().type("37");
    await becomes(() => visible(".cm-revealed"), ["x37 = 37"]);
    await keyboard().type("2");
    await becomes(() => visible(".cm-revealed"), ["x372 = 372"]);
    // Past the end is the last line.
    await keyboard().type("0");
    await becomes(() => visible(".cm-revealed"), ["x400 = 400"]);
    await press("Close");
    await becomes(editor.line, 400);
    assert.equal(await editor.isEditing(), false);
  });
});

onDevices(["desktop"], ({ frame, isEditing, keyboard, ...editor }) => {
  const input = () => frame().locator(".cm-bar input");

  test("has keys, which start from the selected word", async () => {
    await editor.show("first = 1\nsecond = first\n");
    await editor.click("second");
    await keyboard().press("Home");
    await keyboard().press("Shift+End");
    await keyboard().press("ControlOrMeta+f");
    await becomes(() => input().inputValue(), "second = first");
    await keyboard().press("Control+g");
    await becomes(() => input().getAttribute("inputmode"), "numeric");
    await keyboard().type("1");
    await keyboard().press("Enter");
    await becomes(isEditing, true);
    await keyboard().type("x");
    await becomes(
      async () => (await editor.posted("edited")).at(-1)?.text,
      "xfirst = 1\nsecond = first\n",
    );
  });

  test("Escape goes back to the text", async () => {
    await editor.show(code);
    await editor.press("Find");
    await keyboard().type("foo");
    await keyboard().press("Escape");
    await becomes(isEditing, true);
    assert.equal(await input().count(), 0);
  });
});
