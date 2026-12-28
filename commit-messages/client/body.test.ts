import assert from "node:assert/strict";
import { test } from "node:test";
import { bodyOf } from "./body.ts";

test("leaves out the subject", () => {
  assert.equal(bodyOf("Subject"), "");
  assert.equal(bodyOf("Subject\nof two lines"), "");
  assert.equal(bodyOf("Subject\n\nBody\n\nMore"), "Body\n\nMore");
  assert.equal(bodyOf("Subject\nof two lines\n \n\nBody"), "Body");
  assert.equal(bodyOf("\n\nSubject\n\nBody"), "Body");
});

test("keeps the spaces of code that comes first", () => {
  assert.equal(bodyOf("Subject\n\n    code\n\nBody"), "    code\n\nBody");
});
