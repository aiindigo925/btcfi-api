/** The MCP server runs its tools inside the process. The app cannot reach itself here (preload.cjs), and still every tool answers like the REST API. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { after, before, beforeEach, mock, test } from 'node:test';
import { CRON, DIR, INTERNAL, startApp } from './app.mjs';

const ADDR = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', ADDR2 = '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy', TXID = 'a'.repeat(64), NODE = `02${'a'.repeat(64)}`, HEX = '00'.repeat(60), NAME = 'a@b:c';
const X = (k) => ({ headers: { 'x-api-key': k.key } }), day = () => new Date().toISOString().slice(0, 10);
/** tool: arguments, the same call over REST, how many calls it counts (0: free) */
const CASES = {
  btcfi_get_fees: [{}, '/api/v1/fees'], btcfi_get_mempool: [{}, '/api/v1/mempool'], btcfi_get_address: [{ address: ADDR }, `/api/v1/address/${ADDR}`], btcfi_get_utxos: [{ address: ADDR }, `/api/v1/address/${ADDR}/utxos`],
  btcfi_get_address_txs: [{ address: ADDR }, `/api/v1/address/${ADDR}/txs`], btcfi_get_tx: [{ txid: TXID }, `/api/v1/tx/${TXID}`], btcfi_get_tx_status: [{ txid: TXID }, `/api/v1/tx/${TXID}/status`],
  btcfi_broadcast_tx: [{ txHex: HEX }, '/api/v1/tx/broadcast', 1, { txHex: HEX }], btcfi_get_block: [{ id: '5' }, '/api/v1/block/5'], btcfi_get_latest_blocks: [{ limit: 1 }, '/api/v1/block/latest?limit=1'],
  btcfi_consolidation_advice: [{ address: ADDR }, `/api/v1/intelligence/consolidate/${ADDR}`], btcfi_fee_queue: [{}, '/api/v1/intelligence/fees'], btcfi_whale_alert: [{}, '/api/v1/intelligence/whales'],
  btcfi_address_activity: [{ address: ADDR }, `/api/v1/intelligence/activity/${ADDR}`], btcfi_network_health: [{}, '/api/v1/intelligence/network'], btcfi_cluster_analysis: [{ address: ADDR }, `/api/v1/intelligence/cluster/${ADDR}`],
  btcfi_address_graph: [{ address: ADDR, depth: 1 }, `/api/v1/intelligence/graph/${ADDR}?depth=1`], btcfi_batch_query: [{ addresses: [ADDR, ADDR2], activity: [ADDR] }, '/api/v1/batch', 3, { addresses: [ADDR, ADDR2], activity: [ADDR] }],
  btcfi_address_patterns: [{ address: ADDR }, `/api/v1/intelligence/patterns/${ADDR}`], btcfi_lightning_node: [{ pubkey: NODE }, `/api/v1/lightning/node/${NODE}`], btcfi_lightning_channel: [{ chanId: '123456' }, '/api/v1/lightning/channels/123456'],
  btcfi_portfolio_get: [{ userId: NAME }, `/api/v1/portfolio/${encodeURIComponent(NAME)}`], btcfi_portfolio_analytics: [{ userId: NAME }, `/api/v1/portfolio/${encodeURIComponent(NAME)}/analytics`],
  btcfi_health: [{}, '/api/health', 0], btcfi_api_index: [{}, '/api/v1', 0],
};
let a;
before(async () => { a = await startApp({ TEST_WHALES: '1' }); }, { timeout: 400_000 });
after(async () => { await a?.stop(); });
beforeEach(async () => { await a.redis.db.cmd('FLUSHALL'); a.redis.state.down = false; a.out.calls.length = 0; });
const used = async (k) => Number(await a.redis.db.cmd('GET', `apikey:${k.hash}:daily:${day()}`)), minute = async (k) => Number(await a.redis.db.cmd('ZCARD', `ratelimit:free:key:${k.hash}`));
/** without what is different at every call: times and how long something took */
const steady = (v) => JSON.parse(JSON.stringify(v, (k, x) => (['timestamp', 'latencyMs', 'lastBlockAgeSec', 'createdAt', 'updatedAt'].includes(k) ? undefined : x)));

