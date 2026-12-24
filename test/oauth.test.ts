import assert from 'node:assert/strict';
import test from 'node:test';
import { DouyinOAuthClient } from '../src/oauth/douyin.js';

test('Douyin OAuth builds the documented authorization request and exchanges form data', async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    requests.push({ url: String(input), init });
    return new Response(
      JSON.stringify({
        message: 'success',
        data: {
          error_code: 0,
          access_token: 'act.test',
          refresh_token: 'rft.test',
          open_id: 'open.test',
          scope: 'user_info,video.list',
          expires_in: 120,
          refresh_expires_in: 240,
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;
  const client = new DouyinOAuthClient(
    {
      clientKey: 'client-key',
      clientSecret: 'client-secret',
      redirectUri: 'https://example.com/oauth/douyin/callback',
      scopes: ['user_info', 'video.list'],
    },
    fakeFetch,
  );

  const authorization = new URL(client.authorizationUrl('state-value'));
  assert.equal(authorization.origin, 'https://open.douyin.com');
  assert.equal(authorization.pathname, '/platform/oauth/connect/');
  assert.equal(authorization.searchParams.get('client_key'), 'client-key');
  assert.equal(authorization.searchParams.get('scope'), 'user_info,video.list');
  assert.equal(authorization.searchParams.get('state'), 'state-value');

  const leastPrivilege = new URL(client.authorizationUrl('state-value-2', ['user_info']));
  assert.equal(leastPrivilege.searchParams.get('scope'), 'user_info');

  const token = await client.exchangeCode('one-time-code');
  assert.equal(token.openId, 'open.test');
  assert.deepEqual(token.scopes, ['user_info', 'video.list']);
  assert.equal(requests[0].url, 'https://open.douyin.com/oauth/access_token/');
  assert.equal((requests[0].init?.body as URLSearchParams).get('grant_type'), 'authorization_code');
  assert.equal((requests[0].init?.body as URLSearchParams).get('client_secret'), 'client-secret');
});
