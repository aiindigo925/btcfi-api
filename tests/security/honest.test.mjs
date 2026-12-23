/** Round 4 (Ai, 2026-12-24): only true facts. Rules say what they saw, "no answer" is never a zero, nothing promises what nobody sends. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { CRON, DIR, INTERNAL, startApp } from './app.mjs';

const ADDR = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', B = '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy', C = '12c6DSiU4Rq3P4ZxziKxzrL5LmMBrzjrJX';
const VERDICT = /\bclean\b|critical|wash|layering|theft|stolen|darknet|mixer|\brisk|threat|suspicious|confidence|score|grade|\bAI\b|criminal/i;
const cron = { headers: { authorization: `Bearer ${CRON}` } }, X = (k) => ({ headers: { 'x-api-key': k.key } });
const day = (i) => new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
let a, away, tg, bot, lib = {}, sent = [];
before(async () => {
  a = await startApp({ TEST_WHALES: '1', WHALE_CHANNEL_ID: '-100' }); away = await startApp({ TEST_AWAY: '1' });
  // Telegram of the test: refuses what the real one refuses, a special letter without \ in MarkdownV2
  tg = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; const m = req.url.split('/').pop(), o = JSON.parse(b || '{}');
    const raw = o.parse_mode === 'MarkdownV2' ? o.text.replace(/\[((?:\\.|[^\]\\])*)\]\([^)]*\)/g, '$1').replace(/`[^`]*`/g, '').replace(/\\[_*[\]()~`>#+\-=|{}.!\\]/g, '') : ''; const bad = /[[\]()~`>#+=|{}.!-]/.test(raw) || (raw.match(/\*/g)?.length ?? 0) % 2 || (raw.match(/_/g)?.length ?? 0) % 2;
    sent.push({ m, bad: bad && raw, ...o }); res.setHeader('content-type', 'application/json'); if (bad) { res.statusCode = 400; return res.end(JSON.stringify({ ok: false, error_code: 400, description: "Bad Request: can't parse entities" })); }
    res.end(JSON.stringify({ ok: true, result: m === 'getMe' ? { id: 1, is_bot: true, first_name: 'b', username: 'b' } : { message_id: 1, chat: { id: 5, type: 'private' }, date: 1 } })); });
  await new Promise((r) => tg.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { TEST_TELEGRAM: `http://127.0.0.1:${tg.address().port}`, TELEGRAM_BOT_TOKEN: '1:test', WHALE_CHANNEL_ID: '-100', BTCFI_API_URL: a.base, INTERNAL_API_KEY: INTERNAL, UPSTASH_REDIS_REST_URL: a.redis.url, UPSTASH_REDIS_REST_TOKEN: 'x', X_API_KEY: 'x', X_API_SECRET: 'x', X_ACCESS_TOKEN: 'x', X_ACCESS_SECRET: 'x' });
  await import('./ts-hook.mjs'); bot = await import('../../src/lib/telegram-bot.ts');
  for (const f of ['address-patterns', 'address-graph', 'intelligence', 'client-ip', 'events', 'lightning-insights', 'mining', 'portfolio-v2', 'twitter']) lib[f] = await import(`../../src/lib/${f}.ts`);
}, { timeout: 400_000 });
after(async () => { await a?.stop(); await away?.stop(); tg?.close(); tg?.closeAllConnections(); });
beforeEach(async () => { for (const x of [a, away]) { await x.redis.db.cmd('FLUSHALL'); x.out.calls.length = 0; } sent = []; });

/** the library in this process, with a source of the test: path end -> answer; a missing one is "away" */
async function withSource(answers, run) {
  const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => { const url = new URL(String(u?.url ?? u)); if (url.hostname === '127.0.0.1') return real(u, o);
    const k = Object.keys(answers).filter((x) => url.pathname.endsWith(x)).sort((x, y) => y.length - x.length)[0]; return k === undefined ? new Response('away', { status: 503 }) : answers[k] === 404 ? new Response('', { status: 404 }) : new Response(JSON.stringify(answers[k])); };
  try { return await run(); } finally { globalThis.fetch = real; }
}
const tx = (n, ins, outs, height = n) => ({ txid: String(n).padStart(64, '0'), vin: ins.map(([ad, value]) => ({ prevout: { scriptpubkey_address: ad, value } })), vout: outs.map(([ad, value]) => ({ scriptpubkey_address: ad, value })), fee: 100, weight: 400, status: { confirmed: true, block_height: height } });
const info = (address, sats = 5000) => ({ address, chain_stats: { funded_txo_count: 1, funded_txo_sum: sats, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 1 }, mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 } });
const PRICE = { '/v1/prices': { USD: 100000, EUR: 90000 } }, FEES = { '/fees/recommended': { fastestFee: 50, halfHourFee: 20, hourFee: 10, economyFee: 2, minimumFee: 1 } };

