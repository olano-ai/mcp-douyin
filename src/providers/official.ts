import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, isAbsolute, relative } from 'node:path';
import type { Config } from '../config.js';
import type {
  AccountMetricsInput,
  CommentInput,
  CommentReplyInput,
  DouyinProvider,
  EventInput,
  GetVideoInput,
  ListPage,
  MessageInput,
  PinCommentInput,
  ProviderCapability,
  PublishStatusInput,
  PublishVideoInput,
  ReplyCommentInput,
  ReplyMessageInput,
  UploadVideoInput,
  VideoMetricsInput,
} from '../types.js';
import type { EventStore } from '../events/store.js';

const API = 'https://open.douyin.com';
const SINGLE_REQUEST_UPLOAD_LIMIT = 300 * 1024 * 1024;
type Json = Record<string, any>;

/** Douyin answers JSON; a gateway in between may not. Keep the status and never echo the body. */
function parseJson(text: string, status: number): Json {
  if (!text) return {};
  try {
    return JSON.parse(text) as Json;
  } catch {
    throw new Error(`Douyin API returned a non-JSON response (HTTP ${status})`);
  }
}

export class OfficialDouyinProvider implements DouyinProvider {
  readonly kind = 'official' as const;
  constructor(
    private readonly config: Config,
    private readonly events: EventStore,
  ) {}

  capabilities(): ProviderCapability[] {
    const configured = Boolean(this.config.accessToken && this.config.openId);
    const scope = (s: string) => this.config.scopes.length === 0 || this.config.scopes.includes(s);
    return [
      {
        capability: 'account',
        available: configured && scope('user_info'),
        official: true,
        provider: this.kind,
        scope: 'user_info',
      },
      { capability: 'authorization', available: configured, official: true, provider: this.kind },
      {
        capability: 'videos.read',
        available:
          configured && (scope('video.list') || scope('video.data') || scope('video.list.bind')),
        official: true,
        provider: this.kind,
        scope: 'video.list/video.data',
      },
      {
        capability: 'comments.read',
        available: configured && (scope('video.comment') || scope('item.comment')),
        official: true,
        provider: this.kind,
        scope: this.config.commentMode === 'enterprise' ? 'video.comment' : 'item.comment',
      },
      {
        capability: 'comments.reply',
        available: configured && (scope('video.comment') || scope('item.comment')),
        official: true,
        provider: this.kind,
      },
      {
        capability: 'comments.pin',
        available: configured && this.config.commentMode === 'enterprise' && scope('video.comment'),
        official: true,
        provider: this.kind,
        scope: 'video.comment',
        notes: 'Enterprise accounts only',
      },
      {
        capability: 'messages',
        available: false,
        official: true,
        provider: this.kind,
        scope: 'im / im.direct_message',
        notes:
          "Douyin's current messaging paths are gated and event-driven; historical inbox/list APIs are not exposed as a general OAuth capability. Use approved IM webhooks/send API or hybrid browser mode.",
      },
      {
        capability: 'events',
        available: true,
        official: true,
        provider: this.kind,
        notes: 'Reads normalized events received by the HTTP webhook endpoint',
      },
      {
        capability: 'content.upload',
        available: configured && scope('video.create.bind') && this.uploadsAllowed(),
        official: true,
        provider: this.kind,
        scope: 'video.create.bind',
        notes: this.config.uploadDir
          ? 'Reads files inside DOUYIN_UPLOAD_DIR only'
          : this.uploadsAllowed()
            ? 'Reads any file the server process can read; set DOUYIN_UPLOAD_DIR to confine it'
            : 'Disabled over HTTP until DOUYIN_UPLOAD_DIR is set',
      },
      {
        capability: 'content.publish',
        available: configured && scope('video.create.bind'),
        official: true,
        provider: this.kind,
        scope: 'video.create.bind',
      },
      {
        capability: 'analytics.video',
        available: configured && scope('data.external.item'),
        official: true,
        provider: this.kind,
        scope: 'data.external.item',
        notes:
          "Metrics are available for recently created videos and are delayed according to Douyin's analytics rules.",
      },
      {
        capability: 'analytics.account',
        available: configured && scope('data.external.user'),
        official: true,
        provider: this.kind,
        scope: 'data.external.user',
      },
    ];
  }

