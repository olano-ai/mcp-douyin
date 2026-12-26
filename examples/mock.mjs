import process from 'node:process';

/**
 * Answers as https://open.douyin.com with made-up data, so the demo needs no Douyin account and
 * makes no network request. `examples/demo.mjs` preloads it into the server it starts. Never
 * preload it into a server that a real client uses.
 */

const VIDEO = 'demo-video';
const comments = [
  { comment_id: 'demo-1', content: 'What time do you open on Sunday?', digg_count: 12 },
  { comment_id: 'demo-2', content: 'The lemon tart looks great!', digg_count: 8 },
];

const routes = {
  'POST /oauth/userinfo/': () => ({ nickname: 'Demo Bakery', open_id: 'demo-open-id' }),
  'GET /video/comment/list/': (url) => ({
    list: url.searchParams.get('item_id') === VIDEO ? comments : [],
    cursor: comments.length,
    has_more: false,
  }),
  'POST /video/comment/reply/': () => ({ comment_id: 'demo-reply' }),
};

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const key = `${init.method ?? 'GET'} ${url.pathname}`;
  const answer = url.origin === 'https://open.douyin.com' ? routes[key] : undefined;
  if (!answer) throw new Error(`The demo has no answer for ${key} on ${url.origin}`);
  // stdout carries MCP messages, so the request log goes to stderr.
  process.stderr.write(`  mock Douyin received ${key}\n`);
  return new Response(JSON.stringify({ data: { error_code: 0, ...answer(url) } }));
};
