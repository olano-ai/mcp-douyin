export type DouyinProviderKind = 'official' | 'browser' | 'hybrid';
export type ConcreteProviderKind = 'official' | 'browser';
export type CommentMode = 'enterprise' | 'creator';
export type TransportKind = 'stdio' | 'http';

export interface ProviderCapability {
  capability: string;
  available: boolean;
  official: boolean;
  provider: ConcreteProviderKind;
  scope?: string;
  notes?: string;
}

export interface ListPage<T = unknown> {
  items: T[];
  cursor?: number | string;
  hasMore?: boolean;
  raw?: unknown;
}

export interface GetVideoInput {
  itemId: string;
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
export interface PinCommentInput {
  itemId: string;
  commentId: string;
  pin?: boolean;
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
export interface ReplyMessageInput {
  conversationId: string;
  text: string;
}
export interface EventInput {
  since?: string;
  type?: string;
  limit?: number;
}
export interface UploadVideoInput {
  filePath: string;
}
export interface PublishVideoInput {
  videoId: string;
  text?: string;
  privateStatus?: 0 | 1 | 2;
  coverTsp?: number;
  microAppId?: string;
  microAppUrl?: string;
  microAppTitle?: string;
}
export interface PublishStatusInput {
  itemId?: string;
  videoId?: string;
}
export interface VideoMetricsInput {
  itemId: string;
}
export interface AccountMetricsInput {
  days?: number;
}

export interface DouyinProvider {
  readonly kind: ConcreteProviderKind;
  capabilities(): ProviderCapability[];
  getAccount(): Promise<unknown>;
  getAuthorizationStatus(): Promise<unknown>;
  listVideos(cursor?: number, count?: number): Promise<ListPage>;
  getVideo(input: GetVideoInput): Promise<unknown>;
  listComments(input: CommentInput): Promise<ListPage>;
  listCommentReplies(input: CommentReplyInput): Promise<ListPage>;
  replyComment(input: ReplyCommentInput): Promise<unknown>;
  listConversations(input?: ConversationInput): Promise<ListPage>;
  getMessages(input: MessageInput): Promise<ListPage>;
  replyMessage(input: ReplyMessageInput): Promise<unknown>;
  getEvents(input?: EventInput): Promise<ListPage>;
  uploadVideo(input: UploadVideoInput): Promise<unknown>;
  publishVideo(input: PublishVideoInput): Promise<unknown>;
  getPublishStatus(input: PublishStatusInput): Promise<unknown>;
  getVideoMetrics(input: VideoMetricsInput): Promise<unknown>;
  getAccountMetrics(input?: AccountMetricsInput): Promise<unknown>;
  pinComment(input: PinCommentInput): Promise<unknown>;
}