// ---------------------------------------------------------------- the check of an address
test('ordinary change back to the same address is told as what it is, not as an accusation', async () => {
  const txs = [1, 2, 3].map((n) => tx(n, [[ADDR, 50000]], [[B, 20000], [ADDR, 29900]]));
  const r = await withSource({ [`/address/${ADDR}/txs`]: txs, [`/address/${ADDR}/utxo`]: [] }, () => lib['address-patterns'].lookForPatterns(ADDR));
  assert.deepEqual(r.seen.map((s) => [s.id, s.count, s.text]), [['back_to_same_address', 3, '3 payments sent a part back to the same address.']]); assert.doesNotMatch(JSON.stringify(r), VERDICT); assert.match(r.message, /no proof of anything/);
});
test('all 8 rules speak without a verdict', async () => {
  const many = (n, v) => Array(n).fill([ADDR, v]), txs = [...Array(4).keys()].flatMap((n) => [tx(n, many(6, 500), [[ADDR, 2900]], 1), tx(n + 10, [[ADDR, 9e8]], [[`x${n}`, 2e8], [B, 2e7]], 2), tx(n + 20, [[ADDR, 1e6]], [[B, 9.8e5], [C, 1e4]], 3), tx(n + 30, [[ADDR, 9000]], [[B, 3000], [C, 3000], [B, 3000]], 4)]).sort((x, y) => x.txid.at(-1) - y.txid.at(-1));
  const ids = new Set(); for (const list of [txs, txs.filter((_, i) => i % 4 === 0), txs.filter((_, i) => i % 4 === 1), txs.filter((_, i) => i % 4 === 2), txs.filter((_, i) => i % 4 === 3)]) {
    const r = await withSource({ '/txs': list, '/utxo': Array(11).fill({ value: 500, status: {} }) }, () => lib['address-patterns'].lookForPatterns(ADDR)); assert.doesNotMatch(JSON.stringify(r), VERDICT); r.seen.forEach((s) => ids.add(s.id)); }
  assert.equal(ids.size, 8, [...ids].join());
});
test('an unused address gets no "clean", a source that is away no result at all', async () => {
  const r = await a.call(`/api/v1/safe?addr=${ADDR}`); assert.equal(r.status, 200); assert.equal(r.body.data.message, 'Nothing to look at: this address has no transactions.'); assert.doesNotMatch(r.text, VERDICT);
  assert.equal((await away.call(`/api/v1/safe?addr=${ADDR}`)).status, 503);
  await assert.rejects(withSource({ '/txs': [] }, () => lib['address-patterns'].lookForPatterns(ADDR)));
});
test('counts of an address instead of a score', async () => {
  const k = await a.key(); const r = await a.call(`/api/v1/intelligence/activity/${ADDR}`, X(k)); assert.equal(r.status, 200); assert.equal(r.body.data.balanceBtc, '0.00005000'); assert.equal(r.body.data.txCount, 1); assert.doesNotMatch(r.text, VERDICT);
});
test('links between addresses rest on shared inputs only; receivers and own change are no link', async () => {
  const G = lib['address-graph']; const src = { [`/address/${ADDR}/txs`]: [tx(1, [[ADDR, 5], [B, 5]], [[C, 9]]), tx(2, [[ADDR, 5]], [[C, 4]])], [`/address/${ADDR}`]: info(ADDR), [`/address/${B}/txs`]: [] };
  const one = await withSource(src, () => G.analyzeAddress(ADDR)); assert.deepEqual(one.linked_addresses, [{ address: B, txids: ['1'.padStart(64, '0')] }]); assert.match(one.rule, /CoinJoin/); assert.doesNotMatch(JSON.stringify(one), VERDICT);
  const g = await withSource(src, () => G.getGraph(ADDR, 2)); assert.deepEqual([g.nodes.map((n) => n.address), g.edges.length, g.complete], [[ADDR, B], 1, true]);
  delete src[`/address/${B}/txs`]; await a.redis.db.cmd('FLUSHALL'); assert.equal((await withSource(src, () => G.getGraph(ADDR, 2))).complete, false, 'says when a source did not answer');
});

