# Olano integration

`mcp-douyin` supports both common MCP deployment patterns needed by an agent platform.

## Option A — stdio sidecar

Olano spawns the package as a child process. Use this when each Olano deployment/customer workspace owns its own MCP process and credentials.

```json
{
  "command": "npx",
  "args": ["-y", "@olano/mcp-douyin"],
  "env": {
    "DOUYIN_TRANSPORT": "stdio",
    "DOUYIN_PROVIDER": "hybrid"
  }
}
```

This is the easiest path for an isolated Olano deployment.

## Option B — Streamable HTTP service

Run one service behind the Olano integration layer and connect to:

```text
https://douyin-mcp.example.com/mcp
```

This is the preferred remote MCP form. The service should normally sit behind Olano's tenant-aware authentication/credential layer rather than exposing one shared Douyin token to every agent.

## Credentials

The repository's environment-token mode is convenient for development and single-tenant deployments. A production multi-customer Olano integration should inject/resolve a tenant-scoped credential context before tool execution. Do not use one global `DOUYIN_ACCESS_TOKEN` for multiple customers.

## Write approvals

Olano should classify these as write actions:

- `douyin_reply_comment`
- `douyin_reply_message`
- `douyin_upload_video`
- `douyin_publish_video`
- `douyin_pin_comment`

They can be routed through Olano's existing approval/HITL policy. The MCP also provides a hard kill switch: `DOUYIN_ENABLE_WRITE_TOOLS=false`.
