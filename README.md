# Douyin MCP by Olano

[![CI](https://github.com/olano-ai/mcp-douyin/actions/workflows/ci.yml/badge.svg)](https://github.com/olano-ai/mcp-douyin/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](https://nodejs.org)

A [Model Context Protocol](https://modelcontextprotocol.io) server that lets an AI agent operate a Douyin (抖音) account **the account owner has authorized**: profile, videos, comments, direct messages, events, publishing and analytics.

> **Early alpha.** The official Douyin Open Platform API is the default and the only sanctioned path. Browser automation is an optional, opt-in fallback for an account owner whose application has not been granted the capability they need. Read [Legal and compliance](#legal-and-compliance) before deploying.

**Received an Olano connection link?** Follow the [five-page customer guide in English and Chinese (PDF)](https://github.com/olano-ai/mcp-douyin/blob/main/docs/kit/olano-douyin-connection-kit.pdf). It explains how to check the account, approve access in Douyin and disconnect later. Your operator handles the credentials.

**已收到 Olano 授权链接？** 请查看[中英双语接入指南（PDF）](https://github.com/olano-ai/mcp-douyin/blob/main/docs/kit/olano-douyin-connection-kit.pdf)，了解如何核对账号、授权和解绑。您无需发送密钥或令牌。

## Tools

| Area       | Tool                              | Kind  |
| ---------- | --------------------------------- | ----- |
| Account    | `douyin_get_account`              | read  |
| Account    | `douyin_get_authorization_status` | read  |
| Videos     | `douyin_list_videos`              | read  |
| Videos     | `douyin_get_video`                | read  |
| Comments   | `douyin_list_comments`            | read  |
| Comments   | `douyin_list_comment_replies`     | read  |
| Comments   | `douyin_reply_comment`            | write |
| Messages   | `douyin_list_conversations`       | read  |
| Messages   | `douyin_get_messages`             | read  |
| Messages   | `douyin_reply_message`            | write |
| Events     | `douyin_get_events`               | read  |
| Content    | `douyin_upload_video`             | write |
| Content    | `douyin_publish_video`            | write |
| Content    | `douyin_get_publish_status`       | read  |
| Analytics  | `douyin_get_video_metrics`        | read  |
| Analytics  | `douyin_get_account_metrics`      | read  |
| Moderation | `douyin_pin_comment`              | write |

Every tool carries MCP annotations (`readOnlyHint` and friends) so a client can ask for approval before a write. Which tools actually work depends on what Douyin has approved for your application and account: call `douyin_get_authorization_status` to see the live answer.

## Quick start

You need Node.js 20 or newer, a Douyin Open Platform application, and an access token plus `open_id` for the account you want to operate. If you do not have those yet, [`docs/connect-your-douyin.md`](docs/connect-your-douyin.md) is a step-by-step walkthrough in English and 中文.

### Run it from an MCP client

```json
{
  "mcpServers": {
    "douyin": {
      "command": "npx",
      "args": ["-y", "@olano/mcp-douyin"],
      "env": {
        "DOUYIN_ACCESS_TOKEN": "act...",
        "DOUYIN_OPEN_ID": "..."
      }
    }
  }
}
```

The npm package is published from tagged releases. If `npx` cannot find it, run from source instead.

### Run it from source

```bash
git clone https://github.com/olano-ai/mcp-douyin.git
cd mcp-douyin
npm ci
npm run build
cp .env.example .env   # then fill in your values
node --env-file=.env dist/index.js
```

To use a source checkout from an MCP client, set `"command": "node"` and `"args": ["/absolute/path/to/mcp-douyin/dist/index.js"]`.

## Providers

One setting chooses where the tools get their data:

```bash
DOUYIN_PROVIDER=official   # default
# or hybrid
# or browser
```

**`official`** uses the Douyin Open Platform only, under an OAuth grant from the account owner. This is the default and the only sanctioned path.

**`browser`** drives an authenticated Douyin web session through the MIT-licensed [`CipherNoct/douyin-cli`](https://github.com/CipherNoct/douyin-cli) (formerly `Yht20927/douyin-cli`), which this project does not bundle. **`hybrid`** prefers the official API for account, videos, comments, publishing and analytics, and falls back to that browser session for direct messages when official messaging is unavailable.

> **Read before enabling `browser` or `hybrid`.** Automating an authenticated web session is very likely a breach of Douyin's terms of service and risks termination of the account and of developer access. Use it only on an account you own or are documented as authorized to operate, never to collect data from accounts or users you do not have authorization for, and never described to customers as an official integration. The server prints a warning on stderr when either is enabled. See [`docs/legal-and-compliance.md`](docs/legal-and-compliance.md).

The agent does not choose a provider per tool call. `douyin_get_authorization_status` reports which capabilities are usable.

## Transports

```bash
DOUYIN_TRANSPORT=stdio   # default: a local child process of the MCP client
DOUYIN_TRANSPORT=http    # a Streamable HTTP service
```

Both are standard MCP transports. The legacy SSE transport is not served.

### Streamable HTTP

```bash
DOUYIN_TRANSPORT=http \
DOUYIN_HTTP_HOST=0.0.0.0 \
DOUYIN_HTTP_PORT=8787 \
DOUYIN_MCP_BEARER_TOKEN="$(openssl rand -hex 32)" \
npm start
```

| Endpoint                   | Purpose                                                        |
| -------------------------- | -------------------------------------------------------------- |
| `POST/GET/DELETE /mcp`     | MCP over Streamable HTTP                                       |
| `POST /webhooks/douyin`    | Receives Douyin events (see [Events](#events-and-webhooks))    |
| `GET /health`              | Liveness and the configured authentication mode                |
| `/connections`, `/oauth/…` | Multi-user mode only (see [below](#one-service-many-accounts)) |

The HTTP server is closed by default:

- **Beyond this machine, `/mcp` needs a token.** With `DOUYIN_HTTP_HOST` set to anything other than a loopback address, the server refuses to start unless `DOUYIN_MCP_BEARER_TOKEN` is set. Clients then send `Authorization: Bearer <token>`. If another layer already controls access (a private network, an authenticating proxy), say so with `DOUYIN_ALLOW_UNAUTHENTICATED_HTTP=true`.
- **On loopback without a token, `/mcp` checks the `Host` header.** This stops a web page from reaching your local server through DNS rebinding. If a local reverse proxy forwards the public host name, list it in `DOUYIN_ALLOWED_HOSTS`.
- **Terminate TLS in front of it.** The server speaks plain HTTP. Put it behind a reverse proxy or a platform that provides HTTPS before exposing it.

### One service, many accounts

Set `DOUYIN_MULTI_USER=true` to run one HTTP service for several Douyin accounts. Your backend provisions a connection through the admin-only `/connections` API, sends the account owner the returned authorization link, and keeps the returned per-connection MCP bearer token. Each connection has its own Douyin OAuth grant (AES-256-GCM encrypted at rest), its own bearer token (stored as a hash), its own MCP sessions and its own event store. Access tokens are refreshed server-side.

```bash
DOUYIN_PROVIDER=official
DOUYIN_TRANSPORT=http
DOUYIN_MULTI_USER=true
DOUYIN_PUBLIC_BASE_URL=https://douyin-mcp.example.com
DOUYIN_OAUTH_REDIRECT_URI=https://douyin-mcp.example.com/oauth/douyin/callback
DOUYIN_CLIENT_KEY=...
DOUYIN_CLIENT_SECRET=...
DOUYIN_OAUTH_SCOPES=user_info,video.list,video.comment,video.create.bind,data.external.item,data.external.user
DOUYIN_CONNECTION_ADMIN_TOKEN=...
DOUYIN_CREDENTIAL_ENCRYPTION_KEY=...
DOUYIN_CONNECTION_STORE_PATH=/data/douyin-connections.json
DOUYIN_OPERATOR_NAME="Your company"
```

`DOUYIN_OAUTH_SCOPES` is an allowlist. Each connection request selects one to three scopes from it (always including `user_info`), so an account owner sees a consent screen for the feature they are enabling and nothing more.

[`docs/customer-oauth.md`](docs/customer-oauth.md) has the provisioning, reconnect and deletion calls. The bundled JSON store is for a single process on a persistent volume; replace it with a transactional store before running more than one replica.

## Configuration

Everything is set through environment variables. [`.env.example`](.env.example) lists them with comments.

### Core

| Variable                    | Default                | Purpose                                                                                            |
| --------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------- |
| `DOUYIN_PROVIDER`           | `official`             | `official`, `browser` or `hybrid`                                                                  |
| `DOUYIN_TRANSPORT`          | `stdio`                | `stdio` or `http`                                                                                  |
| `DOUYIN_ACCESS_TOKEN`       |                        | Access token of the one account (single-account mode)                                              |
| `DOUYIN_OPEN_ID`            |                        | `open_id` of that account                                                                          |
| `DOUYIN_SCOPES`             |                        | Comma-separated scopes the token was granted. Empty means unknown: every capability is tried       |
| `DOUYIN_COMMENT_MODE`       | `enterprise`           | `enterprise` uses the `video.comment` API, `creator` uses `item.comment`                           |
| `DOUYIN_ENABLE_WRITE_TOOLS` | `true`                 | `false` makes every write tool fail before any request is sent                                     |
| `DOUYIN_UPLOAD_DIR`         |                        | The only directory `douyin_upload_video` may read from. Required for uploads over HTTP             |
| `DOUYIN_EVENT_STORE_PATH`   | `.douyin-events.jsonl` | Where received events are appended (single-account mode)                                           |
| `DOUYIN_CLIENT_SECRET`      |                        | Your application's Client Secret. Verifies Douyin's webhook signature; required in multi-user mode |
| `DOUYIN_WEBHOOK_SECRET`     |                        | HMAC-SHA256 secret for a gateway that forwards webhooks (see [Events](#events-and-webhooks))       |

In single-account mode the server uses the access token exactly as given and does **not** refresh it. Douyin access tokens last about 15 days, so plan to replace the value (the walkthrough shows the refresh call), or use multi-user mode, which refreshes for you.

### HTTP

| Variable                            | Default     | Purpose                                                                   |
| ----------------------------------- | ----------- | ------------------------------------------------------------------------- |
| `DOUYIN_HTTP_HOST`                  | `127.0.0.1` | Address to bind                                                           |
| `DOUYIN_HTTP_PORT` (or `PORT`)      | `8787`      | Port to bind. `PORT` wins when both are set                               |
| `DOUYIN_MCP_BEARER_TOKEN`           |             | Token `/mcp` requires. Mandatory for a non-loopback bind                  |
| `DOUYIN_ALLOW_UNAUTHENTICATED_HTTP` | `false`     | Start on a non-loopback bind without a token. Only behind another control |
| `DOUYIN_ALLOWED_HOSTS`              |             | Extra `Host` names accepted by an unauthenticated loopback `/mcp`         |

### Multi-user mode

| Variable                           | Default                    | Purpose                                                                           |
| ---------------------------------- | -------------------------- | --------------------------------------------------------------------------------- |
| `DOUYIN_MULTI_USER`                | `false`                    | Turns the mode on. Requires `http` and `official`                                 |
| `DOUYIN_PUBLIC_BASE_URL`           |                            | Public HTTPS origin of this service                                               |
| `DOUYIN_OAUTH_REDIRECT_URI`        |                            | Must equal `<public base URL>/oauth/douyin/callback` and be registered in Douyin  |
| `DOUYIN_CLIENT_KEY`                |                            | Your application's Client Key                                                     |
| `DOUYIN_OAUTH_SCOPES`              | `user_info`                | Allowlist of scopes a connection may request                                      |
| `DOUYIN_CONNECTION_ADMIN_TOKEN`    |                            | At least 32 characters. Guards `/connections`                                     |
| `DOUYIN_CREDENTIAL_ENCRYPTION_KEY` |                            | 32 random bytes as hex or base64. Encrypts stored grants                          |
| `DOUYIN_CONNECTION_STORE_PATH`     | `.douyin-connections.json` | The encrypted connection store                                                    |
| `DOUYIN_RENEW_REFRESH_TOKEN`       | `false`                    | Also renew refresh tokens. Needs Douyin's separate `renew_refresh_token` approval |
| `DOUYIN_OPERATOR_NAME`             |                            | Your name, shown to the account owner on the page that ends the OAuth flow        |

### Browser provider

| Variable                    | Default      | Purpose                                 |
| --------------------------- | ------------ | --------------------------------------- |
| `DOUYIN_BROWSER_CLI_PATH`   |              | Directory of your `douyin-cli` checkout |
| `DOUYIN_BROWSER_NODE`       | this Node.js | Node.js binary used to run the CLI      |
| `DOUYIN_BROWSER_TIMEOUT_MS` | `120000`     | Time limit for one CLI call             |

## Official capabilities and scopes

Typical capabilities at the time of writing:

- `user_info`: account profile
- video list and data capability: the authorized account's videos
- `item.comment`: comments on an ordinary account
- `video.comment`: comment management and pinning on an enterprise account
- `video.create.bind`: upload and publish on behalf of the authorized account
- `data.external.item`: video analytics
- `data.external.user`: account analytics
- enterprise or Mini Program messaging (`im` or `im.direct_message`, depending on the product path): gated private messaging
- `renew_refresh_token`: optional refresh-token renewal, separately approved and limited

Douyin changes which capabilities exist and who is eligible. Treat the Douyin console, `douyin_get_authorization_status` and live API responses as the source of truth for the connected account. See [`docs/douyin-app-setup.md`](docs/douyin-app-setup.md).

## Messaging caveat

The message tools are fully implemented in **browser and hybrid mode** only, and those modes are not allowed in multi-user mode. Douyin's official messaging path is event-driven and gated: it does not give every OAuth application a historical inbox. Approved official messaging events feed `douyin_get_events`, while an official reply needs the exact approved messaging product, an eligible enterprise or linked account, identifiers from the webhook, a reply window and send limits. OAuth login alone does not unlock direct messages. Details: [`docs/messaging.md`](docs/messaging.md).

Douyin's public account API reads profile information. This project does not claim or expose a profile-update API.

## Video publishing

`douyin_upload_video` uses Douyin's server-side upload API under `video.create.bind`. Videos above 300 MB need the chunked flow, which this tool does not implement yet, so they are rejected. Pass the returned `video_id` to `douyin_publish_video`.

`file_path` is a path **on the machine running this server**:

- Over stdio, that is the machine of the person who started it. Any file that process can read may be uploaded, unless `DOUYIN_UPLOAD_DIR` narrows it.
- Over HTTP, the caller is remote, so uploads are off until you set `DOUYIN_UPLOAD_DIR`. The tool then reads only inside that directory, with symbolic links resolved first. Put the media there before calling the tool.

## Events and webhooks

In HTTP mode, Douyin delivers events to `/webhooks/douyin`. The server stores them as JSON lines and returns them through `douyin_get_events`.

Stored events are read back by the model, so the endpoint accepts nothing it cannot verify:

- With `DOUYIN_CLIENT_SECRET` set, the server checks Douyin's `X-Douyin-Signature` over the raw request body, and answers Douyin's `verify_webhook` address check for signed requests.
- With `DOUYIN_WEBHOOK_SECRET` set, it checks an HMAC-SHA256 of the raw body in the `X-Olano-Webhook-Signature` header (hex). Use this when your own gateway receives Douyin's delivery and forwards it. If both secrets are set and the gateway passes Douyin's header through, both are checked.
- With neither set, the endpoint answers `503` and stores nothing.

The event store is plaintext and grows without limit. See [Legal and compliance](#legal-and-compliance).

## Security

- Closed by default: stdio and loopback out of the box, a bearer token for anything wider, verified webhooks only, confined uploads over HTTP.
- Credentials are never returned in tool output. Stored grants are encrypted, and bearer tokens, setup tokens and OAuth state are stored as hashes.
- Comment and message text comes from strangers. Tool results are data, not instructions: keep a human approval step in front of the write tools, or set `DOUYIN_ENABLE_WRITE_TOOLS=false`.

[SECURITY.md](SECURITY.md) has the threat model, the deployment checklist and how to report a vulnerability privately. Please do not open a public issue for one.

## Using it with Olano

The server works with any MCP client. With [Olano](https://olano.ai):

- stdio: configure the command, its arguments and the environment;
- remote: configure the `/mcp` URL with the `http` transport and an `Authorization` header;
- write tools can be routed through approval policies;
- use vault references instead of literal secrets.

See [`docs/olano-integration.md`](docs/olano-integration.md).

## Legal and compliance

Anyone deploying this server takes on obligations that the MIT License does not cover. In short:

- **Platform terms.** The `official` provider is the sanctioned path. `browser` and `hybrid` automate an authenticated web session and are very likely a breach of Douyin's terms. They are opt-in, for accounts you own or are authorized to operate.
- **Personal data.** Comments and direct messages are other people's personal data. Douyin's users are largely in mainland China, so running this server or its model outside China is a cross-border transfer of Chinese personal information and needs a PIPL transfer mechanism. GDPR may apply in parallel.
- **The event store is plaintext and unbounded.** Apply encryption, retention and deletion before production.
- **Automated replies** publish model-written text under a real account and may require AI-content labelling on Chinese platforms. Gate the write tools behind approval, or set `DOUYIN_ENABLE_WRITE_TOOLS=false`.

Full write-up: [`docs/legal-and-compliance.md`](docs/legal-and-compliance.md). It is not legal advice.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the development setup, the design rules and the pull request process, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community expectations.

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

Changes are recorded in [CHANGELOG.md](CHANGELOG.md).

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Olano AI.

Third-party components and their licenses are listed in [NOTICE](NOTICE). All runtime dependencies are permissively licensed, nothing copyleft is included, and the optional browser CLI is run as an external tool rather than bundled.

Built and maintained by [Olano](https://olano.ai). Questions: <hello@olano.ai>.

"Douyin" and "抖音" are trademarks of ByteDance Ltd. and its affiliates. This project is independent and is **not** affiliated with, endorsed by, sponsored by or certified by ByteDance or Douyin. Those names are used only to identify the service this software interoperates with.
