// Drives the editor's page alone, in a frame as in Paseo's web app, without a Paseo.
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { after, afterEach, before, beforeEach, describe } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { type Browser, chromium, type Page } from "playwright-core";
import { pageHtml } from "../client/page.gen.ts";
import type { Diagnostic, Severity } from "../shared/diagnostics.ts";
import type { MessageFromPage, MessageToPage, PageTheme } from "../shared/messages.ts";
import type { SymbolInfo } from "../shared/symbols.ts";

declare global {
  interface Window {
    received: MessageFromPage[];
    answer(question: MessageFromPage): void;
  }
}

const devices = {
  phone: { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 700, height: 600 } },
};

const theme: PageTheme = {
  background: "#ffffff",
  foreground: "#222222",
  mutedForeground: "#777777",
  border: "#dddddd",
  highlight: "#eeeeee",
  fontSize: { code: 13, base: 14, sm: 12 },
};

const APP = "http://app.test/";
const srcdoc = pageHtml.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
const app = `<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>iframe { position: fixed; inset: 0; width: 100%; height: 100%; border: none; }</style>
<script>
  window.received = [];
  window.addEventListener("message", ({ data }) => {
    window.received.push(data);
    if (data.type === "look up") window.answer(data);
  });
</script>
<iframe sandbox="allow-scripts" srcdoc="${srcdoc}"></iframe>`;

/** What the panel answers in the running test. */
let answers: ((question: MessageOf<"look up">) => SymbolInfo) | undefined;

type MessageOf<Type> = Extract<MessageFromPage, { type: Type }>;
export type Editor = ReturnType<typeof driver>;

/** Runs the tests with a page of the size of each device, loaded anew for every test. */
export function onDevices(names: (keyof typeof devices)[], tests: (editor: Editor) => void) {
  for (const name of names) {
    describe(name, () => {
      let browser: Browser;
      let page: Page;
      let errors: Error[] = [];

      before(async () => {
        browser = await chromium.launch({
          // The sandboxes of coding agents on macOS refuse what Chromium's child processes need.
          args: process.platform === "darwin" ? ["--single-process"] : [],
          env: { ...process.env, MAC_CHROMIUM_TMPDIR: tmpdir() },
        });
        page = await (await browser.newContext(devices[name])).newPage();
        page.setDefaultTimeout(5000);
        page.on("pageerror", (error) => errors.push(error));
        await page.exposeFunction("answer", (question: MessageOf<"look up">) => {
          const info = answers?.(question);
          if (info) return editor.send({ type: "looked up", id: question.id, info });
        });
        await page.route(APP, (route) => route.fulfill({ contentType: "text/html", body: app }));
      });
      after(() => browser?.close());

      beforeEach(async () => {
        errors = [];
        answers = undefined;
        await page.setViewportSize(devices[name].viewport);
        await page.mouse.move(0, 0);
        await editor.load();
      });
      afterEach(() => assert.deepEqual(errors, []));

      const editor = driver(() => page, name === "phone");
      tests(editor);
    });
  }
}

