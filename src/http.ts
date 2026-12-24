import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import { hostHeaderValidation } from '@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { isLoopbackHost, LOOPBACK_HOSTNAMES, type Config } from './config.js';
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

export interface HttpApp {
  app: Express;
  /** Closes every open MCP session. Call it before shutting the listener down. */
  closeSessions(): Promise<void>;
}

type WebhookVerdict = 'ok' | 'rejected' | 'unconfigured';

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

/**
 * Decides whether a webhook delivery may be stored.
 *
 * Stored events are read back by the model through `douyin_get_events`, so an unverified delivery
 * is a way for anyone who can reach the port to put text in front of the agent. There is therefore
 * no "accept everything" mode: with neither secret configured the endpoint is switched off.
 *
 * - `DOUYIN_CLIENT_SECRET` verifies Douyin's own `X-Douyin-Signature`, which is the SHA-1 of the
 *   client secret followed by the raw request body.
 * - `DOUYIN_WEBHOOK_SECRET` verifies an HMAC-SHA256 added by a gateway that receives the Douyin
 *   delivery and forwards it here.
 *
 * Both run over the bytes as received: re-serialising the JSON would change them.
 */
export function verifyWebhook(config: Config, req: RawRequest): WebhookVerdict {
  if (!config.clientSecret && !config.webhookSecret) return 'unconfigured';
  const raw = req.rawBody ?? Buffer.alloc(0);
  const douyinSignature = String(req.header('x-douyin-signature') ?? '');

  // The Douyin signature is the only check when no gateway secret is set, always applies in
  // multi-user mode, and is still checked behind a gateway whenever the header was passed through.
  const douyinRequired =
    Boolean(config.clientSecret) &&
    (config.multiUser || !config.webhookSecret || Boolean(douyinSignature));
  if (douyinRequired) {
    if (!douyinSignature) return 'rejected';
    const expected = createHash('sha1')
      .update(config.clientSecret as string)
      .update(raw)
      .digest('hex');
    if (!constantTimeTextEqual(douyinSignature.toLowerCase(), expected)) return 'rejected';
  }
  if (config.webhookSecret) {
    const provided = String(req.header('x-olano-webhook-signature') ?? '');
    const expected = createHmac('sha256', config.webhookSecret).update(raw).digest('hex');
    if (!provided || !constantTimeTextEqual(provided.toLowerCase(), expected)) return 'rejected';
  }
  return 'ok';
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ??
      character,
  );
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
      `<!doctype html><html><head><meta charset="utf-8"><title>Douyin connection</title></head><body style="font-family:system-ui;max-width:640px;margin:64px auto;padding:0 24px"><h1>${ok ? 'Douyin connected' : 'Connection failed'}</h1><p>${escapeHtml(message)}</p><p>You can close this window.</p></body></html>`,
    );
}

/** Express 5 forwards a rejected handler promise to the error handler; this keeps that explicit. */
function guarded(handler: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req, res, next) => {
    handler(req, res).catch(next);
  };
}

