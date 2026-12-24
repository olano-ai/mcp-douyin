# Browser provider

The browser provider is optional, unofficial and **off by default**. It adapts the MIT-licensed [`CipherNoct/douyin-cli`](https://github.com/CipherNoct/douyin-cli) (formerly `Yht20927/douyin-cli`) command surface instead of embedding browser selectors directly into this MCP. That tool is not bundled or redistributed here; you install it yourself under its own license.

> **Terms-of-service warning.** This adapter reads and writes through an authenticated Douyin web session rather than a public API. Consumer platform terms generally prohibit automated access to the service, so running it is very likely a breach of Douyin's terms, and the upstream tool's anti-detection behaviour worsens rather than mitigates that position. The realistic consequence is termination of the account and of developer access. Use it only on an account you own or are documented as authorized to operate, never to collect data from users or accounts you lack authorization for, and never present it to customers as an official Douyin integration. Where a capability is genuinely needed, apply for the Douyin permission instead. Read [`legal-and-compliance.md`](legal-and-compliance.md) first.

## Why

Keeping browser automation outside MCP core gives us three useful properties:

1. official APIs remain the default and are easy to audit;
2. Douyin UI/anti-bot changes do not contaminate MCP tool schemas;
3. each customer's logged-in browser profile can be isolated by the browser bridge.

## Setup

1. Check out `CipherNoct/douyin-cli` on the machine running this MCP. Review it first: it is third-party code that will run with your Douyin session.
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

## How the CLI is started

The CLI runs as a separate process, with `DOUYIN_BROWSER_CLI_PATH` as its working directory and a time limit of `DOUYIN_BROWSER_TIMEOUT_MS`.

- It is started **without this server's secrets**. The Client Key and Secret, access and refresh tokens, `open_id`, the MCP bearer token, the webhook secret, the connection admin token and the credential encryption key are removed from its environment. Every other variable is passed on, because the CLI reads its own settings from the environment.
- Values reach it as separate arguments, never through a shell. An identifier or a text that begins with `-` is refused, because the CLI would read it as one of its options. A reply that has to start with a dash needs a leading character in front of it.
