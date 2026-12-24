#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './config.js';
import { EventStore } from './events/store.js';
import { startHttpServer } from './http.js';
import { createProvider } from './providers/index.js';
import { createMcpServer } from './server.js';

function warnUnofficialProvider(provider: string): void {
  if (provider !== 'browser' && provider !== 'hybrid') return;
  console.error(
    `[douyin-mcp] WARNING: provider "${provider}" can drive an authenticated Douyin web session. ` +
      "Automated access through the web interface is very likely a breach of Douyin's terms of service, " +
      'and the data it returns may be subject to PIPL/GDPR cross-border transfer rules. ' +
      'Use it only on an account you own or are documented as authorized to operate. ' +
      'See docs/legal-and-compliance.md.',
  );
}

async function main(): Promise<void> {
  const config = loadConfig();
  warnUnofficialProvider(config.provider);
  const events = new EventStore(config.eventStorePath);
  const provider = createProvider(config, events);
  if (config.transport === 'http') {
    await startHttpServer(config, provider, events);
    return;
  }
  const server = createMcpServer(provider);
  await server.connect(new StdioServerTransport());
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
