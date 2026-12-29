import assert from "node:assert/strict";
import { test } from "node:test";
import { becomes, numberedLines, onDevices, stays } from "./editor.ts";

const before = numberedLines(300);
/** Modifies lines 10 and 11, adds 151 and 152, and deletes some before 203 and at the end. */
const after = before
  .with(9, "modified")
  .with(10, "modified too")
  .toSpliced(298, 2)
  .toSpliced(199, 3)
  .toSpliced(150, 0, "new", "new too");
const places = [10, 151, 202, after.length + 1];

const fileOf = (lines: string[]) => `${lines.join("\n")}\n`;

onDevices(["phone", "desktop"], (editor) => {
  const { counts, frame, line, press, send, show } = editor;

  const marked = (kind: string) => frame().locator(`.cm-gutterElement.cm-${kind}`).count();

  test("marks and counts the lines that differ from the base", async () => {
    await show("a\nB\nc\nnew\ne");
    await stays(counts, []);
    await send({ type: "compare", base: "gone\na\nb\nc\ne" });
    await becomes(counts, ["+2 -2"]);
    assert.equal(await marked("added"), 1);
    assert.equal(await marked("modified"), 1);
    assert.equal(await marked("deleted-above"), 1);
    await send({ type: "compare", base: null });
    await becomes(counts, []);
    assert.equal(await marked("added"), 0);
  });

  test("goes through the changes and around", async () => {
    await show(fileOf(after));
    await send({ type: "compare", base: fileOf(before) });
    await becomes(counts, ["+4 -7"]);
    for (const place of [...places, places[0]!]) {
      await press("Next change");
      await becomes(line, place);
    }
    await becomes(() => editor.visible(".cm-revealed"), ["modified", "modified too"]);
    for (const place of places.toReversed()) {
      await press("Previous change");
      await becomes(line, place);
    }
    await stays(editor.isEditing, false);
  });

  test("starts from the screen when the cursor is not on it", async () => {
    await show(fileOf(after));
    await send({ type: "compare", base: fileOf(before) });
    await press("Next change");
    await becomes(line, places[0]!);
    await editor.scrollTo(3300);
    await press("Next change");
    await becomes(line, places[2]!);
  });

  test("follows edits", async () => {
    await show("a\nb");
    await send({ type: "compare", base: "a\nb" });
    await stays(counts, []);
    await editor.click("a");
    await becomes(editor.isEditing, true);
    await editor.keyboard().insertText("x");
    await becomes(counts, ["+1 -1"]);
    await editor.keyboard().press("Backspace");
    await becomes(counts, []);
  });
});

onDevices(["desktop"], ({ keyboard, line, ...editor }) => {
  test("has keys, in the text and in the search field", async () => {
    await editor.show(fileOf(after));
    await editor.send({ type: "compare", base: fileOf(before) });
    await editor.click("x1 ");
    await keyboard().press("Control+Alt+KeyN");
    await becomes(line, places[0]!);
    await keyboard().press("Control+Alt+KeyP");
    await becomes(line, places.at(-1)!);
    await editor.press("Find");
    await keyboard().press("Control+Alt+KeyN");
    await editor.press("Close");
    await becomes(line, places[0]!);
  });
});
