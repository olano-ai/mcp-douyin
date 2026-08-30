export type DouyinProviderKind = "official" | "browser";
export type CommentMode = "enterprise" | "creator";

export interface ProviderCapability {
  capability: string;
  available: boolean;
  official: boolean;
  provider: DouyinProviderKind;
  notes?: string;
}

export interface ListPage<T = unknown> {
  items: T[];
  cursor?: number | string;
  hasMore?: boolean;
  raw?: unknown;
}

export interface CommentInput {
  itemId: string;
  cursor?: number;
  count?: number;
}

export interface CommentReplyInput extends CommentInput {
  commentId: string;
}

export interface ReplyCommentInput {
  itemId: string;
  commentId: string;
  content: string;
}

export interface ConversationInput {
  cursor?: string;
  count?: number;
}

export interface MessageInput {
  conversationId: string;
  cursor?: string;
  count?: number;
}

export interface SendMessageInput {
  conversationId: string;
  text: string;
}

export interface DouyinProvider {
  readonly kind: DouyinProviderKind;
  capabilities(): ProviderCapability[];
  accountStatus(): Promise<unknown>;
  listVideos(cursor?: number, count?: number): Promise<ListPage>;
  listComments(input: CommentInput): Promise<ListPage>;
  listCommentReplies(input: CommentReplyInput): Promise<ListPage>;
  replyComment(input: ReplyCommentInput): Promise<unknown>;
  listConversations(input?: ConversationInput): Promise<ListPage>;
  listMessages(input: MessageInput): Promise<ListPage>;
  sendMessage(input: SendMessageInput): Promise<unknown>;
}
