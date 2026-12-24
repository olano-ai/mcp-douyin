import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import type { Config } from '../config.js';
import type { EventStore } from '../events/store.js';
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

const execFileAsync = promisify(execFile);

/**
 * This server's own secrets. The browser CLI is a separate, third-party program, so it is started
 * without them: it needs none of them, and a credential it never receives cannot leak through it.
 * Everything else is passed on, because the CLI reads its own settings from the environment.
 */
const SERVER_SECRETS = [
  'DOUYIN_CLIENT_KEY',
  'DOUYIN_CLIENT_SECRET',
  'DOUYIN_ACCESS_TOKEN',
  'DOUYIN_REFRESH_TOKEN',
  'DOUYIN_OPEN_ID',
  'DOUYIN_MCP_BEARER_TOKEN',
  'DOUYIN_WEBHOOK_SECRET',
  'DOUYIN_CONNECTION_ADMIN_TOKEN',
  'DOUYIN_CREDENTIAL_ENCRYPTION_KEY',
];

export function browserCliEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const child = { ...env };
  for (const name of SERVER_SECRETS) delete child[name];
  return child;
}

/**
 * Arguments reach the CLI as separate argv entries, so there is no shell to inject into. The CLI
 * does read any entry that looks like an option as one, though, so identifiers and free text may
 * not begin like an option.
 */
function identifier(name: string, value: string): string {
  if (!/^[^\s-]\S{0,255}$/.test(value)) {
    throw new Error(`${name} is not a valid Douyin identifier`);
  }
  return value;
}

function freeText(name: string, value: string): string {
  if (value.trimStart().startsWith('-')) {
    throw new Error(
      `${name} cannot start with "-" in browser mode: the browser CLI would read it as an option`,
    );
  }
  return value;
}

export class BrowserDouyinProvider implements DouyinProvider {
  readonly kind = 'browser' as const;
  constructor(
    private readonly config: Config,
    private readonly events: EventStore,
  ) {}

  private configured(): boolean {
    return Boolean(this.config.browserCliPath);
  }
  capabilities(): ProviderCapability[] {
    const ok = this.configured();
    const n =
      'Requires the douyin-cli (MIT) Bridge Server + Tampermonkey session; set DOUYIN_BROWSER_CLI_PATH';
    return [
      { capability: 'account', available: ok, official: false, provider: this.kind, notes: n },
      {
        capability: 'authorization',
        available: ok,
        official: false,
        provider: this.kind,
        notes: n,
      },
      { capability: 'videos.read', available: ok, official: false, provider: this.kind, notes: n },
      {
        capability: 'comments.read',
        available: ok,
        official: false,
        provider: this.kind,
        notes: n,
      },
      {
        capability: 'comments.reply',
        available: ok,
        official: false,
        provider: this.kind,
        notes: n,
      },
      {
        capability: 'comments.pin',
        available: false,
        official: false,
        provider: this.kind,
        notes: 'Not exposed by the supported browser CLI adapter',
      },
      { capability: 'messages', available: ok, official: false, provider: this.kind, notes: n },
      {
        capability: 'events',
        available: true,
        official: false,
        provider: this.kind,
        notes: 'Local normalized event store plus browser CLI events when requested',
      },
      {
        capability: 'content.upload',
        available: false,
        official: false,
        provider: this.kind,
        notes: 'Use official video.create.bind provider',
      },
      {
        capability: 'content.publish',
        available: false,
        official: false,
        provider: this.kind,
        notes: 'Use official video.create.bind provider',
      },
      {
        capability: 'analytics.video',
        available: false,
        official: false,
        provider: this.kind,
        notes: 'Use official video.data provider',
      },
      {
        capability: 'analytics.account',
        available: false,
        official: false,
        provider: this.kind,
        notes: 'Use official data.external.user provider',
      },
    ];
  }

