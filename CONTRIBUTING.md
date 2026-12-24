# Contributing

Thanks for your interest in improving `@olano/mcp-douyin`. This project is early
alpha, so issues, docs fixes and small focused pull requests are all welcome.

## Getting started

```bash
git clone https://github.com/olano-ai/mcp-douyin.git
cd mcp-douyin
npm install
cp .env.example .env
npm run typecheck
npm run build
```

Run the server locally over stdio:

```bash
npm run dev
```

## Project layout

| Path             | Contents                                                         |
| ---------------- | ---------------------------------------------------------------- |
| `src/index.ts`   | Entrypoint: config, provider wiring, transport selection         |
| `src/server.ts`  | MCP server construction                                          |
| `src/http.ts`    | Streamable HTTP transport, webhook endpoint, health check        |
| `src/config.ts`  | Environment-driven runtime configuration                         |
| `src/types.ts`   | Provider interface and shared types                              |
| `src/providers/` | `official`, `browser` and `hybrid` providers                     |
| `src/events/`    | Normalized webhook/event store                                   |
| `src/tools/`     | MCP tool registration                                            |
| `docs/`          | Douyin setup, customer OAuth, messaging, browser provider, legal |

## Design rules

These are the constraints that keep the project maintainable — please follow them
in pull requests:

- **Official API first.** New capabilities should be implemented against the
  Douyin Open Platform when a documented, permissioned endpoint exists.
- **Everything goes through the provider interface.** MCP tools must depend on
  `DouyinProvider` in `src/types.ts`, never on HTTP details, cookies or browser
  selectors.
- **Be honest about capabilities.** If an endpoint requires an approval Douyin
  does not grant by default, expose it through `capabilities()` as unavailable
  rather than silently failing.
- **Never return credentials.** Access tokens, client secrets and session cookies
  must not appear in tool output, logs or error messages.
- **Keep unofficial access opt-in.** `official` is the default provider and must
  stay that way; do not make `browser` or `hybrid` implicit, and do not weaken
  the warnings around them.

## What we cannot accept

Some contributions will be rejected regardless of quality, because they would
create legal exposure for everyone who deploys the server:

- Reverse-engineered private Douyin endpoints, request-signing algorithms, or
  anti-bot/rate-limit bypasses.
- Code that scrapes accounts, videos or users the operator does not own or have
  documented authorization for.
- Code copied from a project whose license is incompatible with MIT, or from any
  source you do not have the right to contribute.

Read [`docs/legal-and-compliance.md`](docs/legal-and-compliance.md) before
working on the browser provider or anything that stores user content.

## Pull requests

1. Create a branch from `main`.
2. Keep the change focused; unrelated refactors make review harder.
3. Run `npm run typecheck` and `npm run build` before pushing — CI runs the same
   checks on Node 20 and 22.
4. Update `README.md` and `docs/` when you change tools, configuration or
   provider behaviour.
5. Describe what you changed and how you verified it in the PR body.

## Reporting bugs and requesting features

Use the [issue templates](https://github.com/olano-ai/mcp-douyin/issues/new/choose).
For anything security-sensitive, follow [SECURITY.md](SECURITY.md) instead of
opening a public issue. For anything else, email <hello@olano.ai>.

## License

By contributing, you agree that your contributions are licensed under the
[MIT License](LICENSE) that covers this project.
