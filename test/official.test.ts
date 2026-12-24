import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { EventStore } from '../src/events/store.js';
import { OfficialDouyinProvider } from '../src/providers/official.js';
import { stubDouyin, testConfig } from './helpers.js';

const account = {
  DOUYIN_ACCESS_TOKEN: 'act.test-access-token',
  DOUYIN_OPEN_ID: 'open-id-test',
  DOUYIN_SCOPES: 'user_info,video.list,video.create.bind,video.comment',
};

function provider(env: Record<string, string> = {}): OfficialDouyinProvider {
  const config = testConfig({ ...account, ...env });
  return new OfficialDouyinProvider(config, new EventStore('/nonexistent/events.jsonl'));
}

function capability(official: OfficialDouyinProvider, name: string) {
  return official.capabilities().find((item) => item.capability === name);
}

async function withFiles<T>(
  run: (paths: { uploads: string; clip: string; secret: string; link: string }) => Promise<T>,
): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), 'douyin-upload-'));
  try {
    const uploads = join(directory, 'uploads');
    await mkdir(uploads);
    const clip = join(uploads, 'clip.mp4');
    const secret = join(directory, 'secret.txt');
    const link = join(uploads, 'link.mp4');
    await writeFile(clip, 'video-bytes');
    await writeFile(secret, 'not-a-video');
    await symlink(secret, link);
    return await run({ uploads, clip, secret, link });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('the access token travels in a header, never in the URL', async () => {
  const douyin = stubDouyin(() => ({ data: { error_code: 0, list: [{ item_id: 'v1' }] } }));
  try {
    const page = await provider().listVideos(0, 5);
    assert.deepEqual(page.items, [{ item_id: 'v1' }]);
    const [call] = douyin.calls;
    assert.equal(call.url.pathname, '/video/list/');
    assert.equal(call.url.searchParams.get('open_id'), 'open-id-test');
    assert.equal(call.url.href.includes('act.test-access-token'), false);
    assert.equal(new Headers(call.init?.headers).get('access-token'), 'act.test-access-token');
  } finally {
    douyin.restore();
  }
});

test('a Douyin error keeps its code and description', async () => {
  const douyin = stubDouyin(() => ({
    data: { error_code: 2190008, description: 'access_token过期' },
  }));
  try {
    await assert.rejects(() => provider().listVideos(), /2190008: access_token过期/);
  } finally {
    douyin.restore();
  }
});

test('a non-JSON answer is reported by status, without echoing the body', async () => {
  const douyin = stubDouyin(
    () => new Response('<html>Bad gateway act.test-access-token</html>', { status: 502 }),
  );
  try {
    await assert.rejects(
      () => provider().listVideos(),
      (error: Error) => {
        assert.match(error.message, /non-JSON response \(HTTP 502\)/);
        assert.equal(error.message.includes('Bad gateway'), false);
        return true;
      },
    );
  } finally {
    douyin.restore();
  }
});

test('DOUYIN_ENABLE_WRITE_TOOLS=false stops every write before any request', async () => {
  const douyin = stubDouyin(() => ({ data: { error_code: 0 } }));
  try {
    const readOnly = provider({ DOUYIN_ENABLE_WRITE_TOOLS: 'false' });
    const disabled = /Write tools are disabled/;
    await assert.rejects(
      () => readOnly.replyComment({ itemId: 'i', commentId: 'c', content: 'x' }),
      disabled,
    );
    await assert.rejects(() => readOnly.pinComment({ itemId: 'i', commentId: 'c' }), disabled);
    await assert.rejects(() => readOnly.uploadVideo({ filePath: '/etc/hostname' }), disabled);
    await assert.rejects(() => readOnly.publishVideo({ videoId: 'v' }), disabled);
    assert.equal(douyin.calls.length, 0);
  } finally {
    douyin.restore();
  }
});

test('uploads are confined to DOUYIN_UPLOAD_DIR, symlinks included', async () => {
  await withFiles(async ({ uploads, clip, secret, link }) => {
    const douyin = stubDouyin(() => ({ data: { error_code: 0, video: { video_id: 'v-123' } } }));
    try {
      const confined = provider({ DOUYIN_UPLOAD_DIR: uploads });
      assert.deepEqual(await confined.uploadVideo({ filePath: clip }), { video_id: 'v-123' });
      const [call] = douyin.calls;
      assert.equal(call.url.pathname, '/api/douyin/v1/video/upload_video/');
      const sent = (call.init?.body as FormData).get('video') as File;
      assert.equal(sent.name, 'clip.mp4');
      assert.equal(await sent.text(), 'video-bytes');

      const outside = /inside DOUYIN_UPLOAD_DIR/;
      await assert.rejects(() => confined.uploadVideo({ filePath: secret }), outside);
      await assert.rejects(() => confined.uploadVideo({ filePath: link }), outside);
      await assert.rejects(
        () => confined.uploadVideo({ filePath: join(uploads, '..', 'secret.txt') }),
        outside,
      );
      await assert.rejects(() => confined.uploadVideo({ filePath: uploads }), outside);
      await assert.rejects(
        () => confined.uploadVideo({ filePath: join(uploads, 'missing.mp4') }),
        /does not point to a readable file/,
      );
      assert.equal(douyin.calls.length, 1);
    } finally {
      douyin.restore();
    }
  });
});

test('over HTTP, uploads stay off until an upload directory is named', async () => {
  await withFiles(async ({ uploads, clip }) => {
    const douyin = stubDouyin(() => ({ data: { error_code: 0, video: { video_id: 'v-1' } } }));
    try {
      const remote = provider({ DOUYIN_TRANSPORT: 'http' });
      assert.equal(capability(remote, 'content.upload')?.available, false);
      await assert.rejects(
        () => remote.uploadVideo({ filePath: clip }),
        /disabled over HTTP until DOUYIN_UPLOAD_DIR/,
      );
      assert.equal(douyin.calls.length, 0);

      const remoteConfined = provider({ DOUYIN_TRANSPORT: 'http', DOUYIN_UPLOAD_DIR: uploads });
      assert.equal(capability(remoteConfined, 'content.upload')?.available, true);
      assert.deepEqual(await remoteConfined.uploadVideo({ filePath: clip }), { video_id: 'v-1' });

      // Over stdio the caller started the process, so the file is on their own disk.
      const local = provider();
      assert.equal(capability(local, 'content.upload')?.available, true);
      assert.deepEqual(await local.uploadVideo({ filePath: clip }), { video_id: 'v-1' });
    } finally {
      douyin.restore();
    }
  });
});

test('capabilities follow the granted scopes', () => {
  const narrow = provider({ DOUYIN_SCOPES: 'user_info' });
  assert.equal(capability(narrow, 'account')?.available, true);
  assert.equal(capability(narrow, 'videos.read')?.available, false);
  assert.equal(capability(narrow, 'content.publish')?.available, false);
  assert.equal(capability(narrow, 'messages')?.available, false);
  const unconfigured = new OfficialDouyinProvider(
    testConfig(),
    new EventStore('/nonexistent/events.jsonl'),
  );
  assert.equal(capability(unconfigured, 'account')?.available, false);
});
