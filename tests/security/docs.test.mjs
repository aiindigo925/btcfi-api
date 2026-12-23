/** docs/API.md must be what the code offers: every open address, its method, its access and its limit, and every closed one. Needs no build. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { DIR } from './app.mjs';
import { closedText } from '../../src/lib/offer.ts';

const read = (f) => readFileSync(path.join(DIR, f), 'utf8'), curly = (r) => r.replace(/\[(\w+)\]/g, '{$1}');
const doc = read('docs/API.md'), rows = [...doc.matchAll(/^\| (GET|POST|DELETE) \| `([^`]+)` \| ([^|]+) \|/gm)].map((m) => m.slice(1, 4).map((x) => x.trim()));
/** not for the public: our own scheduler, admin, bot and newsletter form */
const OURS = /^\/api\/(admin|cron|telegram|newsletter)(\/|$)|^\/api\/v1\/(payment-test|(alerts|webhooks)\/evaluate)$/;

test('docs/API.md lists every open address of the code with the right access, and nothing else', () => {
  const locked = [...read('src/lib/routes.ts').matchAll(/\['(GET|POST)', '([^']+)'\]/g)].map((m) => `${m[1]} ${m[2]}`);
  const free = new Map([...read('src/lib/free-tier-middleware.ts').matchAll(/route: '([^']+)', perHour: (\d+)/g)].map((m) => [m[1], m[2]])), want = [];
  assert.ok(locked.length > 50 && free.size > 5);
  for (const f of readdirSync(path.join(DIR, 'src/app/api'), { recursive: true }).filter((x) => /(^|[\\/])route\.ts$/.test(x))) {
    const route = `/api/${path.dirname(f).split(path.sep).join('/')}`, code = read(path.join('src/app/api', f));
    if (OURS.test(route) || closedText(route)) continue;
    for (const [, method] of code.matchAll(/^export (?:async function|const) (GET|POST|DELETE|PUT|PATCH)\b/gm)) {
      const key = /requireKey\(|validateApiKey\(/.test(code) && route !== '/api/mcp' && !(route === '/api/v1/marketplace' && method === 'GET');
      want.push([method, curly(route), locked.includes(`${method} ${route}`) ? (free.has(route) ? `free, ${free.get(route)} an hour` : 'API key') : key ? 'API key' : 'free']);
    }
  }
  const sorted = (l) => l.map((x) => x.join(' | ')).sort(); assert.deepEqual(sorted(rows), sorted(want));
});
test('the closed list of docs/API.md is the one of the code', () => {
  const list = [...doc.split('## Closed (410)')[1].matchAll(/^- `([^`]+)`/gm)].map((m) => m[1]);
  assert.deepEqual([...list].sort(), [...read('src/lib/offer.ts').matchAll(/\['(\/api\/v1\/[^']+)', '\w+',/g)].map((m) => m[1]).concat(['mvrv', 'sopr', 'nupl', 'signal', 'history', 'hodl-waves'].map((x) => `/api/v1/intelligence/${x}`)).sort());
  for (const p of list) assert.ok(closedText(p), p);
});
test('the public docs: every link inside the repository leads somewhere', () => {
  for (const f of ['README.md', 'QUICKSTART.md', 'CONTRIBUTING.md', 'SECURITY.md', ...['API', 'ARCHITECTURE', 'SECURITY', 'ROADMAP', 'CHANGELOG'].map((x) => `docs/${x}.md`)]) {
    const t = read(f); for (const [, to] of t.matchAll(/\]\((?!https?:|mailto:|#)([^)#]+)[^)]*\)/g)) assert.ok(existsSync(path.join(DIR, path.dirname(f), to)), `${f}: ${to}`);
  }
});