test('all 25 tools answer like the REST API, count the same, and the app never calls itself', { timeout: 120_000 }, async () => {
  const names = (await a.mcp('tools/list')).body.result.tools.map((t) => t.name); assert.deepEqual([...names].sort(), Object.keys(CASES).sort()); assert.equal(names.length, 25);
  for (const [name, [args, url, cost = 1, json]] of Object.entries(CASES)) {
    await a.redis.db.cmd('FLUSHALL'); const k = await a.key('pro'); if (name.includes('portfolio')) assert.ok((await a.call('/api/v1/portfolio', { json: { userId: NAME, addresses: [ADDR] }, ...X(k) })).status < 300);
    const n0 = await used(k), m0 = await minute(k), rest = await a.call(url, { ...(json ? { json } : {}), ...X(k) }), n1 = await used(k), m1 = await minute(k);
    const r = await a.tool(name, args, X(k)), n2 = await used(k), m2 = await minute(k);
    assert.deepEqual([rest.status, r.isError], [200, false], `${name}: ${r.out.slice(0, 200)}`); assert.deepEqual(steady(JSON.parse(r.out)), steady(rest.body), name);
    if (cost) assert.deepEqual([n1 - n0, n2 - n1, m1 - m0, m2 - m1], [cost, cost, 1, 1], `${name}: calls of the day and of the minute`); else assert.equal(n2, n1, `${name} is free over MCP`);
  }
  assert.deepEqual(a.out.calls.filter((c) => c.self), []); assert.equal(a.out.calls.filter((c) => c.url?.endsWith('/api/tx')).length, 2, 'one broadcast each');
});
test('no key, a wrong key, a switched-off key, our internal key, a forged pass: refused, and nothing is asked or counted', async () => {
  const off = await a.key('free', 'b'); await a.redis.db.cmd('HSET', `apikey:${off.hash}`, 'active', 'false');
  for (const [name, [args, , cost = 1]] of Object.entries(CASES)) { if (!cost) continue;
    for (const h of [{}, { 'x-internal-key': INTERNAL }, { 'x-btcfi-pass': 'e30.00' }]) assert.match((await a.tool(name, args, { headers: h })).out, /needs a BTCFi API key/, name);
    await a.redis.db.cmd('DEL', 'limit:mcp:keyed:1'); for (const key of ['x', `btcfi_${'0'.repeat(32)}`, INTERNAL, off.key]) { const r = await a.tool(name, args, { headers: { 'x-api-key': key, 'x-internal-key': INTERNAL } }); assert.equal(r.isError, true); assert.match(r.out, /not accepted/, name); } }
  assert.deepEqual(a.out.calls, []); assert.equal(await used(off), 0);
});
test('daily limit: used up is refused; a batch that is too big for the rest is refused as a whole; both count nothing', async () => {
  const k = await a.key('free'), at = (n) => a.redis.db.cmd('SET', `apikey:${k.hash}:daily:${day()}`, String(n));
  await at(100); for (const [name, [args, , cost = 1]] of Object.entries(CASES)) { if (!cost) continue; await a.redis.db.cmd('DEL', `ratelimit:free:key:${k.hash}`); const r = await a.tool(name, args, X(k)); assert.equal(r.isError, true, name); assert.match(r.out, /Daily quota exceeded/, name); }
  assert.equal(await used(k), 100); assert.deepEqual(a.out.calls, []);
  await at(98); assert.match((await a.tool('btcfi_batch_query', CASES.btcfi_batch_query[0], X(k))).out, /Daily quota exceeded/); assert.equal(await used(k), 98);
  assert.equal((await a.tool('btcfi_get_fees', {}, X(k))).isError, false); assert.equal(await used(k), 99);
});
test('the limit of the minute counts REST and MCP together; the day is not touched when it stops', async () => {
  const k = await a.key('pro'); const all = await Promise.all(Array.from({ length: 98 }, () => a.call('/api/v1/fees', X(k)))); assert.ok(all.every((r) => r.status === 200));
  const got = []; for (let i = 0; i < 4; i++) got.push(await a.tool('btcfi_get_fees', {}, X(k))); assert.deepEqual(got.map((r) => r.isError), [false, false, true, true]); assert.match(got[3].out, /Rate limit exceeded/); assert.equal(await used(k), 100);
});
test('Redis away: no tool runs', async () => {
  const k = await a.key(); a.redis.state.down = true; const r = await a.tool('btcfi_get_fees', {}, X(k)); a.redis.state.down = false; assert.equal(r.isError, true); assert.deepEqual(a.out.calls, []);
});
test('closed parts are no tools, and a tool cannot be led to a closed or foreign address, nor past the time limit', async () => {
  for (const name of ['btcfi_solv_risk', 'btcfi_zk_verify', 'btcfi_threat_analysis', 'btcfi_address_risk', 'btcfi_staking_status', 'constructor', '__proto__']) assert.equal((await a.mcp('tools/call', { name, arguments: {} }, X(await a.key()))).body.error.code, -32602, name);
  Object.assign(process.env, { UPSTASH_REDIS_REST_URL: a.redis.url, UPSTASH_REDIS_REST_TOKEN: 'x', INTERNAL_API_KEY: INTERNAL }); await import('./ts-hook.mjs');
  const { callTool } = await import('../../src/lib/mcp-call.ts'), { TOOLS } = await import('../../src/lib/mcp-tools.ts'), k = await a.key('pro'), fees = TOOLS.find((t) => t.name === 'btcfi_get_fees');
  for (const change of [{ endpoint: '/api/v1/solv/risk' }, { endpoint: '/api/admin/stats' }, { path: () => '/../batch' }, { path: () => '/x' }, { endpoint: '.evil.example/api/v1/fees' }, { name: 'toString' }]) assert.deepEqual(await callTool({ ...fees, ...change }, {}, k.key, '198.51.100.1'), { ok: false, text: 'These arguments are not possible.' });
  assert.match((await callTool({ ...fees, method: 'POST' }, {}, k.key, '198.51.100.1')).text, /Not with this method/); assert.equal(await used(k), 0);
  const real = globalThis.fetch; globalThis.fetch = (u, o) => (String(u).startsWith(a.redis.url) ? real(u, o) : new Promise(() => {})); mock.timers.enable({ apis: ['setTimeout'] });
  try { let done; const p = callTool(fees, {}, k.key, '198.51.100.1').then((r) => { done = r; }); for (let i = 0; i < 50 && !(await used(k)); i++) await new Promise((r) => setImmediate(r)); mock.timers.tick(19_999); await new Promise((r) => setImmediate(r)); assert.equal(done, undefined); mock.timers.tick(1); await p; assert.match(done.text, /did not answer/); } finally { mock.timers.reset(); globalThis.fetch = real; }
});
test('the code of the MCP server has no fetch and no address of its own to call', () => { for (const f of ['src/lib/mcp-call.ts', 'src/lib/mcp-tools.ts', 'src/app/api/mcp/route.ts']) assert.doesNotMatch(readFileSync(path.join(DIR, f), 'utf8'), /\bfetch\(|BTCFI_API_URL|VERCEL_URL/, f); });

const cron = { headers: { authorization: `Bearer ${CRON}` } }, health = (r) => Object.fromEntries(Object.entries(r.body.checks).map(([k, v]) => [k, v.ok]));
test('health job: our own part is checked inside the process, the source outside over the network, and only a real failure is one', { timeout: 120_000 }, async () => {
  const r = await a.call('/api/cron/health', cron); assert.equal(r.status, 200, r.text); assert.deepEqual([r.body.status, health(r)], ['healthy', { 'btcfi-health': true, 'btcfi-index': true, 'mempool-upstream': true }]);
  assert.ok(a.out.calls.some((c) => c.url === 'https://mempool.space/api/v1/fees/recommended')); assert.deepEqual(a.out.calls.filter((c) => c.self), []);
  const many = await Promise.all(Array.from({ length: 110 }, () => a.call('/api/cron/health', { ...cron, ip: '203.0.113.7' }))); assert.deepEqual([...new Set(many.map((x) => x.status))].sort(), [200, 429], 'only the limit of the caller, never one of the check'); assert.ok(many.every((x) => x.status === 429 || x.body.status === 'healthy'));
  assert.equal((await a.call('/api/cron/health')).status, 401);
  const away = await startApp({ TEST_AWAY: '1' }); try { const x = await away.call('/api/cron/health', cron); assert.equal(x.status, 503); assert.deepEqual(health(x), { 'btcfi-health': true, 'btcfi-index': true, 'mempool-upstream': false }); } finally { await away.stop(); }
});
test('no address of the API and no job makes a network call to ourselves', { timeout: 200_000 }, async () => {
  const k = await a.key('enterprise'), fill = (r) => r.replace('[addr]', r.includes('/sol/') ? '1'.repeat(32) : r.includes('/eth/') ? `0x${'1'.repeat(40)}` : ADDR).replace('[txid]', TXID).replace('[hash]', `0x${TXID}`).replace('[pubkey]', NODE).replace('[chanId]', '123456').replace(/\[\w+\]/g, '5'); let n = 0;
  for (const f of readdirSync(path.join(DIR, 'src/app/api'), { recursive: true }).filter((x) => /(^|[\\/])route\.ts$/.test(x) && !/stream|telegram|newsletter/.test(x))) {
    const p = fill(`/api/${path.dirname(f).split(path.sep).join('/')}`), code = readFileSync(path.join(DIR, 'src/app/api', f), 'utf8'); if (!/export (async function|const) GET\b/.test(code)) continue;
    await a.redis.db.cmd('DEL', `ratelimit:free:key:${k.hash}`); await a.call(p, { headers: { 'x-api-key': k.key, ...(p.includes('/cron/') || p.endsWith('/evaluate') ? cron.headers : {}) } }); n++;
  }
  assert.ok(n > 50, String(n)); assert.deepEqual(a.out.calls.filter((c) => c.self), []);
});
test('in the code: nothing on the server asks our own address, but the bot, which runs as a process of its own', () => {
  const own = []; for (const f of readdirSync(path.join(DIR, 'src'), { recursive: true }).filter((x) => /\.tsx?$/.test(x))) {
    const t = readFileSync(path.join(DIR, 'src', f), 'utf8'); if (/^'use client'/m.test(t)) continue; // pages in the browser of the visitor may ask
    if (/process\.env\.(VERCEL_URL|BTCFI_API_URL)|fetch\(\s*[`'"](\/|https:\/\/btcfi\.)|fetch\([^)]*(nextUrl|request\.url)/.test(t)) own.push(f.split(path.sep).join('/')); }
  assert.deepEqual(own, ['lib/telegram-bot.ts']);
});
