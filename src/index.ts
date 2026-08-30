#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { EventStore } from "./events/store.js";
import { startHttpServer } from "./http.js";
import { createProvider } from "./providers/index.js";
import { createMcpServer } from "./server.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const events = new EventStore(config.eventStorePath);
  const provider = createProvider(config, events);
  if (config.transport === "http") {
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
