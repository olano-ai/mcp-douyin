import type { CommentMode, DouyinProviderKind, TransportKind } from './types.js';

function optional(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value || undefined;
}
function bool(name: string, fallback = false): boolean {
  const v = optional(name);
  if (v === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

export interface Config {
  provider: DouyinProviderKind;
  transport: TransportKind;
  commentMode: CommentMode;
  clientKey?: string;
  clientSecret?: string;
  accessToken?: string;
  refreshToken?: string;
  openId?: string;
  scopes: string[];
  browserCliPath?: string;
  browserNode: string;
  browserTimeoutMs: number;
  eventStorePath: string;
  webhookSecret?: string;
  mcpBearerToken?: string;
  host: string;
  port: number;
  enableWriteTools: boolean;
  multiUser: boolean;
  publicBaseUrl?: string;
  oauthRedirectUri?: string;
  oauthScopes: string[];
  connectionAdminToken?: string;
  credentialEncryptionKey?: string;
  connectionStorePath: string;
  renewRefreshToken: boolean;
}

export function loadConfig(): Config {
  // Defaults to the sanctioned Open Platform path. The browser adapter drives an
  // authenticated web session, which is very likely a breach of Douyin's terms,
  // so it must be turned on deliberately. See docs/legal-and-compliance.md.
  const provider = (optional('DOUYIN_PROVIDER') ?? 'official') as DouyinProviderKind;
  const transport = (optional('DOUYIN_TRANSPORT') ?? 'stdio') as TransportKind;
  const commentMode = (optional('DOUYIN_COMMENT_MODE') ?? 'enterprise') as CommentMode;
  if (!['official', 'browser', 'hybrid'].includes(provider))
    throw new Error('DOUYIN_PROVIDER must be official, browser or hybrid');
  if (!['stdio', 'http'].includes(transport))
    throw new Error('DOUYIN_TRANSPORT must be stdio or http');
  if (!['enterprise', 'creator'].includes(commentMode))
    throw new Error('DOUYIN_COMMENT_MODE must be enterprise or creator');
  const multiUser = bool('DOUYIN_MULTI_USER');
  const config: Config = {
    provider,
    transport,
    commentMode,
    clientKey: optional('DOUYIN_CLIENT_KEY'),
    clientSecret: optional('DOUYIN_CLIENT_SECRET'),
    accessToken: optional('DOUYIN_ACCESS_TOKEN'),
    refreshToken: optional('DOUYIN_REFRESH_TOKEN'),
    openId: optional('DOUYIN_OPEN_ID'),
    scopes: (optional('DOUYIN_SCOPES') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    browserCliPath: optional('DOUYIN_BROWSER_CLI_PATH'),
    browserNode: optional('DOUYIN_BROWSER_NODE') ?? process.execPath,
    browserTimeoutMs: Number(optional('DOUYIN_BROWSER_TIMEOUT_MS') ?? 120000),
    eventStorePath: optional('DOUYIN_EVENT_STORE_PATH') ?? '.douyin-events.jsonl',
    webhookSecret: optional('DOUYIN_WEBHOOK_SECRET'),
    mcpBearerToken: optional('DOUYIN_MCP_BEARER_TOKEN'),
    host: optional('DOUYIN_HTTP_HOST') ?? '127.0.0.1',
    port: Number(optional('PORT') ?? optional('DOUYIN_HTTP_PORT') ?? 8787),
    enableWriteTools: bool('DOUYIN_ENABLE_WRITE_TOOLS', true),
    multiUser,
    publicBaseUrl: optional('DOUYIN_PUBLIC_BASE_URL')?.replace(/\/$/, ''),
    oauthRedirectUri: optional('DOUYIN_OAUTH_REDIRECT_URI'),
    oauthScopes: (optional('DOUYIN_OAUTH_SCOPES') ?? optional('DOUYIN_SCOPES') ?? 'user_info')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    connectionAdminToken: optional('DOUYIN_CONNECTION_ADMIN_TOKEN'),
    credentialEncryptionKey: optional('DOUYIN_CREDENTIAL_ENCRYPTION_KEY'),
    connectionStorePath: optional('DOUYIN_CONNECTION_STORE_PATH') ?? '.douyin-connections.json',
    renewRefreshToken: bool('DOUYIN_RENEW_REFRESH_TOKEN'),
  };
  validateConfig(config);
  return config;
}

function validateConfig(config: Config): void {
  if (!config.multiUser) return;
  if (config.transport !== 'http')
    throw new Error('DOUYIN_MULTI_USER=true requires DOUYIN_TRANSPORT=http');
  if (config.provider !== 'official')
    throw new Error('DOUYIN_MULTI_USER=true only supports DOUYIN_PROVIDER=official');
  if (!config.clientKey || !config.clientSecret)
    throw new Error('DOUYIN_MULTI_USER=true requires DOUYIN_CLIENT_KEY and DOUYIN_CLIENT_SECRET');
  if (!config.publicBaseUrl?.startsWith('https://'))
    throw new Error('DOUYIN_MULTI_USER=true requires an HTTPS DOUYIN_PUBLIC_BASE_URL');
  if (!config.oauthRedirectUri?.startsWith('https://'))
    throw new Error('DOUYIN_MULTI_USER=true requires an HTTPS DOUYIN_OAUTH_REDIRECT_URI');
  const expectedRedirect = `${config.publicBaseUrl}/oauth/douyin/callback`;
  if (config.oauthRedirectUri !== expectedRedirect)
    throw new Error(`DOUYIN_OAUTH_REDIRECT_URI must equal ${expectedRedirect}`);
  if (!config.connectionAdminToken || config.connectionAdminToken.length < 32)
    throw new Error('DOUYIN_CONNECTION_ADMIN_TOKEN must contain at least 32 characters');
  if (!config.credentialEncryptionKey)
    throw new Error('DOUYIN_CREDENTIAL_ENCRYPTION_KEY is required in multi-user mode');
  const key = decodeEncryptionKey(config.credentialEncryptionKey);
  if (key.length !== 32)
    throw new Error('DOUYIN_CREDENTIAL_ENCRYPTION_KEY must decode to exactly 32 bytes');
  if (!config.oauthScopes.includes('user_info'))
    throw new Error('DOUYIN_OAUTH_SCOPES must include user_info');
}

export function decodeEncryptionKey(value: string): Buffer {
  if (/^[0-9a-f]{64}$/i.test(value)) return Buffer.from(value, 'hex');
  return Buffer.from(value, 'base64');
}
