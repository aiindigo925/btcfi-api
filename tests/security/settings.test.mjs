/** What happens when a setting is missing or wrong, the bot on the Mac, and the tool for old portfolios. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DIR, INTERNAL, startApp } from './app.mjs';
import { freePort, startRedis } from './standins.mjs';

test('DEV_MODE_BYPASS does nothing in production', { timeout: 60_000 }, async () => {
  const a = await startApp({ DEV_MODE_BYPASS: 'true', X402_ENABLED: 'true' });
  try { const p = Buffer.from(JSON.stringify({ x402Version: 1 })).toString('base64'); assert.equal((await a.call('/api/v1/batch', { json: { prices: true }, headers: { 'x-payment': p } })).status, 402); assert.equal((await a.call('/api/v1/tx/broadcast', { json: { txHex: '00'.repeat(60) }, headers: { 'x-payment': 'aaa' } })).status, 402); } finally { await a.stop(); }
});
test('without secrets every door is closed, not open', { timeout: 60_000 }, async () => {
  const a = await startApp({ TELEGRAM_SECRET_TOKEN: undefined, CRON_SECRET: undefined, ADMIN_API_KEY: undefined, INTERNAL_API_KEY: undefined });
  try {
    assert.equal((await a.call('/api/telegram/webhook', { json: { no: 1 } })).status, 503);
    for (const p of ['/api/cron/health', '/api/cron/whales', '/api/cron/watchlist', '/api/v1/webhooks/evaluate', '/api/v1/alerts/evaluate', '/api/admin/stats', '/api/admin/revenue', '/api/admin/revenue-v2', '/api/admin/api-keys'])
      for (const h of [{}, { authorization: 'Bearer undefined' }, { authorization: 'Bearer ' }, { 'x-admin-key': 'undefined' }, { 'x-internal-key': 'undefined' }]) { const s = (await a.call(p, { headers: h })).status; assert.ok([401, 503].includes(s), `${p} ${s}`); }
    const k = await a.key(); assert.equal((await a.tool('btcfi_get_fees', {}, { headers: { 'x-api-key': k.key } })).isError, false, 'MCP needs no internal key any more');
  } finally { await a.stop(); }
});
test('payments on: MCP still wants a key, and the data of people still theirs', { timeout: 60_000 }, async () => {
  const a = await startApp({ X402_ENABLED: 'true' });
  try { assert.equal((await a.tool('btcfi_get_fees')).isError, true); assert.equal((await a.tool('btcfi_health')).isError, false); assert.equal((await a.call('/api/v1/portfolio/ann')).status, 401); assert.equal((await a.call('/api/v1/webhooks')).status, 401); } finally { await a.stop(); }
});

const ask = (host, port, { path: p = '/webhook', method = 'POST', secret, body = '{"update_id":1}' } = {}) => new Promise((ok) => {
  const r = http.request({ host, port, path: p, method, timeout: 2000, headers: secret ? { 'x-telegram-bot-api-secret-token': secret } : {} }, (res) => { res.resume(); res.on('end', () => ok(res.statusCode)); });
  r.on('error', (e) => ok(e.code)); r.on('timeout', () => r.destroy(Object.assign(new Error('timeout'), { code: 'TIMEOUT' }))); r.end(method === 'POST' ? body : undefined);
});
const startBot = async (env) => {
  const port = await freePort();
  const p = spawn(process.execPath, ['--import', path.join(import.meta.dirname, 'ts-hook.mjs'), 'scripts/telegram-bot-webhook.ts'], { cwd: DIR, stdio: 'pipe', env: { PATH: process.env.PATH, PORT: String(port), NODE_OPTIONS: `--require ${path.join(import.meta.dirname, 'preload.cjs')}`, TEST_OUTSIDE_URL: 'http://127.0.0.1:9', UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:9', UPSTASH_REDIS_REST_TOKEN: 'x', TELEGRAM_BOT_TOKEN: '1:test', ...env } });
  let log = ''; p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; }); const exit = new Promise((r) => p.once('exit', r));
  for (let i = 0; i < 100 && p.exitCode === null && !/Webhook server on/.test(log); i++) await new Promise((r) => setTimeout(r, 100));
  return { port, log: () => log, code: () => p.exitCode, stop: async () => { p.kill(); await exit; } };
};
test('the bot on the Mac: only this machine, only with the secret, and still reachable as localhost', { timeout: 40_000 }, async () => {
  const b = await startBot({ TELEGRAM_SECRET_TOKEN: 'a-good-secret-for-the-test' });
  try {
    for (const host of ['127.0.0.1', 'localhost']) assert.equal(await ask(host, b.port, { path: '/health', method: 'GET' }), 200, b.log());
    assert.deepEqual([await ask('localhost', b.port), await ask('localhost', b.port, { secret: 'wrong' }), await ask('localhost', b.port, { secret: 'a-good-secret-for-the-test', body: '{}' })], [403, 403, 400]);
    assert.match(b.log(), /Webhook server on 127\.0\.0\.1:/);
    // on every other address of this machine nothing answers: refused, or silence (the firewall of a Mac in stealth mode, a VPN card)
    for (const i of Object.values(networkInterfaces()).flat().filter((x) => x.family === 'IPv4' && !x.internal)) { const got = await ask(i.address, b.port, { path: '/health', method: 'GET' }); assert.notEqual(typeof got, 'number', `the bot answered on a network card: ${got}`); }
  } finally { await b.stop(); }
});
test('the bot refuses to start without a secret', { timeout: 40_000 }, async () => {
  for (const s of [undefined, '', 'has a space']) { const b = await startBot(s === undefined ? {} : { TELEGRAM_SECRET_TOKEN: s }); try { assert.equal(b.code(), 1); assert.match(b.log(), /does not start without it/); } finally { if (b.code() === null) await b.stop(); } }
});
test('a real message reaches the bot code, with the right secret only', async () => {
  if (process.env.APP_DIR) return;
  const { botServer } = await import('../../scripts/telegram-bot-server.ts'); const got = []; const s = botServer('s3cret', async (u) => { got.push(u); throw new Error('test: bot fails'); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); const { port } = s.address();
  try { assert.equal(await ask('127.0.0.1', port, { secret: 's3cret', body: '{"update_id":7}' }), 200); assert.equal(await ask('127.0.0.1', port, { secret: 's3cre' }), 403); assert.deepEqual(got, [{ update_id: 7 }]); assert.ok([413, 'EPIPE', 'ECONNRESET'].includes(await ask('127.0.0.1', port, { secret: 's3cret', body: 'x'.repeat(2_000_000) }))); } finally { s.close(); }
});
test('old portfolios: counted, kept, given to their owner; nothing overwritten or deleted', { timeout: 40_000 }, async () => {
  if (process.env.APP_DIR) return;
  const r = await startRedis(); const old = JSON.stringify({ userId: 'ann', addresses: [{ address: 'x' }, { address: 'y' }] }), h = 'a'.repeat(64), c = (...x) => r.db.cmd(...x);
  const run = (...args) => new Promise((ok) => { const p = spawn(process.execPath, [path.join(DIR, 'scripts/portfolio-old.mjs'), ...args], { env: { PATH: process.env.PATH, UPSTASH_REDIS_REST_URL: r.url, UPSTASH_REDIS_REST_TOKEN: 'x' } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('exit', (code) => ok({ code, o })); });
  try {
    await c('SET', 'portfolio:v2:ann', old, 'EX', '864000'); await c('SET', 'portfolio:v2:bob', old); await c('HSET', `apikey:${h}`, 'tier', 'free');
    assert.match((await run()).o, /2 old portfolios\. The first one expires in (9|10) days/);
    await run('--keep'); assert.ok(Number(await c('TTL', 'portfolio:v2:ann')) > 0); await run('--keep', '--apply'); assert.equal(Number(await c('TTL', 'portfolio:v2:ann')), -1);
    assert.equal((await run('--user', 'ann', '--key-hash', h)).code, 0); assert.equal(await c('GET', `portfolio:v3:${h}:ann`), null);
    assert.equal((await run('--user', 'ann', '--key-hash', 'b'.repeat(64), '--apply')).code, 1); assert.equal((await run('--user', 'ann', '--key-hash', h, '--apply')).code, 0);
    assert.equal(await c('GET', `portfolio:v3:${h}:ann`), old); assert.equal(await c('GET', 'portfolio:v2:ann'), old); assert.equal((await run('--user', 'ann', '--key-hash', h, '--apply')).code, 1);
  } finally { r.stop(); }
});
