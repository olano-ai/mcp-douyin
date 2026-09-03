# Customer OAuth flow

## Customer experience

1. Customer clicks **Connect Douyin** in Olano.
2. Olano redirects to Douyin OAuth with requested scopes and a cryptographically random `state`.
3. Customer logs in/scans the Douyin QR code and approves access.
4. Douyin redirects to Olano's HTTPS callback with an authorization code.
5. Olano validates `state`, exchanges the code for tokens, and stores the token set encrypted for that customer/account.
6. The MCP receives a tenant-scoped credential context (or, for a simple single-tenant deployment, environment variables).

The customer should never give Olano their Douyin password.

## Development environment

For a single test account:

```bash
DOUYIN_ACCESS_TOKEN=act.xxx
DOUYIN_REFRESH_TOKEN=...
DOUYIN_OPEN_ID=...
DOUYIN_SCOPES=user_info,video.data,video.comment,video.create.bind,data.external.user
```

Then call `douyin_get_authorization_status` first.

## Production

- Encrypt access/refresh tokens at rest.
- Refresh tokens server-side.
- Never return tokens from MCP tools.
- Keep account authorization separate per Olano tenant.
- Record write actions in an audit trail.
