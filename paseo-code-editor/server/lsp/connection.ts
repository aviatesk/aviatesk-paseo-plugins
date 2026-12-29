import type { Readable, Writable } from "node:stream";

interface Message {
  id?: number | string;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string };
}

export interface Handlers {
  /** Returns the result, or a promise of it. */
  request(method: string, params: any): unknown;
  notification(method: string, params: any): void;
  /** What the server sends cannot be read any more. */
  broken(cause: unknown): void;
}

interface Pending {
  resolve(result: unknown): void;
  reject(cause: Error): void;
}

const INTERNAL_ERROR = -32603;
const HEADER_END = "\r\n\r\n";

/** JSON-RPC over the pipes of a language server. */
export class Connection {
  private readonly output: Writable;
  private readonly handlers: Handlers;
  private readonly pending = new Map<number, Pending>();
  private received: Buffer = Buffer.alloc(0);
  private lastId = 0;

  constructor(input: Readable, output: Writable, handlers: Handlers) {
    this.output = output;
    this.handlers = handlers;
    input.on("data", (chunk: Buffer) => {
      try {
        this.receive(chunk);
      } catch (cause) {
        input.removeAllListeners("data").resume();
        handlers.broken(cause);
      }
    });
    input.on("error", (cause) => handlers.broken(cause));
    // The pipe breaks when the server ends, which its process reports.
    output.on("error", () => {});
  }

  /** Fails when the server ends before it answers. */
  request(method: string, params?: unknown): Promise<any> {
    const id = ++this.lastId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }

  notify(method: string, params?: unknown) {
    this.send({ method, params });
  }

  /** To be called when the server has ended. */
  close() {
    for (const { reject } of this.pending.values()) reject(new Error("The server has ended"));
    this.pending.clear();
  }

  private send(message: Message) {
    const body = JSON.stringify({ jsonrpc: "2.0", ...message });
    this.output.write(`Content-Length: ${Buffer.byteLength(body)}${HEADER_END}${body}`);
  }

  private receive(chunk: Buffer) {
    this.received = Buffer.concat([this.received, chunk]);
    for (;;) {
      const headerEnd = this.received.indexOf(HEADER_END);
      if (headerEnd < 0) return;
      const header = this.received.toString("latin1", 0, headerEnd);
      const start = headerEnd + HEADER_END.length;
      const end = start + Number(/Content-Length: *(\d+)/i.exec(header)?.[1] ?? 0);
      if (this.received.length < end) return;
      const body = this.received.toString("utf8", start, end);
      this.received = this.received.subarray(end);
      if (body) this.handle(JSON.parse(body));
    }
  }

  private handle({ id, method, params, result, error }: Message) {
    if (method === undefined) {
      const answer = this.pending.get(id as number);
      this.pending.delete(id as number);
      if (error) answer?.reject(new Error(error.message));
      else answer?.resolve(result);
    } else if (id === undefined) {
      this.handlers.notification(method, params);
    } else {
      void this.answer(id, method, params);
    }
  }

  private async answer(id: number | string, method: string, params: unknown) {
    try {
      this.send({ id, result: (await this.handlers.request(method, params)) ?? null });
    } catch (cause) {
      this.send({ id, error: { code: INTERNAL_ERROR, message: String(cause) } });
    }
  }
}
