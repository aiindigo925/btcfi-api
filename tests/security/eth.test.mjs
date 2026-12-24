/** Ethereum: three public addresses, one after the other. A refusal, a web page, a limit, a wrong chain or silence goes on to the next one; nobody at all is an error, never a 0. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './app.mjs';
const [ONE, TWO, THREE] = ['ethereum-rpc.publicnode.com', 'eth.drpc.org', 'eth.api.onfinality.io'], X = (k) => ({ headers: { 'x-api-key': k.key } }), HASH = `0x${'a'.repeat(64)}`, ADDR = `0x${'1'.repeat(40)}`;
const run = async (rpc, check, env = {}) => { const a = await startApp({ TEST_RPC: JSON.stringify(rpc), ...env }); try { await check(a, await a.key('enterprise')); } finally { await a.stop(); } };
const asked = (a) => [...new Set(a.out.calls.filter((c) => c.body?.includes('jsonrpc') && c.body.includes('eth_') && /publicnode|drpc|onfinality|own/.test(c.url)).map((c) => new URL(c.url).hostname))];

test('the first good address gives gas, balance and transaction; the values are the ones of the chain', { timeout: 400_000 }, async () => {
  await run({ [ONE]: 'ok', [TWO]: 'ok', [THREE]: 'ok' }, async (a, k) => {
    const gas = (await a.call('/api/v1/eth/gas', X(k))).body.data; assert.deepEqual(gas, { gasPrice: { gwei: '1.00' }, baseFee: { gwei: '0.94' }, maxFeePerGas: { gwei: '1.98' }, maxPriorityFeePerGas: { gwei: '0.10' }, blockNumber: 100, timestamp: 0x65000000 });
    const adr = (await a.call(`/api/v1/eth/address/${ADDR}`, X(k))).body.data; assert.deepEqual(adr, { address: ADDR, balance: { wei: '1000000000000000000', eth: '1.0' }, transactionCount: 7, isContract: false });
    const tx = (await a.call(`/api/v1/eth/tx/${HASH}`, X(k))).body.data; assert.deepEqual([tx.status, tx.value.eth, tx.gasPrice, tx.gasUsed, tx.confirmations, tx.blockNumber], ['success', '1.0', '1.00 gwei', '21000', 1, 100]);
    const h = (await a.call('/api/health')).body.checks.evm_ethereum; assert.deepEqual([h.status, h.detail], ['ok', ONE]); assert.deepEqual(asked(a), [ONE]);
    const calls = a.out.calls.filter((c) => c.body?.includes('jsonrpc')); assert.ok(calls.every((c) => !Array.isArray(JSON.parse(c.body)) && /^(eth_(chainId|blockNumber|gasPrice|maxPriorityFeePerGas|get\w+)|getSlot)$/.test(JSON.parse(c.body).method)), 'read calls only, never a batch'); assert.ok(calls.every((c) => !JSON.stringify(c.headers).includes(k.key)), 'nothing of the caller goes along');
    assert.equal((await a.call('/api/v1/eth/address/0x12', X(k))).status, 400); assert.equal((await a.call('/api/v1/eth/tx/0x12', X(k))).status, 404);
  });
});
for (const bad of ['refuse', 'html', 'limit', 'chain', 'empty', 'hang']) test(`an address that is no good (${bad}) is passed over`, { timeout: 60_000 }, async () => {
  await run({ [ONE]: bad, [TWO]: 'ok' }, async (a, k) => { const r = await a.call('/api/v1/eth/gas', X(k)); assert.equal(r.status, 200, r.text); assert.equal(r.body.data.gasPrice.gwei, '1.00'); assert.deepEqual(asked(a), [ONE, TWO]); assert.equal((await a.call('/api/health')).body.checks.evm_ethereum.detail, TWO); });
});
test('the third is asked too; when nobody answers it is an error without a number, and health says down', { timeout: 90_000 }, async () => {
  await run({ [ONE]: 'chain', [TWO]: 'html', [THREE]: 'ok' }, async (a, k) => { assert.equal((await a.call(`/api/v1/eth/address/${ADDR}`, X(k))).body.data.balance.eth, '1.0'); assert.deepEqual(asked(a), [ONE, TWO, THREE]); });
  await run({ [ONE]: 'refuse', [TWO]: 'chain', [THREE]: 'empty' }, async (a, k) => { for (const p of ['gas', `address/${ADDR}`]) { const r = await a.call(`/api/v1/eth/${p}`, X(k)); assert.equal(r.status, 503); assert.doesNotMatch(r.text, /:\s*"?0|publicnode|drpc|onfinality/); } });
  await run({}, async (a, k) => { const r = await a.call(`/api/v1/eth/tx/${HASH}`, X(k)); assert.equal(r.status, 503); assert.deepEqual((await a.call('/api/health')).body.checks.evm_ethereum, { status: 'down' }); });
});
test('a transaction is "not found" only when a source answers and nobody knows it', { timeout: 60_000 }, async () => {
  await run({ [ONE]: 'unknown', [TWO]: 'ok' }, async (a, k) => assert.equal((await a.call(`/api/v1/eth/tx/${HASH}`, X(k))).body.data.status, 'success'));
  await run({ [ONE]: 'unknown', [TWO]: 'refuse', [THREE]: 'unknown' }, async (a, k) => assert.equal((await a.call(`/api/v1/eth/tx/${HASH}`, X(k))).status, 404));
});
test('an address of your own comes first, is never shown, and the public ones stand behind it', { timeout: 60_000 }, async () => {
  const own = { ETH_RPC_URL: 'https://own.eth.example/v2/SECRET' };
  await run({ 'own.eth.example': 'ok', [ONE]: 'ok' }, async (a) => { const r = await a.call('/api/health'); assert.equal(r.body.checks.evm_ethereum.detail, 'own setting'); assert.doesNotMatch(r.text, /SECRET|own\.eth/); assert.deepEqual(asked(a), ['own.eth.example']); }, own);
  await run({ [ONE]: 'ok' }, async (a, k) => { assert.equal((await a.call('/api/v1/eth/gas', X(k))).status, 200); assert.deepEqual(asked(a), ['own.eth.example', ONE]); }, own);
});
test('the error text of a source is no answer of ours: 503 on both routes, and the text stays in the log', { timeout: 60_000 }, async () => {
  const all = { [ONE]: 'refuse', [TWO]: 'html', [THREE]: 'invalid', 'api.mainnet-beta.solana.com': 'invalid' };
  await run(all, async (a, k) => {
    for (const p of [`eth/address/${ADDR}`, `eth/tx/${HASH}`]) { const r = await a.call(`/api/v1/${p}`, X(k)); assert.equal(r.status, 503, r.text); assert.match(r.text, /No Ethereum source answered/); assert.doesNotMatch(r.text, /FOREIGNTEXT|Invalid|not found/); }
    const s = await a.call('/api/v1/sol/address/11111111111111111111111111111111', X(k)); assert.equal(s.status, 500, s.text); assert.doesNotMatch(s.text, /FOREIGNTEXT|Invalid/);
  });
});
test('health: a block number is a number of the chain, null or a word is not', { timeout: 60_000 }, async () => {
  await run({ [ONE]: 'empty', [TWO]: 'nonumber', [THREE]: 'ok' }, async (a) => assert.equal((await a.call('/api/health')).body.checks.evm_ethereum.detail, THREE));
  await run({ [ONE]: 'empty', [TWO]: 'nonumber' }, async (a) => assert.deepEqual((await a.call('/api/health')).body.checks.evm_ethereum, { status: 'down' }));
});
test('one question takes 15 seconds at most, and health asks all services side by side', { timeout: 90_000 }, async () => {
  await run({ [ONE]: 'late', [TWO]: 'late', [THREE]: 'late', 'mempool.space': 'hang' }, async (a, k) => {
    let t = Date.now(); const h = (await a.call('/api/health')).body.checks; let took = Date.now() - t; assert.deepEqual([h.mempool.status, h.evm_ethereum.status], ['down', 'down']); assert.ok(took > 9_000 && took < 19_000, `health ${took}`);
    t = Date.now(); assert.equal((await a.call(`/api/v1/eth/address/${ADDR}`, X(k))).status, 503); took = Date.now() - t; assert.ok(took < 17_000, `address ${took}`);
  });
});
test('no plan has a price', { timeout: 60_000 }, async () => {
  await run({}, async (a, k) => { const r = await a.call('/api/v1/api-keys/me', X(k)); assert.equal(r.status, 200, r.text); assert.ok('monthlyPrice' in r.body.key.tierInfo); assert.equal(r.body.key.tierInfo.monthlyPrice, null); });
});
