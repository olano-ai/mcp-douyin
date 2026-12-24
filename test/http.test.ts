import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { EventStore } from '../src/events/store.js';
import { createHttpApp } from '../src/http.js';
import { createProvider } from '../src/providers/index.js';
import { listen, rawRequest, testConfig, toolJson, type Listening } from './helpers.js';

interface Running extends Listening {
  events: EventStore;
  stop(): Promise<void>;
}

async function start(env: Record<string, string> = {}): Promise<Running> {
  const directory = await mkdtemp(join(tmpdir(), 'douyin-http-'));
  const config = testConfig({
    DOUYIN_TRANSPORT: 'http',
    DOUYIN_EVENT_STORE_PATH: join(directory, 'events.jsonl'),
    ...env,
  });
  const events = new EventStore(config.eventStorePath);
  const { app, closeSessions } = createHttpApp(config, createProvider(config, events), events);
  const server = await listen(app);
  return {
    ...server,
    events,
    stop: async () => {
      await closeSessions();
      await server.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

const initialize = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'test', version: '0' },
  },
});
const mcpHeaders = {
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
};

function douyinSignature(secret: string, body: string): string {
  return createHash('sha1').update(secret).update(body).digest('hex');
}

function postWebhook(server: Running, body: string, headers: Record<string, string> = {}) {
  return rawRequest(server.port, {
    method: 'POST',
    path: '/webhooks/douyin',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });
}

