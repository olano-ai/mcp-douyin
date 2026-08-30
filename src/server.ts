import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DouyinProvider } from "./types.js";
import { registerTools } from "./tools/register.js";

export function createMcpServer(provider: DouyinProvider): McpServer {
  const server = new McpServer({ name: "douyin", version: "0.2.0" });
  registerTools(server, provider);
  return server;
}
