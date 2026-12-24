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
    "DOUYIN_PROVIDER": "official",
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
DOUYIN_HTTP_HOST=0.0.0.0
DOUYIN_MCP_BEARER_TOKEN=<strong-secret>
```

A bind beyond loopback needs the bearer token: the server refuses to start
without it. Terminate TLS in front of the service.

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

For one shared service serving multiple Olano customers, enable
`DOUYIN_MULTI_USER=true` instead of using one global MCP bearer token. The Olano
backend provisions `/connections`, sends the authorization URL to the customer,
stores that connection's MCP bearer token in the customer vault, and attaches
it to the remote MCP configuration. See
[`customer-oauth.md`](customer-oauth.md).

## Provider mode

For isolated development deployments the available choices are:

- **Recommended (Official API only)** — sanctioned Douyin Open Platform APIs.
- **Hybrid** — official API first; browser for DMs/fallbacks, with substantial terms and account risk.
- **Browser session only** — no Douyin developer API required; unofficial and less robust.

Store that selection as `DOUYIN_PROVIDER=official|hybrid|browser`. The agent itself should not choose the transport/provider on each call.

Shared multi-user mode deliberately requires `DOUYIN_PROVIDER=official`; browser
sessions cannot be safely isolated or represented as an approved Douyin OAuth
capability.

## Credentials and multi-tenancy

The repository's environment-token mode is convenient for development and an
isolated Olano deployment. A production shared service can use the bundled
tenant-aware connection mode or provide equivalent credential resolution in
the Olano gateway. Never use one global Douyin access token for multiple
customers.

A practical alternative is one MCP process/container per connected customer
workspace. That aligns with Olano's isolated deployment model and avoids a
shared connection store. The bundled multi-user JSON store must run as one
replica on a persistent encrypted volume; use a transactional shared store
before horizontally scaling it.

## Write approvals

Olano should classify these as write actions:

- `douyin_reply_comment`
- `douyin_reply_message`
- `douyin_upload_video`
- `douyin_publish_video`
- `douyin_pin_comment`

They can be routed through Olano's existing approval/HITL policy. Each tool also declares itself read-only or not through MCP annotations, and the MCP has a hard kill switch: `DOUYIN_ENABLE_WRITE_TOOLS=false`.

For remote deployments, `douyin_upload_video` reads only inside `DOUYIN_UPLOAD_DIR` on the MCP host and is off until that directory is set. Mount the customer's media there first.