test('a static bearer token guards /mcp, and an MCP client can work through it', async () => {
  const server = await start({ DOUYIN_MCP_BEARER_TOKEN: 'correct-horse' });
  try {
    const health = await (await fetch(`${server.url}/health`)).json();
    assert.equal(health.authentication, 'static-bearer');
    assert.equal(health.multiUser, false);

    for (const authorization of [undefined, 'Bearer wrong', 'Basic correct-horse']) {
      const refused = await rawRequest(server.port, {
        method: 'POST',
        path: '/mcp',
        headers: { ...mcpHeaders, ...(authorization ? { authorization } : {}) },
        body: initialize,
      });
      assert.equal(refused.status, 401, String(authorization));
      assert.equal(refused.headers['www-authenticate'], 'Bearer');
    }

    await server.events.append('item_comment_reply', { content: { text: 'hello' } });
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`), {
        requestInit: { headers: { authorization: 'Bearer correct-horse' } },
      }),
    );
    try {
      const { tools } = await client.listTools();
      assert.equal(tools.length, 17);
      const page = toolJson(await client.callTool({ name: 'douyin_get_events', arguments: {} }));
      assert.equal(page.items.length, 1);
      assert.equal(page.items[0].type, 'item_comment_reply');
    } finally {
      await client.close();
    }
  } finally {
    await server.stop();
  }
});

test('an unauthenticated loopback /mcp answers only to a Host that names this machine', async () => {
  const server = await start();
  try {
    const post = (host: string) =>
      rawRequest(server.port, {
        method: 'POST',
        path: '/mcp',
        headers: { ...mcpHeaders, host },
        body: initialize,
      });
    assert.equal((await post(`127.0.0.1:${server.port}`)).status, 200);
    assert.equal((await post(`localhost:${server.port}`)).status, 200);
    // A page on attacker.example whose DNS was rebound to 127.0.0.1 still sends its own name.
    const rebound = await post(`attacker.example:${server.port}`);
    assert.equal(rebound.status, 403);
    assert.match(rebound.text, /Invalid Host/);
    // The webhook has its own signature check and is reached by name through a proxy.
    const webhook = await rawRequest(server.port, {
      method: 'POST',
      path: '/webhooks/douyin',
      headers: { 'content-type': 'application/json', host: 'douyin.example.com' },
      body: '{}',
    });
    assert.equal(webhook.status, 503);
  } finally {
    await server.stop();
  }
});

test('DOUYIN_ALLOWED_HOSTS and a bearer token each admit a proxied Host', async () => {
  const listed = await start({ DOUYIN_ALLOWED_HOSTS: 'douyin.example.com' });
  try {
    const response = await rawRequest(listed.port, {
      method: 'POST',
      path: '/mcp',
      headers: { ...mcpHeaders, host: 'douyin.example.com' },
      body: initialize,
    });
    assert.equal(response.status, 200);
  } finally {
    await listed.stop();
  }
  const authenticated = await start({ DOUYIN_MCP_BEARER_TOKEN: 'token' });
  try {
    const response = await rawRequest(authenticated.port, {
      method: 'POST',
      path: '/mcp',
      headers: { ...mcpHeaders, host: 'douyin.example.com', authorization: 'Bearer token' },
      body: initialize,
    });
    assert.equal(response.status, 200);
  } finally {
    await authenticated.stop();
  }
});

test('a request without a session is refused, and unknown paths answer in JSON', async () => {
  const server = await start();
  try {
    const noSession = await rawRequest(server.port, {
      method: 'POST',
      path: '/mcp',
      headers: mcpHeaders,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(noSession.status, 400);
    assert.equal((await rawRequest(server.port, { path: '/mcp' })).status, 400);

    const missing = await rawRequest(server.port, { path: '/connections/anything' });
    assert.equal(missing.status, 404);
    assert.deepEqual(JSON.parse(missing.text), { error: 'Not found' });
    assert.equal(missing.headers['x-content-type-options'], 'nosniff');
    assert.equal(missing.headers['x-powered-by'], undefined);
  } finally {
    await server.stop();
  }
});

test('a malformed or oversized body gets a JSON error without a stack trace', async () => {
  const server = await start();
  try {
    const malformed = await postWebhook(server, '{"event": ');
    assert.equal(malformed.status, 400);
    assert.equal(typeof JSON.parse(malformed.text).error, 'string');
    assert.doesNotMatch(malformed.text, /node_modules|\bat /);

    const oversized = await postWebhook(server, JSON.stringify({ pad: 'x'.repeat(1_100_000) }));
    assert.equal(oversized.status, 413);
    assert.doesNotMatch(oversized.text, /node_modules/);
  } finally {
    await server.stop();
  }
});

test('with no verification secret the webhook is switched off and stores nothing', async () => {
  const server = await start();
  try {
    const response = await postWebhook(server, JSON.stringify({ event: 'item_comment_reply' }));
    assert.equal(response.status, 503);
    assert.match(response.text, /not configured/);
    const challenge = await postWebhook(
      server,
      JSON.stringify({ event: 'verify_webhook', content: { challenge: 1 } }),
    );
    assert.equal(challenge.status, 503);
    assert.equal((await server.events.list()).items.length, 0);
  } finally {
    await server.stop();
  }
});

test('X-Douyin-Signature is verified over the bytes as received', async () => {
  const secret = 'client-secret';
  const server = await start({ DOUYIN_CLIENT_KEY: 'key', DOUYIN_CLIENT_SECRET: secret });
  try {
    // Douyin's own FAQ notes that a delivery can end in a newline, which re-serialising would drop.
    const body = `{"event":"item_comment_reply",  "content":{"text":"你好"}}\n`;
    const accepted = await postWebhook(server, body, {
      'x-douyin-signature': douyinSignature(secret, body),
    });
    assert.equal(accepted.status, 200);
    assert.equal(JSON.parse(accepted.text).ok, true);

    assert.equal((await postWebhook(server, body)).status, 401);
    assert.equal(
      (await postWebhook(server, body, { 'x-douyin-signature': douyinSignature('other', body) }))
        .status,
      401,
    );
    assert.equal(
      (
        await postWebhook(server, body.trim(), {
          'x-douyin-signature': douyinSignature(secret, body),
        })
      ).status,
      401,
    );

    const stored = (await server.events.list()).items;
    assert.equal(stored.length, 1);
    assert.equal(stored[0].type, 'item_comment_reply');
  } finally {
    await server.stop();
  }
});

test('the address check echoes the challenge only for a signed request', async () => {
  const secret = 'client-secret';
  const server = await start({ DOUYIN_CLIENT_KEY: 'key', DOUYIN_CLIENT_SECRET: secret });
  try {
    const body = JSON.stringify({
      event: 'verify_webhook',
      client_key: 'key',
      content: { challenge: 12345 },
    });
    const echoed = await postWebhook(server, body, {
      'x-douyin-signature': douyinSignature(secret, body),
    });
    assert.equal(echoed.status, 200);
    assert.deepEqual(JSON.parse(echoed.text), { challenge: 12345 });
    assert.equal((await postWebhook(server, body)).status, 401);
    assert.equal((await server.events.list()).items.length, 0);
  } finally {
    await server.stop();
  }
});

test('a gateway secret verifies an HMAC-SHA256 of the raw body', async () => {
  const secret = 'gateway-secret';
  const server = await start({ DOUYIN_WEBHOOK_SECRET: secret });
  try {
    const body = JSON.stringify({ event: 'im_receive_msg', content: { text: 'hi' } });
    const hmac = createHmac('sha256', secret).update(body).digest('hex');
    assert.equal(
      (await postWebhook(server, body, { 'x-olano-webhook-signature': hmac })).status,
      200,
    );
    assert.equal(
      (await postWebhook(server, body, { 'x-olano-webhook-signature': hmac.toUpperCase() })).status,
      200,
    );
    assert.equal((await postWebhook(server, body)).status, 401);
    assert.equal(
      (await postWebhook(server, `${body} `, { 'x-olano-webhook-signature': hmac })).status,
      401,
    );
    assert.equal((await server.events.list()).items.length, 2);
  } finally {
    await server.stop();
  }
});

test('with both secrets, a forwarded Douyin signature must also be right', async () => {
  const server = await start({
    DOUYIN_CLIENT_KEY: 'key',
    DOUYIN_CLIENT_SECRET: 'client-secret',
    DOUYIN_WEBHOOK_SECRET: 'gateway-secret',
  });
  try {
    const body = JSON.stringify({ event: 'item_comment_reply' });
    const hmac = createHmac('sha256', 'gateway-secret').update(body).digest('hex');
    // The gateway dropped Douyin's header: its own signature is enough.
    assert.equal(
      (await postWebhook(server, body, { 'x-olano-webhook-signature': hmac })).status,
      200,
    );
    assert.equal(
      (
        await postWebhook(server, body, {
          'x-olano-webhook-signature': hmac,
          'x-douyin-signature': douyinSignature('client-secret', body),
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await postWebhook(server, body, {
          'x-olano-webhook-signature': hmac,
          'x-douyin-signature': douyinSignature('forged', body),
        })
      ).status,
      401,
    );
    // Douyin's signature alone does not replace the gateway's.
    assert.equal(
      (
        await postWebhook(server, body, {
          'x-douyin-signature': douyinSignature('client-secret', body),
        })
      ).status,
      401,
    );
  } finally {
    await server.stop();
  }
});