// ---------------------------------------------------------------- numbers
test('the fee queue is counted from the real queue and says that it is no forecast', async () => {
  const k = await a.key(), r = await a.call('/api/v1/intelligence/fees', X(k)); assert.equal(r.status, 200, r.text); const d = r.body.data;
  assert.equal(d.blocksWaiting, 30); assert.deepEqual(d.predictions.map((p) => [p.blocks, p.feeRate]), [[6, 20], [12, 8], [24, 2]].concat(d.predictions.length > 3 ? [[36, null]] : [])); assert.match(d.rule, /No forecast/); assert.doesNotMatch(r.text, VERDICT);
});
test('joining outputs: cost now against the size saved later, from the fees of the source', async () => {
  const utxos = Array(10).fill({ value: 20000, status: { confirmed: true, block_height: 5 } });
  const r = await withSource({ '/utxo': utxos, ...FEES, ...PRICE }, () => lib.intelligence.getConsolidationAdvice(ADDR));
  assert.deepEqual([r.joinNow.sats, r.spendAllLaterUnjoined.sats, r.spendOneLaterJoined.sats, r.difference.sats], [(42 + 1480) * 2, 14800, 1480, 9 * 148 * 10 - (42 + 1480) * 2]);
  assert.match((await withSource({ '/utxo': utxos, ...FEES, ...PRICE }, () => lib.intelligence.getConsolidationAdvice(`bc1q${'x'.repeat(58)}`))).note, /cannot be told/);
});
test('real values pass through: network, mining, Lightning, chains around Bitcoin', async () => {
  const k = await a.key(), get = async (p) => { const r = await a.call(p, X(k)); assert.equal(r.status, 200, `${p} ${r.text}`); return r.body.data; };
  const n = await get('/api/v1/intelligence/network'); assert.deepEqual([n.mempool.blocksWaiting, n.blockProduction.avgIntervalSec, n.difficultyAdjustment.expectedChangePercent], [30, 500, 1.5]);
  const m = await get('/api/v1/intelligence/mining'); assert.deepEqual([m.hashrate.hashrate, m.poolDistribution[0].sharePercent, m.blockStats.blocksLast24h], ['950.0 EH/s', 25, 144]);
  const l = await get('/api/v1/intelligence/lightning'); assert.deepEqual([l.channelCount, l.avgChannelSize, l.topNodes[0].alias], [40000, 1e7, 'Node One']);
  const c = await get('/api/v1/intelligence/l2'); assert.equal(c.totalTVL, 7e9); assert.ok(c.missing.includes('Citrea'));
});
test('every source away: no address gives a success, and none a zero', { timeout: 60_000 }, async () => {
  const k = await away.key('enterprise'), T = 'a'.repeat(64), N = `02${'a'.repeat(64)}`;
  for (const p of ['fees', 'mempool', 'price', 'price?currency=eur', 'block/latest', 'block/1', `tx/${T}`, `tx/${T}/status`, `address/${ADDR}`, `address/${ADDR}/utxos`, `address/${ADDR}/txs`, `safe?addr=${ADDR}`, 'eth/gas', `eth/address/0x${'1'.repeat(40)}`, `eth/tx/0x${T}`, 'sol/fees', `sol/address/${'1'.repeat(32)}`, `lightning/node/${N}`, 'lightning/channels/123456',
    ...['fees', 'network', 'whales', 'mining', 'lightning', 'l2', 'mempool-intel', `activity/${ADDR}`, `patterns/${ADDR}`, `cluster/${ADDR}`, `graph/${ADDR}`, `graph/${ADDR}/svg`, `consolidate/${ADDR}`, `portfolio/${ADDR}`].map((x) => `intelligence/${x}`)]) {
    const r = await away.call(`/api/v1/${p}`, X(k)); assert.ok(r.status >= 404, `${p} ${r.status} ${r.text.slice(0, 200)}`); assert.doesNotMatch(r.text, /"success":true/, p);
  }
  const b = await away.call('/api/v1/batch', { json: { addresses: [ADDR], activity: [B] }, ...X(k) }); assert.deepEqual([b.body.results.length, b.body.errors.length], [0, 2]);
  const i = await away.call('/api/v1'); assert.equal(i.status, 200); assert.doesNotMatch(i.text, /"btcUsd":0|:NaN/);
});
test('Lightning node: what 1ML does not say is null, unknown is not found, away is an error', async () => {
  const L = lib['lightning-insights'], N = `02${'a'.repeat(64)}`; const n = await withSource({ [`/node/${N}`]: { pub_key: N, alias: 'x' } }, () => L.getNodeInfo(N)); assert.deepEqual([n.capacity, n.channels, 'uptime' in n], [null, null, false]);
  await a.redis.db.cmd('FLUSHALL'); assert.equal(await withSource({ [`/node/${N}`]: 404 }, () => L.getNodeInfo(N)), null); await assert.rejects(withSource({}, () => L.getNodeInfo(N)));
});
test('a portfolio names the addresses without an answer and does not count them as 0', async () => {
  const P = lib['portfolio-v2'], owner = 'a'.repeat(64); await P.createPortfolio(owner, 'me', [ADDR, B]);
  const r = await withSource({ [`/address/${ADDR}`]: info(ADDR), [`/address/${ADDR}/utxo`]: [], ...PRICE }, () => P.analyzePortfolio(owner, 'me'));
  assert.deepEqual([r.noAnswer, r.answeredAddresses, r.totalBalance.btc, r.addresses.length], [[B], 1, 0.00005, 1]); assert.doesNotMatch(JSON.stringify(r), VERDICT);
});
test('batch: risk and entity are refused in one sentence before anything is asked', async () => {
  const k = await a.key(); for (const x of ['risk', 'entity']) { const r = await a.call('/api/v1/batch', { json: { [x]: [ADDR] }, ...X(k) }); assert.equal(r.status, 400); assert.match(r.body.error, /not offered/); } assert.ok(!a.out.calls.some((c) => c.url?.includes('/address/')));
});

