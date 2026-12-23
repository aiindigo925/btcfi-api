/** What the lists and our own pages say about the MCP server must be what it really is. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { DIR } from './app.mjs';
const read = (f) => readFileSync(path.join(DIR, f), 'utf8');
const names = [...read('src/lib/mcp-tools.ts').matchAll(/(?:get\(|\{ name: )'(btcfi_\w+)'/g)].map((m) => m[1]);

test('server.json, README and pages name the hosted server, the right tools and the right number', () => {
  const s = JSON.parse(read('mcp/server.json'));
  assert.ok(s.description.length <= 100, 'the MCP list takes at most 100 letters'); assert.ok(!s.packages, 'the old package asks for private keys');
  assert.deepEqual([s.remotes[0].type, s.remotes[0].url, s.version], ['streamable-http', 'https://btcfi.aiindigo.com/api/mcp', read('src/app/api/mcp/route.ts').match(/version: '([\d.]+)'/)[1]]);
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual([...read('mcp/README.md').matchAll(/^\| `(btcfi_\w+)`/gm)].map((m) => m[1]), names);
  for (const f of ['mcp/server.json', 'mcp/README.md', 'mcp/registry/smithery.json', 'README.md', 'public/llms.txt', 'src/app/layout.tsx', 'src/app/docs/page.tsx']) assert.ok(read(f).includes(`${names.length} tools`), f);
});
test('no promise of zero-knowledge proofs, and no request for a private key of a wallet to use the MCP server', () => {
  for (const f of ['mcp/server.json', 'mcp/registry/smithery.json', 'README.md', 'QUICKSTART.md', 'public/llms.txt', 'public/openapi.json', 'src/app/layout.tsx', 'src/app/page.tsx', 'src/app/docs/page.tsx']) {
    const t = read(f); assert.doesNotMatch(t, /Groth16|zk-snark|Verify any (BTCFi )?ZK/i, f); assert.doesNotMatch(t, /"(EVM|SVM)_PRIVATE_KEY"/, f);
  }
});

test('Solana: one free public address, no key, no setting, no Whistle (Ai, 2026-12-24)', async () => {
  const { readFileSync } = await import('node:fs');
  const rpc = readFileSync(new URL('../../src/lib/rpc.ts', import.meta.url), 'utf8');
  assert.match(rpc, /const SOLANA_RPC = 'https:\/\/api\.mainnet-beta\.solana\.com';/);
  assert.doesNotMatch(rpc, /process\.env\.SOLANA/);
  for (const f of ['src/app/page.tsx', 'src/app/api/v1/route.ts', 'src/app/api/health/route.ts']) assert.doesNotMatch(readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'), /whistle/i);
});
