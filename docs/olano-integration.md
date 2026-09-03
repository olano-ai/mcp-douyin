# Olano integration

`mcp-douyin` supports both MCP deployment patterns used by Olano.

## Option A — stdio sidecar

Olano spawns the package as a child process. This is ideal when each customer/deployment owns an isolated MCP process and credential set.

```json
{
  "command": "npx",
  "command_args": ["-y", "@olano/mcp-douyin"],
  "env": {
    "DOUYIN_TRANSPORT": "stdio",
    "DOUYIN_PROVIDER": "hybrid",
    "DOUYIN_ACCESS_TOKEN": "${vault:DOUYIN_ACCESS_TOKEN}",
    "DOUYIN_OPEN_ID": "${vault:DOUYIN_OPEN_ID}"
  }
}
```

Olano's current MCP configuration supports command args and env, so this form fits the existing dashboard/agent MCP path.

## Option B — Streamable HTTP service

Run the server with:

```bash
DOUYIN_TRANSPORT=http
DOUYIN_MCP_BEARER_TOKEN=<strong-secret>
```

Then configure Olano against:

```text
https://douyin-mcp.example.com/mcp
```

with transport `http` (or auto) and:

```json
{
  "Authorization": "Bearer ${vault:DOUYIN_MCP_TOKEN}"
}
```

Olano's modern remote MCP path resolves to Streamable HTTP. Do not configure this endpoint as legacy `sse`.

## Provider mode

For the dashboard I recommend presenting three choices:

- **Recommended (Hybrid)** — official API first; browser for DMs/fallbacks.
- **Official API only** — no browser session permitted.
- **Browser session only** — no Douyin developer API required; unofficial and less robust.

Store that selection as `DOUYIN_PROVIDER=hybrid|official|browser`. The agent itself should not choose the transport/provider on each call.

## Credentials and multi-tenancy

The repository's environment-token mode is convenient for development and an isolated Olano deployment. A production shared service should resolve Douyin credentials from the authenticated Olano tenant/account context before tool execution. Never use one global Douyin access token for multiple customers.

A practical first production deployment is one MCP process/container per connected customer workspace. That already aligns well with Olano's isolated deployment model and avoids building a tenant-routing protocol into MCP itself.

## Write approvals

Olano should classify these as write actions:

- `douyin_reply_comment`
- `douyin_reply_message`
- `douyin_upload_video`
- `douyin_publish_video`
- `douyin_pin_comment`

They can be routed through Olano's existing approval/HITL policy. The MCP also has a hard kill switch: `DOUYIN_ENABLE_WRITE_TOOLS=false`.