// ---------------------------------------------------------------- what is sent
test('channel post, X post and daily post: no comparison with coffees, Teslas, homes or towers, and no claim of safety', async () => {
  const { transactions } = (await a.call('/api/v1/intelligence/whales')).body.data; for (const w of transactions) await bot.postWhaleToChannel(w); await lib.twitter.postWhaleToX(transactions[0]);
  await a.redis.db.cmd('SET', `whale:day:${day(1)}`, JSON.stringify([{ txid: 'a', btc: 500, usd: 5e7, pattern: 'merged', ts: 1 }])); a.out.calls.length = 0; await a.call('/api/cron/whales/daily', cron); await a.call('/api/cron/whales/weekly', cron);
  const texts = [...sent.filter((s) => s.m === 'sendMessage').map((s) => s.text), ...globalThis.tweets, ...a.out.calls.filter((c) => c.url?.includes('sendMessage')).map((c) => JSON.parse(c.body).text)]; assert.equal(texts.length, transactions.length + 3);
  for (const t of texts) assert.doesNotMatch(t, /coffee|tesla|\bhomes?\b|houses?|skyscraper|\u2615|\u{1F697}|\u{1F3E0}|\u{1F3D9}|\u{1F3E2}|enough to|equals|could buy|is your btc safe|just moved/iu, t);
  for (const f of ['src/lib/telegram-bot.ts', 'src/lib/twitter.ts', 'src/lib/whale-report.ts']) assert.doesNotMatch(readFileSync(path.join(DIR, f), 'utf8'), /coffee|tesla|skyscraper|median home/i, f);
});
test('daily and weekly: once, again only when Telegram did not take it, and a missing dollar amount does not stop the post', async () => {
  const put = (l) => a.redis.db.cmd('SET', `whale:day:${day(1)}`, JSON.stringify(l)), posts = () => a.out.calls.filter((c) => c.url?.includes('sendMessage'));
  await put([{ txid: 'a', btc: 500, usd: 5e7, pattern: 'merged', ts: 1 }, { txid: 'b', btc: 20, usd: null, pattern: 'other', ts: 1 }]);
  for (const p of ['daily', 'weekly']) { a.out.calls.length = 0; const all = await Promise.all([1, 2, 3].map(() => a.call(`/api/cron/whales/${p}`, cron))); assert.ok(all.every((r) => r.status === 200), all[0].text); assert.equal(posts().length, 1, p); const { text } = JSON.parse(posts()[0].body); assert.match(text, /520/); assert.match(text, /Seen in our sample/); assert.doesNotMatch(text.split('Largest')[0], /\\\$|\$[\d]/, 'no dollars when one is missing'); }
  const down = await startApp({ WHALE_CHANNEL_ID: '-100', TELEGRAM_BOT_TOKEN: undefined }); try { await down.redis.db.cmd('SET', `whale:day:${day(1)}`, JSON.stringify([{ txid: 'a', btc: 5, usd: 5, pattern: 'merged', ts: 1 }])); const r = await down.call('/api/cron/whales/daily', cron); assert.equal(r.body.telegramSent, false); assert.equal((await down.redis.db.cmd('KEYS', 'whale:posted*')).length, 0); } finally { await down.stop(); }
});
test('watched address: a message when the balance changed, none when it did not, none when the source is away', async () => {
  const setup = async (x, old) => { await x.redis.db.cmd('SADD', `watchers:${ADDR}`, '77'); await x.redis.db.cmd('SET', 'alerts:77', 'on'); await x.redis.db.cmd('SET', `balance:${ADDR}`, old); x.out.calls.length = 0; return (await x.call('/api/cron/watchlist', cron)).body; }; const dm = (x) => x.out.calls.filter((c) => c.url?.includes('sendMessage')).map((c) => JSON.parse(c.body).text);
  assert.equal((await setup(a, '5000')).alerts, 0); assert.deepEqual(dm(a), []);
  await setup(a, '4000'); assert.equal(dm(a).length, 1); assert.match(dm(a)[0], /\\\+0\\\.00001000 BTC/); assert.doesNotMatch(dm(a)[0].replace(/\\./g, ''), /[+.\-()]/);
  await setup(away, '4000'); assert.deepEqual(dm(away), []); assert.equal(await away.redis.db.cmd('GET', `balance:${ADDR}`), '4000');
});
test('two listeners of the stream both hear of a new block', async () => {
  const E = lib.events, one = E.newMemory(), two = E.newMemory(), at = (h) => ({ '/tip/height': h, ...FEES, '/mempool': { count: 1, vsize: 1 } });
  await withSource(at(5), async () => { await E.pollEvents(one); await E.pollEvents(two); });
  await withSource(at(6), async () => { for (const m of [one, two]) assert.deepEqual((await E.pollEvents(m)).map((e) => e.type), ['new_block']); });
});
test('alerts: a broken old rule does not stop the others, and rules are found among thousands of other names', { timeout: 60_000 }, async () => {
  const k = await a.key('pro'), good = { id: 'good', userId: k.hash, enabled: true, created_at: 'x', type: 'threshold', metric: 'price', op: '>', value: 0, delivery: { type: 'telegram', userId: '123456789' } };
  await a.redis.db.cmd('EVAL', "for i=1,5000 do redis.call('SET','other:'..i,'x') end", '0');
  await a.redis.db.cmd('SET', `alert_rules:${k.hash}`, JSON.stringify([null, { id: 'b1', enabled: true }, { ...good, id: 'b2', delivery: undefined }, { ...good, id: 'b3', type: 'compound', operator: 'or', conditions: [null] }, good]));
  assert.equal((await a.call('/api/v1/alerts/evaluate', cron)).status, 200); assert.deepEqual(JSON.parse(await a.redis.db.cmd('GET', `alert_history:${k.hash}`)).map((h) => h.rule_id), ['good']);
});

