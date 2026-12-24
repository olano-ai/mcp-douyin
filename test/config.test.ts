import assert from 'node:assert/strict';
import test from 'node:test';
import { isLoopbackHost, loadConfig } from '../src/config.js';

const multiUser = {
  DOUYIN_MULTI_USER: 'true',
  DOUYIN_TRANSPORT: 'http',
  DOUYIN_CLIENT_KEY: 'client-key',
  DOUYIN_CLIENT_SECRET: 'client-secret',
  DOUYIN_PUBLIC_BASE_URL: 'https://douyin.example.com',
  DOUYIN_OAUTH_REDIRECT_URI: 'https://douyin.example.com/oauth/douyin/callback',
  DOUYIN_CONNECTION_ADMIN_TOKEN: 'a'.repeat(32),
  DOUYIN_CREDENTIAL_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};

test('the defaults are the sanctioned, local, single-account setup', () => {
  const config = loadConfig({});
  assert.equal(config.provider, 'official');
  assert.equal(config.transport, 'stdio');
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.port, 8787);
  assert.equal(config.enableWriteTools, true);
  assert.equal(config.multiUser, false);
  assert.equal(config.allowUnauthenticatedHttp, false);
  assert.deepEqual(config.allowedHosts, []);
  assert.equal(config.uploadDir, undefined);
});

test('loadConfig reads only the environment it is given', () => {
  process.env.DOUYIN_ACCESS_TOKEN = 'from-the-process';
  try {
    assert.equal(loadConfig({}).accessToken, undefined);
  } finally {
    delete process.env.DOUYIN_ACCESS_TOKEN;
  }
});

test('an HTTP bind beyond this machine needs a bearer token', () => {
  const open = { DOUYIN_TRANSPORT: 'http', DOUYIN_HTTP_HOST: '0.0.0.0' };
  assert.throws(() => loadConfig(open), /Refusing to serve \/mcp on 0\.0\.0\.0/);
  assert.equal(loadConfig({ ...open, DOUYIN_MCP_BEARER_TOKEN: 'token' }).mcpBearerToken, 'token');
  assert.equal(
    loadConfig({ ...open, DOUYIN_ALLOW_UNAUTHENTICATED_HTTP: 'true' }).allowUnauthenticatedHttp,
    true,
  );
  // Loopback and stdio are unaffected.
  assert.equal(loadConfig({ DOUYIN_TRANSPORT: 'http' }).host, '127.0.0.1');
  assert.equal(loadConfig({ DOUYIN_HTTP_HOST: '0.0.0.0' }).transport, 'stdio');
});

test('loopback detection covers the names a Host header can carry', () => {
  for (const host of ['127.0.0.1', 'localhost', 'LOCALHOST', '::1', '[::1]'])
    assert.equal(isLoopbackHost(host), true, host);
  for (const host of ['0.0.0.0', '::', '192.168.1.10', 'example.com'])
    assert.equal(isLoopbackHost(host), false, host);
});

test('malformed settings fail at startup with the variable named', () => {
  assert.throws(() => loadConfig({ DOUYIN_PROVIDER: 'scraper' }), /DOUYIN_PROVIDER/);
  assert.throws(() => loadConfig({ DOUYIN_TRANSPORT: 'sse' }), /DOUYIN_TRANSPORT/);
  assert.throws(() => loadConfig({ DOUYIN_COMMENT_MODE: 'brand' }), /DOUYIN_COMMENT_MODE/);
  assert.throws(() => loadConfig({ DOUYIN_HTTP_PORT: 'eighty' }), /DOUYIN_HTTP_PORT/);
  assert.throws(() => loadConfig({ PORT: '70000' }), /DOUYIN_HTTP_PORT/);
  assert.throws(() => loadConfig({ DOUYIN_BROWSER_TIMEOUT_MS: '0' }), /DOUYIN_BROWSER_TIMEOUT_MS/);
});

test('lists and switches are parsed leniently', () => {
  const config = loadConfig({
    DOUYIN_SCOPES: ' user_info, video.list ,,',
    DOUYIN_ENABLE_WRITE_TOOLS: 'false',
    DOUYIN_ALLOWED_HOSTS: 'Douyin.Example.com, proxy.internal',
    DOUYIN_PUBLIC_BASE_URL: 'https://douyin.example.com/',
  });
  assert.deepEqual(config.scopes, ['user_info', 'video.list']);
  assert.equal(config.enableWriteTools, false);
  assert.deepEqual(config.allowedHosts, ['douyin.example.com', 'proxy.internal']);
  assert.equal(config.publicBaseUrl, 'https://douyin.example.com');
});

test('multi-user mode accepts a complete configuration', () => {
  const config = loadConfig(multiUser);
  assert.equal(config.multiUser, true);
  assert.deepEqual(config.oauthScopes, ['user_info']);
});

test('multi-user mode refuses each incomplete or unsafe configuration', () => {
  const without = (name: keyof typeof multiUser) => {
    const env: Record<string, string> = { ...multiUser };
    delete env[name];
    return env;
  };
  assert.throws(() => loadConfig({ ...multiUser, DOUYIN_TRANSPORT: 'stdio' }), /requires.*http/);
  assert.throws(() => loadConfig({ ...multiUser, DOUYIN_PROVIDER: 'hybrid' }), /only supports/);
  assert.throws(() => loadConfig(without('DOUYIN_CLIENT_SECRET')), /DOUYIN_CLIENT_SECRET/);
  assert.throws(
    () => loadConfig({ ...multiUser, DOUYIN_PUBLIC_BASE_URL: 'http://douyin.example.com' }),
    /HTTPS DOUYIN_PUBLIC_BASE_URL/,
  );
  assert.throws(
    () =>
      loadConfig({
        ...multiUser,
        DOUYIN_OAUTH_REDIRECT_URI: 'https://other.example.com/oauth/douyin/callback',
      }),
    /DOUYIN_OAUTH_REDIRECT_URI must equal/,
  );
  assert.throws(
    () => loadConfig({ ...multiUser, DOUYIN_CONNECTION_ADMIN_TOKEN: 'short' }),
    /at least 32 characters/,
  );
  assert.throws(
    () => loadConfig({ ...multiUser, DOUYIN_CREDENTIAL_ENCRYPTION_KEY: 'too-short' }),
    /exactly 32 bytes/,
  );
  assert.throws(
    () => loadConfig({ ...multiUser, DOUYIN_OAUTH_SCOPES: 'video.list' }),
    /must include user_info/,
  );
});