function driver(getPage: () => Page, hasTouch: boolean) {
  let version = 0;
  /** The page of the editor, inside the app's. */
  const frame = () => getPage().frames()[1]!;
  const button = (name: string) => frame().getByRole("button", { name, exact: true });
  const count = (severity: Severity) => frame().locator(`.cm-bar-${severity}`);

  /** The editor only scrolls and draws lines with the next frame, after its own scripts. */
  function drawn(): Promise<void> {
    return frame().evaluate(async () => {
      for (let count = 0; count < 2; count++) await new Promise(requestAnimationFrame);
    });
  }

  async function send(message: MessageToPage) {
    await getPage().evaluate((message) => {
      document.querySelector("iframe")!.contentWindow!.postMessage(message, "*");
    }, message);
    await drawn();
  }

  /** The middle of the first place in the editor that has the text, which is within one line. */
  function middleOf(text: string): Promise<{ x: number; y: number }> {
    return frame().evaluate((text) => {
      const lines = [...document.querySelectorAll(".cm-line")];
      const line = lines.find(({ textContent }) => textContent!.includes(text));
      if (!line) throw new Error(`"${text}" is not in the editor`);
      const range = document.createRange();
      const nodes = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      let start = line.textContent!.indexOf(text);
      let end = start + text.length;
      while (end > 0) {
        const node = nodes.nextNode() as globalThis.Text;
        if (start >= 0 && start < node.length) range.setStart(node, start);
        if (end <= node.length) range.setEnd(node, end);
        start -= node.length;
        end -= node.length;
      }
      const { left, right, top, bottom } = range.getClientRects()[0]!;
      return { x: (left + right) / 2, y: (top + bottom) / 2 };
    }, text);
  }

  async function press(name: string) {
    await (hasTouch ? button(name).tap() : button(name).click());
  }

  return {
    hasTouch,
    send,
    frame,
    button,
    press,

    /** Starts with a new page, also after another one, as iOS does to save memory. */
    async load() {
      await getPage().goto(APP);
      await getPage().waitForFunction(() => window.received.some(({ type }) => type === "ready"));
    },

    keyboard: () => getPage().keyboard,
    resize: (width: number, height: number) => getPage().setViewportSize({ width, height }),

    /** Opens the file, or replaces its text as a change on disk does. */
    show: (text: string, fileExtension = "jl") =>
      send({ type: "show", fileExtension, text, version: ++version, theme, topLine: 1 }),

    /** Answers every question about a name from now on. Without an answer, the page waits. */
    allowLookUps: async (answer?: (question: MessageOf<"look up">) => SymbolInfo) => {
      await getPage().evaluate(() => window.received.splice(0));
      answers = answer;
      await send({ type: "allow", lookUps: true });
    },

    /** What the page has told the panel. */
    posted: <Type extends MessageFromPage["type"]>(type: Type) =>
      getPage().evaluate(
        (type) => window.received.filter((message) => message.type === type),
        type,
      ) as Promise<MessageOf<Type>[]>,

    /** Shows or hides a kind of diagnostics. */
    toggle: (severity: Severity) => (hasTouch ? count(severity).tap() : count(severity).click()),

    /** Taps the text, or points at it with the mouse. `right` goes beside its middle. */
    async pointAt(text: string, { right = 0 } = {}) {
      const { x, y } = await middleOf(text);
      if (hasTouch) await getPage().touchscreen.tap(x + right, y);
      else await getPage().mouse.move(x + right, y, { steps: 3 });
    },

    async click(text: string, { right = 0 } = {}) {
      const { x, y } = await middleOf(text);
      if (hasTouch) await getPage().touchscreen.tap(x + right, y);
      else await getPage().mouse.click(x + right, y);
    },

    movePointerAway: () => getPage().mouse.move(0, 0),

    async scrollTo(top: number) {
      // A jump that has not been drawn yet would scroll back.
      await drawn();
      await frame().evaluate((top) => {
        document.querySelector(".cm-scroller")!.scrollTop = top;
      }, top);
      await drawn();
    },

    /** Whether the text has the focus, for which the phone raises its keyboard. */
    isEditing: () =>
      frame().evaluate(() =>
        document.querySelector(".cm-content")!.contains(document.activeElement),
      ),

    /** The line in the bar. */
    line: () =>
      frame().evaluate(() => {
        const position = document.querySelector(".cm-bar-position")!.textContent!;
        return Number(/^Ln (\d+)/.exec(position)![1]);
      }),

    /** The underlined texts, with their severities. */
    underlined: () =>
      frame().evaluate(() =>
        [...document.querySelectorAll(".cm-diagnostic")].map(
          ({ className, textContent }) =>
            `${/cm-diagnostic-(\w+)/.exec(className)![1]}: ${textContent}`,
        ),
      ),

    /** The messages in each box that can be seen in full. */
    messages: () =>
      frame().evaluate(() => {
        const text = document.querySelector(".cm-scroller")!.getBoundingClientRect();
        const boxes = [...document.querySelectorAll(".cm-messages")].filter((box) => {
          const { left, right, top, bottom } = box.getBoundingClientRect();
          return (
            left >= 0 && right <= innerWidth && top >= text.top - 1 && bottom <= text.bottom + 1
          );
        });
        return boxes.map((box) =>
          [...box.querySelectorAll(".cm-message")].map(({ textContent }) => textContent!),
        );
      }),

    /** What the popups say, each part on lines of its own. */
    popups: () =>
      frame().evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".cm-popup")].map((popup) =>
          [...popup.children].map((part) => (part as HTMLElement).innerText.replace(/\n+/g, "\n")),
        ),
      ),

    /** The texts of the elements that can be seen in full. */
    visible: (selector: string) =>
      frame().evaluate((selector) => {
        const text = document.querySelector(".cm-scroller")!.getBoundingClientRect();
        const found = [...document.querySelectorAll(selector)].filter((element) => {
          const { top, bottom } = element.getBoundingClientRect();
          return top >= text.top - 1 && bottom <= text.bottom + 1;
        });
        return found.map(({ textContent }) => textContent!);
      }, selector),

    /** The parts of the bar that count something, as far as they are shown. */
    counts: () =>
      frame().evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".cm-bar-group:not([hidden])")].map((group) =>
          group.innerText.replace(/\s+/g, " ").trim(),
        ),
      ),
  };
}

/** Reads until the value is as expected, since the page takes a moment to follow. */
export async function becomes<Value>(read: () => Promise<Value>, expected: Value) {
  for (const end = Date.now() + 3000; ; await sleep(30)) {
    const value = await read();
    try {
      return assert.deepEqual(value, expected);
    } catch (error) {
      if (Date.now() > end) throw error;
    }
  }
}

/** Gives the value time to change, longer than the mouse has to rest for a message. */
export async function stays<Value>(read: () => Promise<Value>, expected: Value) {
  await sleep(450);
  assert.deepEqual(await read(), expected);
}

/** A diagnostic about the first place that has the words, which can go on for several lines. */
export function diagnose(
  text: string,
  words: string,
  severity: Severity,
  message: string,
): Diagnostic {
  const start = text.indexOf(words);
  assert.notEqual(start, -1, `"${words}" is not in the text`);
  const before = text.slice(0, start).split("\n");
  const through = text.slice(0, start + words.length).split("\n");
  return {
    ...{ line: before.length, column: before.at(-1)!.length + 1 },
    ...{ lineEnd: through.length, columnEnd: through.at(-1)!.length + 1 },
    ...{ severity, message, code: "" },
  };
}

/** Lines such as "x1 = 1", counted from 1. */
export function numberedLines(count: number, name = "x"): string[] {
  return Array.from({ length: count }, (_, index) => `${name}${index + 1} = ${index + 1}`);
}
