const API = 'https://open.douyin.com';

type Json = Record<string, any>;

export interface DouyinCredentials {
  accessToken: string;
  refreshToken: string;
  openId: string;
  scopes: string[];
  accessTokenExpiresAt: string;
  refreshTokenExpiresAt: string;
}

export interface DouyinOAuthOptions {
  clientKey: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
}

function seconds(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function expiryFromNow(value: unknown, fallback: number): string {
  return new Date(Date.now() + seconds(value, fallback) * 1000).toISOString();
}

function scopes(value: unknown, fallback: string[]): string[] {
  if (typeof value !== 'string') return fallback;
  return value
    .split(',')
    .map((scope) => scope.trim())
    .filter(Boolean);
}

function check(body: Json, status: number): Json {
  const data = body?.data ?? body;
  const code = Number(data?.error_code ?? body?.err_no ?? 0);
  if (status >= 400 || code !== 0 || body?.message === 'error') {
    const description = data?.description ?? body?.err_msg ?? body?.message ?? 'unknown error';
    throw new Error(`Douyin OAuth error HTTP ${status} ${code}: ${description}`);
  }
  return data;
}

async function formRequest(
  fetchImpl: typeof fetch,
  path: string,
  fields: Record<string, string>,
): Promise<Json> {
  const response = await fetchImpl(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields),
  });
  let body: Json;
  try {
    body = JSON.parse(await response.text()) as Json;
  } catch {
    throw new Error(`Douyin OAuth returned a non-JSON response (HTTP ${response.status})`);
  }
  return check(body, response.status);
}

export class DouyinOAuthClient {
  constructor(
    private readonly options: DouyinOAuthOptions,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  authorizationUrl(state: string, requestedScopes = this.options.scopes): string {
    const url = new URL('/platform/oauth/connect/', API);
    url.searchParams.set('client_key', this.options.clientKey);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', requestedScopes.join(','));
    url.searchParams.set('redirect_uri', this.options.redirectUri);
    url.searchParams.set('state', state);
    return url.toString();
  }

  async exchangeCode(code: string): Promise<DouyinCredentials> {
    const data = await formRequest(this.fetchImpl, '/oauth/access_token/', {
      client_key: this.options.clientKey,
      client_secret: this.options.clientSecret,
      code,
      grant_type: 'authorization_code',
    });
    if (!data.access_token || !data.open_id || !data.refresh_token) {
      throw new Error(
        'Douyin OAuth response did not include access_token, open_id and refresh_token',
      );
    }
    return {
      accessToken: String(data.access_token),
      refreshToken: String(data.refresh_token),
      openId: String(data.open_id),
      scopes: scopes(data.scope, this.options.scopes),
      accessTokenExpiresAt: expiryFromNow(data.expires_in, 15 * 24 * 60 * 60),
      refreshTokenExpiresAt: expiryFromNow(data.refresh_expires_in, 30 * 24 * 60 * 60),
    };
  }

  async refreshAccessToken(current: DouyinCredentials): Promise<DouyinCredentials> {
    const data = await formRequest(this.fetchImpl, '/oauth/refresh_token/', {
      client_key: this.options.clientKey,
      grant_type: 'refresh_token',
      refresh_token: current.refreshToken,
    });
    if (!data.access_token) throw new Error('Douyin refresh response did not include access_token');
    return {
      accessToken: String(data.access_token),
      refreshToken: String(data.refresh_token ?? current.refreshToken),
      openId: String(data.open_id ?? current.openId),
      scopes: scopes(data.scope, current.scopes),
      accessTokenExpiresAt: expiryFromNow(data.expires_in, 15 * 24 * 60 * 60),
      refreshTokenExpiresAt: data.refresh_expires_in
        ? expiryFromNow(data.refresh_expires_in, 30 * 24 * 60 * 60)
        : current.refreshTokenExpiresAt,
    };
  }

  async renewRefreshToken(current: DouyinCredentials): Promise<DouyinCredentials> {
    const data = await formRequest(this.fetchImpl, '/oauth/renew_refresh_token/', {
      client_key: this.options.clientKey,
      refresh_token: current.refreshToken,
    });
    if (!data.refresh_token) throw new Error('Douyin renew response did not include refresh_token');
    return {
      ...current,
      refreshToken: String(data.refresh_token),
      refreshTokenExpiresAt: expiryFromNow(data.expires_in, 30 * 24 * 60 * 60),
    };
  }
}
