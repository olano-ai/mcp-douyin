# Douyin application setup

## Comments

Douyin documents comment-management APIs for SaaS providers and similar back-office systems. The enterprise path uses scope `video.comment` with endpoints including:

- `GET /video/comment/list/`
- `GET /video/comment/reply/list/`
- `POST /video/comment/reply/`
- `POST /video/comment/top/` (enterprise account only)

The creator/user path uses scope `item.comment` and corresponding `/item/comment/*` endpoints.

Set:

```bash
DOUYIN_PROVIDER=official
DOUYIN_COMMENT_MODE=enterprise # or creator
DOUYIN_ACCESS_TOKEN=...
DOUYIN_OPEN_ID=...
```

## Webhooks

Douyin also documents comment/reply event delivery through webhooks after the appropriate user authorization. Prefer event-driven ingestion for agent workflows instead of aggressive polling.

## DMs

Official DMs are not enabled by this package automatically. New applications may require Douyin operations approval for Mini Program IM/private-domain messaging. See `docs/messaging.md`.
