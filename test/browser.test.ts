import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { EventStore } from '../src/events/store.js';
import { BrowserDouyinProvider, browserCliEnv } from '../src/providers/browser.js';
import { testConfig } from './helpers.js';

// Stands in for the third-party CLI: reports the arguments and DOUYIN_* variables it was given.
const FAKE_CLI = `
console.log('progress line');
console.log(JSON.stringify({
  argv: process.argv.slice(2),
  env: Object.keys(process.env).filter((name) => name.startsWith('DOUYIN_')).sort(),
}));
`;

async function withCli<T>(
  run: (browser: BrowserDouyinProvider) => Promise<T>,
  env: Record<string, string> = {},
): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), 'douyin-cli-'));
  try {
    await writeFile(join(directory, 'cli.js'), FAKE_CLI);
    const config = testConfig({
      DOUYIN_PROVIDER: 'browser',
      DOUYIN_BROWSER_CLI_PATH: directory,
      ...env,
    });
    return await run(new BrowserDouyinProvider(config, new EventStore('/nonexistent/e.jsonl')));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("the browser CLI's environment carries none of this server's secrets", () => {
  const child = browserCliEnv({
    PATH: '/usr/bin',
    DOUYIN_ACCOUNT: 'second',
    DOUYIN_BROWSER_CLI_PATH: '/opt/douyin-cli',
    DOUYIN_CLIENT_KEY: 'k',
    DOUYIN_CLIENT_SECRET: 's',
    DOUYIN_ACCESS_TOKEN: 'a',
    DOUYIN_REFRESH_TOKEN: 'r',
    DOUYIN_OPEN_ID: 'o',
    DOUYIN_MCP_BEARER_TOKEN: 'b',
    DOUYIN_WEBHOOK_SECRET: 'w',
    DOUYIN_CONNECTION_ADMIN_TOKEN: 'c',
    DOUYIN_CREDENTIAL_ENCRYPTION_KEY: 'e',
  });
  assert.deepEqual(child, {
    PATH: '/usr/bin',
    DOUYIN_ACCOUNT: 'second',
    DOUYIN_BROWSER_CLI_PATH: '/opt/douyin-cli',
  });
});

test('the CLI is started without secrets and with each value as its own argument', async () => {
  process.env.DOUYIN_CLIENT_SECRET = 'must-not-reach-the-cli';
  process.env.DOUYIN_ACCESS_TOKEN = 'must-not-reach-the-cli';
  process.env.DOUYIN_ACCOUNT = 'second';
  try {
    await withCli(async (browser) => {
      const reply = (await browser.replyComment({
        itemId: '7300000000000000000',
        commentId: '7300000000000000001',
        content: 'thanks; $(touch /tmp/x) && "quoted" 谢谢',
      })) as { argv: string[]; env: string[] };
      assert.deepEqual(reply.argv, [
        'post',
        '7300000000000000000',
        'thanks; $(touch /tmp/x) && "quoted" 谢谢',
        '--reply-to',
        '7300000000000000001',
      ]);
      assert.deepEqual(reply.env, ['DOUYIN_ACCOUNT']);
    });
  } finally {
    delete process.env.DOUYIN_CLIENT_SECRET;
    delete process.env.DOUYIN_ACCESS_TOKEN;
    delete process.env.DOUYIN_ACCOUNT;
  }
});

test('a value that looks like an option never reaches the CLI', async () => {
  await withCli(async (browser) => {
    const invalid = /not a valid Douyin identifier/;
    await assert.rejects(() => browser.listComments({ itemId: '--output=/tmp/x' }), invalid);
    await assert.rejects(
      () => browser.listCommentReplies({ itemId: '1', commentId: '-h' }),
      invalid,
    );
    await assert.rejects(() => browser.listComments({ itemId: 'has space' }), invalid);
    await assert.rejects(
      () => browser.replyMessage({ conversationId: '--help', text: 'hi' }),
      invalid,
    );
    await assert.rejects(
      () => browser.replyComment({ itemId: '1', commentId: '2', content: ' --flag value' }),
      /cannot start with "-"/,
    );
    await assert.rejects(
      () => browser.replyMessage({ conversationId: 'MS4wLjABAAAA', text: '-x' }),
      /cannot start with "-"/,
    );
    // Ordinary identifiers, including the base64-like sec_user_id, pass.
    const sent = (await browser.replyMessage({
      conversationId: 'MS4wLjABAAAA_x-y=',
      text: 'hello - there',
    })) as { argv: string[] };
    assert.deepEqual(sent.argv, ['dm', 'send', 'MS4wLjABAAAA_x-y=', 'hello - there']);
  });
});

test('browser writes honour the write switch, and unsupported tools say so', async () => {
  await withCli(
    async (browser) => {
      await assert.rejects(
        () => browser.replyComment({ itemId: '1', commentId: '2', content: 'x' }),
        /Write tools are disabled/,
      );
      await assert.rejects(
        () => browser.replyMessage({ conversationId: 'c', text: 'x' }),
        /Write tools are disabled/,
      );
      await assert.rejects(() => browser.uploadVideo({ filePath: '/x' }), /does not expose/);
    },
    { DOUYIN_ENABLE_WRITE_TOOLS: 'false' },
  );
});

test('without a CLI path the browser provider reports itself unavailable', async () => {
  const browser = new BrowserDouyinProvider(
    testConfig({ DOUYIN_PROVIDER: 'browser' }),
    new EventStore('/nonexistent/e.jsonl'),
  );
  assert.equal(
    browser.capabilities().some((item) => item.capability === 'messages' && item.available),
    false,
  );
  await assert.rejects(() => browser.listVideos(), /DOUYIN_BROWSER_CLI_PATH is required/);
});
