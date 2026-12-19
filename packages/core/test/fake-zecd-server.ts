// Fake zecd JSON-RPC HTTP server for tests. Listens on port 0; records every call.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface RpcCall { method: string; params: unknown[]; auth: string | undefined; contentType: string | undefined }
export type Handler = (params: unknown[]) => unknown | Promise<unknown>;

export class FakeZecdServer {
  calls: RpcCall[] = [];
  handlers = new Map<string, Handler>();
  private server!: Server;
  url = "";

  on(method: string, h: Handler) { this.handlers.set(method, h); return this; }

  async start() {
    this.server = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", async () => {
        const b = JSON.parse(raw) as { method: string; params: unknown[]; id: string };
        this.calls.push({ method: b.method, params: b.params, auth: req.headers.authorization, contentType: req.headers["content-type"] });
        const h = this.handlers.get(b.method);
        const send = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
        if (!h) return send(404, { result: null, error: { code: -32601, message: "Method not found" }, id: b.id });
        try { send(200, { result: await h(b.params), error: null, id: b.id }); }
        catch (e) {
          const err = e as { code?: number; message: string };
          send(500, { result: null, error: { code: err.code ?? -1, message: err.message }, id: b.id });
        }
      });
    });
    await new Promise<void>((r) => this.server.listen(0, "127.0.0.1", r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/`;
    return this;
  }

  async stop() { this.server.closeAllConnections(); await new Promise<void>((r) => this.server.close(() => r())); }
}

export function rpcError(code: number, message: string): Error { return Object.assign(new Error(message), { code }); }
