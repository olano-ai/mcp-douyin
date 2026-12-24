import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

/**
 * Starts the built server the way an MCP client does and asks it for its tools. Run it after
 * `npm run build`. The unit tests import the sources; this is the check that the compiled entry
 * point starts, with no credentials and nothing but PATH in its environment.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPECTED_TOOLS = 17;

const client = new Client({ name: 'smoke', version: '0' });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [path.join(ROOT, 'dist', 'index.js')],
    env: { PATH: process.env.PATH ?? '' },
  }),
);

try {
  const { tools } = await client.listTools();
  if (tools.length !== EXPECTED_TOOLS) {
    throw new Error(`expected ${EXPECTED_TOOLS} tools, the server listed ${tools.length}`);
  }
  const status = await client.callTool({ name: 'douyin_get_authorization_status', arguments: {} });
  const { authorized } = JSON.parse(status.content[0].text);
  if (authorized !== false) throw new Error('a server with no credentials reported authorized');
  const server = client.getServerVersion();
  process.stdout.write(
    `${server.name} ${server.version} started and listed ${tools.length} tools.\n`,
  );
} finally {
  await client.close();
}
