import assert from 'node:assert/strict';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

/**
 * Starts the built server the way an MCP client does, with a simulated Douyin API behind it.
 * Run it with `npm run demo`. It needs no account, no credentials and no network.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MOCK = pathToFileURL(path.join(HERE, 'mock.mjs')).href;

async function session(writes, run) {
  const client = new Client({ name: 'offline-demo', version: '1' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--import', MOCK, path.join(HERE, '..', 'dist', 'index.js')],
      env: {
        PATH: process.env.PATH ?? '',
        DOUYIN_ACCESS_TOKEN: 'demo-token',
        DOUYIN_OPEN_ID: 'demo-open-id',
        DOUYIN_SCOPES: 'user_info,video.comment',
        DOUYIN_ENABLE_WRITE_TOOLS: String(writes),
      },
    }),
  );
  try {
    console.log(`\nDOUYIN_ENABLE_WRITE_TOOLS=${writes}`);
    await run(async (name, args = {}) => {
      console.log(`\n> ${name} ${JSON.stringify(args)}`);
      const { content, isError = false } = await client.callTool({ name, arguments: args });
      return { isError, text: content[0].text };
    });
  } finally {
    await client.close();
  }
}

const reply = {
  item_id: 'demo-video',
  comment_id: 'demo-1',
  content: 'We open at 9 am on Sunday.',
};

console.log('Offline demo: made-up data, no Douyin account, no network');

await session(false, async (call) => {
  const status = JSON.parse((await call('douyin_get_authorization_status')).text);
  assert.equal(status.authorized, true);
  const ready = status.capabilities.filter((item) => item.available).map((i) => i.capability);
  console.log({ authorized: true, nickname: status.account.nickname, ready });

  const page = JSON.parse((await call('douyin_list_comments', { item_id: 'demo-video' })).text);
  assert.equal(page.items.length, 2);
  console.log(page.items);

  const refused = await call('douyin_reply_comment', reply);
  assert.equal(refused.isError, true);
  assert.match(refused.text, /Write tools are disabled/);
  console.log(`Refused: ${refused.text}`);
});

// A real client should ask the account owner to approve this exact reply before it is sent.
await session(true, async (call) => {
  console.log('Simulated approval for one reply');
  const sent = await call('douyin_reply_comment', reply);
  assert.equal(sent.isError, false);
  console.log(JSON.parse(sent.text).data);
});
