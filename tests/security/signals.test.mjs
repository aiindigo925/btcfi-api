/** Round 3 (Ai, 2026-12-24): no guessed market signals, no guessed profit, no "buy" and "sell" for a transaction. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { CRON, DIR, INTERNAL, startApp } from './app.mjs';

const ADDR = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', BAD = /\b(buys?|sells?|accumulation|distribution|bullish|bearish|sentiment)\b/i;
const cron = { headers: { authorization: `Bearer ${CRON}` } }, X = (k) => ({ headers: { 'x-api-key': k.key } });
let a, tg, bot, sent = [];
before(async () => {
  a = await startApp({ TEST_WHALES: '1' });
  // the bot of the Mac in this process, against the new website and a Telegram of the test
  tg = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; const m = req.url.split('/').pop(); sent.push({ m, ...JSON.parse(b || '{}') }); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ ok: true, result: m === 'getMe' ? { id: 1, is_bot: true, first_name: 'b', username: 'b' } : { message_id: 1, chat: { id: 5, type: 'private' }, date: 1 } })); });
  await new Promise((r) => tg.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { TEST_TELEGRAM: `http://127.0.0.1:${tg.address().port}`, TELEGRAM_BOT_TOKEN: '1:test', WHALE_CHANNEL_ID: '-100', BTCFI_API_URL: a.base, INTERNAL_API_KEY: INTERNAL, UPSTASH_REDIS_REST_URL: a.redis.url, UPSTASH_REDIS_REST_TOKEN: 'x', X_API_KEY: 'x', X_API_SECRET: 'x', X_ACCESS_TOKEN: 'x', X_ACCESS_SECRET: 'x' });
  await import('./ts-hook.mjs'); bot = await import('../../src/lib/telegram-bot.ts');
}, { timeout: 400_000 });
after(async () => { await a?.stop(); tg?.close(); tg?.closeAllConnections(); });
beforeEach(async () => { await a.redis.db.cmd('FLUSHALL'); a.out.calls.length = 0; sent = []; });
let n = 0;
const say = async (text) => { sent = []; await bot.bot.handleUpdate({ update_id: ++n, message: { message_id: n, date: 1, chat: { id: 5, type: 'private' }, from: { id: 5, is_bot: false, first_name: 'x' }, text, entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] } }); return sent.filter((s) => s.m === 'sendMessage').map((s) => s.text).join('\n'); };

test('a large transaction says only what is seen in it', async () => {
  const r = await a.call('/api/v1/intelligence/whales'); assert.equal(r.status, 200); assert.doesNotMatch(r.text, BAD); assert.doesNotMatch(r.text, /"signal/);
  const by = Object.fromEntries(r.body.data.transactions.map((t) => [t.txid[0], [t.pattern, t.patternText, t.inputs, t.outputs]]));
  assert.deepEqual(by, { 1: ['pending', 'Waiting for a block', null, null], 2: ['merged', '12 inputs merged into 1 output', 12, 1], 3: ['single', 'Moved to one output', 1, 1], 4: ['spread', 'Spread from 1 input over 9 outputs', 1, 9], 5: ['other', '1 input, 2 outputs', 1, 2] });
});
test('without a price no made-up one', { timeout: 60_000 }, async () => {
  const b = await startApp({ TEST_WHALES: 'noprice' }); try { const r = await b.call('/api/v1/intelligence/whales'); assert.equal(r.status, 500); } finally { await b.stop(); }
});
test('channel, X, daily and weekly posts: no buys, sells or sentiment, also with entries from before the change', { timeout: 60_000 }, async () => {
  const run = await a.call('/api/cron/whales', cron); assert.equal(run.status, 200, run.text);
  const today = new Date().toISOString().slice(0, 10), stored = JSON.parse(await a.redis.db.cmd('GET', `whale:day:${today}`)); assert.equal(stored.length, 5); assert.ok(stored.every((w) => w.pattern && !('signal' in w))); assert.ok(Number(await a.redis.db.cmd('TTL', `whale:day:${today}`)) > 8 * 86_400);
  const [whale] = (await a.call('/api/v1/intelligence/whales')).body.data.transactions;
  await bot.postWhaleToChannel(whale); const post = sent.find((s) => s.m === 'sendMessage'); assert.match(post.text, /LARGE TRANSACTION/); assert.match(post.text, /12 inputs merged into 1 output/); assert.doesNotMatch(post.text, BAD); assert.doesNotMatch(post.text, /\u{1F7E2}|\u{1F534}/u);
  const { postWhaleToX } = await import('../../src/lib/twitter.ts'); assert.equal(await postWhaleToX(whale), true); assert.match(globalThis.tweets[0], /Large transaction: 300/); assert.doesNotMatch(globalThis.tweets[0], BAD);
  const b = await startApp({ WHALE_CHANNEL_ID: '-100' }); try {
    const day = (i) => `whale:day:${new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10)}`, w = (btc, x) => ({ txid: 'a', btc, usd: btc * 1e5, ts: 1, ...x });
    await b.redis.db.cmd('SET', day(0), JSON.stringify([w(999, { pattern: 'merged' })])); await b.redis.db.cmd('SET', day(1), JSON.stringify([w(10, { signal: 'buy' }), w(20, { pattern: 'merged' }), w(30, { pattern: 'spread' })])); await b.redis.db.cmd('SET', day(3), JSON.stringify([w(40, { signal: 'sell' })]));
    for (const [p, count] of [['daily', 2], ['weekly', 2]]) {
      b.out.calls.length = 0; const r = await b.call(`/api/cron/whales/${p}`, cron); assert.equal(r.status, 200, r.text); assert.equal(r.body.count ?? r.body.totalCount, count, 'whole days only'); assert.doesNotMatch(r.text, BAD);
      const m = JSON.parse(b.out.calls.find((c) => c.url?.includes('sendMessage')).body).text; assert.doesNotMatch(m, BAD); assert.match(m, /merged into 1 or 2 outputs: \*1\*/); if (p === 'weekly') { assert.match(m, /6 of 7 days have no data/); assert.match(m, /: no data/); }
      assert.doesNotMatch(m.replace(/\\[_*[\]()~`>#+\-=|{}.!\\]/g, ''), /[[\]()~`>#+=|{}.!-]/, 'every special letter is escaped, else Telegram refuses the post');
    }
  } finally { await b.stop(); }
});
test('bot: the four commands are out of menu and help and say one sentence; portfolio and whale show real values', { timeout: 60_000 }, async () => {
  for (const c of ['/signal', '/mvrv', '/sopr', '/nupl']) assert.equal(await say(c), 'Market signals are not offered.');
  for (const c of ['/start', '/help']) { const t = await say(c); assert.match(t, /whale/); assert.doesNotMatch(t, /signal|mvrv|sopr|nupl|Net Unrealized/i); }
  const src = readFileSync(path.join(DIR, 'src/lib/telegram-bot.ts'), 'utf8'), menu = src.slice(src.indexOf('setMyCommands(['), src.indexOf(']).catch')); assert.ok(menu.length > 500); assert.doesNotMatch(menu, /signal|mvrv|sopr|nupl/i);
  const whale = await say('/whale'); assert.match(whale, /300/); assert.match(whale, /merged into 1 output/); assert.doesNotMatch(whale, BAD);
  const p = await say(`/portfolio ${ADDR}`); assert.match(p, /BTC/); assert.match(p, /Coins/); assert.doesNotMatch(p, /profit|cost|undefined|NaN/i);
  await say(`/portfolio add ${ADDR} mine`); const s = await say('/portfolio summary'); assert.match(s, /0\\\.00005000 BTC/); assert.match(s, /100\\\.0%/);
});
test('an address without cost basis and profit; balance, coins and age stay', async () => {
  const k = await a.key(); const r = await a.call(`/api/v1/intelligence/portfolio/${ADDR}`, X(k)); assert.equal(r.status, 200); assert.doesNotMatch(r.text, /cost|pnl|entry|profit|guess/i); assert.ok(r.body.data.totalBalance && r.body.data.ageDistribution.length === 9 && 'utxoCount' in r.body.data);
});
test('alerts: rules with closed metrics are refused, old ones do not fire and do not stop the others, a missing value fires nothing', async () => {
  const k = await a.key('pro'), base = { op: '>', value: 0, delivery: { type: 'telegram', userId: '123456789' } }, make = (x) => a.call('/api/v1/alerts/rules', { json: { ...base, ...x }, ...X(k) });
  for (const metric of ['mvrv', 'sopr']) for (const x of [{ type: 'threshold', metric }, { type: 'anomaly', metric, zscore_threshold: 2 }, { type: 'scheduled', metric, cron: '* * * * *' }, { type: 'compound', metric, operator: 'or', conditions: [{ metric: 'price', op: '>', value: 0 }, { metric: 'fees', op: '>', value: 0 }] }, { type: 'compound', operator: 'or', conditions: [{ metric, op: '>', value: 0 }, { metric: 'price', op: '>', value: 0 }] }]) { const r = await make(x); assert.equal(r.status, 400, JSON.stringify(x)); assert.doesNotMatch(r.text.replace(`"${metric}\\"`, ''), /one of:.*(mvrv|sopr)/); }
  const old = (id, x) => ({ id, userId: k.hash, enabled: true, created_at: 'x', ...base, ...x });
  await a.redis.db.cmd('SET', `alert_rules:${k.hash}`, JSON.stringify([old('o1', { type: 'threshold', metric: 'mvrv' }), old('o2', { type: 'threshold', metric: 'sopr', op: '<', value: 99 }), old('o3', { type: 'scheduled', metric: 'mvrv', cron: '* * * * *' }), old('o4', { type: 'compound', metric: 'price', operator: 'or', conditions: [{ metric: 'mvrv', op: '<', value: 9 }, { metric: 'price', op: '>', value: 0 }] }), old('good', { type: 'threshold', metric: 'price' }), old('whale', { type: 'threshold', metric: 'whale_btc', value: 299 }), old('time', { type: 'threshold', metric: 'block_time', op: '==', value: 500 })]));
  const r = await a.call('/api/v1/alerts/evaluate', { ...cron }); assert.equal(r.status, 200, r.text);
  const history = JSON.parse(await a.redis.db.cmd('GET', `alert_history:${k.hash}`)); assert.deepEqual(history.map((h) => h.rule_id).sort(), ['good', 'time', 'whale']);
  const b = await startApp({ TEST_WHALES: 'noprice' }); try { const j = await b.key('pro'); await b.redis.db.cmd('SET', `alert_rules:${j.hash}`, JSON.stringify([old('p', { type: 'threshold', metric: 'price', op: '<', value: 90000 })])); await b.call('/api/v1/alerts/evaluate', { ...cron }); assert.equal(await b.redis.db.cmd('GET', `alert_history:${j.hash}`), null); } finally { await b.stop(); }
}, { timeout: 60_000 });
test('nothing we show or send still speaks of them', () => {
  for (const f of ['README.md', 'QUICKSTART.md', 'public/llms.txt', 'public/openapi.json', 'mcp/README.md', 'mcp/server.json', 'hf-space/app.py', 'hf-space/README.md', 'src/app/page.tsx', 'src/app/docs/page.tsx', 'src/app/layout.tsx', 'src/components/WhaleFeed.tsx', 'chrome-extension/background.js', 'src/lib/twitter.ts', 'src/lib/webhooks.ts', 'src/data/x402-manifest.json'])
    assert.doesNotMatch(readFileSync(path.join(DIR, f), 'utf8'), /\bmvrv\b|\bsopr\b|\bnupl\b|hodl.?wave|'buy'|'sell'|buy\/sell|\bWHALE (BUY|SELL)|accumulation|bullish|bearish|cost basis|unrealized/i, f);
});
