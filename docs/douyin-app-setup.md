# Douyin application setup

## Recommended application model

For a SaaS/provider product, keep the developer application's Client Key/Secret in the service provider backend and let each customer authorize their own Douyin account through OAuth. Do not ask customers to hand over their Douyin password or developer Client Secret.

## Capabilities used by this MCP

Typical official capabilities:

- account profile: `user_info`
- videos: video information/list/data capability
- ordinary-account comments: `item.comment`
- enterprise-account comments/pinning: `video.comment`
- server-side upload/publish: `video.create.bind`
- account analytics: `data.external.user`
- messaging: enterprise/Mini Program IM capability when approved

Douyin's console is the authoritative source for what a particular application may request.

## Comment modes

```bash
DOUYIN_COMMENT_MODE=enterprise  # /video/comment/*, supports pinning when approved
DOUYIN_COMMENT_MODE=creator     # /item/comment/*
```

## Publishing

`douyin_upload_video` maps to Douyin's server-side upload API and returns an encrypted `video_id`. `douyin_publish_video` then creates the video from that ID. The application needs the content publishing capability (`video.create.bind` in the current server-side publishing docs).

## Analytics

`douyin_get_video_metrics` uses realtime authorized-video data. `douyin_get_account_metrics` aggregates the account-level `data.external.user` endpoints for videos, likes, comments, shares, fans and profile visits.

Account analytics are delayed/offline data and generally do not become complete immediately after first authorization.
