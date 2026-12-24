import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { DouyinProvider } from './types.js';
import { registerTools } from './tools/register.js';

// package.json sits one level above both src/ and dist/, and is always part of the published package.
const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

export const SERVER_VERSION = version;

export function createMcpServer(provider: DouyinProvider): McpServer {
  const server = new McpServer({ name: 'douyin', version: SERVER_VERSION });
  registerTools(server, provider);
  return server;
}
