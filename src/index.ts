#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { isLoopbackHost, loadConfig, type Config } from './config.js';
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

function warnUnauthenticatedHttp(config: Config): void {
  const open =
    config.transport === 'http' &&
    !config.multiUser &&
    !config.mcpBearerToken &&
    !isLoopbackHost(config.host);
  if (!open) return;
  console.error(
    `[douyin-mcp] WARNING: /mcp is served on ${config.host} without authentication ` +
      '(DOUYIN_ALLOW_UNAUTHENTICATED_HTTP=true). Anyone who can reach this port can act as the ' +
      'connected Douyin account. Keep it behind a proxy that authenticates callers.',
  );
}

/** A setting the operator can fix is reported as one line, not as a stack trace. */
function loadConfigOrExit(): Config {
  try {
    return loadConfig();
  } catch (error) {
    console.error(`[douyin-mcp] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

async function main(): Promise<void> {
  const config = loadConfigOrExit();
  warnUnofficialProvider(config.provider);
  warnUnauthenticatedHttp(config);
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
