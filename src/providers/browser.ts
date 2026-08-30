import type {
  CommentInput,
  CommentReplyInput,
  ConversationInput,
  DouyinProvider,
  ListPage,
  MessageInput,
  ProviderCapability,
  ReplyCommentInput,
  SendMessageInput
} from "../types.js";

/**
 * Intentionally a stub. Browser automation is an optional fallback and should
 * live behind this boundary so MCP tools never depend directly on cookies,
 * selectors or a specific automation library.
 */
export class BrowserDouyinProvider implements DouyinProvider {
  readonly kind = "browser" as const;

  capabilities(): ProviderCapability[] {
    return [
      { capability: "account", available: false, official: false, provider: this.kind, notes: "Adapter not installed" },
      { capability: "videos", available: false, official: false, provider: this.kind, notes: "Adapter not installed" },
      { capability: "comments.read", available: false, official: false, provider: this.kind, notes: "Adapter not installed" },
      { capability: "comments.reply", available: false, official: false, provider: this.kind, notes: "Adapter not installed" },
      { capability: "messages", available: false, official: false, provider: this.kind, notes: "Adapter not installed" }
    ];
  }

  private unsupported(): never {
    throw new Error("Browser provider adapter is not installed. Implement an isolated authenticated-session adapter before enabling it.");
  }

  async accountStatus(): Promise<unknown> { return { provider: this.kind, capabilities: this.capabilities() }; }
  async listVideos(): Promise<ListPage> { return this.unsupported(); }
  async listComments(_input: CommentInput): Promise<ListPage> { return this.unsupported(); }
  async listCommentReplies(_input: CommentReplyInput): Promise<ListPage> { return this.unsupported(); }
  async replyComment(_input: ReplyCommentInput): Promise<unknown> { return this.unsupported(); }
  async listConversations(_input?: ConversationInput): Promise<ListPage> { return this.unsupported(); }
  async listMessages(_input: MessageInput): Promise<ListPage> { return this.unsupported(); }
  async sendMessage(_input: SendMessageInput): Promise<unknown> { return this.unsupported(); }
}
