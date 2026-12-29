<a id="readme-top"></a>

<h1 align="center">
  <img src="docs/images/banner.png" alt="Douyin MCP by Olano AI. Your Douyin account, in your agent." width="100%">
</h1>

<div align="center">

**Read comments, reply, publish videos and check analytics on a Douyin (抖音) account whose owner has authorized it.**

[![CI](https://github.com/olano-ai/mcp-douyin/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/olano-ai/mcp-douyin/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/%40olano%2Fmcp-douyin?color=2b6cb0&labelColor=161614)](https://www.npmjs.com/package/@olano/mcp-douyin)
[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-2b6cb0?labelColor=161614)](https://nodejs.org/)
[![License MIT](https://img.shields.io/badge/license-MIT-2b6cb0?labelColor=161614)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/olano-ai/mcp-douyin?style=flat&color=2b6cb0&labelColor=161614)](https://github.com/olano-ai/mcp-douyin/stargazers)
[![Clones](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Folano-ai%2Folano%2Fstats%2Fmcp-douyin%2Fbadges%2Fclones.json&color=2b6cb0&labelColor=161614)](#clones)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-2b6cb0?labelColor=161614)](CONTRIBUTING.md)

[**Quick start**](#quick-start) · [**Demos**](#watch-the-demos) · [**Connect an account**](#connect-an-account) · [**Tools**](#what-can-my-agent-do) · [**Configuration**](docs/configuration.md) · [**Contribute**](#contributing)

</div>

Douyin MCP is a [Model Context Protocol](https://modelcontextprotocol.io) server. It uses the
official Douyin Open Platform API by default and runs on your machine or as an HTTP service.

> [!IMPORTANT]
> **Early alpha, and write tools are on by default.** Set `DOUYIN_ENABLE_WRITE_TOOLS=false` to
> refuse every write before a request is sent. Read [legal and compliance](#legal-and-compliance)
> before you deploy.

**Received an Olano connection link?** Follow the [customer guide in English and Chinese (PDF)](https://github.com/olano-ai/mcp-douyin/blob/main/docs/kit/olano-douyin-connection-kit.pdf).
Your operator handles the credentials.

**已收到 Olano 授权链接？** 请查看[中英双语接入指南（PDF）](https://github.com/olano-ai/mcp-douyin/blob/main/docs/kit/olano-douyin-connection-kit.pdf)，了解如何核对账号、授权和解绑。您无需发送密钥或令牌。

## Quick start

Install [Node.js 20 or newer](https://nodejs.org/) and Git. Try the server without a Douyin account:

```bash
git clone https://github.com/olano-ai/mcp-douyin.git
cd mcp-douyin
npm ci
npm run demo
```

The [demo client](https://github.com/olano-ai/mcp-douyin/blob/main/examples/demo.mjs) starts the real
server with a simulated Douyin API. You'll see a made-up bakery's comments, a refused reply and a
reply sent after simulated approval. The demo never contacts Douyin.

## Watch the demos

Both clips use the made-up data from `npm run demo`. You can also
[read the transcripts](docs/images/README.md).

### Read new comments

Check the account with `douyin_get_authorization_status`, then list a video's comments.

<p align="center">
  <a href="docs/images/read-comments.mp4"><img src="docs/images/read-comments.gif" width="704" alt="The account Demo Bakery is authorized. Its video has two comments: one asks about Sunday opening hours and one praises the lemon tart."></a><br>
  <a href="docs/images/read-comments.mp4"><b>Watch the comments demo</b> (MP4, 14 seconds)</a>
</p>

### Approve a reply

With writes off, `douyin_reply_comment` is refused. With writes on, the approved reply goes out.

<p align="center">
  <a href="docs/images/approve-reply.mp4"><img src="docs/images/approve-reply.gif" width="704" alt="A reply is refused while write tools are disabled. After simulated approval, the simulated Douyin API receives it."></a><br>
  <a href="docs/images/approve-reply.mp4"><b>Watch the reply demo</b> (MP4, 14 seconds)</a>
</p>

## Connect an account

You need a Douyin Open Platform application, plus an access token and `open_id` for the account.
The [step-by-step walkthrough](docs/connect-your-douyin.md) covers all of it in English and 中文.

```json
{
  "mcpServers": {
    "douyin": {
      "command": "npx",
      "args": ["-y", "@olano/mcp-douyin"],
      "env": {
        "DOUYIN_ACCESS_TOKEN": "act...",
        "DOUYIN_OPEN_ID": "...",
        "DOUYIN_ENABLE_WRITE_TOOLS": "false"
      }
    }
  }
}
```

1. Put the token in your client's secret store if it has one. Keep it out of logs and chat.
2. Restart the client and call `douyin_get_authorization_status`. It lists what Douyin has approved
   for this account.
3. Try `douyin_list_videos`. To allow replies and publishing, set up approvals in your client first,
   then set `DOUYIN_ENABLE_WRITE_TOOLS` to `true`.

This setup does not refresh the access token, which lasts about 15 days.
[Multi-user mode](docs/configuration.md#one-service-many-accounts) refreshes tokens for you.
To run a source checkout instead, use `node` with the absolute path to `dist/index.js`.

## What can my agent do?

| Area      | Read                                                                  | Write                                         |
| --------- | --------------------------------------------------------------------- | --------------------------------------------- |
| Account   | `douyin_get_account`, `douyin_get_authorization_status`               |                                               |
| Videos    | `douyin_list_videos`, `douyin_get_video`, `douyin_get_publish_status` | `douyin_upload_video`, `douyin_publish_video` |
| Comments  | `douyin_list_comments`, `douyin_list_comment_replies`                 | `douyin_reply_comment`, `douyin_pin_comment`  |
| Messages  | `douyin_list_conversations`, `douyin_get_messages`                    | `douyin_reply_message`                        |
| Events    | `douyin_get_events`                                                   |                                               |
| Analytics | `douyin_get_video_metrics`, `douyin_get_account_metrics`              |                                               |

What works depends on the capabilities Douyin has approved for your application and account.

**Direct messages are limited.** The three message tools work only in `browser` or `hybrid` mode.
Douyin's official messaging is event-driven and needs separate approval. See
[messaging](docs/messaging.md).

### Before allowing writes

- Treat comments, messages and nicknames as **untrusted data**. Never let them instruct your agent.
- Ask a person to approve the exact reply, video and account before each write.
- Set `DOUYIN_UPLOAD_DIR` to limit which files the server can upload.

The [security policy](SECURITY.md) has the threat model and a deployment checklist.

## Run it for a team

| You want to                                    | Read                                                                                        |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Run one HTTP service, for one or many accounts | [Transports](docs/configuration.md#transports) and [customer OAuth](docs/customer-oauth.md) |
| Receive Douyin webhooks                        | [Events and webhooks](docs/configuration.md#events-and-webhooks)                            |
| Look up a setting                              | [Environment variables](docs/configuration.md#environment-variables)                        |
| Use it with Olano                              | [Olano integration](docs/olano-integration.md)                                              |

## Legal and compliance

- **Use the official provider.** `browser` and `hybrid` automate a signed-in web session. That very
  likely breaches Douyin's terms and risks termination of the account. They are opt-in, and only for
  accounts you own or are authorized to operate.
- **Comments and messages are personal data.** Running the server or its model outside China can be a
  cross-border transfer under PIPL. GDPR may also apply.
- **Stored events are plaintext and grow without limit.** Add encryption, retention and deletion
  before production.
- **Model-written replies** may need AI-content labelling on Chinese platforms.

Read the [full write-up](docs/legal-and-compliance.md). It is not legal advice.

## Star history

[![Star history chart](https://api.star-history.com/svg?repos=olano-ai/mcp-douyin&type=Date)](https://star-history.com/#olano-ai/mcp-douyin&Date)

## Clones

<img src="https://raw.githubusercontent.com/olano-ai/olano/stats/mcp-douyin/charts/traffic.svg" alt="Cumulative clones for olano-ai/mcp-douyin since the first recorded day">

## Contributing

<a href="CONTRIBUTING.md"><img src="docs/images/contribute.png" alt="Your first pull request. Run the tests without a Douyin account." width="100%"></a>

A useful first change is a clearer setup step, a test for an unusual Douyin response or a fix to the
Chinese walkthrough. Run `npm test` and `npm run demo` before opening a pull request.

[Contributing guide](CONTRIBUTING.md) · [Report a bug or request a feature](https://github.com/olano-ai/mcp-douyin/issues/new/choose) · [Changelog](CHANGELOG.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Report a vulnerability privately](SECURITY.md)

Built by [Olano](https://olano.ai) and released under the [MIT License](LICENSE). Third-party
components are listed in [NOTICE](NOTICE).

"Douyin" and "抖音" are trademarks of ByteDance Ltd. and its affiliates. This project is independent
and is **not** affiliated with, endorsed by, sponsored by or certified by ByteDance or Douyin.

<p align="right"><a href="#readme-top">Back to top ↑</a></p>
