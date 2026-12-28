#!/usr/bin/env node
// A stand-in for JETLS. It writes down what it is told, one JSON line for each message, in the file
// that FAKE_LOG names, and does what the text of an opened or saved file says:
//
//   # problem: <message>   a diagnostic on that line
//   # ask: <message>       a question, whose answer it writes down
//   # crash: <message>     it prints the message and ends
//   # print: <message>     it prints the message where only the protocol belongs
//
// It takes FAKE_START_MS until it is ready.
import { appendFileSync } from "node:fs";

function send(message) {
  const body = JSON.stringify({ jsonrpc: "2.0", ...message });
  // In two parts, since a pipe can split a message anywhere.
  const bytes = Buffer.from(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  process.stdout.write(bytes.subarray(0, 30));
  process.stdout.write(bytes.subarray(30));
}

/** The diagnostics that were sent last for each file. */
const sent = new Map();

function analyze(uri, text) {
  const diagnostics = [];
  const codeDescription = { href: "https://example.com/a/b" };
  const progress = (value) => send({ method: "$/progress", params: { token: uri, value } });
  progress({ kind: "begin", title: "Analyzing", message: uri.split("/").pop() });
  text.split("\n").forEach((content, line) => {
    const [, command, message] = /# (\w+): (.*)/.exec(content) ?? [];
    if (command === "crash") {
      process.stderr.write(message, () => process.exit(3));
    } else if (command === "print") {
      process.stdout.write(`Content-Length: 5\r\n\r\n${message}`);
    } else if (command === "ask") {
      const params = { type: 3, message, actions: [{ title: "Yes" }, { title: "No" }] };
      send({ id: `ask-${message}`, method: "window/showMessageRequest", params });
    } else if (command === "problem") {
      const range = { start: { line, character: 2 }, end: { line: line + 1, character: 0 } };
      diagnostics.unshift({ range, severity: 2, code: "a/b", codeDescription, message });
    }
  });
  // JETLS does not repeat itself either.
  if (sent.get(uri) !== JSON.stringify(diagnostics)) {
    send({ method: "textDocument/publishDiagnostics", params: { uri, diagnostics } });
    sent.set(uri, JSON.stringify(diagnostics));
  }
  progress({ kind: "end" });
}

function receive(message) {
  appendFileSync(process.env.FAKE_LOG, `${JSON.stringify(message)}\n`);
  const { id, method, params } = message;
  const answer = (result) => send({ id, result });
  if (method === "initialize")
    setTimeout(answer, process.env.FAKE_START_MS ?? 0, { capabilities: {} });
  else if (method === "shutdown") answer(null);
  else if (method === "exit") process.stderr.write("Goodbye\n", () => process.exit(0));
  else if (method === "textDocument/didOpen")
    analyze(params.textDocument.uri, params.textDocument.text);
  else if (method === "textDocument/didSave") analyze(params.textDocument.uri, params.text);
}

let received = Buffer.alloc(0);
process.stdin.on("data", (chunk) => {
  received = Buffer.concat([received, chunk]);
  for (;;) {
    const start = received.indexOf("\r\n\r\n") + 4;
    const end = start + Number(/Content-Length: (\d+)/.exec(received.toString())?.[1]);
    if (start < 4 || received.length < end) return;
    receive(JSON.parse(received.toString("utf8", start, end)));
    received = received.subarray(end);
  }
});
