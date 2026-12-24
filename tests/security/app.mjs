/** Starts the built app (next start) in `dir` with stand-ins only, and gives helpers to call it. */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { freePort, startFacilitator, startOutside, startRedis } from './standins.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DIR = process.env.APP_DIR || path.resolve(HERE, '../..');
export const INTERNAL = 'test-internal-key', ADMIN = 'test-admin-key', CRON = 'test-cron-key', TG = 'test-telegram-secret';

export let buildLog = '';
export async function startApp(extra = {}, dir = DIR) {
  const redis = await startRedis(), fac = await startFacilitator(), out = await startOutside(), port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const env = {
    PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
    NODE_OPTIONS: `--require ${path.join(HERE, 'preload.cjs')}`, TEST_OUTSIDE_URL: out.url,
    UPSTASH_REDIS_REST_URL: redis.url, UPSTASH_REDIS_REST_TOKEN: 'test', INTERNAL_API_KEY: INTERNAL, ADMIN_API_KEY: ADMIN, CRON_SECRET: CRON,
    TELEGRAM_BOT_TOKEN: '1:test', TELEGRAM_SECRET_TOKEN: TG, PEAC_SIGNING_KEY: 'test-peac', TEST_OWN_PORT: String(port), X402_ENABLED: 'false', // as at the go-live; tests of the payments switch it on
   
    X402_FACILITATOR_URL: fac.url, NLX402_URL: `${fac.url}/sol`, SOLANA_RPC_URL: 'https://rpc.example/?api-key=SECRET-IN-ADDRESS', ...extra,
  };
  for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
  const next = path.join(dir, 'node_modules/next/dist/bin/next');
  if (!existsSync(path.join(dir, '.next/BUILD_ID'))) {
    // with the stand-ins too: the home page asks for prices while it is built
    let text = '';
    const status = await new Promise((done) => { const b = spawn(process.execPath, [next, 'build'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] }); b.stdout.on('data', (d) => { text += d; }); b.stderr.on('data', (d) => { text += d; }); b.on('exit', done); });
    if (status !== 0) throw new Error(`build failed\n${text}`);
    buildLog = text;
  }
  const proc = spawn(process.execPath, [next, 'start', '-p', String(port), '-H', '127.0.0.1'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; proc.stdout.on('data', (d) => { log += d; }); proc.stderr.on('data', (d) => { log += d; });
  for (let i = 0; ; i++) { if (log.includes('Ready')) break; if (i > 150 || proc.exitCode !== null) throw new Error(`no start\n${log}`); await new Promise((r) => setTimeout(r, 100)); }
  let ip = 0;
  /** every call comes from a new visitor unless `ip` is given */
  const call = async (p, { ip: from, json, ...o } = {}) => {
    const headers = { 'x-forwarded-for': from ?? `198.51.${Math.floor(++ip / 250)}.${ip % 250}`, ...o.headers };
    if (json !== undefined) { headers['content-type'] = 'application/json'; o.method ??= 'POST'; o.body = JSON.stringify(json); }
    const r = await fetch(base + p, { ...o, headers, redirect: 'manual' });
    const text = await r.text(); let body = null; try { body = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, headers: r.headers, body, text };
  };
  const mcp = (method, params, o = {}) => call('/api/mcp', { json: { jsonrpc: '2.0', id: 1, method, params }, ...o });
  const tool = async (name, args = {}, o = {}) => { const r = await mcp('tools/call', { name, arguments: args }, o); return { ...r, isError: !!r.body?.result?.isError || !!r.body?.error, out: r.body?.result?.content?.[0]?.text ?? r.body?.error?.message ?? r.text }; };
  /** an API key as the admin route stores it */
  const key = async (tier = 'free', n = 'a') => {
    const k = `btcfi_${n.repeat(32).slice(0, 32)}`, h = createHash('sha256').update(k).digest('hex');
    await redis.db.cmd('HSET', `apikey:${h}`, 'key', k, 'tier', tier, 'label', 'test', 'created', '2026-01-01T00:00:00Z', 'expires', '', 'active', process.env.TEST_ACTIVE ?? 'true'); // TEST_ACTIVE='"true"' makes the keys work on the old code too, to see what is behind them
    await redis.db.cmd('SADD', 'apikey:index', h);
    return { key: k, hash: h };
  };
  return { base, call, mcp, tool, key, redis, fac, out, log: () => log, stop: async () => { proc.kill(); await new Promise((r) => proc.once('exit', r)); redis.stop(); fac.stop(); out.stop(); } };
}
