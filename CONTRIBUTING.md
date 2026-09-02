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

| Path | Contents |
|---|---|
| `src/index.ts` | MCP server entrypoint (stdio transport) |
| `src/config.ts` | Environment-driven runtime configuration |
| `src/types.ts` | Provider interface and shared types |
| `src/providers/` | `official` (Douyin Open Platform) and `browser` (stub) providers |
| `src/tools/` | MCP tool registration |
| `docs/` | Douyin application setup, customer OAuth, messaging notes |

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
opening a public issue.

## License

By contributing, you agree that your contributions are licensed under the
[MIT License](LICENSE) that covers this project.
