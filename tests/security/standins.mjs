/**
 * Stand-ins for the attack test (2026-12-24). Nothing here talks to a live address:
 *   - Upstash: a small REST server in front of a private redis-server, so the real @upstash/redis client runs;
 *   - x402 facilitator: /verify and /settle with answers that the test sets;
 *   - every other outside host: preload.cjs replaces fetch, http(s) requests and DNS inside the app and records what was asked.
 */
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const readBody = (req) => new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c).toString('utf8'))); });

/** The few lines of the Redis protocol that are needed. */
function redisClient(port) {
  const sock = net.connect(port, '127.0.0.1');
  let buf = Buffer.alloc(0);
  const waiting = [];
  const parse = (i) => {
    const e = buf.indexOf('\r\n', i);
    if (e < 0) return null;
    const t = String.fromCharCode(buf[i]), line = buf.toString('utf8', i + 1, e);
    if (t === '+') return [line, e + 2];
    if (t === '-') return [new Error(line), e + 2];
    if (t === ':') return [Number(line), e + 2];
    if (t === '$') { const n = Number(line); if (n < 0) return [null, e + 2]; if (buf.length < e + 4 + n) return null; return [buf.toString('utf8', e + 2, e + 2 + n), e + 4 + n]; }
    const n = Number(line); if (n < 0) return [null, e + 2];
    const out = []; let at = e + 2;
    for (let k = 0; k < n; k++) { const r = parse(at); if (!r) return null; out.push(r[0]); at = r[1]; }
    return [out, at];
  };
  sock.on('data', (d) => { buf = Buffer.concat([buf, d]); for (;;) { if (!buf.length) break; const r = parse(0); if (!r) break; buf = buf.subarray(r[1]); waiting.shift()(r[0]); } });
  return {
    cmd: (...a) => new Promise((ok) => { waiting.push(ok); sock.write(`*${a.length}\r\n` + a.map((x) => { const b = Buffer.from(String(x)); return `$${b.length}\r\n${b.toString('utf8')}\r\n`; }).join('')); }),
    end: () => sock.destroy(),
  };
}

export async function startRedis() {
  const dir = mkdtempSync(path.join(tmpdir(), 'btcfi-redis-'));
  const port = await freePort();
  const proc = spawn('redis-server', ['--port', String(port), '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no', '--dir', dir], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { const ok = await new Promise((r) => { const s = net.connect(port, '127.0.0.1', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); }); if (ok) break; await new Promise((r) => setTimeout(r, 100)); }
  const db = redisClient(port);
  const state = { down: false, log: [] };
  // the real service gives texts in base64 when the client asks for it, and the client always decodes them
  const enc = (x) => (typeof x === 'string' && x !== 'OK' ? Buffer.from(x).toString('base64') : Array.isArray(x) ? x.map(enc) : x);
  const one = async (c) => { state.log.push(c.map(String)); const r = await db.cmd(...c.map((x) => (typeof x === 'object' ? JSON.stringify(x) : x))); return r instanceof Error ? { error: r.message } : { result: enc(r) }; };
  const server = http.createServer(async (req, res) => {
    const body = JSON.parse((await readBody(req)) || '[]');
    if (state.down) { res.writeHead(500, { 'content-type': 'application/json' }); return res.end('{"error":"down"}'); }
    const out = Array.isArray(body[0]) ? await Promise.all(body.map(one)) : await one(body);
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out));
  });
  const http1 = await freePort();
  await new Promise((r) => server.listen(http1, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${http1}`, db, state, stop: () => { server.close(); server.closeAllConnections(); db.end(); proc.kill(); rmSync(dir, { recursive: true, force: true }); } };
}

/** `answer(path, body)` can be replaced by the test. */
export async function startFacilitator() {
  const f = { calls: [], answer: () => ({ status: 200, body: { isValid: true, success: true } }) };
  const server = http.createServer(async (req, res) => {
    const body = JSON.parse((await readBody(req)) || '{}');
    f.calls.push({ path: req.url, body });
    const a = await f.answer(req.url, body);
    res.writeHead(a.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(a.body));
  });
  const port = await freePort();
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return Object.assign(f, { url: `http://127.0.0.1:${port}`, stop: () => { server.close(); server.closeAllConnections(); } });
}

/** Collects what the app wanted to send to outside hosts. */
export async function startOutside() {
  const calls = [];
  const server = http.createServer(async (req, res) => { calls.push(JSON.parse(await readBody(req))); res.end('ok'); });
  const port = await freePort();
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { calls, url: `http://127.0.0.1:${port}`, stop: () => { server.close(); server.closeAllConnections(); } };
}
