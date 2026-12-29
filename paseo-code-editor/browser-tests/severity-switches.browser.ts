import assert from "node:assert/strict";
import { test } from "node:test";
import type { Severity } from "../shared/diagnostics.ts";
import { becomes, diagnose, numberedLines, onDevices, stays } from "./editor.ts";

const lines = numberedLines(9);
const code = `${lines.join("\n")}\n`;
const found = {
  text: code,
  diagnostics: [
    diagnose(code, "x2", "error", "An error"),
    diagnose(code, "x4", "warning", "A warning"),
    diagnose(code, "x6", "info", "An info"),
    diagnose(code, "x8", "hint", "A hint"),
  ],
};
const next = "Next diagnostic";

onDevices(["phone", "desktop"], (editor) => {
  const { frame, messages, press, send, show, toggle, underlined } = editor;

  const pressed = (severity: Severity) =>
    frame().locator(`.cm-bar-${severity}`).getAttribute("aria-pressed");
  const told = async () => (await editor.posted("hidden")).map(({ severities }) => severities);

  test("hides the underlines and the open message of a kind", async () => {
    await show(code);
    await send({ type: "diagnose", found });
    await press(next);
    await becomes(messages, [["An error"]]);
    await toggle("error");
    await becomes(underlined, ["warning: x4", "info: x6", "hint: x8"]);
    await becomes(messages, []);
    // The count stays, to show them again.
    await becomes(editor.counts, ["1 1 1 1"]);
    assert.equal(await pressed("error"), "false");
    await toggle("error");
    await becomes(async () => (await underlined()).length, 4);
    assert.equal(await pressed("error"), "true");
  });

  test("the jumps skip a hidden kind", async () => {
    await show(code);
    await send({ type: "diagnose", found });
    await toggle("warning");
    await toggle("hint");
    for (const message of ["An error", "An info", "An error"]) {
      await press(next);
      await becomes(messages, [[message]]);
    }
    await toggle("error");
    await toggle("info");
    await becomes(underlined, []);
    await becomes(() => editor.button(next).isDisabled(), true);
  });

  test("tells the panel, and follows it without telling it back", async () => {
    await show(code);
    await send({ type: "diagnose", found });
    await toggle("info");
    await toggle("hint");
    await becomes(told, [["info"], ["info", "hint"]]);
    await send({ type: "hide", severities: ["error"] });
    await becomes(underlined, ["warning: x4", "info: x6", "hint: x8"]);
    await stays(told, [["info"], ["info", "hint"]]);
  });

  test("goes for what is found later as well", async () => {
    await send({ type: "hide", severities: ["error", "info"] });
    await show(code);
    await send({ type: "diagnose", found });
    await becomes(underlined, ["warning: x4", "hint: x8"]);
  });

  test("the bar fits everywhere, with the worst count in sight", async () => {
    const base = `${[...lines.slice(3), ...numberedLines(120, "y")].join("\n")}\n`;
    await show(code);
    await send({ type: "compare", base });
    await send({ type: "diagnose", found });
    await becomes(editor.counts, ["1 1 1 1", "+3 -120"]);
    for (const width of [700, 430, 393, 375, 320]) {
      await editor.resize(width, 600);
      const overflow = () =>
        frame().evaluate(() => {
          const bar = document.querySelector(".cm-bar")!;
          return { width: innerWidth, overflow: bar.scrollWidth - bar.clientWidth };
        });
      await becomes(overflow, { width, overflow: 0 });
      const isInSight = await frame().evaluate(() => {
        // Going to a count that is out of sight must not scroll the others away.
        for (const count of document.querySelectorAll<HTMLElement>(".cm-bar-count")) count.focus();
        const bar = document.querySelector(".cm-bar")!.getBoundingClientRect();
        const worst = document.querySelector(".cm-bar-error")!.getBoundingClientRect();
        return worst.top >= bar.top && worst.bottom <= bar.bottom && worst.left >= bar.left;
      });
      assert.ok(isInSight, `at ${width} px`);
    }
  });
});