  private token(): string {
    if (!this.config.accessToken) throw new Error('DOUYIN_ACCESS_TOKEN is required');
    return this.config.accessToken;
  }
  private openId(): string {
    if (!this.config.openId) throw new Error('DOUYIN_OPEN_ID is required');
    return this.config.openId;
  }

  private check(body: Json, status?: number): Json {
    const rawCode = body?.data?.error_code ?? body?.extra?.error_code ?? body?.err_no ?? 0;
    const code = Number(rawCode || 0);
    if ((status && status >= 400) || code !== 0) {
      const desc =
        body?.data?.description ??
        body?.extra?.description ??
        body?.err_msg ??
        body?.message ??
        'unknown error';
      throw new Error(`Douyin API error${status ? ` HTTP ${status}` : ''} ${code}: ${desc}`);
    }
    return body;
  }

  private async json(
    path: string,
    init: RequestInit = {},
    query: Record<string, string | number | boolean | undefined> = {},
    includeOpenId = true,
  ): Promise<Json> {
    const url = new URL(path, API);
    if (includeOpenId) url.searchParams.set('open_id', this.openId());
    for (const [key, value] of Object.entries(query))
      if (value !== undefined) url.searchParams.set(key, String(value));
    const headers = new Headers(init.headers);
    headers.set('access-token', this.token());
    if (!headers.has('content-type') && init.body) headers.set('content-type', 'application/json');
    const res = await fetch(url, { ...init, headers });
    const text = await res.text();
    return this.check(parseJson(text, res.status), res.status);
  }

