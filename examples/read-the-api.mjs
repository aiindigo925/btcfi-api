// Run: node examples/read-the-api.mjs [bitcoin address]   (Node 18 or newer, no package)
// Without a key the free reads work, limited for each visitor. With one: BTCFI_API_KEY=btcfi_... node examples/read-the-api.mjs
const base = process.env.BTCFI_API_URL ?? 'https://btcfi.aiindigo.com';
const address = process.argv[2] ?? '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'; // the address of the first block

async function get(path) {
  const r = await fetch(base + path, { headers: process.env.BTCFI_API_KEY ? { 'X-API-Key': process.env.BTCFI_API_KEY } : {} });
  const body = await r.json();
  if (!r.ok) throw new Error(`${path}: ${r.status} ${body.message ?? body.error}`);
  return body;
}

const { fees, estimate } = await get('/api/v1/fees');
console.log(`Fees now: ${fees.recommended.fastestFee} sat/vB fast, ${fees.recommended.economyFee} economy. A payment of ${estimate.typicalTxSize} vB, fast: $${estimate.fastest.usd}`);

const { balance, stats } = await get(`/api/v1/address/${address}`);
console.log(`${address}: ${balance.confirmed.btc} BTC, ${stats.txCount} transactions`);

const { data: look } = await get(`/api/v1/safe?addr=${address}`);
console.log(look.message);
for (const s of look.seen) console.log(`- ${s.text}`);

const { data: large } = await get('/api/v1/intelligence/whales');
for (const t of large.transactions.slice(0, 5)) console.log(`Large: ${t.totalValueBtc} BTC, ${t.patternText}`);
