# Douyin MCP by Olano

MCP server for AI agents that operate an **authorized** Douyin account: account/profile, videos, comments, DMs, events, publishing, analytics and moderation.

> Early alpha. Official API first. Browser automation is an optional fallback for account-owner workflows when Douyin does not grant the required OpenAPI capability.

## Tools

| Area | Tool |
|---|---|
| Account | `douyin_get_account` |
| Account | `douyin_get_authorization_status` |
| Videos | `douyin_list_videos` |
| Videos | `douyin_get_video` |
| Comments | `douyin_list_comments` |
| Comments | `douyin_list_comment_replies` |
| Comments | `douyin_reply_comment` |
| Messages | `douyin_list_conversations` |
| Messages | `douyin_get_messages` |
| Messages | `douyin_reply_message` |
| Events | `douyin_get_events` |
| Content | `douyin_upload_video` |
| Content | `douyin_publish_video` |
| Content | `douyin_get_publish_status` |
| Analytics | `douyin_get_video_metrics` |
| Analytics | `douyin_get_account_metrics` |
| Moderation | `douyin_pin_comment` |

## Provider selection

One setting controls it:

```bash
DOUYIN_PROVIDER=hybrid   # recommended
# or official
# or browser
```

### `official`

Uses Douyin Open Platform only. Best for production when the required scopes are approved.

### `browser`

Uses an authenticated browser bridge via the MIT-licensed `Yht20927/douyin-cli` adapter. Set `DOUYIN_BROWSER_CLI_PATH` to a local checkout whose Bridge Server/Tampermonkey session is already connected to a logged-in Douyin tab.

Browser mode is **not an official Douyin API integration** and is intentionally limited. It is mainly useful for comments/DMs while official permissions are unavailable.

### `hybrid` (recommended)

Chooses the best provider per capability:

```text
account/videos/comments/publishing/analytics -> official when available
DMs                                      -> browser when official IM is unavailable
events                                   -> normalized local webhook store
```

The agent does not need to choose a provider for every tool call. `douyin_get_authorization_status` shows exactly which capabilities are currently usable.

## Transport

```bash
DOUYIN_TRANSPORT=stdio   # local child-process MCP
DOUYIN_TRANSPORT=http    # remote Streamable HTTP MCP
```

### stdio

Best for local Claude/Codex/Olano process-spawned integrations:

```json
{
  "mcpServers": {
    "douyin": {
      "command": "npx",
      "args": ["-y", "@olano/mcp-douyin"],
      "env": {
        "DOUYIN_PROVIDER": "hybrid",
        "DOUYIN_ACCESS_TOKEN": "...",
        "DOUYIN_OPEN_ID": "..."
      }
    }
  }
}
```

### Streamable HTTP

Best when Olano or another agent platform connects to a long-running remote MCP:

```bash
DOUYIN_TRANSPORT=http DOUYIN_HTTP_HOST=0.0.0.0 DOUYIN_HTTP_PORT=8787 npm start
```

MCP endpoint:

```text
POST/GET/DELETE http://host:8787/mcp
```

Health endpoint:

```text
GET http://host:8787/health
```

Douyin event receiver:

```text
POST http://host:8787/webhooks/douyin
```

This project uses **Streamable HTTP**, the current MCP remote transport. It does not require the legacy standalone SSE transport. Streamable HTTP can still stream server responses/events over its HTTP connection.

## Official capabilities/scopes

Depending on Douyin application type/account approval, common scopes include:

- `user_info` — account public profile
- `video.list` / `video.data` (or current bound variants) — account videos and realtime video data
- `item.comment` — ordinary-account comments
- `video.comment` — enterprise-account comment management and pinning
- `video.create.bind` — server-side upload/publish on behalf of the authorized account
- `data.external.user` — account analytics
- `im` / Mini Program IM capabilities — private messaging, when Douyin grants the capability

Douyin changes capability names/availability over time. Treat `douyin_get_authorization_status` plus live API responses as the source of truth for the connected account.

## Video publishing

Upload a local file first:

```text
douyin_upload_video({ file_path: "/srv/uploads/video.mp4" })
```

Then pass the returned encrypted `video_id` to:

```text
douyin_publish_video({ video_id: "...", text: "New video #topic" })
```

`file_path` is resolved on the MCP server host. For a remote HTTP deployment, upload the media to the Olano deployment/storage layer first, then pass the local mounted path to the MCP.

## Events

HTTP mode can receive Douyin webhook events at `/webhooks/douyin`. They are normalized into a JSONL event store and exposed through `douyin_get_events`.

For production, put the endpoint behind your normal tenant/auth gateway and validate Douyin's current webhook verification/signature scheme there. `DOUYIN_WEBHOOK_SECRET` is an optional Olano-side HMAC guard, not a claim to implement Douyin's platform-specific signature algorithm.

## Safety / multi-tenant deployment

- Do not expose OAuth tokens, client secrets or browser cookies to the model.
- Store credentials encrypted per tenant/account.
- Keep browser profiles isolated per customer account.
- Put write tools behind Olano approvals/HITL when appropriate.
- Set `DOUYIN_ENABLE_WRITE_TOOLS=false` to hard-disable replies and publishing.
- Keep an audit log around MCP write calls in the hosting layer.

## Setup

```bash
npm install
cp .env.example .env
npm run build
npm start
```

See `docs/douyin-app-setup.md`, `docs/customer-oauth.md`, `docs/browser-provider.md`, `docs/messaging.md`, and `docs/olano-integration.md`.

## License

MIT

Built and maintained by [Olano](https://olano.ai).
