# Contributing

Thanks for your interest in improving `@olano/mcp-douyin`. This project is early
alpha, so issues, docs fixes and small focused pull requests are all welcome.

## Getting started

```bash
git clone https://github.com/olano-ai/mcp-douyin.git
cd mcp-douyin
npm ci
cp .env.example .env
npm run typecheck
npm run lint
npm test
npm run build
```

Run the server locally over stdio:

```bash
npm run dev
```

`npm run format` applies the Prettier style that `npm run format:check` enforces.

The tests never call Douyin. They answer as `https://open.douyin.com` from inside
the test (`test/helpers.ts`), so they need no credentials and no network. Keep it
that way: a test that needs a real account cannot run in CI or on a fork.

## Project layout

| Path               | Contents                                                            |
| ------------------ | ------------------------------------------------------------------- |
| `src/index.ts`     | Entrypoint: config, provider wiring, transport selection            |
| `src/server.ts`    | MCP server construction                                             |
| `src/http.ts`      | Streamable HTTP transport, webhook endpoint, OAuth and admin routes |
| `src/config.ts`    | Environment-driven runtime configuration                            |
| `src/types.ts`     | Provider interface and shared types                                 |
| `src/providers/`   | `official`, `browser` and `hybrid` providers                        |
| `src/connections/` | Multi-user connection store (encrypted) and manager                 |
| `src/oauth/`       | Douyin OAuth client                                                 |
| `src/events/`      | Normalized webhook/event store                                      |
| `src/tools/`       | MCP tool registration                                               |
| `test/`            | `node:test` suites, run with `npm test`                             |
| `docs/`            | Douyin setup, customer OAuth, messaging, browser provider, legal    |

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
- **Fail closed.** A missing secret switches a feature off; it never switches a
  check off. A new endpoint is authenticated, a new setting defaults to the
  safer value, and anything that reads a file or starts a process is confined.
- **No install scripts.** The package declares no `install`, `postinstall` or
  `prepare` script, so installing it runs no code.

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
3. Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`
   and `npm run build` before pushing. CI runs the same checks on Node 20, 22
   and 24.
4. Add a test for the behaviour you changed.
5. Update `README.md`, `docs/`, `.env.example` and `CHANGELOG.md` when you change
   tools, configuration or provider behaviour.
6. Describe what you changed and how you verified it in the PR body.

## Reporting bugs and requesting features

Use the [issue templates](https://github.com/olano-ai/mcp-douyin/issues/new/choose).
For anything security-sensitive, follow [SECURITY.md](SECURITY.md) instead of
opening a public issue. For anything else, email <hello@olano.ai>.

## Releasing

Maintainers only. Bump `version` in `package.json` (and the lockfile, with
`npm install --package-lock-only`), add the section to `CHANGELOG.md`, merge to
`main`, then push a `v<version>` tag from that commit. `publish.yml` checks that
the tag is on `main` and matches `package.json`, runs the full gate and publishes
to npm with provenance. It runs in the `npm` GitHub environment.

The workflow signs in to npm through
[trusted publishing](https://docs.npmjs.com/trusted-publishers), so no npm token
is stored in GitHub. npm attaches a trusted publisher only to a package that
already exists, which is why the first version was published by a maintainer and
tagged afterwards: for a version that is already on npm, the workflow checks the
tag and the gate and publishes nothing.

## License

By contributing, you agree that your contributions are licensed under the
[MIT License](LICENSE) that covers this project.