test('a webhook for a price needs the price; none is made up', async () => {
  const k = await a.key('pro'), add = (t) => a.call('/api/v1/webhooks', { json: { url: 'https://good.example.com/x', triggers: [t] }, ...X(k) }); assert.equal((await add({ type: 'price_below' })).status, 400); assert.equal((await add({ type: 'price_below', threshold: 5 })).status, 201);
});
test('admin numbers are the recorded payments, without averages, projections or invented limits', async () => {
  const { ADMIN } = await import('./app.mjs'); for (const p of ['stats', 'revenue']) { const r = await a.call(`/api/admin/${p}`, { headers: { 'x-admin-key': ADMIN } }); assert.equal(r.status, 200, r.text); assert.doesNotMatch(r.text, /projection|unlimited|"queries"/); } assert.doesNotMatch((await a.call('/api/health')).text, /uptime/);
});

// ---------------------------------------------------------------- the visitor
test('the visitor address: the Cloudflare header counts only when the request came from Cloudflare', async () => {
  const ip = (h) => lib['client-ip'].clientIp(new Headers(h));
  assert.equal(ip({ 'x-forwarded-for': '203.0.113.5', 'cf-connecting-ip': '1.2.3.4' }), '203.0.113.5', 'direct call with a forged header'); assert.equal(ip({ 'x-forwarded-for': '172.70.1.1', 'cf-connecting-ip': '1.2.3.4' }), '1.2.3.4'); assert.equal(ip({ 'x-forwarded-for': '2606:4700::1', 'cf-connecting-ip': '2001:db8::1' }), '2001:db8::1'); assert.equal(ip({ 'x-forwarded-for': '172.128.0.1', 'cf-connecting-ip': '1.2.3.4' }), '172.128.0.1');
  const forged = await startApp({ TRUST_CLOUDFLARE_IP: 'true' }); try { let ok = 0; for (let i = 0; i < 25; i++) if ((await forged.call(`/api/v1/safe?addr=${ADDR}`, { ip: '203.0.113.5', headers: { 'cf-connecting-ip': `9.9.9.${i}` } })).status === 200) ok++; assert.equal(ok, 20); } finally { await forged.stop(); }
});

