import type { Config } from "../config.js";
import type {
  CommentInput,
  CommentReplyInput,
  DouyinProvider,
  ListPage,
  MessageInput,
  ProviderCapability,
  ReplyCommentInput,
  SendMessageInput
} from "../types.js";

const API = "https://open.douyin.com";
type Json = Record<string, any>;

export class OfficialDouyinProvider implements DouyinProvider {
  readonly kind = "official" as const;
  constructor(private readonly config: Config) {}

  capabilities(): ProviderCapability[] {
    const commentsReady = Boolean(this.config.accessToken && this.config.openId);
    return [
      { capability: "account", available: commentsReady, official: true, provider: this.kind },
      { capability: "videos", available: commentsReady, official: true, provider: this.kind },
      { capability: "comments.read", available: commentsReady, official: true, provider: this.kind },
      { capability: "comments.reply", available: commentsReady, official: true, provider: this.kind },
      { capability: "messages", available: false, official: true, provider: this.kind, notes: "Official DMs require an approved Mini Program IM integration; implement via webhook-backed provider when approved." }
    ];
  }

  private token(): string {
    if (!this.config.accessToken) throw new Error("DOUYIN_ACCESS_TOKEN is required");
    return this.config.accessToken;
  }
  private openId(): string {
    if (!this.config.openId) throw new Error("DOUYIN_OPEN_ID is required");
    return this.config.openId;
  }

  private async request(path: string, init: RequestInit = {}, query: Record<string, string | number | undefined> = {}): Promise<Json> {
    const url = new URL(path, API);
    for (const [key, value] of Object.entries(query)) if (value !== undefined) url.searchParams.set(key, String(value));
    const res = await fetch(url, { ...init, headers: { "content-type": "application/json", "access-token": this.token(), ...(init.headers ?? {}) } });
    const body = (await res.json()) as Json;
    if (!res.ok) throw new Error(`Douyin HTTP ${res.status}: ${JSON.stringify(body)}`);
    const code = body?.data?.error_code ?? body?.extra?.error_code ?? 0;
    if (code !== 0) throw new Error(`Douyin API error ${code}: ${body?.data?.description ?? body?.extra?.description ?? "unknown error"}`);
    return body;
  }

  private commentPrefix(): "/video/comment" | "/item/comment" {
    return this.config.commentMode === "enterprise" ? "/video/comment" : "/item/comment";
  }

  async accountStatus(): Promise<unknown> {
    return { provider: this.kind, configured: Boolean(this.config.accessToken && this.config.openId), commentMode: this.config.commentMode, openId: this.config.openId ? `${this.config.openId.slice(0, 6)}…` : null, capabilities: this.capabilities() };
  }

  async listVideos(cursor = 0, count = 20): Promise<ListPage> {
    const body = await this.request("/video/list/", { method: "GET" }, { open_id: this.openId(), cursor, count });
    return { items: body?.data?.list ?? [], cursor: body?.data?.cursor, hasMore: body?.data?.has_more, raw: body };
  }

  async listComments(input: CommentInput): Promise<ListPage> {
    const body = await this.request(`${this.commentPrefix()}/list/`, { method: "GET" }, { open_id: this.openId(), item_id: input.itemId, cursor: input.cursor ?? 0, count: input.count ?? 20 });
    return { items: body?.data?.list ?? [], cursor: body?.data?.cursor, hasMore: body?.data?.has_more, raw: body };
  }

  async listCommentReplies(input: CommentReplyInput): Promise<ListPage> {
    const body = await this.request(`${this.commentPrefix()}/reply/list/`, { method: "GET" }, { open_id: this.openId(), item_id: input.itemId, comment_id: input.commentId, cursor: input.cursor ?? 0, count: input.count ?? 20 });
    return { items: body?.data?.list ?? [], cursor: body?.data?.cursor, hasMore: body?.data?.has_more, raw: body };
  }

  async replyComment(input: ReplyCommentInput): Promise<unknown> {
    return this.request(`${this.commentPrefix()}/reply/`, { method: "POST", body: JSON.stringify({ open_id: this.openId(), item_id: input.itemId, comment_id: input.commentId, content: input.content }) });
  }

  async listConversations(): Promise<ListPage> { throw new Error("Official DM provider is not configured. Douyin Mini Program IM approval is required."); }
  async listMessages(_input: MessageInput): Promise<ListPage> { throw new Error("Official DM provider is not configured. Use webhook-backed Mini Program IM after approval."); }
  async sendMessage(_input: SendMessageInput): Promise<unknown> { throw new Error("Official DM provider is not configured. Use im.direct_message after Douyin approval."); }
}
