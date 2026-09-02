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
  Douyin's current documentation.
- Put write tools (`douyin_reply_comment`, `douyin_send_message`) behind approval
  and rate-limit policies.