  private async cli(args: string[]): Promise<any> {
    if (!this.config.browserCliPath)
      throw new Error('DOUYIN_BROWSER_CLI_PATH is required for browser mode');
    const file = join(this.config.browserCliPath, 'cli.js');
    const { stdout, stderr } = await execFileAsync(this.config.browserNode, [file, ...args], {
      cwd: this.config.browserCliPath,
      timeout: this.config.browserTimeoutMs,
      maxBuffer: 20 * 1024 * 1024,
      env: browserCliEnv(),
    });
    const text = stdout.trim();
    if (!text) return { ok: true, stderr: stderr.trim() || undefined };
    const lines = text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        return JSON.parse(lines[i]);
      } catch {
        // Not JSON: the CLI prints progress lines before its result, so keep looking.
      }
    }
    try {
      return JSON.parse(text);
    } catch {
      return { output: text, stderr: stderr.trim() || undefined };
    }
  }

  async getAccount(): Promise<unknown> {
    const videos = await this.cli(['my', '--count', '1']);
    return { provider: this.kind, connected: true, browserSession: true, sample: videos };
  }
  async getAuthorizationStatus(): Promise<unknown> {
    try {
      await this.cli(['my', '--count', '1']);
      return {
        authorized: true,
        provider: this.kind,
        official: false,
        capabilities: this.capabilities(),
      };
    } catch (error) {
      return {
        authorized: false,
        provider: this.kind,
        official: false,
        error: error instanceof Error ? error.message : String(error),
        capabilities: this.capabilities(),
      };
    }
  }
  async listVideos(_cursor = 0, count = 20): Promise<ListPage> {
    const raw = await this.cli(['my', '--count', String(count)]);
    const items = Array.isArray(raw) ? raw : (raw?.items ?? raw?.list ?? []);
    return { items, hasMore: false, raw };
  }
  async getVideo(input: GetVideoInput): Promise<unknown> {
    const page = await this.listVideos(0, 100);
    const found = (page.items as any[]).find(
      (v) => String(v.aweme_id ?? v.item_id ?? v.video_id ?? v.id) === String(input.itemId),
    );
    if (found) return found;
    return {
      itemId: input.itemId,
      provider: this.kind,
      note: 'The browser CLI does not expose a dedicated get-video command; only the account video list was searched.',
    };
  }
  async listComments(input: CommentInput): Promise<ListPage> {
    const args = [
      'get',
      identifier('item_id', input.itemId),
      '--pages',
      '1',
      '--count',
      String(input.count ?? 20),
    ];
    const raw = await this.cli(args);
    const items = Array.isArray(raw) ? raw : (raw?.comments ?? raw?.items ?? []);
    return { items, hasMore: false, raw };
  }
  async listCommentReplies(input: CommentReplyInput): Promise<ListPage> {
    const raw = await this.cli([
      'replies',
      identifier('comment_id', input.commentId),
      identifier('item_id', input.itemId),
    ]);
    const items = Array.isArray(raw) ? raw : (raw?.replies ?? raw?.items ?? []);
    return { items, hasMore: false, raw };
  }
  async replyComment(input: ReplyCommentInput): Promise<unknown> {
    if (!this.config.enableWriteTools)
      throw new Error('Write tools are disabled by DOUYIN_ENABLE_WRITE_TOOLS=false');
    return this.cli([
      'post',
      identifier('item_id', input.itemId),
      freeText('content', input.content),
      '--reply-to',
      identifier('comment_id', input.commentId),
    ]);
  }
  async pinComment(_input: PinCommentInput): Promise<unknown> {
    throw new Error(
      'Browser adapter does not expose comment pinning; use official enterprise video.comment provider',
    );
  }

  private async dmList(): Promise<any[]> {
    const raw = await this.cli(['dm', 'list']);
    return Array.isArray(raw) ? raw : (raw?.messages ?? raw?.items ?? []);
  }
  private conversationKey(m: any): string {
    return String(
      m.sec_user_id ??
        m.sec_uid ??
        m.user?.sec_user_id ??
        m.user_id ??
        m.uid ??
        m.conversation_id ??
        'unknown',
    );
  }
  async listConversations(): Promise<ListPage> {
    const messages = await this.dmList();
    const map = new Map<string, any>();
    for (const m of messages) {
      const id = this.conversationKey(m);
      if (!map.has(id))
        map.set(id, {
          conversation_id: id,
          participant: m.user ?? m.nickname ?? m.sender,
          latest_message: m,
        });
    }
    return { items: [...map.values()], hasMore: false, raw: messages };
  }
  async getMessages(input: MessageInput): Promise<ListPage> {
    const messages = await this.dmList();
    const filtered = messages
      .filter((m) => this.conversationKey(m) === input.conversationId)
      .slice(-(input.count ?? 50));
    return { items: filtered, hasMore: false, raw: messages };
  }
  async replyMessage(input: ReplyMessageInput): Promise<unknown> {
    if (!this.config.enableWriteTools)
      throw new Error('Write tools are disabled by DOUYIN_ENABLE_WRITE_TOOLS=false');
    return this.cli([
      'dm',
      'send',
      identifier('conversation_id', input.conversationId),
      freeText('text', input.text),
    ]);
  }
  async getEvents(input: EventInput = {}): Promise<ListPage> {
    const local = await this.events.list(input);
    if (!this.configured()) return local;
    try {
      const raw = await this.cli(['events']);
      const browserItems = Array.isArray(raw) ? raw : (raw?.events ?? raw?.items ?? []);
      return {
        items: [...browserItems, ...local.items].slice(0, input.limit ?? 100),
        hasMore: false,
      };
    } catch {
      return local;
    }
  }
  async uploadVideo(_input: UploadVideoInput): Promise<unknown> {
    throw new Error(
      'Browser adapter does not expose video upload; use official provider with video.create.bind',
    );
  }
  async publishVideo(_input: PublishVideoInput): Promise<unknown> {
    throw new Error(
      'Browser adapter does not expose publishing; use official provider with video.create.bind',
    );
  }
  async getPublishStatus(_input: PublishStatusInput): Promise<unknown> {
    throw new Error('Browser adapter does not expose publish status; use official provider');
  }
  async getVideoMetrics(_input: VideoMetricsInput): Promise<unknown> {
    throw new Error(
      'Browser adapter does not expose structured video metrics; use official provider',
    );
  }
  async getAccountMetrics(_input: AccountMetricsInput = {}): Promise<unknown> {
    throw new Error(
      'Browser adapter does not expose structured account metrics; use official provider',
    );
  }
}
