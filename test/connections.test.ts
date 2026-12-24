import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ConnectionStore } from '../src/connections/store.js';
import type { DouyinCredentials } from '../src/oauth/douyin.js';

const credentials: DouyinCredentials = {
  accessToken: 'act.secret-access',
  refreshToken: 'rft.secret-refresh',
  openId: 'open-secret-user',
  scopes: ['user_info', 'video.list'],
  accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
  refreshTokenExpiresAt: '2030-01-02T00:00:00.000Z',
};

test('connection credentials are encrypted and resolved by a per-connection bearer token', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'douyin-connections-'));
  try {
    const path = join(directory, 'connections.json');
    const store = new ConnectionStore(path, Buffer.alloc(32, 7).toString('base64'));
    const created = await store.create('olano-user-1', ['user_info', 'video.list']);
    const { state } = await store.beginAuthorization(created.setupToken);
    const connectionId = await store.consumeAuthorizationState(state);
    await store.completeAuthorization(connectionId, credentials);

    const resolved = await store.resolveMcpBearerToken(created.mcpBearerToken);
    assert.deepEqual(resolved, { connectionId: 'olano-user-1', credentials });
    assert.equal(await store.resolveMcpBearerToken('wrong-token'), undefined);

    const disk = await readFile(path, 'utf8');
    assert.equal(disk.includes(credentials.accessToken), false);
    assert.equal(disk.includes(credentials.refreshToken), false);
    assert.equal(disk.includes(credentials.openId), false);
    assert.equal(disk.includes(created.mcpBearerToken), false);
    assert.equal(disk.includes(created.setupToken), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('OAuth state is one-time and webhook lookup remains tenant-scoped', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'douyin-connections-'));
  try {
    const store = new ConnectionStore(
      join(directory, 'connections.json'),
      Buffer.alloc(32, 8).toString('hex'),
    );
    const first = await store.create('tenant-a', ['user_info']);
    const second = await store.create('tenant-b', ['user_info']);
    const firstState = (await store.beginAuthorization(first.setupToken)).state;
    const secondState = (await store.beginAuthorization(second.setupToken)).state;
    await store.completeAuthorization(
      await store.consumeAuthorizationState(firstState),
      credentials,
    );
    await store.completeAuthorization(await store.consumeAuthorizationState(secondState), {
      ...credentials,
      openId: 'open-user-b',
    });

    await assert.rejects(
      () => store.consumeAuthorizationState(firstState),
      /Invalid or expired OAuth state/,
    );
    assert.equal((await store.findByOpenIds(['sender', 'open-user-b']))?.connectionId, 'tenant-b');
    assert.notEqual(store.eventStorePath('tenant-a'), store.eventStorePath('tenant-b'));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