// ---------------------------------------------------------------- the bot
let n = 0;
const say = async (text) => { sent = []; await bot.bot.handleUpdate({ update_id: ++n, message: { message_id: n, date: 1, chat: { id: 5, type: 'private' }, from: { id: 5, is_bot: false, first_name: 'x' }, text, entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] } }); const s = sent.filter((x) => x.m === 'sendMessage'); assert.ok(s.length, `${text}: no answer`); assert.ok(!s.some((x) => x.bad), `${text}: Telegram refuses it: ${s[0].bad}`); return s.map((x) => x.text.replace(/\\/g, '')).join('\n'); };
test('bot: every command gives real values or one honest sentence, in a form that Telegram takes', { timeout: 60_000 }, async () => {
  const want = { '/start': /\/fees/, '/help': /\/risk/, '/fees': /Fast: 5 sat/, '/mempool': /5,000/, '/block': /#900000/, '/whale': /300\.0+ BTC \(\$/, [`/risk ${ADDR}`]: /Transactions: 1/, [`/threat ${ADDR}`]: /Nothing to look at/, '/network': /30 blocks/, '/mining': /950\.0 EH\/s[\s\S]*Pool One: 25 %/, '/lightning': /4,000 BTC[\s\S]*Node One: 500 BTC/, '/l2': /Bitcoin: \$6,000M/, [`/entity ${ADDR}`]: /^Names of address owners are not offered\.$/, '/digest': /Fast fee: 5 sat[\s\S]*seen now:\* 5/, '/digest on': /nothing would be sent/, '/alerts': /not running/, '/alerts whale 100': /not running/, '/premium': /All commands of the bot/, [`/address ${ADDR}`]: /0\.00005000 BTC/, [`/watch ${ADDR}`]: /./, '/watchlist': /1A1zP1/, '/alerts on': /watched balances/ };
  for (const [c, re] of Object.entries(want)) { await a.redis.db.cmd('DEL', ...(await a.redis.db.cmd('KEYS', 'tg:*')).concat('x')); const t = await say(c); assert.match(t, re, `${c}: ${t}`); assert.doesNotMatch(t, /undefined|NaN|\[object|\(0\/10\)|coffee|tesla/i, c); if (!/entity/.test(c)) assert.doesNotMatch(t, /\bclean\b|critical|confidence|grade/i, c); }
});

// ---------------------------------------------------------------- texts
test('no page, text, list or note speaks of what is closed or was invented', () => {
  const walk = (d) => readdirSync(path.join(DIR, d), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(path.join(DIR, d), path.join(e.parentPath, e.name))).filter((f) => /\.(tsx?|js|json|html|md|txt|py)$/.test(f)).map((f) => path.join(d, f));
  const files = ['README.md', 'QUICKSTART.md', 'mcp/README.md', 'mcp/server.json', 'mcp/registry/smithery.json', 'sdk/README.md', 'examples/read-the-api.mjs', ...walk('hf-space'), ...walk('chrome-extension'), ...walk('public'), ...walk('src/app').filter((f) => f.endsWith('page.tsx') || f.endsWith('layout.tsx')), ...walk('src/components'), 'src/app/api/v1/agent-skills/route.ts', 'src/data/x402-manifest.json'];
  assert.ok(files.length > 30);
  for (const f of files) assert.doesNotMatch(readFileSync(path.join(DIR, f), 'utf8'), /wash trading|layering|YARA|darknet|ransomware|AI[- ]powered|risk (?:score|analy|grade)|riskScore|threat (?:level|analy)|threat-analysis|intelligence\/(?:risk|entity)|security\/threat|confidence|appears? clean|Satoshi Nakamoto|entity (?:name|label|lookup)|26 tools|TRUST_CLOUDFLARE_IP/i, f);
  for (const f of walk('src')) assert.doesNotMatch(readFileSync(path.join(DIR, f), 'utf8'), /KNOWN_ENTITIES|Binance (?:Hot|Cold)|Mt\. ?Gox|Coinbase (?:Prime|Cold)/i, f);
});
test('every address in README, notes, skills, OpenAPI and docs exists and is not closed', async () => {
  const { closedText } = await import('../../src/lib/offer.ts'), { ROUTES } = await import('../../src/lib/routes.ts').then((m) => ({ ROUTES: [...readFileSync(path.join(DIR, 'src/lib/routes.ts'), 'utf8').matchAll(/\['(?:GET|POST)', '([^']+)'\]/g)].map((x) => x[1]), ...m }));
  const all = readdirSync(path.join(DIR, 'src/app/api'), { recursive: true }).filter((f) => f.endsWith('route.ts')).map((f) => `/api/${path.dirname(f)}`).concat(ROUTES).map((r) => new RegExp(`^${r.replace(/\[\w+\]/g, '[^/]+')}$`)); let count = 0;
  for (const f of ['README.md', 'QUICKSTART.md', 'public/llms.txt', 'public/openapi.json', 'sdk/README.md', 'examples/read-the-api.mjs', 'src/app/docs/page.tsx', 'src/app/page.tsx', 'src/app/api/v1/agent-skills/route.ts', 'src/app/api/v1/route.ts', 'src/lib/mcp-tools.ts', 'hf-space/app.py', 'src/data/x402-manifest.json'])
    for (const [m] of readFileSync(path.join(DIR, f), 'utf8').matchAll(/\/api\/v1\/[\w\-/:{}[\]$.]*[\w}\]]/g)) { const p = m.replace(/\$\{[^}]*\}?|\{[^}]*\}|:\w+|<\w+>|\[\w+\]/g, 'x').replace(/[)\].}]+$/, ''); assert.equal(closedText(p), null, `${f}: ${m}`); if (!/\/x?$/.test(p) || all.some((r) => r.test(p))) assert.ok(all.some((r) => r.test(p) || r.test(`${p}/x`)), `${f}: ${m}`); count++; }
  assert.ok(count > 150, String(count));
});
test('the example runs against our answers', async () => {
  const { spawn } = await import('node:child_process'); const run = (env) => new Promise((ok) => { const p = spawn(process.execPath, [path.join(DIR, 'examples/read-the-api.mjs')], { env: { PATH: process.env.PATH, BTCFI_API_URL: a.base, ...env } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('exit', (code) => ok([code, o])); });
  const [code, o] = await run({}); assert.equal(code, 0, o); assert.match(o, /Fees now: 5 sat\/vB/); assert.match(o, /0\.00005000 BTC, 1 transactions/); assert.match(o, /Large: 300/); assert.doesNotMatch(o, /undefined|NaN/);
});
