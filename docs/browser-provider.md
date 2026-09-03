# Browser provider

The browser provider is optional, unofficial and **off by default**. It adapts the MIT-licensed `Yht20927/douyin-cli` command surface instead of embedding browser selectors directly into this MCP. That tool is not bundled or redistributed here; you install it yourself under its own license.

> **Terms-of-service warning.** This adapter reads and writes through an authenticated Douyin web session rather than a public API. Consumer platform terms generally prohibit automated access to the service, so running it is very likely a breach of Douyin's terms, and the upstream tool's anti-detection behaviour worsens rather than mitigates that position. The realistic consequence is termination of the account and of developer access. Use it only on an account you own or are documented as authorized to operate, never to collect data from users or accounts you lack authorization for, and never present it to customers as an official Douyin integration. Where a capability is genuinely needed, apply for the Douyin permission instead. Read [`legal-and-compliance.md`](legal-and-compliance.md) first.

## Why

Keeping browser automation outside MCP core gives us three useful properties:

1. official APIs remain the default and are easy to audit;
2. Douyin UI/anti-bot changes do not contaminate MCP tool schemas;
3. each customer's logged-in browser profile can be isolated by the browser bridge.

## Setup

1. Check out `Yht20927/douyin-cli` on the machine running this MCP.
2. Install/start its Bridge Server.
3. Install its Tampermonkey bridge script in the customer-controlled browser profile.
4. Log into the customer's own Douyin account and keep a Douyin tab connected to the bridge.
5. Configure:

```bash
DOUYIN_PROVIDER=browser
DOUYIN_BROWSER_CLI_PATH=/opt/douyin-cli
```

Or use `DOUYIN_PROVIDER=hybrid` so official APIs are preferred and the browser bridge is used mainly for DMs. Both settings are opt-in; the server prints a warning on stderr when either is active.

## Current browser mappings

- list account videos -> `node cli.js my`
- list comments -> `node cli.js get`
- list comment replies -> `node cli.js replies`
- reply comment -> `node cli.js post ... --reply-to ...`
- DM inbox -> `node cli.js dm list`
- DM reply -> `node cli.js dm send`
- browser event history -> `node cli.js events`

Publishing, structured analytics and enterprise comment pinning intentionally stay on the official provider.
