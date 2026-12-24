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

// ---------------------------------------------------------------- every text that a visitor of the repository, the site or a registry sees
const walk = (d, out = []) => { for (const e of readdirSync(path.join(DIR, d), { withFileTypes: true })) { const p = d ? `${d}/${e.name}` : e.name; if (e.isDirectory()) { if (!/^(node_modules|\.git|\.next|tests|contracts|docs\/old|examples\/closed|(mcp|sdk)\/(src|dist|node_modules)|src)$/.test(p)) walk(p, out); } else if (/\.(md|txt|xml|json|html|py|js|mjs)$|^\.npmrc$/.test(p) && !/package-lock\.json$|^(tsconfig|vercel)|^scripts\//.test(p)) out.push(p); } return out; };
const PAGES = ['src/app/page.tsx', 'src/app/layout.tsx', 'src/app/docs/page.tsx', 'src/app/safe/page.tsx', 'src/app/safe/layout.tsx', 'src/app/dashboard/page.tsx', 'src/components/WhaleFeed.tsx', 'src/app/.well-known/peac.txt/route.ts', 'src/app/api/v1/route.ts', 'src/app/api/v1/agent-skills/route.ts'];
const files = [...walk(''), ...PAGES], old = [...readdirSync(path.join(DIR, 'docs/old'), { recursive: true }).map((f) => `docs/old/${f}`), ...readdirSync(path.join(DIR, 'examples/closed')).map((f) => `examples/closed/${f}`)].filter((f) => /\.(md|ts)$/.test(f));
/** where a closed or old thing is named on purpose, to say that it is closed or old */
const HISTORY = ['docs/CHANGELOG.md'], CLOSED = ['docs/API.md', 'docs/ARCHITECTURE.md', 'docs/ROADMAP.md', ...HISTORY];

test('the list of public texts is complete', () => {
  for (const f of ['README.md', 'QUICKSTART.md', 'CONTRIBUTING.md', 'SECURITY.md', 'NPM-SUPPLY-CHAIN-POLICY.md', '.npmrc', 'package.json', 'mcp/README.md', 'mcp/server.json', 'mcp/package.json', 'mcp/registry/smithery.json', 'mcp/registry/SUBMISSIONS.md', 'sdk/README.md', 'sdk/package.json', 'hf-space/README.md', 'hf-space/app.py', 'chrome-extension/manifest.json', 'chrome-extension/popup.html', 'public/llms.txt', 'public/openapi.json', 'public/robots.txt', 'public/sitemap.xml', 'docs/API.md', 'examples/read-the-api.mjs']) assert.ok(files.includes(f), f);
});
test('no offer of what is closed, no old promise, no internal name', () => {
  const closed = /\bzk\b|zero[- ]knowledge|\brunes?\b|ordinals|\bsolv\b|solvbtc|\bstak(?:e|ing)\b|taproot|\bx402\b|micropayment|\bmvrv\b|\bsopr\b|\bnupl\b|risk (?:score|analy|assess)|threat (?:level|analy|detect)|entity (?:name|lookup|label)|buy signal|sell signal|\b(?:buy|sell)\b.{0,20}\bsignal/i;
  const promise = /AI[- ]powered|confidence|wash trading|\bYARA\b|appears? clean|is (?:my|your) (?:bitcoin|btc) safe|safety check|coming (?:soon|to)|never miss|enterprise-grade|99\.9|\d+\+ (?:endpoints|tools|users|developers)|\$0\.0\d/i;
  const inside = /\bPM2\b|tunnel|\b3400\b|\(Ai\b|sentinel|npq|llamarpc|rpc\.ankr|cloudflare-eth|polygon-rpc/i;
  for (const f of files) { const t = read(f).replace(/src\/lib\/[\w-]+\.ts/g, '');
    if (!CLOSED.includes(f) && !/^src\/app\/api\/v1\/(agent-skills\/)?route\.ts$/.test(f) && f !== 'src/data/x402-manifest.json') assert.doesNotMatch(t, closed, f);
    if (!HISTORY.includes(f) && !f.endsWith('/v1/route.ts')) assert.doesNotMatch(t, promise, f);
    assert.doesNotMatch(t, inside, f); }
});
test('counts, install lines and headers are the ones of today', () => {
  const tools = [...read('src/lib/mcp-tools.ts').matchAll(/(?:get\(|\{ name: )'(btcfi_\w+)'/g)].length;
  for (const f of files.filter((x) => !HISTORY.includes(x))) { const t = read(f);
    for (const [all, n] of t.matchAll(/\b(\d+) (?:MCP )?tools\b/g)) assert.ok(Number(n) === tools || (f === 'mcp/README.md' && /older version/.test(t) && n === '27'), `${f}: ${all}`);
    assert.doesNotMatch(t, /\b\d{2,} (?:endpoints|methods|commands)\b/, f);
    assert.doesNotMatch(t, /(?:npx|npm (?:i|install|add)|yarn add|pnpm add)\s+(?:-\S+\s+)*@aiindigo/, f);
    assert.doesNotMatch(t, /X-BTCFI-KEY|[?&]api[_-]?key=|x-payment\b/i, f); }
  assert.doesNotMatch(read('package.json'), /"lint": "eslint/); for (const [, s] of ['README.md', 'CONTRIBUTING.md', 'NPM-SUPPLY-CHAIN-POLICY.md', 'QUICKSTART.md'].flatMap((f) => [...read(f).matchAll(/npm run ([\w:-]+)/g)])) assert.ok(JSON.parse(read('package.json')).scripts[s], `npm run ${s}`);
});
test('one version number everywhere', () => {
  const v = JSON.parse(read('package.json')).version, lock = JSON.parse(read('package-lock.json'));
  assert.deepEqual([lock.version, lock.packages[''].version, JSON.parse(read('public/openapi.json')).info.version, /^## v([\d.]+)/m.exec(read('docs/CHANGELOG.md'))[1], /version-([\d.]+)-blue/.exec(read('README.md'))[1], ...['src/app/api/health/route.ts', 'src/app/api/v1/route.ts'].map((f) => /version: '([\d.]+)'/.exec(read(f))[1]), /softwareVersion: '([\d.]+)'/.exec(read('src/app/layout.tsx'))[1], /· v([\d.]+)/.exec(read('src/app/docs/page.tsx'))[1]], Array(9).fill(v));
});
test('how to add the MCP server: hosted address and key header for each program, and every example is good JSON', () => {
  const t = read('mcp/README.md'), CLI = 'claude mcp add --transport http btcfi https://btcfi.aiindigo.com/api/mcp --header "X-API-Key: btcfi_your_key"';
  for (const f of ['mcp/README.md', 'README.md', 'QUICKSTART.md']) assert.ok(read(f).includes(CLI), f); for (const who of ['Claude Code', 'Cursor', 'VS Code', 'Claude on the web']) assert.ok(t.includes(who) && read('src/app/docs/page.tsx').includes(who), who);
  const json = [...t.matchAll(/```json\n([^]*?)```/g)].map((m) => JSON.parse(m[1])); assert.equal(json.length, 3);
  for (const j of json) { const s = (j.mcpServers ?? j.servers).btcfi; assert.equal(s.url, 'https://btcfi.aiindigo.com/api/mcp'); assert.ok(s.headers['X-API-Key']); }
});
test('every old text says in its first line that it is old and where the new one is', () => {
  assert.ok(old.length >= 15, String(old.length)); for (const f of old) { const first = read(f).split('\n')[0]; assert.match(first, /Old, not true any more, see /, f); for (const [, to] of first.matchAll(/\]\(([^)]+)\)/g)) assert.ok(existsSync(path.join(DIR, path.dirname(f), to)), `${f}: ${to}`); }
});
test('every link inside the repository leads somewhere, also from the pages', () => {
  for (const f of files.filter((x) => x.endsWith('.md'))) for (const [, to] of read(f).matchAll(/\]\((?!https?:|mailto:|#)([^)#]+)[^)]*\)/g)) assert.ok(existsSync(path.join(DIR, path.dirname(f), to)), `${f}: ${to}`);
  for (const f of files) for (const [, to] of read(f).matchAll(/github\.com\/aiindigo925\/btcfi-api\/blob\/main\/([\w./-]+)/g)) assert.ok(existsSync(path.join(DIR, to)), `${f}: ${to}`);
  const t = read('src/app/docs/page.tsx'), nav = /\{\[('Quick Start'[^\]]+)\]/.exec(t)[1].split(',').map((x) => x.trim().slice(1, -1).toLowerCase().replace(/ /g, '-')); for (const id of nav) assert.ok(t.includes(`id="${id}"`), `#${id}`);
  for (const [, p] of read('public/sitemap.xml').matchAll(/<loc>https:\/\/btcfi\.aiindigo\.com\/?([^<]*)<\/loc>/g)) assert.ok(existsSync(path.join(DIR, 'src/app', p, 'page.tsx')), p);
});
test('settings go into .env.local, no plan has a price, and no built files are in the repository', () => {
  for (const f of ['README.md', 'CONTRIBUTING.md']) assert.doesNotMatch(read(f), /\.env\.example \.env(?!\.local)|Edit \.env /, f);
  for (const f of ['src/lib/api-keys.ts', 'src/app/dashboard/analytics/page.tsx', 'src/app/dashboard/api-keys/page.tsx', ...files.filter((x) => !HISTORY.includes(x))]) assert.doesNotMatch(read(f), /\$ ?(?:29|299)\b|monthlyPrice: \d|\/mo\b|Projected/, f);
  assert.match(read('.gitignore'), /^mcp\/dist\/$[\s\S]*^sdk\/dist\/$/m);
});
