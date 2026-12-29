import { test } from "node:test";
import { becomes, diagnose, numberedLines, onDevices, stays } from "./editor.ts";

const code = `area(c) = 3 * c.radius^2

function demo(c)
  unused = 1
  return area(c, 2) + labl
end
`;
const found = {
  text: code,
  diagnostics: [
    diagnose(code, "unused", "info", "Unused"),
    diagnose(code, "area(c, 2)", "warning", "No method"),
    diagnose(code, "(c, 2)", "error", "Inside of it"),
    diagnose(code, "labl", "error", "Not defined"),
  ],
};
const underlined = ["info: unused", "warning: area(c, 2)", "error: (c, 2)", "error: labl"];

const longCall = ["outer(", ...numberedLines(40, "arg"), ")", ...numberedLines(40)].join("\n");
const aboutLongCall = {
  text: longCall,
  diagnostics: [diagnose(longCall, longCall.slice(0, longCall.indexOf(")") + 1), "error", "Outer")],
};

onDevices(["phone", "desktop"], (editor) => {
  const { messages, pointAt, scrollTo, send, show } = editor;

  test("underlines what was found, even before the file arrives", async () => {
    await send({ type: "diagnose", found });
    await show(code);
    await becomes(editor.underlined, underlined);
    await send({ type: "diagnose", found: { text: code, diagnostics: [] } });
    await becomes(editor.underlined, []);
  });

  test("keeps the underlines with their text", async () => {
    await show(code);
    await send({ type: "diagnose", found });
    await show(`# an agent's line\n${code}`);
    await becomes(editor.line, 1);
    await becomes(editor.underlined, underlined);
    await editor.click("# an agent's line");
    await editor.keyboard().type("typed");
    await becomes(async () => (await editor.posted("edited")).length > 0, true);
    await becomes(editor.underlined, underlined);
  });

  test("shows all messages about a place at once", async () => {
    await show(code);
    await send({ type: "diagnose", found });
    await pointAt("(c, 2)");
    await becomes(messages, [["No method", "Inside of it"]]);
  });

  test("shows a message again further down, once it has been scrolled away", async () => {
    await show(longCall);
    await send({ type: "diagnose", found: aboutLongCall });
    await editor.press("Next diagnostic");
    await becomes(messages, [["Outer"]]);
    await scrollTo(480);
    await becomes(messages, []);
    await pointAt("arg32");
    await becomes(messages, [["Outer"]]);
    await scrollTo(0);
    await stays(async () => (await messages()).length <= 1, true);
  });
});

onDevices(["phone"], ({ click, isEditing, messages, pointAt, ...editor }) => {
  test("a tap shows the message, and a second one edits", async () => {
    await editor.show(code);
    await editor.send({ type: "diagnose", found });
    await pointAt("labl");
    await becomes(messages, [["Not defined"]]);
    await stays(isEditing, false);
    await pointAt("unused");
    await becomes(messages, [["Unused"]]);
    await stays(isEditing, false);
    await pointAt("unused");
    await becomes(isEditing, true);
    await becomes(messages, []);
  });

  test("a tap elsewhere only closes the message", async () => {
    await editor.show(code);
    await editor.send({ type: "diagnose", found });
    await pointAt("labl");
    await becomes(messages, [["Not defined"]]);
    await click("function");
    await becomes(messages, []);
    await stays(isEditing, false);
    await click("function");
    await becomes(isEditing, true);
  });

  test("a finger may miss the text a little", async () => {
    await editor.show(code);
    await editor.send({ type: "diagnose", found });
    await pointAt("labl", { right: 24 });
    await becomes(messages, [["Not defined"]]);
    await pointAt("labl", { right: 80 });
    await becomes(messages, []);
  });

  test("typing closes the message", async () => {
    await editor.show(code);
    await editor.send({ type: "diagnose", found });
    await click("function");
    await becomes(isEditing, true);
    await pointAt("labl");
    await becomes(messages, [["Not defined"]]);
    await editor.keyboard().insertText("x");
    await becomes(messages, []);
  });

  test("a message out of sight does not cost a tap", async () => {
    await editor.show(longCall);
    await editor.send({ type: "diagnose", found: aboutLongCall });
    await editor.press("Next diagnostic");
    await becomes(messages, [["Outer"]]);
    await editor.scrollTo(9999);
    await becomes(messages, []);
    await click("x30");
    await becomes(isEditing, true);
  });
});

onDevices(["desktop"], ({ messages, pointAt, movePointerAway, ...editor }) => {
  test("shows a message while the mouse is on its text", async () => {
    await editor.show(code);
    await editor.send({ type: "diagnose", found });
    await pointAt("labl");
    await becomes(messages, [["Not defined"]]);
    await movePointerAway();
    await becomes(messages, []);
    await pointAt("labl", { right: 150 });
    await stays(messages, []);
  });

  test("closes the message when it is no longer true", async () => {
    await editor.show(code);
    await editor.send({ type: "diagnose", found });
    await pointAt("labl");
    await becomes(messages, [["Not defined"]]);
    await editor.send({ type: "diagnose", found: { text: code, diagnostics: [] } });
    await becomes(messages, []);
  });

  test("the mouse does not repeat an open message", async () => {
    await editor.show(code);
    await editor.send({ type: "diagnose", found });
    await editor.press("Next diagnostic");
    await becomes(messages, [["Unused"]]);
    await pointAt("unused");
    await stays(messages, [["Unused"]]);
    await editor.click("function");
    await becomes(messages, []);
  });

  test("underlines come back with their text", async () => {
    await editor.show(code);
    await editor.send({ type: "diagnose", found });
    await editor.click("labl");
    await editor.keyboard().press("End");
    for (const _ of "labl") await editor.keyboard().press("Backspace");
    await becomes(editor.underlined, underlined.slice(0, -1));
    await editor.keyboard().press("ControlOrMeta+z");
    await becomes(editor.underlined, underlined);
  });
});
