import type { Config } from '../config.js';
import { EventStore } from '../events/store.js';
import { DouyinOAuthClient, type DouyinCredentials } from '../oauth/douyin.js';
import { createProvider } from '../providers/index.js';
import type { DouyinProvider } from '../types.js';
import { ConnectionStore, type ConnectionStatus } from './store.js';

export interface ProvisionedConnection {
  connectionId: string;
  authorizationUrl: string;
  mcpUrl: string;
  mcpBearerToken: string;
}

export interface ConnectionContext {
  connectionId: string;
  provider: DouyinProvider;
  events: EventStore;
}

export class ConnectionManager {
  readonly store: ConnectionStore;
  private readonly oauth: DouyinOAuthClient;
  private readonly refreshes = new Map<string, Promise<DouyinCredentials>>();

  constructor(private readonly config: Config) {
    if (
      !config.clientKey ||
      !config.clientSecret ||
      !config.oauthRedirectUri ||
      !config.publicBaseUrl ||
      !config.credentialEncryptionKey
    ) {
      throw new Error('Multi-user OAuth configuration is incomplete');
    }
    this.store = new ConnectionStore(config.connectionStorePath, config.credentialEncryptionKey);
    this.oauth = new DouyinOAuthClient({
      clientKey: config.clientKey,
      clientSecret: config.clientSecret,
      redirectUri: config.oauthRedirectUri,
      scopes: config.oauthScopes,
    });
  }

  private setupUrl(setupToken: string): string {
    const url = new URL('/oauth/douyin/start', this.config.publicBaseUrl);
    url.searchParams.set('setup_token', setupToken);
    return url.toString();
  }

  private requestedScopes(scopes?: string[]): string[] {
    const selected = scopes ?? this.config.oauthScopes;
    if (selected.length < 1 || selected.length > 3)
      throw new Error('Request between 1 and 3 Douyin OAuth scopes');
    if (!selected.includes('user_info'))
      throw new Error('Requested Douyin scopes must include user_info');
    const unique = [...new Set(selected)];
    if (unique.length !== selected.length)
      throw new Error('Requested Douyin scopes must be unique');
    const denied = selected.filter((scope) => !this.config.oauthScopes.includes(scope));
    if (denied.length)
      throw new Error(`Requested Douyin scope is not allowed: ${denied.join(', ')}`);
    return selected;
  }

  async provision(connectionId?: string, scopes?: string[]): Promise<ProvisionedConnection> {
    const created = await this.store.create(connectionId, this.requestedScopes(scopes));
    return {
      connectionId: created.connectionId,
      authorizationUrl: this.setupUrl(created.setupToken),
      mcpUrl: `${this.config.publicBaseUrl}/mcp`,
      mcpBearerToken: created.mcpBearerToken,
    };
  }

  async reconnect(connectionId: string, scopes?: string[]): Promise<string> {
    return this.setupUrl(
      await this.store.prepareReconnect(connectionId, this.requestedScopes(scopes)),
    );
  }

  async beginAuthorization(setupToken: string): Promise<string> {
    const { state, requestedScopes } = await this.store.beginAuthorization(setupToken);
    return this.oauth.authorizationUrl(state, requestedScopes);
  }

  async completeAuthorization(code: string, state: string): Promise<string> {
    const connectionId = await this.store.consumeAuthorizationState(state);
    const credentials = await this.oauth.exchangeCode(code);
    return this.store.completeAuthorization(connectionId, credentials);
  }

  status(connectionId: string): Promise<ConnectionStatus | undefined> {
    return this.store.status(connectionId);
  }

  delete(connectionId: string): Promise<boolean> {
    return this.store.delete(connectionId);
  }

  private async refresh(
    connectionId: string,
    current: DouyinCredentials,
  ): Promise<DouyinCredentials> {
    const existing = this.refreshes.get(connectionId);
    if (existing) return existing;
    const pending = (async () => {
      let next = current;
      const refreshRemaining = Date.parse(next.refreshTokenExpiresAt) - Date.now();
      if (refreshRemaining <= 0)
        throw new Error('Douyin refresh token expired; reconnect this account');
      if (this.config.renewRefreshToken && refreshRemaining < 24 * 60 * 60 * 1000) {
        next = await this.oauth.renewRefreshToken(next);
      }
      if (Date.parse(next.accessTokenExpiresAt) - Date.now() < 5 * 60 * 1000) {
        next = await this.oauth.refreshAccessToken(next);
      }
      if (next !== current) await this.store.updateCredentials(connectionId, next);
      return next;
    })();
    this.refreshes.set(connectionId, pending);
    try {
      return await pending;
    } finally {
      this.refreshes.delete(connectionId);
    }
  }

  async resolveMcpBearerToken(token: string): Promise<ConnectionContext | undefined> {
    const resolved = await this.store.resolveMcpBearerToken(token);
    if (!resolved) return undefined;
    const credentials = await this.refresh(resolved.connectionId, resolved.credentials);
    const events = new EventStore(this.store.eventStorePath(resolved.connectionId));
    const connectionConfig: Config = {
      ...this.config,
      accessToken: credentials.accessToken,
      refreshToken: credentials.refreshToken,
      openId: credentials.openId,
      scopes: credentials.scopes,
      eventStorePath: events.path,
      mcpBearerToken: undefined,
    };
    return {
      connectionId: resolved.connectionId,
      provider: createProvider(connectionConfig, events),
      events,
    };
  }

  async appendEvent(
    type: string,
    payload: Record<string, any>,
  ): Promise<{ id: string; connectionId: string; disconnected: boolean } | undefined> {
    const incoming = type === 'im_receive_msg' || type === 'im_enter_direct_msg';
    const outgoing = type === 'im_send_msg';
    const ordered = incoming
      ? [payload.to_user_id, payload.content?.to_user_id, payload.from_user_id]
      : outgoing
        ? [payload.from_user_id, payload.content?.from_user_id, payload.to_user_id]
        : [payload.open_id, payload.content?.open_id, payload.from_user_id, payload.to_user_id];
    let resolved;
    for (const candidate of ordered) {
      if (typeof candidate !== 'string' || candidate.length === 0) continue;
      resolved = await this.store.findByOpenIds([candidate]);
      if (resolved) break;
    }
    if (!resolved) return undefined;
    const event = await new EventStore(this.store.eventStorePath(resolved.connectionId)).append(
      type,
      payload,
    );
    const disconnected = type === 'unauthorize' || type === 'contract_unauthorize';
    if (disconnected) {
      await this.store.clearCredentials(resolved.connectionId);
    }
    return { id: event.id, connectionId: resolved.connectionId, disconnected };
  }
}
