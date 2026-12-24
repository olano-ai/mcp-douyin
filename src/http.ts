import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { Config } from './config.js';
import { ConnectionManager, type ConnectionContext } from './connections/manager.js';
import type { DouyinProvider } from './types.js';
import type { EventStore } from './events/store.js';
import { createMcpServer } from './server.js';

interface RawRequest extends Request {
  rawBody?: Buffer;
}
interface ActiveTransport {
  transport: StreamableHTTPServerTransport;
  connectionId: string;
}

function constantTimeTextEqual(a: string, b: string): boolean {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

function bearerToken(req: Request): string | undefined {
  const match = /^Bearer\s+(.+)$/i.exec(String(req.header('authorization') ?? ''));
  return match?.[1];
}

function staticMcpAuthorized(config: Config, req: Request): boolean {
  if (!config.mcpBearerToken) return true;
  const token = bearerToken(req);
  return Boolean(token && constantTimeTextEqual(token, config.mcpBearerToken));
}

function adminAuthorized(config: Config, req: Request): boolean {
  const token = bearerToken(req);
  return Boolean(
    token &&
    config.connectionAdminToken &&
    constantTimeTextEqual(token, config.connectionAdminToken),
  );
}

function verifyWebhook(config: Config, req: RawRequest): boolean {
  const raw = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
  const douyinSignature = String(req.header('x-douyin-signature') ?? '');
  if (config.clientSecret && (config.multiUser || douyinSignature)) {
    if (!douyinSignature) return false;
    const expected = createHash('sha1').update(config.clientSecret).update(raw).digest('hex');
    if (!constantTimeTextEqual(douyinSignature, expected)) return false;
  }
  if (config.webhookSecret) {
    const provided = String(req.header('x-olano-webhook-signature') ?? '');
    const expected = createHmac('sha256', config.webhookSecret).update(raw).digest('hex');
    if (!provided || !constantTimeTextEqual(provided, expected)) return false;
  }
  return true;
}

function oauthPage(res: Response, ok: boolean, message: string): void {
  res
    .status(ok ? 200 : 400)
    .set('cache-control', 'no-store')
    .set(
      'content-security-policy',
      "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    )
    .type('html')
    .send(
      `<!doctype html><html><head><meta charset="utf-8"><title>Douyin connection</title></head><body style="font-family:system-ui;max-width:640px;margin:64px auto;padding:0 24px"><h1>${ok ? 'Douyin connected' : 'Connection failed'}</h1><p>${message}</p><p>You can close this window.</p></body></html>`,
    );
}

export async function startHttpServer(
  config: Config,
  provider: DouyinProvider,
  events: EventStore,
): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buffer) => {
        (req as RawRequest).rawBody = Buffer.from(buffer);
      },
    }),
  );

  const manager = config.multiUser ? new ConnectionManager(config) : undefined;
  const transports = new Map<string, ActiveTransport>();
  const staticContext: ConnectionContext = { connectionId: 'single-account', provider, events };

  async function mcpContext(req: Request, res: Response): Promise<ConnectionContext | undefined> {
    try {
      if (!manager) {
        if (staticMcpAuthorized(config, req)) return staticContext;
      } else {
        const token = bearerToken(req);
        if (token) {
          const context = await manager.resolveMcpBearerToken(token);
          if (context) return context;
        }
      }
    } catch (error) {
      res
        .status(401)
        .set('www-authenticate', 'Bearer')
        .json({ error: error instanceof Error ? error.message : String(error) });
      return undefined;
    }
    res.status(401).set('www-authenticate', 'Bearer').json({ error: 'Unauthorized' });
    return undefined;
  }

  app.post('/mcp', async (req: Request, res: Response) => {
    try {
      const context = await mcpContext(req, res);
      if (!context) return;
      const sessionId = req.header('mcp-session-id') ?? undefined;
      let active = sessionId ? transports.get(sessionId) : undefined;
      if (active && active.connectionId !== context.connectionId) {
        res.status(403).json({ error: 'MCP session belongs to a different connection' });
        return;
      }
      if (!active && isInitializeRequest(req.body)) {
        const created: StreamableHTTPServerTransport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (id) => {
            transports.set(id, { transport: created, connectionId: context.connectionId });
          },
        });
        created.onclose = () => {
          if (created.sessionId) transports.delete(created.sessionId);
        };
        await createMcpServer(context.provider).connect(created);
        active = { transport: created, connectionId: context.connectionId };
      }
      if (!active) {
        res.status(400).json({ error: 'Missing or invalid MCP session' });
        return;
      }
      await active.transport.handleRequest(req, res, req.body);
    } catch (error) {
      if (!res.headersSent)
        res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.get('/mcp', async (req: Request, res: Response) => {
    const context = await mcpContext(req, res);
    if (!context) return;
    const id = req.header('mcp-session-id') ?? undefined;
    const active = id ? transports.get(id) : undefined;
    if (!active) {
      res.status(400).send('Missing or invalid MCP session');
      return;
    }
    if (active.connectionId !== context.connectionId) {
      res.status(403).send('MCP session belongs to a different connection');
      return;
    }
    await active.transport.handleRequest(req, res);
  });

  app.delete('/mcp', async (req: Request, res: Response) => {
    const context = await mcpContext(req, res);
    if (!context) return;
    const id = req.header('mcp-session-id') ?? undefined;
    const active = id ? transports.get(id) : undefined;
    if (!active) {
      res.status(400).send('Missing or invalid MCP session');
      return;
    }
    if (active.connectionId !== context.connectionId) {
      res.status(403).send('MCP session belongs to a different connection');
      return;
    }
    await active.transport.handleRequest(req, res);
  });

  if (manager) {
    app.post('/connections', async (req, res) => {
      if (!adminAuthorized(config, req)) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      try {
        const scopes =
          Array.isArray(req.body?.scopes) &&
          req.body.scopes.every((scope: unknown) => typeof scope === 'string')
            ? (req.body.scopes as string[])
            : undefined;
        const provisioned = await manager.provision(
          typeof req.body?.connection_id === 'string' ? req.body.connection_id : undefined,
          scopes,
        );
        res.status(201).set('cache-control', 'no-store').json({
          connection_id: provisioned.connectionId,
          authorization_url: provisioned.authorizationUrl,
          mcp_url: provisioned.mcpUrl,
          mcp_bearer_token: provisioned.mcpBearerToken,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        res.status(message.includes('already exists') ? 409 : 400).json({ error: message });
      }
    });

    app.get('/connections/:connectionId', async (req, res) => {
      if (!adminAuthorized(config, req)) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const status = await manager.status(req.params.connectionId);
      if (!status) {
        res.status(404).json({ error: 'Connection not found' });
        return;
      }
      res.set('cache-control', 'no-store').json(status);
    });

    app.post('/connections/:connectionId/reconnect', async (req, res) => {
      if (!adminAuthorized(config, req)) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      try {
        const scopes =
          Array.isArray(req.body?.scopes) &&
          req.body.scopes.every((scope: unknown) => typeof scope === 'string')
            ? (req.body.scopes as string[])
            : undefined;
        res
          .set('cache-control', 'no-store')
          .json({ authorization_url: await manager.reconnect(req.params.connectionId, scopes) });
      } catch (error) {
        res.status(404).json({ error: error instanceof Error ? error.message : String(error) });
      }
    });

    app.delete('/connections/:connectionId', async (req, res) => {
      if (!adminAuthorized(config, req)) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      if (!(await manager.delete(req.params.connectionId))) {
        res.status(404).json({ error: 'Connection not found' });
        return;
      }
      await Promise.all(
        [...transports.entries()].flatMap(([id, active]) => {
          if (active.connectionId !== req.params.connectionId) return [];
          transports.delete(id);
          return [active.transport.close()];
        }),
      );
      res.status(204).send();
    });

    app.get('/oauth/douyin/start', async (req, res) => {
      const setupToken = typeof req.query.setup_token === 'string' ? req.query.setup_token : '';
      try {
        res
          .set('cache-control', 'no-store')
          .redirect(302, await manager.beginAuthorization(setupToken));
      } catch {
        oauthPage(
          res,
          false,
          'This connection link is invalid or expired. Request a new link from Olano.',
        );
      }
    });

    app.get('/oauth/douyin/callback', async (req, res) => {
      const code = typeof req.query.code === 'string' ? req.query.code : '';
      const state = typeof req.query.state === 'string' ? req.query.state : '';
      if (!code || !state) {
        oauthPage(res, false, 'Douyin did not return a valid authorization code.');
        return;
      }
      try {
        await manager.completeAuthorization(code, state);
        oauthPage(res, true, 'Your Douyin account is now available to your Olano workspace.');
      } catch (error) {
        console.error(
          `[douyin-mcp] OAuth callback failed: ${error instanceof Error ? error.message : String(error)}`,
        );
        oauthPage(
          res,
          false,
          'Douyin authorization could not be completed. Request a new connection link and try again.',
        );
      }
    });
  }

  app.post('/webhooks/douyin', async (req: RawRequest, res: Response) => {
    if (!verifyWebhook(config, req)) {
      res.status(401).json({ ok: false });
      return;
    }
    const type = String(req.body?.event ?? req.body?.event_type ?? req.body?.type ?? 'unknown');
    if (type === 'verify_webhook' && req.body?.content?.challenge !== undefined) {
      res.status(200).json({ challenge: req.body.content.challenge });
      return;
    }
    const event = manager
      ? await manager.appendEvent(type, req.body ?? {})
      : await events.append(type, req.body);
    if (!event) {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }
    if (manager && 'disconnected' in event && event.disconnected) {
      await Promise.all(
        [...transports.entries()].flatMap(([id, active]) => {
          if (active.connectionId !== event.connectionId) return [];
          transports.delete(id);
          return [active.transport.close()];
        }),
      );
    }
    res.status(200).json({ ok: true, id: event.id });
  });

  app.get('/health', (_req, res) =>
    res.json({
      ok: true,
      provider: config.provider,
      transport: 'http',
      authentication: manager
        ? 'per-connection-bearer'
        : config.mcpBearerToken
          ? 'static-bearer'
          : 'none',
      multiUser: Boolean(manager),
    }),
  );

  await new Promise<void>((resolve, reject) => {
    const server = app.listen(config.port, config.host, () => {
      console.error(
        `Douyin MCP Streamable HTTP listening on http://${config.host}:${config.port}/mcp`,
      );
      resolve();
    });
    server.on('error', reject);
  });
}
