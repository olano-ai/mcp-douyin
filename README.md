# Douyin MCP by Olano

An MCP server for connecting AI agents to authorized Douyin accounts.

**Status: early alpha.** The project is official-API-first. Comments and account-owned videos use Douyin Open Platform APIs where permissions are available. Direct messages are exposed through a provider interface because official Mini Program IM access is separately gated; an optional browser adapter can be implemented without coupling MCP tools to browser internals.

## Tools

| Tool | Purpose | Official provider |
|---|---|---|
| `douyin_account_status` | Provider/capability status | Yes |
| `douyin_list_videos` | List authorized account videos | Yes |
| `douyin_list_comments` | List video comments | Yes |
| `douyin_list_comment_replies` | List nested replies | Yes |
| `douyin_reply_comment` | Reply to a comment | Yes |
| `douyin_list_conversations` | List DM conversations | Requires IM provider |
| `douyin_list_messages` | Read DM messages | Requires IM provider |
| `douyin_send_message` | Send/reply to a DM | Requires IM provider |

## Install

```bash
npm install
cp .env.example .env
npm run build
```

Run over stdio:

```bash
DOUYIN_ACCESS_TOKEN=... DOUYIN_OPEN_ID=... node dist/index.js
```

Claude/Codex-style MCP configuration:

```json
{
  "mcpServers": {
    "douyin": {
      "command": "npx",
      "args": ["-y", "@olano/mcp-douyin"],
      "env": {
        "DOUYIN_PROVIDER": "official",
        "DOUYIN_COMMENT_MODE": "enterprise",
        "DOUYIN_ACCESS_TOKEN": "${DOUYIN_ACCESS_TOKEN}",
        "DOUYIN_OPEN_ID": "${DOUYIN_OPEN_ID}"
      }
    }
  }
}
```

For a multi-customer SaaS deployment, do **not** use one static environment token for all accounts. Resolve the customer/account authorization inside your service layer and isolate tokens per tenant.

## Architecture

```text
                 @olano/mcp-douyin
                         |
              +----------+----------+
              |                     |
       official provider      browser provider
              |                     |
       Douyin OpenAPI          optional fallback
       OAuth + webhooks        isolated sessions
              |
        videos/comments

Official Mini Program IM (when approved)
              |
          webhooks + DB
              |
        MCP message tools
```

## Douyin setup

See:

- [`docs/douyin-app-setup.md`](docs/douyin-app-setup.md)
- [`docs/customer-oauth.md`](docs/customer-oauth.md)
- [`docs/messaging.md`](docs/messaging.md)

## Security

- Never expose Client Secrets, OAuth tokens or browser cookies to the model.
- Encrypt tenant credentials at rest.
- Use OAuth `state` and validate webhook authenticity according to Douyin's current documentation.
- Put write operations behind configurable approval and rate-limit policies.
- Clearly distinguish official API capabilities from browser fallbacks.

## License

MIT

Built and maintained by [Olano](https://olano.ai).