  async getAccount(): Promise<unknown> {
    const body = new URLSearchParams({ open_id: this.openId(), access_token: this.token() });
    const res = await fetch(`${API}/oauth/userinfo/`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    const json = parseJson(await res.text(), res.status);
    return this.check(json, res.status).data ?? json;
  }

  async getAuthorizationStatus(): Promise<unknown> {
    try {
      const account = await this.getAccount();
      return {
        authorized: true,
        provider: this.kind,
        openId: `${this.openId().slice(0, 6)}…`,
        scopes: this.config.scopes,
        account,
        capabilities: this.capabilities(),
      };
    } catch (error) {
      return {
        authorized: false,
        provider: this.kind,
        openId: this.config.openId ? `${this.config.openId.slice(0, 6)}…` : null,
        scopes: this.config.scopes,
        error: error instanceof Error ? error.message : String(error),
        capabilities: this.capabilities(),
      };
    }
  }

  async listVideos(cursor = 0, count = 20): Promise<ListPage> {
    const body = await this.json('/video/list/', { method: 'GET' }, { cursor, count });
    return {
      items: body?.data?.list ?? [],
      cursor: body?.data?.cursor,
      hasMore: body?.data?.has_more,
      raw: body,
    };
  }

  async getVideo(input: GetVideoInput): Promise<unknown> {
    const body = await this.json('/video/data/', {
      method: 'POST',
      body: JSON.stringify({ item_ids: [input.itemId] }),
    });
    return body?.data?.list?.[0] ?? null;
  }

  private commentPrefix(): '/video/comment' | '/item/comment' {
    return this.config.commentMode === 'enterprise' ? '/video/comment' : '/item/comment';
  }

  async listComments(input: CommentInput): Promise<ListPage> {
    const body = await this.json(
      `${this.commentPrefix()}/list/`,
      { method: 'GET' },
      { item_id: input.itemId, cursor: input.cursor ?? 0, count: input.count ?? 20 },
    );
    return {
      items: body?.data?.list ?? [],
      cursor: body?.data?.cursor,
      hasMore: body?.data?.has_more,
      raw: body,
    };
  }

  async listCommentReplies(input: CommentReplyInput): Promise<ListPage> {
    const body = await this.json(
      `${this.commentPrefix()}/reply/list/`,
      { method: 'GET' },
      {
        item_id: input.itemId,
        comment_id: input.commentId,
        cursor: input.cursor ?? 0,
        count: input.count ?? 20,
      },
    );
    return {
      items: body?.data?.list ?? [],
      cursor: body?.data?.cursor,
      hasMore: body?.data?.has_more,
      raw: body,
    };
  }

  async replyComment(input: ReplyCommentInput): Promise<unknown> {
    if (!this.config.enableWriteTools)
      throw new Error('Write tools are disabled by DOUYIN_ENABLE_WRITE_TOOLS=false');
    return this.json(`${this.commentPrefix()}/reply/`, {
      method: 'POST',
      body: JSON.stringify({
        item_id: input.itemId,
        comment_id: input.commentId,
        content: input.content,
      }),
    });
  }

  async pinComment(input: PinCommentInput): Promise<unknown> {
    if (!this.config.enableWriteTools)
      throw new Error('Write tools are disabled by DOUYIN_ENABLE_WRITE_TOOLS=false');
    if (this.config.commentMode !== 'enterprise')
      throw new Error('Comment pinning is only available through the enterprise video.comment API');
    return this.json('/video/comment/top/', {
      method: 'POST',
      body: JSON.stringify({
        item_id: input.itemId,
        comment_id: input.commentId,
        top: input.pin ?? true,
      }),
    });
  }

  async listConversations(): Promise<ListPage> {
    throw new Error(
      'Official Douyin IM is webhook/event-driven and does not expose a general historical conversation-list API. Use hybrid/browser mode for inbox history, or consume approved official IM events.',
    );
  }
  async getMessages(_input: MessageInput): Promise<ListPage> {
    throw new Error(
      'Official Douyin IM does not expose a general historical inbox API for new integrations. Use douyin_get_events for approved IM webhooks or hybrid/browser mode for inbox history.',
    );
  }
  async replyMessage(_input: ReplyMessageInput): Promise<unknown> {
    throw new Error(
      'Official IM reply requires approved messaging credentials plus message/user identifiers from a Douyin IM webhook. Hybrid/browser mode implements the generic conversation reply tool today.',
    );
  }

  async getEvents(input: EventInput = {}): Promise<ListPage> {
    return this.events.list(input);
  }

  /**
   * `douyin_upload_video` reads a file from the machine this server runs on. Over stdio the caller
   * is the person who started the process, so that is their own disk. Over HTTP the caller is
   * remote, so uploads stay off until the operator names the one directory they may come from.
   */
  private uploadsAllowed(): boolean {
    return Boolean(this.config.uploadDir) || this.config.transport === 'stdio';
  }

  private async resolveUploadPath(filePath: string): Promise<string> {
    if (!this.uploadsAllowed())
      throw new Error(
        'douyin_upload_video is disabled over HTTP until DOUYIN_UPLOAD_DIR names the directory uploads may be read from',
      );
    const notFound = new Error(
      'file_path does not point to a readable file on the MCP server host',
    );
    // Symlinks are resolved first, so a link inside the upload directory cannot point out of it.
    const real = await realpath(filePath).catch(() => {
      throw notFound;
    });
    if (this.config.uploadDir) {
      const root = await realpath(this.config.uploadDir).catch(() => {
        throw new Error('DOUYIN_UPLOAD_DIR does not exist on the MCP server host');
      });
      const inside = relative(root, real);
      if (!inside || inside.startsWith('..') || isAbsolute(inside))
        throw new Error('file_path must be a file inside DOUYIN_UPLOAD_DIR');
    }
    return real;
  }

  async uploadVideo(input: UploadVideoInput): Promise<unknown> {
    if (!this.config.enableWriteTools)
      throw new Error('Write tools are disabled by DOUYIN_ENABLE_WRITE_TOOLS=false');
    const filePath = await this.resolveUploadPath(input.filePath);
    const info = await stat(filePath);
    if (!info.isFile())
      throw new Error('file_path must point to a regular file on the MCP server host');
    if (info.size > SINGLE_REQUEST_UPLOAD_LIMIT)
      throw new Error(
        'Douyin requires chunked upload for videos above 300MB; this tool currently implements the single-request upload path',
      );
    const bytes = await readFile(filePath);
    const form = new FormData();
    form.append('video', new Blob([bytes]), basename(filePath));
    const url = new URL('/api/douyin/v1/video/upload_video/', API);
    url.searchParams.set('open_id', this.openId());
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'access-token': this.token() },
      body: form,
    });
    const body = parseJson(await res.text(), res.status);
    return this.check(body, res.status)?.data?.video ?? body;
  }

  async publishVideo(input: PublishVideoInput): Promise<unknown> {
    if (!this.config.enableWriteTools)
      throw new Error('Write tools are disabled by DOUYIN_ENABLE_WRITE_TOOLS=false');
    const payload: Json = { video_id: input.videoId };
    if (input.text !== undefined) payload.text = input.text;
    if (input.privateStatus !== undefined) payload.private_status = input.privateStatus;
    if (input.coverTsp !== undefined) payload.cover_tsp = input.coverTsp;
    if (input.microAppId !== undefined) payload.micro_app_id = input.microAppId;
    if (input.microAppUrl !== undefined) payload.micro_app_url = input.microAppUrl;
    if (input.microAppTitle !== undefined) payload.micro_app_title = input.microAppTitle;
    const body = await this.json('/api/douyin/v1/video/create_video/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return body?.data ?? body;
  }

  async getPublishStatus(input: PublishStatusInput): Promise<unknown> {
    if (input.itemId) {
      const video = await this.getVideo({ itemId: input.itemId });
      return { found: Boolean(video), itemId: input.itemId, video };
    }
    if (input.videoId) {
      let cursor = 0;
      for (let page = 0; page < 10; page++) {
        const result = await this.listVideos(cursor, 50);
        const match = (result.items as any[]).find(
          (v) => String(v.video_id) === String(input.videoId),
        );
        if (match) return { found: true, videoId: input.videoId, video: match };
        if (!result.hasMore || result.cursor === undefined) break;
        cursor = Number(result.cursor);
      }
      return {
        found: false,
        videoId: input.videoId,
        note: 'Upload video_id and published item_id are different identifiers; status is inferred from the authorized video list.',
      };
    }
    throw new Error('item_id or video_id is required');
  }

  async getVideoMetrics(input: VideoMetricsInput): Promise<unknown> {
    const endpoints = {
      base: '/data/external/item/base/',
      likes: '/data/external/item/like/',
      comments: '/data/external/item/comment/',
      plays: '/data/external/item/play/',
      shares: '/data/external/item/share/',
    } as const;
    const results = await Promise.all(
      Object.entries(endpoints).map(async ([key, path]) => {
        try {
          const body = await this.json(path, { method: 'GET' }, { item_id: input.itemId });
          return [key, body?.data?.result_list ?? body?.data ?? body] as const;
        } catch (error) {
          return [key, { error: error instanceof Error ? error.message : String(error) }] as const;
        }
      }),
    );
    return {
      itemId: input.itemId,
      provider: this.kind,
      scope: 'data.external.item',
      metrics: Object.fromEntries(results),
    };
  }

  async getAccountMetrics(input: AccountMetricsInput = {}): Promise<unknown> {
    const endpoints = {
      videos: '/data/external/user/item/',
      likes: '/data/external/user/like/',
      comments: '/data/external/user/comment/',
      shares: '/data/external/user/share/',
      fans: '/data/external/user/fans/',
      profile: '/data/external/user/profile/',
    } as const;
    const results = await Promise.all(
      Object.entries(endpoints).map(async ([key, path]) => {
        try {
          const body = await this.json(path, { method: 'GET' });
          const list = body?.data?.result_list ?? [];
          return [
            key,
            input.days ? list.slice(-Math.max(1, Math.min(input.days, 30))) : list,
          ] as const;
        } catch (error) {
          return [key, { error: error instanceof Error ? error.message : String(error) }] as const;
        }
      }),
    );
    return {
      provider: this.kind,
      scope: 'data.external.user',
      note: 'Douyin account analytics are delayed/offline metrics and usually become available after authorization on the following day.',
      metrics: Object.fromEntries(results),
    };
  }
}
