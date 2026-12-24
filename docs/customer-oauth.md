# Customer OAuth and shared-service deployment

The HTTP server has a multi-user mode: one deployment that serves several Douyin
accounts, each connected by its owner. Each
connection gets its own Douyin OAuth grant, MCP bearer token and event store.
Static `DOUYIN_ACCESS_TOKEN`/`DOUYIN_OPEN_ID` environment variables remain
available for local development and isolated single-customer deployments.

Send account owners the [English and Chinese connection guide](kit/olano-douyin-connection-kit.pdf) alongside their private authorization link. The guide contains no credentials. Never send the MCP bearer token or ask owners to copy tokens from the callback.

## 1. Configure the shared service

```bash
DOUYIN_PROVIDER=official
DOUYIN_TRANSPORT=http
DOUYIN_MULTI_USER=true
DOUYIN_HTTP_HOST=0.0.0.0
DOUYIN_HTTP_PORT=8787

DOUYIN_PUBLIC_BASE_URL=https://douyin-mcp.example.com
DOUYIN_OAUTH_REDIRECT_URI=https://douyin-mcp.example.com/oauth/douyin/callback
DOUYIN_CLIENT_KEY=<Douyin Client Key>
DOUYIN_CLIENT_SECRET=<Douyin Client Secret>
DOUYIN_OAUTH_SCOPES=user_info,video.list,video.comment,video.create.bind,data.external.item,data.external.user

DOUYIN_CONNECTION_ADMIN_TOKEN=<at least 32 random characters>
DOUYIN_CREDENTIAL_ENCRYPTION_KEY=<32 random bytes as hex or base64>
DOUYIN_CONNECTION_STORE_PATH=/data/douyin-connections.json
DOUYIN_OPERATOR_NAME="Your company"
```

`DOUYIN_OPERATOR_NAME` is shown to the account owner on the page that ends the
OAuth flow ("Your Douyin account is now connected to Your company"), so they
can tell who they authorized.

Generate two different secrets:

```bash
openssl rand -hex 32
openssl rand -hex 32
```

Use one output for `DOUYIN_CONNECTION_ADMIN_TOKEN` and the other for
`DOUYIN_CREDENTIAL_ENCRYPTION_KEY`. Do not rotate the encryption key without
decrypting and re-encrypting the existing records first.

The callback value must exactly equal
`DOUYIN_PUBLIC_BASE_URL + /oauth/douyin/callback` and must also be registered in
the Douyin console.

## 2. Provision a customer connection

Only your backend calls the connection management API. Never expose the
admin token to a browser or an MCP client.

```bash
curl -X POST https://douyin-mcp.example.com/connections \
  -H "Authorization: Bearer $DOUYIN_CONNECTION_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "connection_id":"opaque-connection-id",
    "scopes":["user_info","video.list","video.comment"]
  }'
```

The response contains:

```json
{
  "connection_id": "opaque-connection-id",
  "authorization_url": "https://douyin-mcp.example.com/oauth/douyin/start?setup_token=...",
  "mcp_url": "https://douyin-mcp.example.com/mcp",
  "mcp_bearer_token": "..."
}
```

- Store `mcp_bearer_token` in your secret store. It is returned only when the
  connection is created.
- `scopes` must contain 1-3 unique entries, include `user_info`, and be a subset
  of the server's `DOUYIN_OAUTH_SCOPES` allowlist. Provision separate,
  contextual authorization when a customer later enables another feature.
- Open `authorization_url` in the customer's browser.
- Opening the link starts a ten-minute authorization session. Opening it again replaces the previous state. Only the latest state works and the callback consumes it once. The setup link stops working after a successful connection or when replaced. The server stores only hashes of the setup token and state.
- After the customer approves access, Douyin redirects to the MCP callback. The
  server exchanges the code and AES-256-GCM encrypts the access and refresh
  tokens at rest.

Poll status from your backend:

```bash
curl https://douyin-mcp.example.com/connections/opaque-connection-id \
  -H "Authorization: Bearer $DOUYIN_CONNECTION_ADMIN_TOKEN"
```

The status response never returns Douyin tokens or the full `open_id`.

## 3. Connect the customer's agent

Every customer uses the same MCP URL but a different bearer token:

```json
{
  "url": "https://douyin-mcp.example.com/mcp",
  "transport": "http",
  "headers": {
    "Authorization": "Bearer ${vault:customer_douyin_mcp_token}"
  }
}
```

The bearer token selects exactly one encrypted Douyin grant. MCP sessions are
bound to that connection, so a token from another customer cannot reuse the
session ID.

## 4. Refresh, reconnect and disconnect

The server refreshes an access token shortly before expiry. To renew the
refresh token too, obtain Douyin's separate `renew_refresh_token` capability and
set `DOUYIN_RENEW_REFRESH_TOKEN=true`. Douyin currently limits refresh-token
renewal and eventually requires the customer to authorize again.

Create a new authorization link without changing the customer's MCP token:

```bash
curl -X POST https://douyin-mcp.example.com/connections/opaque-connection-id/reconnect \
  -H "Authorization: Bearer $DOUYIN_CONNECTION_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"scopes":["user_info","video.create.bind"]}'
```

Delete the connection and its event file:

```bash
curl -X DELETE https://douyin-mcp.example.com/connections/opaque-connection-id \
  -H "Authorization: Bearer $DOUYIN_CONNECTION_ADMIN_TOKEN"
```

An `unauthorize` or `contract_unauthorize` Douyin webhook also clears the stored
grant and closes active MCP sessions for that customer.

## Webhooks and uploads

Register `<public base URL>/webhooks/douyin` in the Douyin console. In this mode
every delivery must carry a valid `X-Douyin-Signature` (checked over the raw
body with the Client Secret); anything else is answered `401` and not stored.
A verified event is filed under the connection whose `open_id` it names, and an
event for an account nobody connected is acknowledged and dropped.

`douyin_upload_video` reads from the service's own disk, so it stays off until
`DOUYIN_UPLOAD_DIR` names a directory. That directory is shared by every
connection: keep it for media you are willing to let any connected account
publish, or leave uploads off.

## Storage limits

The bundled encrypted JSON store is suitable for one service process with a
persistent encrypted volume. Do not run multiple replicas against the same
file. A horizontally scaled production service should replace it with a
transactional database or secret-vault adapter while keeping the same
per-connection isolation model.
