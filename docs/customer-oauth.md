# Customer OAuth flow

The recommended SaaS model is provider-owned credentials plus customer authorization. Customers should not send their Douyin password or Client Secret to the service provider.

## Provider setup

1. Register the application in Douyin Open Platform.
2. Request the scopes needed by your product, for example `video.list`, `video.comment` for enterprise-account comment management or `item.comment` for creator comment management, plus suitable identity/token scopes.
3. Configure an HTTPS OAuth redirect URL on your backend.
4. Store `DOUYIN_CLIENT_KEY` and `DOUYIN_CLIENT_SECRET` only in the provider backend/secrets manager.

## Customer flow

1. Customer clicks **Connect Douyin**.
2. Redirect the browser to Douyin OAuth with the requested scopes and a cryptographically random `state` value.
3. Customer logs in/scans the QR code and approves access.
4. Douyin redirects to your callback with an authorization code.
5. The backend validates `state`, exchanges the code for tokens, and stores the token set encrypted against that customer/account.
6. The MCP runtime receives only a scoped account/session reference or an injected access token; never expose raw credentials to the model.

## Production notes

- Refresh tokens server-side.
- Keep an audit log of comment/DM write actions.
- Add approval/HITL controls for autonomous replies.
- Isolate customer tokens and browser sessions by tenant.
