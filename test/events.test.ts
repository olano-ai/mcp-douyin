import assert from 'node:assert/strict';
import { appendFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { EventStore } from '../src/events/store.js';

test('the event store returns newest first and filters by type, time and limit', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'douyin-events-'));
  try {
    const store = new EventStore(join(directory, 'nested', 'events.jsonl'));
    assert.deepEqual(await store.list(), { items: [], hasMore: false });

    const first = await store.append('item_comment_reply', { n: 1 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await store.append('im_receive_msg', { n: 2 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const third = await store.append('item_comment_reply', { n: 3 });

    assert.deepEqual(
      (await store.list()).items.map((event) => event.id),
      [third.id, second.id, first.id],
    );
    assert.deepEqual(
      (await store.list({ type: 'item_comment_reply' })).items.map((event) => event.id),
      [third.id, first.id],
    );
    assert.deepEqual(
      (await store.list({ since: second.receivedAt })).items.map((event) => event.id),
      [third.id, second.id],
    );
    assert.deepEqual(
      (await store.list({ limit: 1 })).items.map((event) => event.id),
      [third.id],
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('a damaged line is skipped instead of failing every read', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'douyin-events-'));
  try {
    const store = new EventStore(join(directory, 'events.jsonl'));
    await store.append('before', {});
    await appendFile(store.path, '{"id": "cut-off\n', 'utf8');
    await store.append('after', {});
    assert.deepEqual(
      (await store.list()).items.map((event) => event.type),
      ['after', 'before'],
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
