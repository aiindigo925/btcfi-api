/** The second lock with the first one taken away, the notes for "paid but no answer", and the tool that forgets readable keys. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DIR, INTERNAL, startApp } from './app.mjs';
import { freePort } from './standins.mjs';

const ADDR = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', FROM = `0x${'1'.repeat(40)}`, PAY_TO = '0xA6Bba2453673196ae22fb249C7eA9FA118a87150';
const listed = [...readFileSync(path.join(DIR, 'src/lib/routes.ts'), 'utf8').matchAll(/\['(GET|POST)', '([^']+)'\]/g)].map((m) => `${m[1]} ${m[2]}`).sort();
const files = readdirSync(path.join(DIR, 'src/app/api'), { recursive: true }).filter((f) => f.endsWith('route.ts'));

test('every route that is not behind the lock is on the short list of open ones; the list for the middleware is the same as the locks', () => {
  const locked = [], open = [];
  for (const f of files) {
    const t = readFileSync(path.join(DIR, 'src/app/api', f), 'utf8'), route = `/api/${path.dirname(f)}`;
    const l = [...t.matchAll(/export const (GET|POST) = locked\('([^']+)'/g)]; for (const m of l) { assert.equal(m[2], route); locked.push(`${m[1]} ${route}`); }
    if (/export (async )?function (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)|export const (GET|POST|PUT|PATCH|DELETE) = (?!locked)/.test(t)) open.push(route);
  }
  assert.deepEqual(locked.sort(), listed);
  assert.deepEqual(open.sort(), ['/api/admin/api-keys', '/api/admin/revenue', '/api/admin/revenue-v2', '/api/admin/stats', '/api/cron/health', '/api/cron/watchlist', '/api/cron/whales', '/api/cron/whales/daily', '/api/cron/whales/weekly', '/api/docs', '/api/health', '/api/mcp', '/api/newsletter', '/api/telegram/webhook', '/api/v1', '/api/v1/agent-skills',
    '/api/v1/alerts', '/api/v1/alerts/evaluate', '/api/v1/alerts/history', '/api/v1/alerts/rules', '/api/v1/alerts/rules/[id]', '/api/v1/api-keys/me', '/api/v1/marketplace', '/api/v1/payment-test', '/api/v1/portfolio', '/api/v1/portfolio/[userId]', '/api/v1/portfolio/[userId]/analytics', '/api/v1/staking/status', '/api/v1/webhooks', '/api/v1/webhooks/evaluate', '/api/v1/webhooks/test'].sort());
});

const pass = (method, p, { t = Date.now(), secret = INTERNAL, paid } = {}) => { const b = Buffer.from(JSON.stringify({ m: method, p, t, ...(paid ? { paid } : {}) })).toString('base64'); return `${b}.${createHmac('sha256', `btcfi-pass:${secret}`).update(b).digest('hex')}`; };
const fill = (r) => r.replace('[addr]', ADDR).replace('[txid]', 'a'.repeat(64)).replace('[id]', '1').replace(/\[\w+\]/g, 'mvrv');

test('with the middleware taken out, every route behind the wall stays shut, payments off and on; only a right pass opens', { timeout: 500_000 }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'btcfi-nomw-'));
  for (const f of ['src', 'public', 'package.json', 'next.config.ts', 'tsconfig.json', 'next-env.d.ts']) cpSync(path.join(DIR, f), path.join(dir, f), { recursive: true });
  symlinkSync(realpathSync(path.join(DIR, 'node_modules')), path.join(dir, 'node_modules'));
  // one that lets everything through and signs nothing, as if a request had gone around it (the MCP server imports the file, so it must exist)
  writeFileSync(path.join(dir, 'src/middleware.ts'), "import { NextResponse, type NextRequest } from 'next/server';\nexport const middleware = async (_: NextRequest) => NextResponse.next();\nexport const config = { matcher: ['/api/:path*'] };\n");
  try {
    for (const on of ['false', 'true']) {
      const a = await startApp({ X402_ENABLED: on }, dir);
      try {
        assert.equal((await a.call('/api/health')).headers.get('x-ratelimit-limit'), null, 'the middleware is really gone');
        let n = 0;
        for (const r of listed) {
          const [method, route] = r.split(' '), p = fill(route), closed = /\/(runes|solv|zk|ordinals|mvrv|sopr|nupl|signal|history|hodl-waves|entity|risk|security|taproot|routing-fee)/.test(route); const o = method === 'POST' ? { json: {} } : {};
          for (const h of [undefined, 'x', 'a.b', pass(method, p, { secret: 'other' }), pass(method, p, { t: Date.now() - 61_000 }), pass(method, p, { t: Date.now() + 60_000 }), pass(method, '/api/v1/fees/x'), pass(method === 'GET' ? 'POST' : 'GET', p), `${pass(method, p)}0`]) {
            const x = await a.call(p, { ...o, headers: h ? { 'x-btcfi-pass': h, 'x-api-key': `btcfi_${'a'.repeat(32)}`, 'x-internal-key': INTERNAL } : {} }); n++;
            assert.equal(x.status, closed ? 410 : on === 'true' ? 402 : 401, `${r} ${h}`);
          }
        }
        assert.equal(n, listed.length * 9); assert.ok(!a.out.calls.some((c) => c.url?.endsWith('/api/tx')));
        assert.equal((await a.call('/api/v1/fees', { headers: { 'x-btcfi-pass': pass('GET', '/api/v1/fees') } })).status, 200);
        for (const p of ['/api/v1/portfolio/me', '/api/v1/webhooks', '/api/v1/alerts', '/api/v1/alerts/rules', '/api/admin/stats', '/api/cron/whales']) assert.equal((await a.call(p)).status, 401, p);
        assert.equal((await a.call('/api/v1/staking/status')).status, 410);
        const k = await a.key(); for (const t of ['btcfi_get_fees', 'btcfi_whale_alert']) { const r = await a.tool(t, {}, { headers: { 'x-api-key': k.key } }); assert.equal(r.isError, true, `${t}: no signed pass, no answer`); assert.doesNotMatch(r.out, /"success": true/); }
      } finally { await a.stop(); }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a pass from outside does not help, and the visitor never sees one', { timeout: 60_000 }, async () => {
  const a = await startApp(); try {
    assert.equal((await a.call('/api/v1/block/latest', { headers: { 'x-btcfi-pass': pass('GET', '/api/v1/block/latest') } })).status, 401);
    const k = await a.key(); const r = await a.call('/api/v1/block/latest', { headers: { 'x-api-key': k.key } }); assert.equal(r.status, 200); assert.ok(![...r.headers].some(([n, v]) => /pass|x-middleware/.test(n) || /pass/.test(v)), JSON.stringify([...r.headers]));
  } finally { await a.stop(); }
});

const nonce = () => `0x${[...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
const payment = (n, value = '20000') => { const t = Math.floor(Date.now() / 1000); return Buffer.from(JSON.stringify({ x402Version: 1, scheme: 'exact', network: 'base', payload: { signature: '0x1', authorization: { from: FROM, to: PAY_TO, value, validAfter: String(t - 60), validBefore: String(t + 300), nonce: n } } })).toString('base64'); };
const topic = (a) => `0x${a.toLowerCase().slice(2).padStart(64, '0')}`;

test('paid but no answer: the note opens the same address once; unclear payments are looked up on the chain', { timeout: 60_000 }, async () => {
  const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', USED = '0x98de503528ee59b575ef0c0a2576a82497bfc029a5685b209e9ec333479b10a5', MOVED = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
  let logs = []; let up = true; const port = await freePort();
  const chain = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; const q = JSON.parse(b); if (!up) { res.writeHead(500); return res.end(); }
    const result = q.method === 'eth_chainId' ? '0x2105' : q.method === 'eth_blockNumber' ? '0x989680' : q.method === 'eth_getLogs' ? logs.filter((l) => l.topics[0] === USED && l.topics[2] === q.params[0].topics[2]).slice(0, 1).map(() => ({ transactionHash: '0xabc' })) : { status: '0x1', logs };
    res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result })); });
  await new Promise((r) => chain.listen(port, '127.0.0.1', r));
  const a = await startApp({ X402_ENABLED: 'true', BASE_RPC_URL: `http://127.0.0.1:${port}` });
  const URL_ = '/api/v1/sol/fees', call = (headers, p = URL_) => a.call(p, { headers }), again = (note, p) => call({ 'x-payment-retry': note }, p);
  const used = (n) => ({ address: USDC, topics: [USED, topic(FROM), n], data: '0x' }), moved = (to, v) => ({ address: USDC, topics: [MOVED, topic(FROM), topic(to)], data: `0x${v.toString(16)}` });
  try {
    // collected, but our source has nothing: a note
    const one = await call({ 'x-payment': payment(nonce(), '10000') }); assert.equal(one.status, 500, one.text); assert.match(one.body.retry, /^retry_[0-9a-f]{64}$/); assert.equal(a.fac.calls.length, 2);
    const other = await again(one.body.retry, '/api/v1/sol/address/11111111111111111111111111111111'); assert.equal(other.status, 402);
    const all = await Promise.all(Array.from({ length: 8 }, () => again(one.body.retry))); assert.equal(all.filter((r) => r.status === 500 && r.body.retry).length, 1, 'opens once, fails again, new note'); assert.equal(a.fac.calls.length, 2, 'nothing is collected twice');
    assert.equal((await again(`retry_${'0'.repeat(64)}`)).status, 402);
    // not clear if collected
    const T = '/api/v1/block/latest', unclear = async (n) => { a.fac.answer = (u) => ({ status: u.endsWith('/verify') ? 200 : 502, body: { isValid: true } }); const r = await call({ 'x-payment': payment(n, '10000') }, T); assert.equal(r.status, 402); return r.body.retry; };
    const n1 = nonce(), note = await unclear(n1); assert.ok(note);
    assert.equal((await again(note, T)).body.reason, 'payment_not_seen_yet'); up = false; assert.equal((await again(note, T)).body.reason, 'payment_not_seen_yet'); up = true;
    logs = [used(n1), moved(PAY_TO, 9999)]; assert.equal((await again(note, T)).status, 402, 'too little'); logs = [used(n1), moved(FROM, 10000)]; assert.equal((await again(note, T)).status, 402, 'to somebody else');
    // many numbers, one payment: only the number right before the payment counts
    const n2 = nonce(), note2 = await unclear(n2); logs = [used(n1), moved(FROM, 0), used(n2), moved(PAY_TO, 10000)]; assert.equal((await again(note, T)).status, 402, 'borrowed payment'); assert.equal((await again(note2, T)).status, 200); assert.equal((await again(note2, T)).status, 402, 'once');
    // Solana is closed
    const s = await a.call(T, { headers: { 'x-payment': Buffer.from('{"network":"solana"}').toString('base64'), 'x-payment-network': 'solana' } }); assert.equal(s.body.reason, 'solana_not_open');
  } finally { await a.stop(); chain.close(); chain.closeAllConnections(); }
});

test('keys-forget: readable keys leave the records, keys go on working, nothing changes without --apply', { timeout: 40_000 }, async () => {
  const a = await startApp(); const c = (...x) => a.redis.db.cmd(...x);
  const run = (...args) => new Promise((ok) => { const p = spawn(process.execPath, [path.join(DIR, 'scripts/keys-forget.mjs'), ...args], { env: { PATH: process.env.PATH, UPSTASH_REDIS_REST_URL: a.redis.url, UPSTASH_REDIS_REST_TOKEN: 'x' } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('exit', () => ok(o)); });
  try {
    const k = await a.key('pro', 'a'), odd = createHash('sha256').update('other').digest('hex'); await c('HSET', `apikey:${odd}`, 'key', 'does-not-fit', 'tier', 'free');
    let o = await run(); assert.match(o, /2 records, 2 with a readable key, 1 that do not fit/); assert.ok(!o.includes(k.key)); assert.equal(await c('HGET', `apikey:${k.hash}`, 'key'), k.key);
    o = await run('--apply'); assert.match(o, /1 cleaned/); assert.equal(await c('HGET', `apikey:${k.hash}`, 'key'), null); assert.equal(await c('HGET', `apikey:${odd}`, 'key'), 'does-not-fit');
    assert.equal((await a.call('/api/v1/block/latest', { headers: { 'x-api-key': k.key } })).status, 200); assert.match(await run('--apply'), /0 cleaned/);
  } finally { await a.stop(); }
});
