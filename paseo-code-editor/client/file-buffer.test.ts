import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import {
  type PluginFile,
  PluginFileConflictError,
  PluginFileDeletedError,
  type PluginFileEvent,
  type PluginFileWriteOptions,
} from "@getpaseo/plugin/client";
import { FileBuffer, SAVE_DELAY_MS } from "./file-buffer.ts";

/** A file that, like Paseo's, refuses to write over a text it has not read. */
class FakeFile {
  name = "a.jl";
  writes = 0;
  offline = false;
  /** While set, reads and writes wait for it. */
  slow: Promise<void> | null = null;
  afterRead: (() => void) | null = null;
  /** The connection breaks after the write, before its answer. */
  answerLost = false;
  disk: string | null;
  private known: string | null = null;
  private listener: ((event: PluginFileEvent) => void) | null = null;

  constructor(disk: string) {
    this.disk = disk;
  }

  async readText() {
    await this.slow;
    if (this.offline) throw new Error("offline");
    if (this.disk === null) throw new PluginFileDeletedError();
    this.known = this.disk;
    this.afterRead?.();
    return this.known;
  }

  async writeText(text: string, { force = false }: PluginFileWriteOptions = {}) {
    await this.slow;
    if (this.offline) throw new Error("offline");
    if (this.disk === null) throw new PluginFileDeletedError();
    if (!force && this.disk !== this.known) throw new PluginFileConflictError();
    this.disk = text;
    if (this.answerLost) throw new Error("answer lost");
    this.known = text;
    this.writes++;
  }

  watch(listener: (event: PluginFileEvent) => void) {
    this.listener = listener;
    return () => (this.listener = null);
  }

  /** What an agent does to the file. */
  change(disk: string | null) {
    this.disk = disk;
    this.listener?.({ type: disk === null ? "deleted" : "changed" });
  }
}

mock.timers.enable({ apis: ["setTimeout"] });
let file: FakeFile;
let buffer: FileBuffer;
let close: () => void;

beforeEach(() => open("one\n"));

async function open(disk: string) {
  file = new FakeFile(disk);
  buffer = new FileBuffer(file as unknown as PluginFile);
  close = buffer.open();
  await setImmediate();
}

function type(text: string) {
  buffer.edit(text, buffer.getState().version);
}

async function pause() {
  mock.timers.tick(SAVE_DELAY_MS);
  await setImmediate();
}

/** Lets reads and writes started from now on finish only when the returned function is called. */
function slowDown() {
  let resolve!: () => void;
  file.slow = new Promise((settle) => (resolve = settle));
  return async () => {
    file.slow = null;
    resolve();
    await setImmediate();
  };
}

const clean = { modified: false, conflict: null, error: null };

test("saves once after a pause in the edits", async () => {
  type("one\ntwo\n");
  type("one\nthree\n");
  assert.equal(buffer.getState().modified, true);
  assert.equal(file.disk, "one\n");
  await pause();
  assert.equal(file.disk, "one\nthree\n");
  assert.equal(file.writes, 1);
  // The editor has this text already.
  assert.deepEqual(buffer.getState(), { ...clean, version: 1 });
});

test("does not write a text that is back to the saved one", async () => {
  type("one!\n");
  type("one\n");
  await pause();
  assert.equal(file.writes, 0);
});

test("keeps the file's line breaks", async () => {
  await open("one\r\ntwo\r\n");
  type("one\ntwo\nthree\n");
  await pause();
  assert.equal(file.disk, "one\r\ntwo\r\nthree\r\n");
});

test("saves an edit made during a save, also one that undoes it", async () => {
  type("two\n");
  const finish = slowDown();
  await pause();
  type("one\n");
  // The tab must not close as if nothing was unsaved: the disk is about to get the other text.
  assert.equal(buffer.getState().modified, true);
  await pause();
  await finish();
  assert.equal(file.disk, "two\n");
  await pause();
  assert.equal(file.disk, "one\n");
  assert.deepEqual(buffer.getState(), { ...clean, version: 1 });
});

