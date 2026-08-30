import { randomUUID, timingSafeEqual, createHmac } from "node:crypto";
import express, { type Request, type Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import type { Config } from "./config.js";
import type { DouyinProvider } from "./types.js";
import type { EventStore } from "./events/store.js";
import { createMcpServer } from "./server.js";

function constantTimeTextEqual(a: string, b: string): boolean {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

function mcpAuthorized(config: Config, req: Request): boolean {
  if (!config.mcpBearerToken) return true;
  const auth = String(req.header("authorization") ?? "");
  const expected = `Bearer ${config.mcpBearerToken}`;
  return constantTimeTextEqual(auth, expected);
}

function verifyWebhook(config: Config, req: Request): boolean {
  if (!config.webhookSecret) return true;
  const provided = String(req.header("x-olano-webhook-signature") ?? "");
  if (!provided) return false;
  const expected = createHmac("sha256", config.webhookSecret).update(JSON.stringify(req.body ?? {})).digest("hex");
  try {
    const a = Buffer.from(provided, "hex");
    const b = Buffer.from(expected, "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  } catch { return false; }
}

export async function startHttpServer(config: Config, provider: DouyinProvider, events: EventStore): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  const transports = new Map<string, StreamableHTTPServerTransport>();

  app.all("/mcp", (req, res, next) => {
    if (!mcpAuthorized(config, req)) { res.status(401).json({ error: "Unauthorized" }); return; }
    next();
  });

  app.post("/mcp", async (req: Request, res: Response) => {
    try {
      const sessionId = req.header("mcp-session-id") ?? undefined;
      let transport = sessionId ? transports.get(sessionId) : undefined;
      if (!transport && isInitializeRequest(req.body)) {
        let created: StreamableHTTPServerTransport;
        created = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (id) => {
            transports.set(id, created);
          }
        });
        created.onclose = () => { if (created.sessionId) transports.delete(created.sessionId); };
        transport = created;
        await createMcpServer(provider).connect(transport);
      }
      if (!transport) { res.status(400).json({ error: "Missing or invalid MCP session" }); return; }
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      if (!res.headersSent) res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.get("/mcp", async (req: Request, res: Response) => {
    const id = req.header("mcp-session-id") ?? undefined;
    const transport = id ? transports.get(id) : undefined;
    if (!transport) { res.status(400).send("Missing or invalid MCP session"); return; }
    await transport.handleRequest(req, res);
  });

  app.delete("/mcp", async (req: Request, res: Response) => {
    const id = req.header("mcp-session-id") ?? undefined;
    const transport = id ? transports.get(id) : undefined;
    if (!transport) { res.status(400).send("Missing or invalid MCP session"); return; }
    await transport.handleRequest(req, res);
  });

  app.post("/webhooks/douyin", async (req: Request, res: Response) => {
    if (!verifyWebhook(config, req)) { res.status(401).json({ ok: false }); return; }
    const type = String(req.body?.event ?? req.body?.event_type ?? req.body?.type ?? "unknown");
    const event = await events.append(type, req.body);
    res.status(200).json({ ok: true, id: event.id });
  });

  app.get("/health", (_req, res) => res.json({ ok: true, provider: config.provider, transport: "http", mcpAuth: Boolean(config.mcpBearerToken) }));

  await new Promise<void>((resolve, reject) => {
    const server = app.listen(config.port, config.host, () => {
      console.error(`Douyin MCP Streamable HTTP listening on http://${config.host}:${config.port}/mcp`);
      resolve();
    });
    server.on("error", reject);
  });
}
