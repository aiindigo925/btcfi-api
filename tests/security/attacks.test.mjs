/**
 * The attack test (2026-12-24). Each test is a hole that was proven on a8e957c; there the same line fails.
 *   node --test tests/security/            the code here (builds it once, needs redis-server; nothing leaves this machine)
 *   APP_DIR=<old copy> node --test ...     another copy
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { ADMIN, CRON, INTERNAL, TG, startApp } from './app.mjs';

const ADDR = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', ADDR2 = '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy', TXID = 'a'.repeat(64), PAY_TO = '0xA6Bba2453673196ae22fb249C7eA9FA118a87150';
const X = (key) => ({ headers: { 'x-api-key': key } });
let a, p; // a: payments off, as at the go-live. p: payments on
before(async () => { a = await startApp({ TEST_HOSTS: JSON.stringify({ 'inside.example.com': '10.0.0.5', 'meta.example.com': '169.254.169.254', 'mixed.example.com': ['93.184.216.34', '127.0.0.1'], 'six.example.com': 'fd00::1', 'mapped.example.com': '::ffff:127.0.0.1', 'good.example.com': '93.184.216.34' }) }); p = await startApp({ X402_ENABLED: 'true' }); }, { timeout: 400_000 });
after(async () => { await a?.stop(); await p?.stop(); });
beforeEach(async () => { for (const x of [a, p]) { x.redis.state.down = false; await x.redis.db.cmd('FLUSHALL'); x.fac.calls.length = 0; x.out.calls.length = 0; x.fac.answer = () => ({ status: 200, body: { isValid: true, success: true } }); } });

// ---------------------------------------------------------------- MCP
test('MCP: a stranger gets the free tools and nothing else; the refusal says how to get access', async () => {
  const { tools } = (await a.mcp('tools/list')).body.result;
  const ARGS = { address: ADDR, txid: TXID, txHex: '00'.repeat(60), id: '1', pubkey: `02${'a'.repeat(64)}`, chanId: '123456', from: `02${'a'.repeat(64)}`, to: `03${'b'.repeat(64)}`, amount: 5, userId: 'me' };
  const open = [];
  for (const t of tools) {
    await a.redis.db.cmd('FLUSHALL');
    const args = Object.fromEntries((t.inputSchema.required ?? []).map((k) => [k, ARGS[k]]));
    const r = await a.tool(t.name, args);
    if (!r.isError) open.push(t.name); else { assert.match(r.out, /needs a BTCFi API key/); assert.match(r.out, /aiindigo\.com\/contact/); }
  }
  assert.deepEqual(open, ['btcfi_health', 'btcfi_api_index']);
  assert.ok(!a.out.calls.some((c) => c.url?.endsWith('/api/tx')), 'nothing was broadcast');
});
test('MCP: with an own key the call works and counts once on that key', async () => {
  const k = await a.key('free'); const day = new Date().toISOString().slice(0, 10);
  const r = await a.tool('btcfi_get_fees', {}, X(k.key)); assert.equal(r.isError, false); assert.match(r.out, /fastestFee/);
  assert.equal(await a.redis.db.cmd('GET', `apikey:${k.hash}:daily:${day}`), '1');
  assert.equal((await a.tool('btcfi_get_address', { address: ADDR }, { headers: { authorization: `Bearer ${k.key}` } })).isError, false);
  await a.redis.db.cmd('SET', `apikey:${k.hash}:daily:${day}`, '100');
  const full = await a.tool('btcfi_get_fees', {}, X(k.key)); assert.equal(full.isError, true); assert.match(full.out, /Daily quota exceeded/);
  for (const bad of [`btcfi_${'0'.repeat(32)}`, 'x', INTERNAL]) assert.match((await a.tool('btcfi_get_fees', {}, X(bad))).out, /not accepted/);
});
test('MCP: arguments cannot lead the call to another route, with or without a key', async () => {
  const k = await a.key('enterprise');
  for (const [name, args] of [['btcfi_get_tx', { txid: '../payment-test?' }], ['btcfi_get_tx', { txid: `../safe?addr=${ADDR}&x=` }], ['btcfi_get_tx', { txid: '..%2f..%2fadmin' }], ['btcfi_get_address', { address: `${ADDR}/../../../../api/admin/stats` }],
    ['btcfi_get_block', { id: '1?x=1' }], ['btcfi_get_block', { id: { toString: 1 } }], ['btcfi_get_latest_blocks', { limit: '5&x=1' }], ['btcfi_portfolio_get', { userId: '..' }], ['btcfi_portfolio_get', { userId: '../webhooks' }], ['btcfi_lightning_channel', { chanId: '12345/../../safe' }],
    ['btcfi_get_fees', { x: 1 }], ['btcfi_batch_query', { addresses: 'x' }], ['btcfi_broadcast_tx', { txHex: 'zz' }]]) {
    for (const o of [{}, X(k.key)]) { const r = await a.tool(name, args, o); assert.equal(r.isError, true, `${name} ${JSON.stringify(args)}: ${r.out.slice(0, 80)}`); assert.doesNotMatch(r.out, /"environment"|transactionsLookedAt/); }
  }
});
test('MCP: limits for one visitor and for all without a key; closed when the counters cannot be read', async () => {
  let ok = 0; for (let i = 0; i < 12; i++) if (!(await a.tool('btcfi_api_index', {}, { ip: '203.0.113.9' })).isError) ok++;
  assert.equal(ok, 10);
  assert.equal((await a.tool('btcfi_api_index')).isError, false, 'somebody else is not stopped');
  await a.redis.db.cmd('SET', 'limit:mcp:free:m', '60', 'EX', '60');
  assert.match((await a.tool('btcfi_api_index')).out, /free part is busy/);
  a.redis.state.down = true;
  assert.match((await a.tool('btcfi_api_index')).out, /cannot check your limits/);
  assert.equal((await a.mcp('tools/list')).status, 200);
});
test('MCP: broken messages get a clean answer', async () => {
  for (const b of ['null', '[]', '"x"', '{', '5', '{"jsonrpc":"2.0"}', '{"jsonrpc":"2.0","id":{"a":1},"method":5}']) { const r = await a.call('/api/mcp', { method: 'POST', body: b, headers: { 'content-type': 'application/json' } }); assert.equal(r.status, 400, b); assert.equal(r.body.jsonrpc, '2.0'); }
  assert.equal((await a.call('/api/mcp', { method: 'POST', body: `"${'x'.repeat(300_000)}"` })).status, 413);
  assert.equal((await a.mcp('tools/call', { name: 'constructor' })).body.error.code, -32602);
  const n = await a.call('/api/mcp', { json: { jsonrpc: '2.0', method: 'notifications/initialized' } }); assert.deepEqual([n.status, n.text], [202, '']);
  assert.equal((await a.call('/api/mcp', { headers: { accept: 'text/event-stream' } })).status, 405);
});
test('MCP: the real client of the MCP kit connects, lists and calls', async () => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js'); const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const c = new Client({ name: 't', version: '1' }); await c.connect(new StreamableHTTPClientTransport(new URL(`${a.base}/api/mcp`)));
  const { tools } = await c.listTools(); assert.equal(tools.length, 25); assert.equal(c.getServerVersion().version, '3.1.0');
  assert.equal((await c.callTool({ name: 'btcfi_health', arguments: {} })).isError, false); await c.close();
});
test('MCP: nothing on the list that is not real, and no price that nobody pays', async () => {
  const { tools } = (await a.mcp('tools/list')).body.result; const s = JSON.stringify(tools);
  assert.doesNotMatch(s, /zk_|rune|staking|solv|taproot|_alert\b(?<!whale_alert)|AI-powered|YARA|Cost:/i);
  assert.equal(tools.filter((t) => /Free, no key/.test(t.description)).length, 2);
});

// ---------------------------------------------------------------- the pay wall
const PAID = ['/api/v1/intelligence/l2', `/api/v1/intelligence/patterns/${ADDR}`, '/api/v1/stream', '/api/v1/intelligence/mining', '/api/v1/block/latest', `/api/v1/tx/${TXID}`, `/api/v1/address/${ADDR}/utxos`, '/api/v1/price', '/api/v1/eth/gas'];
test('payments off: without a key 401 and how to get one, no price and no word about payments', async () => {
  for (const path of PAID) for (const headers of [{}, { 'x-payment': payment() }, { 'x-payment-retry': `retry_${'a'.repeat(64)}` }]) {
    const r = await a.call(path, { headers }); assert.equal(r.status, 401, path); assert.match(r.text, /aiindigo\.com\/contact/); assert.doesNotMatch(r.text, /x402|USDC|\$0|pay/i);
    for (const h of r.headers.keys()) assert.doesNotMatch(h, /^x-payment|peac/);
  }
  assert.equal((await a.call('/api/v1/tx/broadcast', { json: { txHex: '00'.repeat(60) } })).status, 401); assert.deepEqual(a.fac.calls, []); assert.ok(!a.out.calls.some((c) => c.url?.endsWith('/api/tx')));
  for (const path of ['/.well-known/x402-manifest.json', '/.well-known/x402-discovery.json']) assert.equal((await a.call(path)).status, 404);
  for (const path of ['/', '/docs', '/safe', '/llms.txt', '/openapi.json', '/.well-known/peac.txt', '/api/v1', '/api/health', '/api/v1/agent-skills', '/api/v1/agent-skills?format=summary', '/api/mcp', '/api/v1/fees', '/api/v1/intelligence/whales']) {
    const r = await a.call(path); assert.equal(r.status, 200, path); const words = r.text.replace(/<script[\s\S]*?<\/script>/g, '');
    assert.doesNotMatch(words, /x402|USDC|micropay|X-Payment|\$0\.0\d|zero[- ]fee|\bstak(?:e|ing)\b|zero-knowledge|\bZK\b|\bsolv(?:btc)?\b|\brunes?\b|YARA|\bMVRV\b|\bSOPR\b|\bNUPL\b|\bHODL\b|buy.?sell|accumulat|bullish|sentiment|cost basis|unrealized|10,000\+|25,000\+|500\/min|\brisk (?:score|analy)|threat|wash trading|layering|confidence|AI[- ]powered|entity|taproot asset|overallScore|appears? clean/i, path);
  }
});
test('payments on: 402 with the real price and our receiver on Base, nothing for Solana', async () => {
  for (const path of PAID) { const r = await p.call(path); assert.equal(r.status, 402, path); assert.equal(r.body.paymentRequirements.payTo, PAY_TO); assert.equal(Number(r.headers.get('x-payment-amount')) * 1e6, Number(r.body.paymentRequirements.maxAmountRequired)); assert.doesNotMatch(r.text, /solana/i); }
  assert.equal((await p.call(RULES)).body.paymentRequirements.maxAmountRequired, '20000');
  for (const path of ['/.well-known/x402-manifest.json', '/.well-known/x402-discovery.json']) { const r = await p.call(path); assert.equal(r.status, 200); assert.doesNotMatch(r.text, /solana/i); }
});
test('the reads of our own pages and of the extension are free, limited for each visitor, also without Redis', async () => {
  const reads = [['/api/v1/fees', 180], ['/api/v1/mempool', 180], ['/api/v1/intelligence/network', 180], ['/api/v1/intelligence/whales', 180], ['/api/v1/intelligence/fees', 60], [`/api/v1/address/${ADDR}`, 30], [`/api/v1/intelligence/activity/${ADDR}`, 20], [`/api/v1/safe?addr=${ADDR}`, 20]];
  for (const [path, limit] of reads) {
    const ip = '203.0.113.7'; const first = await a.call(path, { ip }); assert.ok([200, 500, 503].includes(first.status), `${path} ${first.status}`); // 500: the stand-in has no data for it
    const route = (await a.redis.db.cmd('KEYS', `limit:free:*${ip}`)).find((k) => k.includes(path.split('?')[0].replace(ADDR, '[addr]'))); assert.ok(route, path); await a.redis.db.cmd('SET', route, String(limit), 'EX', '3600');
    const r = await a.call(path, { ip }); assert.equal(r.status, 429, path); assert.ok(Number(r.headers.get('retry-after')) > 0); assert.match(r.text, /contact/); assert.notEqual((await a.call(path)).status, 429, 'somebody else goes on');
  }
  assert.equal((await a.call(`/api/v1/safe?addr=${ADDR}`)).body.success, true); assert.equal((await a.call('/api/v1/fees', { method: 'POST' })).status, 405);
  a.redis.state.down = true; const seen = []; for (let i = 0; i < 25; i++) seen.push((await a.call(`/api/v1/safe?addr=${ADDR}`, { ip: '203.0.113.70' })).status); assert.equal(seen.filter((s) => s === 200).length, 20); assert.equal(seen.at(-1), 429);
});
test('Redis away: guessing at the admin key stays limited', async () => {
  a.redis.state.down = true; const seen = []; for (let i = 0; i < 130; i++) seen.push((await a.call('/api/admin/stats', { ip: '203.0.113.71', headers: { 'x-admin-key': 'guess' } })).status);
  assert.equal(seen.filter((s) => s === 401).length, 100); assert.equal(seen.at(-1), 429);
});
test('closed: staking, zk, Runes, Solv, market signals, owner names, risk, threat level, routing fee, Taproot. For everybody, with one sentence, and nothing is counted or paid', async () => {
  const k = await a.key('enterprise'); const day = new Date().toISOString().slice(0, 10);
  for (const [path, json] of [['/api/v1/staking/status'], [`/api/v1/staking/status?address=0x${'1'.repeat(40)}`], ['/api/v1/runes'], ['/api/v1/runes/DOG'], ['/api/v1/runes/DOG/holders'], ['/api/v1/runes/DOG/transfers'], ['/api/v1/runes/trending'], ['/api/v1/ordinals'], ['/api/v1/solv/reserves'], ['/api/v1/solv/yield'], ['/api/v1/solv/liquidity'], ['/api/v1/solv/risk'], ['/api/v1/intelligence/mvrv'], ['/api/v1/intelligence/sopr'], ['/api/v1/intelligence/nupl'], ['/api/v1/intelligence/signal'], ['/api/v1/intelligence/hodl-waves'], ['/api/v1/intelligence/history/mvrv'], ['/api/v1/intelligence/history/nupl?days=9'], [`/api/v1/intelligence/entity/${ADDR}`], [`/api/v1/intelligence/risk/${ADDR}`], [`/api/v1/security/threat/${ADDR}`], ['/api/v1/lightning/routing-fee?from=a&to=b&amount=5'], [`/api/v1/taproot/assets/${ADDR}`], [`/api/v1/taproot/assets/${ADDR}/${TXID}`],
    ['/api/v1/zk/balance-proof', {}], ['/api/v1/zk/age-proof', {}], ['/api/v1/zk/membership', {}], ['/api/v1/zk/verify', {}]])
    for (const headers of [{}, { 'x-api-key': k.key }, { 'x-internal-key': INTERNAL }]) { const r = await a.call(path, { headers, ...(json ? { json } : {}) }); assert.equal(r.status, 410, path); assert.match(r.body.error, /^[A-Z][^.]* not offered\.$/); }
  assert.equal(await a.redis.db.cmd('GET', `apikey:${k.hash}:daily:${day}`), null);
  assert.equal((await p.call('/api/v1/solv/risk', { headers: { 'x-payment': payment() } })).status, 410); assert.deepEqual(p.fac.calls, []);
});
test('no such address and wrong method: said before a call is counted or a payment is taken', async () => {
  const k = await a.key(); const day = new Date().toISOString().slice(0, 10);
  assert.deepEqual([(await a.call('/api/v1/nothing', X(k.key))).status, (await a.call('/api/v1/fees/x', X(k.key))).status, (await a.call('/api/v1/fees', { method: 'DELETE', ...X(k.key) })).status], [404, 404, 405]); assert.equal(await a.redis.db.cmd('GET', `apikey:${k.hash}:daily:${day}`), null);
  for (const [path, method] of [['/api/v1/nothing', 'GET'], ['/api/v1/fees', 'POST'], ['/api/v1/block/latest', 'HEAD']]) await p.call(path, { method, headers: { 'x-payment': payment() } });
  assert.deepEqual(p.fac.calls, []);
});
const payment = (o = {}, auth = {}) => { const t = Math.floor(Date.now() / 1000); return Buffer.from(JSON.stringify({ x402Version: 1, scheme: 'exact', network: 'base', ...o, payload: { signature: '0x1', authorization: { from: `0x${'1'.repeat(40)}`, to: PAY_TO, value: '20000', validAfter: String(t - 60), validBefore: String(t + 300), nonce: `0x${[...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')}`, ...auth } } })).toString('base64'); };
const RULES = `/api/v1/intelligence/patterns/${ADDR}`;
const buy = (x, path = RULES, o = {}) => p.call(path, { ...o, headers: { 'x-payment': x, ...o.headers } });
test('a payment opens one request, is collected before the answer, and works once, also ten times at the same moment', async () => {
  const one = payment(); const r = await buy(one); assert.equal(r.status, 200); assert.ok(r.headers.get('x-peac-receipt'));
  assert.deepEqual(p.fac.calls.map((c) => c.path), ['/verify', '/settle']); assert.equal(p.fac.calls[0].body.paymentRequirements.maxAmountRequired, '20000');
  assert.equal((await buy(one)).body.reason, 'payment_already_used'); assert.equal((await buy(one, '/api/v1/intelligence/mining')).status, 402);
  const q = payment(); const all = await Promise.all(Array.from({ length: 10 }, () => buy(q))); assert.equal(all.filter((x) => x.status === 200).length, 1);
});
test('a payment with the wrong receiver, amount, network, time or form is refused before anybody is asked', async () => {
  const t = Math.floor(Date.now() / 1000);
  for (const one of [payment({}, { to: `0x${'2'.repeat(40)}` }), payment({}, { value: '10000' }), payment({}, { value: '20001' }), payment({}, { value: '-1' }), payment({ network: 'base-sepolia' }), payment({ network: 'solana' }), payment({ scheme: 'upto' }), payment({}, { validBefore: String(t - 1) }), payment({}, { validBefore: '99999999999' }), payment({}, { validAfter: String(t + 100) }), payment({}, { nonce: 'x' }), 'aaa', 'bnVsbA==', 'x'.repeat(12_000)]) assert.equal((await buy(one)).status, 402);
  assert.deepEqual(p.fac.calls, []);
});
test('not verified, not collected or nobody there: no access. Only a payment that was not collected may be sent again', async () => {
  const cases = [[() => ({ status: 200, body: { isValid: false } }), true], [() => ({ status: 200, body: { isValid: 'yes' } }), true], [() => ({ status: 500, body: {} }), true], [(u) => ({ status: 200, body: u.endsWith('/verify') ? { isValid: true } : { success: false } }), false], [(u) => (u.endsWith('/verify') ? { status: 200, body: { isValid: true } } : { status: 502, body: {} }), false]];
  for (const [answer, again] of cases) {
    const one = payment(); p.fac.answer = answer; const r = await buy(one); assert.equal(r.status, 402); assert.equal(r.headers.get('x-peac-receipt'), null);
    p.fac.answer = () => ({ status: 200, body: { isValid: true, success: true } }); assert.equal((await buy(one)).status, again ? 200 : 402);
  }
  p.redis.state.down = true; const r = await buy(payment()); assert.ok([402, 503].includes(r.status)); 
});
test('a batch costs what its items cost', async () => {
  const json = { activity: [ADDR, ADDR2], addresses: [ADDR] };
  assert.equal((await buy(payment({}, { value: '10000' }), '/api/v1/batch', { json })).body.reason, 'amount_too_low');
  assert.equal((await buy(payment({}, { value: '50000' }), '/api/v1/batch', { json })).status, 200);
});
test('any text in X-Payment does not lift the limit, on no path, and gives no receipt and no revenue', async () => {
  for (const x of [a, p]) { const seen = new Set(); for (let i = 0; i < 110; i++) seen.add((await x.call('/api/admin/stats', { ip: '203.0.113.5', headers: { 'x-payment': 'x', 'x-admin-key': 'guess' } })).status);
  assert.deepEqual([...seen], [401, 429]); }
  assert.equal((await p.call('/api/v1/fees', { headers: { 'x-payment': 'x' } })).headers.get('x-peac-receipt'), null);
  assert.equal((await p.redis.db.cmd('KEYS', 'revenue*')).length, 0);
});

// ---------------------------------------------------------------- keys
test('API keys work, a wrong one does not, and the daily limit holds for many calls at once', async () => {
  const k = await a.key('free'); const day = new Date().toISOString().slice(0, 10);
  assert.equal((await a.call('/api/v1/block/latest', X(k.key))).status, 200); assert.equal((await a.call('/api/v1/block/latest', { headers: { authorization: `Bearer ${k.key}` } })).status, 200, 'our SDK sends it like this'); assert.equal((await a.call('/api/v1/fees', X(`btcfi_${'9'.repeat(32)}`))).status, 401);
  await a.redis.db.cmd('SET', `apikey:${k.hash}:daily:${day}`, '95');
  const r = await Promise.all(Array.from({ length: 30 }, () => a.call('/api/v1/block/latest', X(k.key)))); assert.equal(r.filter((x) => x.status === 200).length, 5);
});
test('a batch counts one call for each item, and does not go through when they are not left', async () => {
  const k = await a.key('free'); const day = new Date().toISOString().slice(0, 10); const name = `apikey:${k.hash}:daily:${day}`; const json = { addresses: Array(30).fill(ADDR), activity: Array(20).fill(ADDR2) };
  assert.equal((await a.call('/api/v1/batch', { json, ...X(k.key) })).status, 200); assert.equal(await a.redis.db.cmd('GET', name), '50');
  await a.redis.db.cmd('SET', name, '60'); const r = await a.call('/api/v1/batch', { json, ...X(k.key) }); assert.deepEqual([r.status, r.headers.get('x-api-key-remaining')], [429, '40']); assert.equal(await a.redis.db.cmd('GET', name), '60');
});
test('a new key is shown once and stored nowhere; the admin list has previews only; revoked means closed', async () => {
  const admin = { headers: { 'x-admin-key': ADMIN } };
  const made = (await a.call('/api/admin/api-keys', { json: { tier: 'pro', label: 'x' }, ...admin })).body; assert.match(made.key, /^btcfi_[0-9a-f]{32}$/);
  const old = await a.key('free', 'b');
  const listed = await a.call('/api/admin/api-keys', admin); assert.equal(listed.body.count, 2); for (const k of [made.key, old.key]) assert.ok(!listed.text.includes(k));
  for (const name of await a.redis.db.cmd('KEYS', `apikey:${made.keyHash}*`)) if ((await a.redis.db.cmd('TYPE', name)) === 'hash') assert.ok(!JSON.stringify(await a.redis.db.cmd('HGETALL', name)).includes(made.key));
  assert.equal((await a.call('/api/v1/fees', X(made.key))).status, 200);
  await a.call('/api/admin/api-keys', { method: 'DELETE', body: JSON.stringify({ keyHash: made.keyHash }), ...admin }); assert.equal((await a.call('/api/v1/fees', X(made.key))).status, 401);
  assert.equal((await a.call('/api/admin/api-keys')).status, 401);
});
test('a key holder does not see the revenue of the company', async () => {
  const k = await a.key(); await a.redis.db.cmd('SET', 'revenue_usd:total', '1234.5'); await a.redis.db.cmd('SET', 'revenue_usd:endpoint:signal', '77.25');
  const r = await a.call('/api/v1/api-keys/me', X(k.key)); assert.equal(r.status, 200); assert.doesNotMatch(r.text, /1234\.5|77\.25/); assert.ok(!r.text.includes(k.key));
});

// ---------------------------------------------------------------- data of others
test('a portfolio is only there for the key that made it; old ones are untouched and closed', async () => {
  const [ann, bob] = [await a.key('free', 'a'), await a.key('enterprise', 'b')]; const old = JSON.stringify({ userId: 'ann', addresses: [{ address: ADDR2 }] }); await a.redis.db.cmd('SET', 'portfolio:v2:ann', old);
  const save = (o, addresses = [ADDR]) => a.call('/api/v1/portfolio', { json: { userId: 'ann', addresses }, ...o });
  assert.equal((await save({})).status, 401); assert.equal((await save(X(ann.key))).status, 200); assert.equal((await save(X(ann.key), [ADDR2, ADDR2])).body.data.addresses.length, 2);
  for (const p of ['/api/v1/portfolio/ann', '/api/v1/portfolio/ann/analytics']) {
    assert.equal((await a.call(p, X(ann.key))).status, 200, p); assert.equal((await a.call(p, X(bob.key))).status, 404); assert.equal((await a.call(p)).status, 401);
    assert.equal((await a.call(p, { headers: { 'x-internal-key': INTERNAL } })).status, 401, 'our internal key is no way in either');
  }
  assert.equal((await save(X(bob.key), [ADDR2])).body.data.addresses.length, 1); assert.equal((await a.call('/api/v1/portfolio/ann', X(ann.key))).body.data.addresses.length, 2);
  assert.equal(await a.redis.db.cmd('GET', 'portfolio:v2:ann'), old);
  assert.match((await a.tool('btcfi_portfolio_get', { userId: 'ann' }, X(bob.key))).out, new RegExp(ADDR2)); assert.doesNotMatch((await a.tool('btcfi_portfolio_get', { userId: 'ann' }, X(bob.key))).out, new RegExp(ADDR)); assert.equal((await a.tool('btcfi_portfolio_get', { userId: 'ann' }, X(ann.key))).isError, false);
});
test('alerts belong to a key, not to an address that many people share', async () => {
  const [ann, bob] = [await a.key('free', 'a'), await a.key('free', 'b')]; const ip = '203.0.113.50'; const at = (k) => ({ ip, headers: { 'x-api-key': k.key } });
  const made = await a.call('/api/v1/alerts', { json: { type: 'price_above', threshold: 5 }, ...at(ann) }); assert.equal(made.status, 200);
  assert.equal((await a.call('/api/v1/alerts', at(ann))).body.data.length, 1); assert.equal((await a.call('/api/v1/alerts', at(bob))).body.data.length, 0);
  assert.equal((await a.call(`/api/v1/alerts?id=${made.body.data.id}`, { method: 'DELETE', ...at(bob) })).status, 404); assert.equal((await a.call('/api/v1/alerts', { ip })).status, 401);
});
test('only our scheduler starts the evaluation for everybody, and its answer names nobody', async () => {
  const k = await a.key('enterprise');
  for (const p of ['/api/v1/alerts/evaluate', '/api/v1/webhooks/evaluate']) for (const method of ['GET', 'POST']) {
    assert.equal((await a.call(p, { method, ...X(k.key) })).status, 401); assert.equal((await a.call(p, { method, headers: { 'x-internal-key': INTERNAL } })).status, 401);
    const r = await a.call(p, { method, headers: { authorization: `Bearer ${CRON}` } }); assert.equal(r.status, 200, r.text); assert.ok(!('details' in r.body.data));
  }
});
test('strangers cannot fill the marketplace', async () => {
  assert.equal((await a.call('/api/v1/marketplace', { json: { name: 'x', price: 1 } })).status, 401);
  const k = await a.key(); assert.equal((await a.call('/api/v1/marketplace', { json: { name: 'x'.repeat(5000), price: 1 }, ...X(k.key) })).status, 400);
  assert.equal((await a.call('/api/v1/marketplace', { json: { name: 'x', price: 1 }, ...X(k.key) })).status, 200); assert.equal((await a.call('/api/v1/marketplace', X(k.key))).body.count, 1);
});

// ---------------------------------------------------------------- webhooks to inside addresses
test('a webhook cannot be aimed at inside addresses, by number or by name, now or later', async () => {
  const k = await a.key('pro'); const add = (url) => a.call('/api/v1/webhooks', { json: { url, triggers: [{ type: 'block_mined' }] }, ...X(k.key) });
  const rule = (delivery) => a.call('/api/v1/alerts/rules', { json: { type: 'threshold', metric: 'price', op: '>', value: 1, delivery }, ...X(k.key) });
  for (const u of ['http://good.example.com', 'https://127.0.0.2/', 'https://0/', 'https://[::1]/', 'https://[::ffff:169.254.169.254]/', 'https://169.254.170.2/', 'https://100.64.0.1/', 'https://localhost./', 'https://metadata.google.internal/', 'https://db/', 'https://good.example.com:8443/', 'https://u:p@good.example.com/'])
    { assert.equal((await add(u)).status, 400, u); assert.equal((await rule({ type: 'webhook', url: u, secret: 'secretsecret' })).status, 400, u); }
  // an outside name that leads inside is found when it is used
  const ids = {}; for (const h of ['inside', 'meta', 'mixed', 'six', 'mapped', 'good']) ids[h] = (await add(`https://${h}.example.com/x`)).body.data.id;
  await Promise.all(Object.values(ids).map((webhook_id) => a.call('/api/v1/webhooks/test', { json: { webhook_id }, ...X(k.key) })));
  const sockets = a.out.calls.filter((c) => c.socket); assert.ok(sockets.length > 0 && sockets.every((c) => c.host === 'good.example.com' && c.socket === '93.184.216.34'), JSON.stringify(sockets));
  await a.redis.db.cmd('FLUSHALL'); const k2 = await a.key('pro'); a.out.calls.length = 0;
  assert.equal((await a.call('/api/v1/alerts/rules', { json: { type: 'threshold', metric: 'price', op: '>', value: 1, delivery: { type: 'webhook', url: 'https://meta.example.com/', secret: 'secretsecret' } }, ...X(k2.key) })).status, 201);
  await a.call('/api/v1/alerts/evaluate', { headers: { authorization: `Bearer ${CRON}` } }); assert.ok(!a.out.calls.some((c) => c.host === 'meta.example.com' || c.url?.includes('meta.example.com')));
}, { timeout: 60_000 });
test('an alert by Telegram goes to one person, never to a channel or a group', async () => {
  const k = await a.key('pro'); const rule = (userId) => a.call('/api/v1/alerts/rules', { json: { type: 'threshold', metric: 'price', op: '>', value: 1, delivery: { type: 'telegram', userId } }, ...X(k.key) });
  for (const id of ['@BTCFi_Whales', '-1001234567890', -5, { a: 1 }, '12 34']) assert.equal((await rule(id)).status, 400); assert.equal((await rule('123456789')).status, 201);
});

// ---------------------------------------------------------------- the rest of the doors
test('cron and admin routes, the inner routes and the Telegram route are closed without their secret', async () => {
  for (const p of ['/api/cron/health', '/api/cron/watchlist', '/api/cron/whales', '/api/cron/whales/daily', '/api/cron/whales/weekly', '/api/admin/stats', '/api/admin/revenue', '/api/admin/revenue-v2', '/api/admin/api-keys'])
    for (const headers of [{}, { authorization: 'Bearer ' }, { authorization: 'Bearer undefined' }, { 'x-admin-key': '' }, { 'x-internal-key': '' }]) assert.equal((await a.call(p, { headers })).status, 401, p);
  assert.equal((await a.call('/api/v1/payment-test')).status, 404);
  const tg = (secret) => a.call('/api/telegram/webhook', { json: { no: 'update_id' }, headers: secret === undefined ? {} : { 'x-telegram-bot-api-secret-token': secret } });
  assert.deepEqual([(await tg()).status, (await tg('wrong')).status, (await tg(TG)).status], [403, 403, 400]);
});
test('the address of our Solana service (it can hold a key) and inner error texts stay inside', async () => {
  for (const p of ['/api/v1', '/api/health', `/api/v1/sol/address/${'1'.repeat(32)}`, '/api/v1/sol/address/x', '/api/v1/eth/address/x']) assert.doesNotMatch((await a.call(p)).text, /SECRET-IN-ADDRESS|rpc\.example|api-key/, p);
});
test('CORS: only our own page may read answers from another website', async () => {
  for (const o of ['https://evil.example', 'null']) assert.equal((await a.call('/api/v1', { headers: { origin: o } })).headers.get('access-control-allow-origin'), 'https://btcfi.aiindigo.com');
});
