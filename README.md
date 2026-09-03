# Douyin MCP by Olano

[![CI](https://github.com/olano-ai/mcp-douyin/actions/workflows/ci.yml/badge.svg)](https://github.com/olano-ai/mcp-douyin/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](https://nodejs.org)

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
DOUYIN_PROVIDER=official   # default
# or hybrid
# or browser
```

**`official`** uses Douyin Open Platform only, under an OAuth grant from the account owner. This is the default and the only sanctioned path.

**`browser`** drives an authenticated Douyin web session through a bridge to the MIT-licensed `Yht20927/douyin-cli`, which this project does not bundle. **`hybrid`** prefers official APIs for account/videos/comments/publishing/analytics and falls back to that browser session for DMs when official IM is unavailable.

> **Read before enabling `browser` or `hybrid`.** Automating an authenticated web session is very likely a breach of Douyin's terms of service and risks termination of the account and of developer access. Use it only on an account you own or are documented as authorized to operate, never to collect data from accounts or users you do not have authorization for, and never described to customers as an official integration. The server prints a warning on stderr when either is enabled. See [`docs/legal-and-compliance.md`](docs/legal-and-compliance.md).

The agent does not select providers per tool call. `douyin_get_authorization_status` reports which capabilities are actually usable.

## Transport

```bash
DOUYIN_TRANSPORT=stdio   # local child-process MCP
DOUYIN_TRANSPORT=http    # remote Streamable HTTP MCP
```

This server supports **stdio and Streamable HTTP**. It does not need a separate legacy SSE transport. “Studio” is not an MCP transport; MCP Inspector/Studio-like tools are clients/debuggers that can connect to the server.

### stdio

```json
{
  "mcpServers": {
    "douyin": {
      "command": "npx",
      "args": ["-y", "@olano/mcp-douyin"],
      "env": {
        "DOUYIN_PROVIDER": "official",
        "DOUYIN_ACCESS_TOKEN": "...",
        "DOUYIN_OPEN_ID": "..."
      }
    }
  }
}
```

### Streamable HTTP

```bash
DOUYIN_TRANSPORT=http \
DOUYIN_HTTP_HOST=0.0.0.0 \
DOUYIN_HTTP_PORT=8787 \
DOUYIN_MCP_BEARER_TOKEN='strong-random-secret' \
npm start
```

Endpoints:

```text
POST/GET/DELETE http://host:8787/mcp
GET             http://host:8787/health
POST            http://host:8787/webhooks/douyin
```

When `DOUYIN_MCP_BEARER_TOKEN` is set, `/mcp` requires `Authorization: Bearer <token>`.

## Official capabilities/scopes

Typical current capabilities include:

- `user_info` — account profile
- video list/data capability — authorized account videos
- `item.comment` — ordinary-account comments
- `video.comment` — enterprise-account comment management and pinning
- `video.create.bind` — server-side upload/publish on behalf of the authorized account
- `data.external.item` — video analytics
- `data.external.user` — account analytics
- enterprise/Mini Program IM (`im` / `im.direct_message`, depending product path) — gated private messaging

Douyin changes capability availability and eligibility. Treat the Douyin console plus `douyin_get_authorization_status` and live API responses as the source of truth for the connected account.

## Messaging caveat

The generic MCP message tools are fully implemented in **browser/hybrid mode**. Douyin's official IM path is event-driven and gated; it does not provide a general historical inbox/list API to every new OAuth application. Approved official IM events still feed `douyin_get_events`, while sending an official reply requires webhook identifiers and the exact approved IM product path. The provider boundary is designed so this can be added without changing MCP tool names.

## Video publishing

`douyin_upload_video` uses Douyin's current server-side upload API and `video.create.bind`; videos above 300MB require the chunked upload flow and are rejected by this tool for now. Pass the returned `video_id` to `douyin_publish_video`. Douyin documents a maximum total size of 4GB and recommends chunking above 50MB.

For remote HTTP deployments, `file_path` is on the MCP server host. Put customer media into an Olano-mounted upload/storage path first.

## Events

HTTP mode receives events at `/webhooks/douyin`, normalizes them into a JSONL store, and exposes them through `douyin_get_events`.

`DOUYIN_WEBHOOK_SECRET` is an optional Olano-side HMAC guard. It is **not** a substitute for implementing/validating whatever signature/challenge scheme Douyin requires for the exact webhook product you enable; production deployments should validate that at the integration gateway.

## Olano integration

The server is protocol-compatible with Olano's current MCP integration:

- stdio: configure `command`, command args and env;
- remote: configure the `/mcp` URL with transport `http`/auto and an optional `Authorization` header;
- write tools can be gated by Olano HITL/approval policies;
- vault-backed env/header references should be used instead of literal secrets.

For a shared multi-customer remote service, add tenant-aware credential resolution at the Olano gateway/service layer. The environment-token mode in this repository is appropriate for development and isolated per-customer deployments, not one globally shared token for every customer.

See `docs/olano-integration.md`.

## Setup

```bash
npm install
cp .env.example .env
npm run build
npm start
```

See `docs/douyin-app-setup.md`, `docs/customer-oauth.md`, `docs/browser-provider.md`, `docs/messaging.md`, and `docs/olano-integration.md`.

## Security

To report a vulnerability, see [SECURITY.md](SECURITY.md) — please do not open a public issue, or email <hello@olano.ai>.

## Legal and compliance

Anyone deploying this server takes on obligations that the MIT License does not
cover. In short:

- **Platform terms.** The `official` provider is the sanctioned path. `browser`
  and `hybrid` automate an authenticated web session and are very likely a breach
  of Douyin's terms — opt-in only, own/authorized accounts only.
- **Personal data.** Comments and DMs are third parties' personal data. Douyin's
  users are largely in mainland China, so running this server or its model
  outside China is a cross-border transfer of Chinese personal information and
  needs a PIPL transfer mechanism. GDPR may apply in parallel.
- **The event store is plaintext and unbounded.** Apply encryption, retention and
  deletion before production.
- **Automated replies** publish model-written text under a real account and may
  require AI-content labelling on Chinese platforms. Gate write tools behind
  approval, or set `DOUYIN_ENABLE_WRITE_TOOLS=false`.

Full write-up: [`docs/legal-and-compliance.md`](docs/legal-and-compliance.md).

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the development
setup, design rules and pull request process, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
for community expectations.

```bash
npm install
npm run typecheck
npm run build
```

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Olano.

Third-party components and their licenses are listed in [NOTICE](NOTICE). All
runtime dependencies are permissively licensed; nothing copyleft is included, and
the optional browser CLI is invoked as an external tool rather than bundled.

Built and maintained by [Olano](https://olano.ai). Questions: <hello@olano.ai>.

"Douyin" and "抖音" are trademarks of ByteDance Ltd. and its affiliates. This
project is independent and is **not** affiliated with, endorsed by, sponsored by
or certified by ByteDance or Douyin; those names are used only to identify the
service this software interoperates with.