test("takes over a change on disk", async () => {
  file.change("agent\n");
  await setImmediate();
  assert.equal(buffer.text, "agent\n");
  assert.deepEqual(buffer.getState(), { ...clean, version: 2 });
});

test("stops saving when both sides changed, until the user reloads", async () => {
  type("mine\n");
  file.change("agent\n");
  await setImmediate();
  assert.equal(buffer.getState().conflict, "changed");
  type("mine too\n");
  await pause();
  assert.equal(file.disk, "agent\n");
  assert.equal(buffer.text, "mine too\n");

  buffer.reload();
  await setImmediate();
  assert.equal(buffer.text, "agent\n");
  assert.deepEqual(buffer.getState(), { ...clean, version: 2 });
});

test("stops saving when both sides changed, until the user overwrites", async () => {
  type("mine\n");
  file.change("agent\n");
  await setImmediate();
  buffer.overwrite();
  await setImmediate();
  assert.equal(file.disk, "mine\n");
  assert.deepEqual(buffer.getState(), { ...clean, version: 1 });
  type("mine too\n");
  await pause();
  assert.equal(file.disk, "mine too\n");
});

test("finds a conflict by saving when the change was not reported yet", async () => {
  type("mine\n");
  file.disk = "agent\n";
  await pause();
  assert.equal(file.disk, "agent\n");
  assert.equal(buffer.getState().conflict, "changed");
});

test("does not save over a change while it is being read", async () => {
  const finish = slowDown();
  file.change("agent\n");
  type("mine\n");
  await pause();
  await finish();
  await pause();
  assert.equal(file.disk, "agent\n");
  assert.equal(buffer.getState().conflict, "changed");
});

test("needs no decision when both sides made the same change, or the other one went away", async () => {
  type("same\n");
  file.change("same\n");
  await setImmediate();
  assert.deepEqual(buffer.getState(), { ...clean, version: 2 });

  type("mine\n");
  file.change("agent\n");
  await setImmediate();
  file.change("same\n");
  await setImmediate();
  assert.equal(buffer.getState().conflict, null);
  await pause();
  assert.equal(file.disk, "mine\n");
});

test("asks about an edit made just before the editor got a change from the disk", async () => {
  file.change("agent\n");
  await setImmediate();
  buffer.edit("one, edited\n", 1);
  await pause();
  assert.equal(file.disk, "agent\n");
  assert.equal(buffer.text, "one, edited\n");
  // The editor shows the change by now, so it needs the edit back.
  const asked = { version: 3, modified: true, conflict: "changed", error: null };
  assert.deepEqual(buffer.getState(), asked);
  // The same text once more, as when an agent only touches the file, settles nothing.
  file.change("agent\n");
  await setImmediate();
  await pause();
  assert.deepEqual(buffer.getState(), asked);
  assert.equal(file.disk, "agent\n");
});

test("keeps what is typed after asking to reload", async () => {
  type("mine\n");
  file.change("agent\n");
  await setImmediate();
  const finish = slowDown();
  buffer.reload();
  type("mine after all\n");
  await finish();
  assert.equal(buffer.text, "mine after all\n");
  assert.equal(buffer.getState().conflict, "changed");
});

test("ends up with the user's text when a change is being read during an overwrite", async () => {
  type("mine\n");
  file.change("agent\n");
  await setImmediate();
  const finish = slowDown();
  file.change("agent again\n");
  buffer.overwrite();
  await finish();
  await pause();
  assert.equal(file.disk, "mine\n");
  assert.equal(buffer.text, "mine\n");
  assert.deepEqual(buffer.getState(), { ...clean, version: buffer.getState().version });
});

test("says when a change could not be read, and does not save over it", async () => {
  const finish = slowDown();
  file.change("agent\n");
  file.change("agent, formatted\n");
  file.afterRead = () => (file.offline = true);
  await finish();
  assert.equal(buffer.getState().error, "offline");

  file.offline = false;
  file.afterRead = null;
  type("mine\n");
  await pause();
  await pause();
  assert.equal(file.disk, "agent, formatted\n");
  assert.deepEqual(buffer.getState(), { version: 1, modified: true, conflict: "changed", error: null });
});

