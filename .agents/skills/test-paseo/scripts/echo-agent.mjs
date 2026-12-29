// A stand-in for a coding agent (ACP over stdio). It writes down what it is told, one JSON line per
// prompt, in the file named by its argument. It answers a prompt that starts with "say:" with the rest
// of it, so that a chat can show any Markdown, and any other prompt with "Understood."
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const [toldFile] = process.argv.slice(2);
const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);

function answerTo(prompt) {
  const text = prompt.map((block) => block.text ?? "").join("\n");
  return /^\s*say:\s*([\s\S]+)/.exec(text)?.[1] ?? "Understood.";
}

createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (method === "initialize") {
    send({ id, result: { protocolVersion: 1, agentCapabilities: {}, authMethods: [] } });
  } else if (method === "session/new") {
    send({ id, result: { sessionId: `s${Date.now()}` } });
  } else if (method === "session/prompt") {
    appendFileSync(toldFile, `${JSON.stringify(params.prompt)}\n`);
    const content = { type: "text", text: answerTo(params.prompt) };
    const update = { sessionUpdate: "agent_message_chunk", content };
    send({ method: "session/update", params: { sessionId: params.sessionId, update } });
    send({ id, result: { stopReason: "end_turn" } });
  } else if (id !== undefined) {
    send({ id, result: {} });
  }
});
