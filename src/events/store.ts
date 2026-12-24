import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { EventInput, ListPage } from '../types.js';

export interface StoredEvent {
  id: string;
  receivedAt: string;
  type: string;
  payload: unknown;
}

export class EventStore {
  readonly path: string;
  constructor(path: string) {
    this.path = resolve(path);
  }

  async append(type: string, payload: unknown): Promise<StoredEvent> {
    const event: StoredEvent = {
      id: `${Date.now()}-${crypto.randomUUID()}`,
      receivedAt: new Date().toISOString(),
      type,
      payload,
    };
    await mkdir(dirname(this.path), { recursive: true });
    await appendFile(this.path, `${JSON.stringify(event)}\n`, 'utf8');
    return event;
  }

  async list(input: EventInput = {}): Promise<ListPage<StoredEvent>> {
    let text = '';
    try {
      text = await readFile(this.path, 'utf8');
    } catch (e: any) {
      if (e?.code !== 'ENOENT') throw e;
    }
    const since = input.since ? Date.parse(input.since) : 0;
    const limit = Math.min(Math.max(input.limit ?? 100, 1), 1000);
    const items = text
      .split('\n')
      .filter(Boolean)
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as StoredEvent];
        } catch {
          return [];
        }
      })
      .filter((e) => (!input.type || e.type === input.type) && Date.parse(e.receivedAt) >= since)
      .slice(-limit)
      .reverse();
    return { items, hasMore: false };
  }
}