test("reads again on request after a failure", async () => {
  file.offline = true;
  file.change("agent\n");
  await setImmediate();
  assert.equal(buffer.getState().error, "offline");
  file.offline = false;
  buffer.save();
  await setImmediate();
  assert.equal(buffer.text, "agent\n");
  assert.deepEqual(buffer.getState(), { ...clean, version: 2 });
});

test("keeps the edits when the file is deleted, and saves them once it is back", async () => {
  file.change(null);
  type("mine\n");
  await pause();
  assert.equal(buffer.getState().conflict, "deleted");
  assert.equal(file.disk, null);
  file.change("one\n");
  await setImmediate();
  await pause();
  assert.equal(file.disk, "mine\n");
});

test("reports a failed save and can try again", async () => {
  type("mine\n");
  file.offline = true;
  await pause();
  assert.deepEqual(buffer.getState(), { ...clean, version: 1, modified: true, error: "offline" });
  file.offline = false;
  buffer.save();
  await setImmediate();
  await pause();
  assert.equal(file.disk, "mine\n");
  assert.deepEqual(buffer.getState(), { ...clean, version: 1 });
});

test("recognizes its own text when the answer to a save was lost", async () => {
  type("two\n");
  file.answerLost = true;
  await pause();
  assert.equal(file.disk, "two\n");
  assert.equal(buffer.getState().error, "answer lost");
  file.answerLost = false;
  // The disk does not have this any more, though it was the text saved last.
  type("one\n");
  assert.equal(buffer.getState().modified, true);
  await pause();
  await pause();
  assert.equal(file.disk, "one\n");
  assert.deepEqual(buffer.getState(), { ...clean, version: 1 });
});

test("saves the last edit when closed, but not over a conflict", async () => {
  type("mine\n");
  close();
  await setImmediate();
  assert.equal(file.disk, "mine\n");

  await open("one\n");
  type("mine\n");
  file.change("agent\n");
  await setImmediate();
  close();
  await setImmediate();
  assert.equal(file.disk, "agent\n");
});

test("does not write any more once closed", async () => {
  type("first\n");
  const finish = slowDown();
  await pause();
  type("second\n");
  close();
  await finish();
  assert.equal(file.disk, "second\n");
  // Another panel shows the file now and has read this.
  file.disk = "agent\n";
  await file.readText();
  await pause();
  await pause();
  assert.equal(file.disk, "agent\n");
});

test("saves at once when something needs the text on disk", async () => {
  assert.equal(await buffer.settle(), true);
  assert.equal(file.writes, 0);
  type("two\n");
  assert.equal(await buffer.settle(), true);
  assert.equal(file.disk, "two\n");

  // An edit made during a save takes another one.
  const finish = slowDown();
  type("three\n");
  buffer.save();
  type("four\n");
  const settled = buffer.settle();
  await finish();
  assert.equal(await settled, true);
  assert.equal(file.disk, "four\n");
  assert.equal(file.writes, 3);
  assert.deepEqual({ ...buffer.getState(), version: 0 }, { ...clean, version: 0 });
});

test("tells when the text cannot be on disk", async () => {
  type("two\n");
  file.offline = true;
  assert.equal(await buffer.settle(), false);
  file.offline = false;
  buffer.save();
  await setImmediate();
  file.change("an agent's\n");
  await setImmediate();
  assert.equal(buffer.getState().conflict, "changed");
  assert.equal(await buffer.settle(), false);
  assert.equal(file.disk, "an agent's\n");
});

test("tells when the disk has another text than the editor", async () => {
  const finish = slowDown();
  file.change("an agent's\n");
  const settled = buffer.settle();
  await finish();
  // The editor shows it from now on.
  assert.equal(await settled, false);
  assert.equal(await buffer.settle(), true);

  file.offline = true;
  file.change("an agent's, formatted\n");
  assert.equal(await buffer.settle(), false);
  assert.equal(await buffer.settle(), false);
  file.offline = false;
  buffer.save();
  await setImmediate();
  assert.equal(await buffer.settle(), true);
});
