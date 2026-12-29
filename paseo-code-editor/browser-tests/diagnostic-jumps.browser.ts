import { test } from "node:test";
import { becomes, diagnose, numberedLines, onDevices, stays } from "./editor.ts";

const lines = numberedLines(60);
const code = lines.join("\n");
const found = {
  text: code,
  diagnostics: [
    // Not in the order of the text.
    diagnose(code, "x50", "error", "Third"),
    diagnose(code, "x5 ", "warning", "First"),
    diagnose(code, "x30", "warning", "Second"),
  ],
};
/** Line 20 is new. */
const base = lines.toSpliced(19, 1).join("\n");

const next = "Next diagnostic";
const previous = "Previous diagnostic";

onDevices(["phone", "desktop"], (editor) => {
  const { messages, press, send, show } = editor;

  test("counts by severity, next to the changes", async () => {
    await show(code);
    await stays(editor.counts, []);
    await send({ type: "diagnose", found });
    await becomes(editor.counts, ["1 2"]);
    await send({ type: "compare", base });
    await becomes(editor.counts, ["1 2", "+1 -0"]);
    await send({ type: "diagnose", found: { text: code, diagnostics: [] } });
    await becomes(editor.counts, ["+1 -0"]);
  });

  test("goes through them in the order of the text, and around", async () => {
    await show(code);
    await send({ type: "diagnose", found });
    for (const message of ["First", "Second", "Third", "First"]) {
      await press(next);
      await becomes(messages, [[message]]);
    }
    for (const message of ["Third", "Second"]) {
      await press(previous);
      await becomes(messages, [[message]]);
    }
    await becomes(editor.line, 30);
    await stays(editor.isEditing, false);
  });

  test("shows a place far into a line that wraps", async () => {
    const args = numberedLines(30, "arg").join(", ");
    const call = `f(${args}, missing)`;
    const wrapped = [...numberedLines(19), call, ...numberedLines(19, "y")].join("\n");
    const diagnostics = [
      diagnose(wrapped, call, "warning", "Outer"),
      diagnose(wrapped, "missing", "info", "Inner"),
      diagnose(wrapped, "y1 ", "info", "After"),
    ];
    // As with the keyboard open.
    await editor.resize(375, 245);
    await show(wrapped);
    await send({ type: "diagnose", found: { text: wrapped, diagnostics } });
    for (const message of [["Outer"], ["Outer", "Inner"], ["After"]]) {
      await press(next);
      await becomes(messages, [message]);
    }
    for (const message of [["Outer", "Inner"], ["Outer"]]) {
      await press(previous);
      await becomes(messages, [message]);
    }
  });

  test("closes the message when something else is shown", async () => {
    await show(code);
    await send({ type: "compare", base });
    await send({ type: "diagnose", found });

    await press(next);
    await becomes(messages, [["First"]]);
    await press("Next change");
    await becomes(messages, []);
    await becomes(editor.line, 20);

    await press(next);
    await becomes(messages, [["Second"]]);
    await send({ type: "reveal", lineStart: 28, lineEnd: 28 });
    await becomes(messages, []);
    await becomes(editor.line, 28);

    await press(previous);
    await becomes(async () => (await messages()).length, 1);
    await press("Find");
    await editor.keyboard().type("x28");
    await becomes(messages, []);
  });
});

onDevices(["desktop"], ({ messages, press, keyboard, ...editor }) => {
  test("has keys, also right after a click on a button", async () => {
    await editor.show(code);
    await editor.send({ type: "diagnose", found });
    await press(next);
    await becomes(messages, [["First"]]);
    await keyboard().press("F8");
    await becomes(messages, [["Second"]]);
    await keyboard().press("Shift+F8");
    await becomes(messages, [["First"]]);
    await keyboard().press("Escape");
    await becomes(messages, []);
  });

  test("has the keys of Zed on a Mac", { skip: process.platform !== "darwin" }, async () => {
    await editor.show(code);
    await editor.send({ type: "diagnose", found });
    await editor.click("x1 ");
    await keyboard().press("Control+Meta+n");
    await becomes(messages, [["First"]]);
    await keyboard().press("Control+Meta+p");
    await becomes(messages, [["Third"]]);
  });
});
