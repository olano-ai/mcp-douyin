# Changelog

Notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project follows
[Semantic Versioning](https://semver.org/). While the version is below 1.0, a
minor release may change behaviour; such changes are listed under "Changed".

## Unreleased

### Documentation

- Rewrote the README around a quick start, two short demos and an Olano AI
  header. The environment variables, HTTP and multi-user setup, publishing and
  webhook details moved to [docs/configuration.md](docs/configuration.md).
- Added `npm run demo`, which runs the built server against a simulated Douyin
  API with no account, credentials or network. The server is unchanged.

## 0.2.1

### Documentation

- Added a [bilingual customer guide](https://github.com/olano-ai/mcp-douyin/blob/main/docs/kit/olano-douyin-connection-kit.pdf) for hosted Douyin connections, with permission examples, troubleshooting and revocation steps.
- Clarified callback registration and token renewal for operators. The server and its runtime dependencies are unchanged.

## 0.2.0

First public release.

### Added

- Seventeen `douyin_*` tools for an authorized Douyin account: profile, videos,
  comments, direct messages, events, upload and publishing, analytics and
  comment pinning. Every tool declares whether it reads or writes through MCP
  annotations.
- Two transports: stdio and Streamable HTTP.
- Three providers: `official` (Douyin Open Platform, the default), and the
  opt-in `browser` and `hybrid` providers that use a separately installed
  browser CLI.
- Multi-user mode (`DOUYIN_MULTI_USER=true`): one HTTP service for several
  Douyin accounts, with an OAuth flow per account, grants encrypted at rest
  with AES-256-GCM, a bearer token per connection, sessions and event stores
  isolated per connection, least-privilege scope selection, server-side token
  refresh, and disconnection when Douyin reports a withdrawn authorization.
- `DOUYIN_UPLOAD_DIR`, `DOUYIN_ALLOWED_HOSTS`, `DOUYIN_OPERATOR_NAME` and
  `DOUYIN_ALLOW_UNAUTHENTICATED_HTTP` settings.
- A bilingual (English and 中文) walkthrough for connecting a Douyin account.
- A test suite that runs without credentials or network access, plus linting,
  formatting, dependency audit and workflow checks in CI.

### Changed

These defaults differ from the commits that preceded the public release. All of
them fail closed, so a deployment built from an earlier checkout should review
each one before upgrading.

- **An HTTP bind beyond loopback needs a bearer token.** With `DOUYIN_HTTP_HOST`
  set to a non-loopback address and no `DOUYIN_MCP_BEARER_TOKEN`, the server
  now refuses to start. Set the token, or set
  `DOUYIN_ALLOW_UNAUTHENTICATED_HTTP=true` when another layer controls access.
  Multi-user mode is unaffected: it always authenticates per connection.
- **Webhooks need a verification secret.** `/webhooks/douyin` used to accept any
  delivery when no secret was configured. It now answers `503` and stores
  nothing until `DOUYIN_CLIENT_SECRET` (Douyin's `X-Douyin-Signature`) or
  `DOUYIN_WEBHOOK_SECRET` (a gateway's HMAC) is set. Signatures are checked
  over the raw request body, and the address-check challenge is echoed only
  for a signed request.
- **Uploads over HTTP need `DOUYIN_UPLOAD_DIR`.** `douyin_upload_video` reads a
  file from the server's disk. Over HTTP it is now off until that directory is
  set, and it then reads only inside it, with symbolic links resolved. Over
  stdio it works as before, and the setting optionally narrows it.
- **An unauthenticated loopback `/mcp` checks the `Host` header**, which blocks
  DNS rebinding from a web page. A local proxy that forwards a public host name
  needs that name in `DOUYIN_ALLOWED_HOSTS`, or a bearer token.
- **The page that ends the OAuth flow no longer names a fixed brand.** Set
  `DOUYIN_OPERATOR_NAME` to tell account owners who they connected to.
- **In browser mode, an identifier or text that begins with `-` is refused**,
  because the browser CLI would read it as an option.

### Security

- The browser CLI is started without this server's secrets in its environment.
- OAuth result pages escape their text and carry a Content-Security-Policy that
  allows no script.
- HTTP errors are answered in JSON without a stack trace, and a non-JSON
  response from Douyin is reported by status code without echoing its body.
- Dependencies were updated to releases with no known advisories.
