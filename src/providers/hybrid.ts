import type {
  AccountMetricsInput,
  CommentInput,
  CommentReplyInput,
  ConversationInput,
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

export class HybridDouyinProvider implements DouyinProvider {
  readonly kind = 'official' as const;
  constructor(
    private readonly official: DouyinProvider,
    private readonly browser: DouyinProvider,
  ) {}

  capabilities(): ProviderCapability[] {
    return [...this.official.capabilities(), ...this.browser.capabilities()];
  }
  private available(provider: DouyinProvider, capability: string): boolean {
    return provider.capabilities().some((c) => c.capability === capability && c.available);
  }
  private pick(capability: string, preferOfficial = true): DouyinProvider {
    const first = preferOfficial ? this.official : this.browser;
    const second = preferOfficial ? this.browser : this.official;
    if (this.available(first, capability)) return first;
    if (this.available(second, capability)) return second;
    return first;
  }
  getAccount(): Promise<unknown> {
    return this.pick('account').getAccount();
  }
  async getAuthorizationStatus(): Promise<unknown> {
    const [official, browser] = await Promise.all([
      this.official.getAuthorizationStatus(),
      this.browser.getAuthorizationStatus(),
    ]);
    return { mode: 'hybrid', official, browser, capabilities: this.capabilities() };
  }
  listVideos(cursor?: number, count?: number): Promise<ListPage> {
    return this.pick('videos.read').listVideos(cursor, count);
  }
  getVideo(input: GetVideoInput): Promise<unknown> {
    return this.pick('videos.read').getVideo(input);
  }
  listComments(input: CommentInput): Promise<ListPage> {
    return this.pick('comments.read').listComments(input);
  }
  listCommentReplies(input: CommentReplyInput): Promise<ListPage> {
    return this.pick('comments.read').listCommentReplies(input);
  }
  replyComment(input: ReplyCommentInput): Promise<unknown> {
    return this.pick('comments.reply').replyComment(input);
  }
  listConversations(input?: ConversationInput): Promise<ListPage> {
    return this.pick('messages', false).listConversations(input);
  }
  getMessages(input: MessageInput): Promise<ListPage> {
    return this.pick('messages', false).getMessages(input);
  }
  replyMessage(input: ReplyMessageInput): Promise<unknown> {
    return this.pick('messages', false).replyMessage(input);
  }
  getEvents(input?: EventInput): Promise<ListPage> {
    return this.official.getEvents(input);
  }
  uploadVideo(input: UploadVideoInput): Promise<unknown> {
    return this.pick('content.upload').uploadVideo(input);
  }
  publishVideo(input: PublishVideoInput): Promise<unknown> {
    return this.pick('content.publish').publishVideo(input);
  }
  getPublishStatus(input: PublishStatusInput): Promise<unknown> {
    return this.pick('videos.read').getPublishStatus(input);
  }
  getVideoMetrics(input: VideoMetricsInput): Promise<unknown> {
    return this.pick('analytics.video').getVideoMetrics(input);
  }
  getAccountMetrics(input?: AccountMetricsInput): Promise<unknown> {
    return this.pick('analytics.account').getAccountMetrics(input);
  }
  pinComment(input: PinCommentInput): Promise<unknown> {
    return this.pick('comments.pin').pinComment(input);
  }
}
