# Security Policy

## Supported versions

This project is early alpha. Only the latest commit on `main` is supported;
fixes are not backported to earlier tags.

## Reporting a vulnerability

**Please do not open a public issue for security reports.**

Report vulnerabilities privately through GitHub:

1. Go to the [Security tab](https://github.com/olano-ai/mcp-douyin/security/advisories/new)
   of this repository.
2. Open a private vulnerability report ("Report a vulnerability").
3. Include reproduction steps, affected version or commit, and the impact you
   observed.

If you cannot use GitHub advisories, email <hello@olano.ai> instead.

You can expect an initial response within 7 days. If a fix is required, we will
coordinate a disclosure timeline with you before publishing details.

## Scope

In scope:

- Credential leakage through MCP tool output, logs or error messages.
- Missing authorization or tenant isolation in the provider layer.
- Injection or unsafe handling of Douyin API responses.

Out of scope:

- Vulnerabilities in the Douyin Open Platform itself — report those to ByteDance.
- Issues that require an attacker to already control the operator's environment
  variables or host.

## Operational guidance

If you deploy this server, note that it is credential-handling software:

- Keep `DOUYIN_CLIENT_SECRET` and user access tokens server-side; never pass them
  to a model or expose them in tool results.
- Encrypt tenant credentials at rest and isolate them per customer account — do
  not share one static environment token across tenants.
- Validate the OAuth `state` parameter and verify webhook authenticity against
  Douyin's current documentation. `DOUYIN_WEBHOOK_SECRET` is an Olano-side HMAC
  guard, not a Douyin signature check.
- Put write tools (`douyin_reply_comment`, `douyin_reply_message`,
  `douyin_publish_video`) behind approval and rate-limit policies, or disable
  them with `DOUYIN_ENABLE_WRITE_TOOLS=false`.
- Treat the event store as personal data at rest. It is plaintext JSONL with no
  retention limit, and webhook payloads can contain message content.

Data-protection obligations that come with deploying this server — PIPL
cross-border transfer, GDPR, retention — are covered in
[docs/legal-and-compliance.md](docs/legal-and-compliance.md).
