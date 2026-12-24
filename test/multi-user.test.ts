import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { EventStore } from '../src/events/store.js';
import { createHttpApp } from '../src/http.js';
import { createProvider } from '../src/providers/index.js';
import { listen, rawRequest, stubDouyin, testConfig, toolJson } from './helpers.js';

const ADMIN = 'admin-token-'.padEnd(40, 'x');
const CLIENT_SECRET = 'client-secret';
const PUBLIC = 'https://douyin.example.com';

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

async function mcpClient(url: string, token: string): Promise<Client> {
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

test('two accounts connect through OAuth and stay isolated from each other', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'douyin-multi-'));
  // Each authorization code stands for one Douyin account; tokens are derived from the open_id.
  const douyin = stubDouyin((url, init) => {
    if (url.pathname === '/oauth/access_token/') {
      const code = (init?.body as URLSearchParams).get('code');
      return {
        message: 'success',
        data: {
          error_code: 0,
          access_token: `act.${code}`,
          refresh_token: `rft.${code}`,
          open_id: `open-${code}`,
          scope: 'user_info,video.list',
          expires_in: 3600,
          refresh_expires_in: 86400 * 30,
        },
      };
    }
    if (url.pathname === '/oauth/userinfo/') {
      const openId = (init?.body as URLSearchParams).get('open_id');
      return { data: { error_code: 0, open_id: openId, nickname: `nick-${openId}` } };
    }
    return { data: { error_code: 0 } };
  });
  const config = testConfig({
    DOUYIN_MULTI_USER: 'true',
    DOUYIN_TRANSPORT: 'http',
    DOUYIN_CLIENT_KEY: 'client-key',
    DOUYIN_CLIENT_SECRET: CLIENT_SECRET,
    DOUYIN_PUBLIC_BASE_URL: PUBLIC,
    DOUYIN_OAUTH_REDIRECT_URI: `${PUBLIC}/oauth/douyin/callback`,
    DOUYIN_OAUTH_SCOPES: 'user_info,video.list',
    DOUYIN_CONNECTION_ADMIN_TOKEN: ADMIN,
    DOUYIN_CREDENTIAL_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
    DOUYIN_CONNECTION_STORE_PATH: join(directory, 'connections.json'),
    DOUYIN_EVENT_STORE_PATH: join(directory, 'events.jsonl'),
    DOUYIN_OPERATOR_NAME: 'Acme <Studio>',
  });
  const events = new EventStore(config.eventStorePath);
  const { app, closeSessions } = createHttpApp(config, createProvider(config, events), events);
  const server = await listen(app);
  const admin = { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' };

  async function provision(connectionId: string) {
    const response = await fetch(`${server.url}/connections`, {
      method: 'POST',
      headers: admin,
      body: JSON.stringify({ connection_id: connectionId }),
    });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return (await response.json()) as {
      connection_id: string;
      authorization_url: string;
      mcp_url: string;
      mcp_bearer_token: string;
    };
  }

  /** Follows the account owner's path: setup link, Douyin consent, callback. */
  async function authorize(authorizationUrl: string, code: string) {
    const setup = new URL(authorizationUrl);
    assert.equal(setup.origin, PUBLIC);
    const start = await fetch(`${server.url}${setup.pathname}${setup.search}`, {
      redirect: 'manual',
    });
    assert.equal(start.status, 302);
    const consent = new URL(start.headers.get('location') ?? '');
    assert.equal(consent.origin, 'https://open.douyin.com');
    assert.equal(consent.searchParams.get('client_key'), 'client-key');
    assert.equal(consent.searchParams.get('redirect_uri'), `${PUBLIC}/oauth/douyin/callback`);
    const state = consent.searchParams.get('state') ?? '';
    const callback = await fetch(
      `${server.url}/oauth/douyin/callback?code=${code}&state=${encodeURIComponent(state)}`,
    );
    return { callback, state, consent };
  }

  function signedWebhook(payload: unknown) {
    const body = JSON.stringify(payload);
    return rawRequest(server.port, {
      method: 'POST',
      path: '/webhooks/douyin',
      headers: {
        'content-type': 'application/json',
        'x-douyin-signature': createHash('sha1').update(CLIENT_SECRET).update(body).digest('hex'),
      },
      body,
    });
  }

  try {
    const health = await (await fetch(`${server.url}/health`)).json();
    assert.equal(health.authentication, 'per-connection-bearer');

    // The admin API is closed without the admin token.
    for (const authorization of [undefined, 'Bearer nope']) {
      const refused = await fetch(`${server.url}/connections`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(authorization ? { authorization } : {}),
        },
        body: '{}',
      });
      assert.equal(refused.status, 401);
    }

    const a = await provision('tenant-a');
    assert.equal(a.connection_id, 'tenant-a');
    assert.equal(a.mcp_url, `${PUBLIC}/mcp`);
    const duplicate = await fetch(`${server.url}/connections`, {
      method: 'POST',
      headers: admin,
      body: JSON.stringify({ connection_id: 'tenant-a' }),
    });
    assert.equal(duplicate.status, 409);
    const tooWide = await fetch(`${server.url}/connections`, {
      method: 'POST',
      headers: admin,
      body: JSON.stringify({ connection_id: 'tenant-x', scopes: ['user_info', 'im'] }),
    });
    assert.equal(tooWide.status, 400);

    // A provisioned connection cannot be used before its owner has authorized it.
    const early = await rawRequest(server.port, {
      method: 'POST',
      path: '/mcp',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${a.mcp_bearer_token}`,
      },
      body: initialize,
    });
    assert.equal(early.status, 401);

    const first = await authorize(a.authorization_url, 'alpha');
    assert.equal(first.consent.searchParams.get('scope'), 'user_info,video.list');
    assert.equal(first.callback.status, 200);
    const page = await first.callback.text();
    assert.match(page, /Douyin connected/);
    // The operator's name is escaped, and the page allows no script.
    assert.match(page, /Acme &lt;Studio&gt;/);
    assert.equal(page.includes('<Studio>'), false);
    assert.match(first.callback.headers.get('content-security-policy') ?? '', /default-src 'none'/);

    // The state and the setup link are both single use.
    const replay = await fetch(
      `${server.url}/oauth/douyin/callback?code=alpha&state=${encodeURIComponent(first.state)}`,
    );
    assert.equal(replay.status, 400);
    const usedLink = new URL(a.authorization_url);
    const reused = await fetch(`${server.url}${usedLink.pathname}${usedLink.search}`, {
      redirect: 'manual',
    });
    assert.equal(reused.status, 400);
    assert.match(await reused.text(), /invalid or expired/);

    const b = await provision('tenant-b');
    assert.equal((await authorize(b.authorization_url, 'beta')).callback.status, 200);

    // Nothing that identifies an account or lets a caller in is stored in the clear.
    const disk = await readFile(config.connectionStorePath, 'utf8');
    for (const secret of ['act.alpha', 'rft.alpha', 'open-alpha', a.mcp_bearer_token])
      assert.equal(disk.includes(secret), false, secret);

    const status = await (
      await fetch(`${server.url}/connections/tenant-a`, { headers: admin })
    ).json();
    assert.equal(status.connected, true);
    assert.deepEqual(status.scopes, ['user_info', 'video.list']);
    assert.equal(JSON.stringify(status).includes('act.alpha'), false);

    const clientA = await mcpClient(server.url, a.mcp_bearer_token);
    const clientB = await mcpClient(server.url, b.mcp_bearer_token);
    try {
      // Each bearer token reaches its own Douyin account and no other.
      const accountA = toolJson(
        await clientA.callTool({ name: 'douyin_get_account', arguments: {} }),
      );
      const accountB = toolJson(
        await clientB.callTool({ name: 'douyin_get_account', arguments: {} }),
      );
      assert.equal(accountA.nickname, 'nick-open-alpha');
      assert.equal(accountB.nickname, 'nick-open-beta');
      const userinfo = douyin.calls.filter((call) => call.url.pathname === '/oauth/userinfo/');
      assert.deepEqual(
        userinfo.map((call) => (call.init?.body as URLSearchParams).get('access_token')),
        ['act.alpha', 'act.beta'],
      );

      // A session opened with one token cannot be driven with the other.
      const sessionA = (clientA.transport as StreamableHTTPClientTransport).sessionId ?? '';
      const hijack = await rawRequest(server.port, {
        method: 'POST',
        path: '/mcp',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${b.mcp_bearer_token}`,
          'mcp-session-id': sessionA,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/list' }),
      });
      assert.equal(hijack.status, 403);

      // A webhook lands in the event store of the account it names, and only there.
      const unsigned = await rawRequest(server.port, {
        method: 'POST',
        path: '/webhooks/douyin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event: 'item_comment_reply', open_id: 'open-beta' }),
      });
      assert.equal(unsigned.status, 401);
      const delivered = await signedWebhook({
        event: 'item_comment_reply',
        open_id: 'open-beta',
        content: { text: 'for b only' },
      });
      assert.equal(delivered.status, 200);
      const stranger = await signedWebhook({ event: 'item_comment_reply', open_id: 'open-nobody' });
      assert.deepEqual(JSON.parse(stranger.text), { ok: true, ignored: true });

      const eventsA = toolJson(
        await clientA.callTool({ name: 'douyin_get_events', arguments: {} }),
      );
      const eventsB = toolJson(
        await clientB.callTool({ name: 'douyin_get_events', arguments: {} }),
      );
      assert.equal(eventsA.items.length, 0);
      assert.equal(eventsB.items.length, 1);
      assert.equal(eventsB.items[0].payload.content.text, 'for b only');

      // When the owner revokes access on Douyin, the connection stops working at once.
      const revoked = await signedWebhook({ event: 'unauthorize', open_id: 'open-alpha' });
      assert.equal(revoked.status, 200);
      const afterRevoke = await rawRequest(server.port, {
        method: 'POST',
        path: '/mcp',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${a.mcp_bearer_token}`,
        },
        body: initialize,
      });
      assert.equal(afterRevoke.status, 401);
      const statusAfter = await (
        await fetch(`${server.url}/connections/tenant-a`, { headers: admin })
      ).json();
      assert.equal(statusAfter.connected, false);

      // The other account is untouched, and can be reconnected or removed by the admin.
      const stillB = toolJson(
        await clientB.callTool({ name: 'douyin_get_account', arguments: {} }),
      );
      assert.equal(stillB.nickname, 'nick-open-beta');
      const reconnect = await fetch(`${server.url}/connections/tenant-a/reconnect`, {
        method: 'POST',
        headers: admin,
        body: '{}',
      });
      assert.equal(reconnect.status, 200);
      assert.match((await reconnect.json()).authorization_url, /setup_token=/);
      const unknown = await fetch(`${server.url}/connections/tenant-z/reconnect`, {
        method: 'POST',
        headers: admin,
        body: '{}',
      });
      assert.equal(unknown.status, 404);

      const removed = await fetch(`${server.url}/connections/tenant-b`, {
        method: 'DELETE',
        headers: admin,
      });
      assert.equal(removed.status, 204);
      assert.equal(
        (await fetch(`${server.url}/connections/tenant-b`, { headers: admin })).status,
        404,
      );
      const afterDelete = await rawRequest(server.port, {
        method: 'POST',
        path: '/mcp',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${b.mcp_bearer_token}`,
        },
        body: initialize,
      });
      assert.equal(afterDelete.status, 401);
    } finally {
      await clientA.close().catch(() => undefined);
      await clientB.close().catch(() => undefined);
    }
  } finally {
    douyin.restore();
    await closeSessions();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  }
});