export function createHttpApp(
  config: Config,
  provider: DouyinProvider,
  events: EventStore,
): HttpApp {
  const app = express();
  app.disable('x-powered-by');

  // A page open in a browser on this machine can reach a server on localhost, and with DNS
  // rebinding it can do so from its own origin. A bearer token already defeats that, because the
  // page does not have it. Without one, /mcp only answers a Host header that names this machine
  // (or a name the operator listed, for a local proxy that keeps the public Host).
  if (isLoopbackHost(config.host) && !config.multiUser && !config.mcpBearerToken) {
    app.use('/mcp', hostHeaderValidation([...LOOPBACK_HOSTNAMES, ...config.allowedHosts]));
  }

  app.use((_req, res, next) => {
    res.set('x-content-type-options', 'nosniff');
    next();
  });
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buffer) => {
        (req as RawRequest).rawBody = Buffer.from(buffer);
      },
    }),
  );

  const manager = config.multiUser ? new ConnectionManager(config) : undefined;
  const transports = new Map<string, ActiveTransport>();
  const staticContext: ConnectionContext = { connectionId: 'single-account', provider, events };
  // The name an account owner sees on the result page. Operators set it; it is escaped on output.
  const operator = config.operatorName ?? 'the service that sent you this link';

  async function closeConnectionSessions(connectionId: string): Promise<void> {
    await Promise.all(
      [...transports.entries()].flatMap(([id, active]) => {
        if (active.connectionId !== connectionId) return [];
        transports.delete(id);
        return [active.transport.close()];
      }),
    );
  }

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

  /** Looks up the session a GET or DELETE refers to, answering the request itself on failure. */
  async function existingSession(
    req: Request,
    res: Response,
  ): Promise<ActiveTransport | undefined> {
    const context = await mcpContext(req, res);
    if (!context) return undefined;
    const id = req.header('mcp-session-id') ?? undefined;
    const active = id ? transports.get(id) : undefined;
    if (!active) {
      res.status(400).json({ error: 'Missing or invalid MCP session' });
      return undefined;
    }
    if (active.connectionId !== context.connectionId) {
      res.status(403).json({ error: 'MCP session belongs to a different connection' });
      return undefined;
    }
    return active;
  }

  app.post(
    '/mcp',
    guarded(async (req, res) => {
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
    }),
  );

  app.get(
    '/mcp',
    guarded(async (req, res) => {
      const active = await existingSession(req, res);
      if (active) await active.transport.handleRequest(req, res);
    }),
  );

  app.delete(
    '/mcp',
    guarded(async (req, res) => {
      const active = await existingSession(req, res);
      if (active) await active.transport.handleRequest(req, res);
    }),
  );

  if (manager) {
    const requestedScopes = (req: Request): string[] | undefined =>
      Array.isArray(req.body?.scopes) &&
      req.body.scopes.every((scope: unknown) => typeof scope === 'string')
        ? (req.body.scopes as string[])
        : undefined;

    app.post(
      '/connections',
      guarded(async (req, res) => {
        if (!adminAuthorized(config, req)) {
          res.status(401).json({ error: 'Unauthorized' });
          return;
        }
        try {
          const provisioned = await manager.provision(
            typeof req.body?.connection_id === 'string' ? req.body.connection_id : undefined,
            requestedScopes(req),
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
      }),
    );

    app.get(
      '/connections/:connectionId',
      guarded(async (req, res) => {
        if (!adminAuthorized(config, req)) {
          res.status(401).json({ error: 'Unauthorized' });
          return;
        }
        const status = await manager.status(String(req.params.connectionId));
        if (!status) {
          res.status(404).json({ error: 'Connection not found' });
          return;
        }
        res.set('cache-control', 'no-store').json(status);
      }),
    );

    app.post(
      '/connections/:connectionId/reconnect',
      guarded(async (req, res) => {
        if (!adminAuthorized(config, req)) {
          res.status(401).json({ error: 'Unauthorized' });
          return;
        }
        try {
          res.set('cache-control', 'no-store').json({
            authorization_url: await manager.reconnect(
              String(req.params.connectionId),
              requestedScopes(req),
            ),
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          res.status(message === 'Connection not found' ? 404 : 400).json({ error: message });
        }
      }),
    );

    app.delete(
      '/connections/:connectionId',
      guarded(async (req, res) => {
        if (!adminAuthorized(config, req)) {
          res.status(401).json({ error: 'Unauthorized' });
          return;
        }
        const connectionId = String(req.params.connectionId);
        if (!(await manager.delete(connectionId))) {
          res.status(404).json({ error: 'Connection not found' });
          return;
        }
        await closeConnectionSessions(connectionId);
        res.status(204).send();
      }),
    );

    app.get(
      '/oauth/douyin/start',
      guarded(async (req, res) => {
        const setupToken = typeof req.query.setup_token === 'string' ? req.query.setup_token : '';
        try {
          res
            .set('cache-control', 'no-store')
            .redirect(302, await manager.beginAuthorization(setupToken));
        } catch {
          oauthPage(
            res,
            false,
            `This connection link is invalid or expired. Request a new link from ${operator}.`,
          );
        }
      }),
    );

    app.get(
      '/oauth/douyin/callback',
      guarded(async (req, res) => {
        const code = typeof req.query.code === 'string' ? req.query.code : '';
        const state = typeof req.query.state === 'string' ? req.query.state : '';
        if (!code || !state) {
          oauthPage(res, false, 'Douyin did not return a valid authorization code.');
          return;
        }
        try {
          await manager.completeAuthorization(code, state);
          oauthPage(res, true, `Your Douyin account is now connected to ${operator}.`);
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
      }),
    );
  }

  let warnedUnconfiguredWebhook = false;
  app.post(
    '/webhooks/douyin',
    guarded(async (req: RawRequest, res) => {
      const verdict = verifyWebhook(config, req);
      if (verdict === 'unconfigured') {
        if (!warnedUnconfiguredWebhook) {
          warnedUnconfiguredWebhook = true;
          console.error(
            '[douyin-mcp] A webhook delivery was refused because no verification secret is set. ' +
              'Set DOUYIN_CLIENT_SECRET to verify X-Douyin-Signature, or DOUYIN_WEBHOOK_SECRET ' +
              'when a gateway signs deliveries.',
          );
        }
        res.status(503).json({ ok: false, error: 'Webhook verification is not configured' });
        return;
      }
      if (verdict === 'rejected') {
        res.status(401).json({ ok: false });
        return;
      }
      const type = String(req.body?.event ?? req.body?.event_type ?? req.body?.type ?? 'unknown');
      // Douyin checks a new webhook address by posting a challenge and expecting it echoed back.
      const challenge = req.body?.content?.challenge;
      if (
        type === 'verify_webhook' &&
        (typeof challenge === 'number' || typeof challenge === 'string')
      ) {
        res.status(200).json({ challenge });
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
        await closeConnectionSessions(event.connectionId);
      }
      res.status(200).json({ ok: true, id: event.id });
    }),
  );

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

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Express would otherwise answer with an HTML page that includes a stack trace outside
  // production. Errors raised before a handler runs (a malformed or oversized body) keep their
  // status; anything else is a 500 with the message only.
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const status = Number((error as { status?: number; statusCode?: number })?.status ?? 0);
    const clientError = status >= 400 && status < 500;
    if (!clientError) {
      console.error(
        `[douyin-mcp] Request failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    res.status(clientError ? status : 500).json({
      error: clientError
        ? error instanceof Error
          ? error.message
          : 'Bad request'
        : 'Internal server error',
    });
  });

  return {
    app,
    closeSessions: async () => {
      await Promise.all(
        [...transports.entries()].map(([id, active]) => {
          transports.delete(id);
          return active.transport.close();
        }),
      );
    },
  };
}

export async function startHttpServer(
  config: Config,
  provider: DouyinProvider,
  events: EventStore,
): Promise<void> {
  const { app, closeSessions } = createHttpApp(config, provider, events);
  await new Promise<void>((resolve, reject) => {
    const server = app.listen(config.port, config.host, () => {
      console.error(
        `Douyin MCP Streamable HTTP listening on http://${config.host}:${config.port}/mcp`,
      );
      resolve();
    });
    server.on('error', reject);

    // A container runtime stops a service with SIGTERM: end the open MCP streams, then exit.
    let stopping = false;
    const stop = () => {
      if (stopping) return;
      stopping = true;
      void closeSessions()
        .catch(() => undefined)
        .then(() => {
          server.closeAllConnections();
          server.close(() => process.exit(0));
        });
    };
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
  });
}
