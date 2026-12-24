import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { EventStore } from '../src/events/store.js';
import { createProvider } from '../src/providers/index.js';
import { createMcpServer } from '../src/server.js';
import { testConfig } from './helpers.js';

const WRITE_TOOLS = [
  'douyin_reply_comment',
  'douyin_reply_message',
  'douyin_upload_video',
  'douyin_publish_video',
  'douyin_pin_comment',
];

async function connect(env: Record<string, string> = {}): Promise<Client> {
  const config = testConfig({ DOUYIN_EVENT_STORE_PATH: '/nonexistent/events.jsonl', ...env });
  const server = createMcpServer(createProvider(config, new EventStore(config.eventStorePath)));
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

test('the server reports the package version', async () => {
  const client = await connect();
  try {
    const manifest = JSON.parse(
      await readFile(new URL('../package.json', import.meta.url), 'utf8'),
    );
    assert.deepEqual(client.getServerVersion(), { name: 'douyin', version: manifest.version });
  } finally {
    await client.close();
  }
});

test('every tool is namespaced and says whether it reads or writes', async () => {
  const client = await connect();
  try {
    const { tools } = await client.listTools();
    assert.equal(tools.length, 17);
    for (const tool of tools) {
      assert.match(tool.name, /^douyin_[a-z_]+$/);
      assert.ok(tool.description, tool.name);
      assert.equal(tool.annotations?.readOnlyHint, !WRITE_TOOLS.includes(tool.name), tool.name);
    }
    assert.deepEqual(
      tools
        .filter((tool) => tool.annotations?.readOnlyHint === false)
        .map((tool) => tool.name)
        .sort(),
      [...WRITE_TOOLS].sort(),
    );
    const events = tools.find((tool) => tool.name === 'douyin_get_events');
    assert.equal(events?.annotations?.openWorldHint, false);
  } finally {
    await client.close();
  }
});

test('invalid arguments and provider failures come back as tool errors, not crashes', async () => {
  const client = await connect();
  try {
    const invalid = await client.callTool({
      name: 'douyin_list_videos',
      arguments: { count: 500 },
    });
    assert.equal(invalid.isError, true);

    const unsupported = await client.callTool({
      name: 'douyin_list_conversations',
      arguments: {},
    });
    assert.equal(unsupported.isError, true);
    assert.match(JSON.stringify(unsupported.content), /does not expose a general historical/);

    const unconfigured = await client.callTool({ name: 'douyin_list_videos', arguments: {} });
    assert.equal(unconfigured.isError, true);
    assert.match(JSON.stringify(unconfigured.content), /DOUYIN_OPEN_ID is required/);
  } finally {
    await client.close();
  }
});
