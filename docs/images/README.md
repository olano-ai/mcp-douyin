# Douyin MCP media

The [README](../../README.md) uses the Olano AI wordmark and mascots from
[mcp-moltbook](https://github.com/olano-ai/mcp-moltbook/tree/main/docs/images). The images use Inter
for headings and Geist Mono for code. The cream, ink and orange colours are `#f9f8f2`, `#161614` and
`#ff5a26`.

| Asset                                                           | Format         | Use                                                     |
| --------------------------------------------------------------- | -------------- | ------------------------------------------------------- |
| [Project banner](banner.png)                                    | 2000 × 700 PNG | README header                                           |
| [Contributor banner](contribute.png)                            | 2000 × 400 PNG | Contributing section                                    |
| [Social preview](social-preview.png)                            | 1280 × 640 PNG | GitHub repository preview                               |
| [Read comments](read-comments.mp4) · [GIF](read-comments.gif)   | 14 seconds     | Check the account and list new comments                 |
| [Approve a reply](approve-reply.mp4) · [GIF](approve-reply.gif) | 14 seconds     | A refused reply, then one sent after simulated approval |

The silent MP4s have on-screen captions. The GIFs show the same steps.
Both use made-up data from [the offline demo](../../examples/demo.mjs). Run `npm run demo` to repeat
the requests before updating the media. Keep real accounts, tokens and comments out of captures.

## Read comments

| Time   | What happens                                                               |
| ------ | -------------------------------------------------------------------------- |
| 0:00   | The host starts the server against a simulated Douyin API.                 |
| 0:04.7 | `douyin_get_authorization_status` reports the made-up account Demo Bakery. |
| 0:09.3 | `douyin_list_comments` returns two comments, with 12 and 8 likes.          |

## Approve a reply

| Time   | What happens                                                                                    |
| ------ | ----------------------------------------------------------------------------------------------- |
| 0:00   | With `DOUYIN_ENABLE_WRITE_TOOLS=false`, the server refuses `douyin_reply_comment`.              |
| 0:04.7 | A person approves the exact reply. The demo simulates this step.                                |
| 0:09.3 | With writes on, the reply reaches the simulated API, which returns the comment ID `demo-reply`. |
