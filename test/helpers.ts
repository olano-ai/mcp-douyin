import { once } from 'node:events';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';
import { loadConfig, type Config } from '../src/config.js';

/** Builds a config from an explicit environment, so a test never reads the developer's own. */
export function testConfig(env: Record<string, string> = {}): Config {
  return loadConfig({ ...env });
}

export interface Listening {
  url: string;
  port: number;
  close(): Promise<void>;
}

export async function listen(app: Express): Promise<Listening> {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    close: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
}

export interface RawResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
}

/** A request with full control over the Host header and the body bytes, which fetch does not give. */
export function rawRequest(
  port: number,
  options: { method?: string; path: string; headers?: Record<string, string>; body?: string },
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method: options.method ?? 'GET',
        path: options.path,
        headers: options.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            text: Buffer.concat(chunks).toString('utf8'),
          }),
        );
      },
    );
    req.on('error', reject);
    if (options.body !== undefined) req.write(options.body);
    req.end();
  });
}

export interface DouyinCall {
  url: URL;
  init?: RequestInit;
}

export interface DouyinStub {
  calls: DouyinCall[];
  restore(): void;
}

/**
 * Replaces the network for https://open.douyin.com only. Requests to the local test server still
 * go out for real, so one test can drive this server and answer as Douyin at the same time.
 */
export function stubDouyin(
  handler: (url: URL, init?: RequestInit) => unknown | Promise<unknown>,
): DouyinStub {
  const real = globalThis.fetch;
  const calls: DouyinCall[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== 'https://open.douyin.com') return real(input, init);
    calls.push({ url, init });
    const body = await handler(url, init);
    return body instanceof Response ? body : new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = real;
    },
  };
}

/** The text of the first content block of a tool result, parsed as JSON. */
export function toolJson(result: unknown): any {
  const content = (result as { content?: Array<{ type: string; text?: string }> }).content ?? [];
  return JSON.parse(content[0]?.text ?? 'null');
}
