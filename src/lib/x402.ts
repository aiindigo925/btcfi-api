/**
 * x402 Payment Configuration — MP2 Phase 12
 *
 * Switched off since 2026-12-24 (X402_ENABLED, see lib/offer.ts): x402.org/facilitator lists test networks only, so no real money could
 * be collected. Before it is switched on: a facilitator for the Base main network, and one small real payment as a test.
 * Solana is closed until its payment can be read here (takePayment).
 *
 * Payment is now handled at middleware level — routes don't call withPayment() anymore.
 * This file exports pricing config, verification helpers, and status.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getRedis } from '@/lib/redis';
import { evmRpc } from '@/lib/rpc';
import { paymentsOn } from '@/lib/offer';

// ============ PRICING CONFIG ============

export const PRICING: Record<string, number> = {
  default: 0.01,        // $0.01 USDC — standard queries
  broadcast: 0.05,      // $0.05 USDC — tx broadcast (write op)
  intelligence: 0.02,   // $0.02 USDC — smart analysis
  solv: 0.02,           // $0.02 USDC — Solv Protocol data
  security: 0.02,       // $0.02 USDC — threat analysis
  zk: 0.03,             // $0.03 USDC — ZK proof generation
};

/**
 * Route-level pricing map for middleware.
 * Key: path pattern → price in USDC cents.
 */
export const ROUTE_PRICING: Record<string, number> = {
  // Core ($0.01)
  '/api/v1/fees': 0.01,
  '/api/v1/mempool': 0.01,
  '/api/v1/address': 0.01,
  '/api/v1/tx': 0.01,
  '/api/v1/block': 0.01,
  // Intelligence ($0.02)
  '/api/v1/intelligence': 0.02,
  '/api/v1/intelligence/mvrv': 0.02,
  '/api/v1/intelligence/sopr': 0.02,
  '/api/v1/intelligence/nupl': 0.02,
  '/api/v1/intelligence/hodl-waves': 0.02,
  '/api/v1/intelligence/cluster': 0.02,
  '/api/v1/intelligence/graph': 0.02,
  // Ordinals/Lightning/L2 ($0.02)
  '/api/v1/ordinals': 0.02,
  '/api/v1/intelligence/lightning': 0.02,
  '/api/v1/intelligence/l2': 0.02,
  // Marketplace ($0.01)
  '/api/v1/marketplace': 0.01,
  // Security ($0.02)
  '/api/v1/security': 0.02,
  '/api/v1/safe': 0.02,
  // Other chains ($0.01)
  '/api/v1/eth': 0.01,
  '/api/v1/sol': 0.01,
  // Solv Protocol ($0.02)
  '/api/v1/solv': 0.02,
  // Broadcast ($0.05)
  '/api/v1/tx/broadcast': 0.05,
  // Free
  '/api/v1/staking': 0,
  '/api/v1/agent-skills': 0, // agent discovery
  '/api/v1': 0, // index
  '/api/v1/payment-test': 0, // dev-only, returns 404 in production
  '/api/health': 0,
  // ZK Proofs ($0.03 generate, $0.01 verify)
  '/api/v1/zk/verify': 0.01,
  '/api/v1/zk': 0.03,
  // Streams ($0.01)
  '/api/v1/stream': 0.01,
  // Price Oracle ($0.01)
  '/api/v1/price': 0.01,
  // Mining Analytics ($0.02)
  '/api/v1/intelligence/mining': 0.02,
  // Portfolio Analytics ($0.03)
  '/api/v1/intelligence/portfolio': 0.03,
  // Alerts ($0.01/triggered)
  '/api/v1/alerts': 0.01,
  // Composite Signal — Premium ($0.05)
  '/api/v1/intelligence/signal': 0.05,
  // Mempool Intelligence ($0.02)
  '/api/v1/intelligence/mempool-intel': 0.02,
  // Historical Data ($0.03)
  '/api/v1/intelligence/history': 0.03,
  // Batch Queries ($0.01 base, per-item pricing applies)
  '/api/v1/batch': 0.01,
  // Runes Protocol ($0.01)
  '/api/v1/runes': 0.01,
  // Taproot Assets ($0.02)
  '/api/v1/taproot': 0.02,
  // Lightning Insights ($0.02)
  '/api/v1/lightning': 0.02,
  // Portfolio V2 ($0.03 analytics, free create/read)
  '/api/v1/portfolio': 0.03,
};

/** True for the path itself and what is below it: '/api/v1/tx' fits '/api/v1/tx/abc', not '/api/v1/txt'. */
export const isUnder = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/**
 * Get price for a given API path. The longest entry that fits wins (2026-12-24: the first one did, so an entity lookup cost $0.02
 * instead of $0.05). '/api/v1' is the index only: its price of 0 never counts for what is below it.
 */
export function getPriceForPath(pathname: string): number {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  let best = '';
  for (const prefix of Object.keys(ROUTE_PRICING)) {
    if (prefix.length > best.length && (prefix === '/api/v1' ? path === prefix : isUnder(path, prefix))) best = prefix;
  }
  return best ? ROUTE_PRICING[best] : PRICING.default;
}

/** How many lookups are in this request: 1, or the items of a batch. */
export async function itemsOf(request: NextRequest): Promise<number> {
  if (!isUnder(request.nextUrl.pathname, '/api/v1/batch') || request.method !== 'POST') return 1;
  try {
    const b = await request.clone().json() as Record<string, unknown>;
    return Math.max(1, [b.addresses, b.activity].reduce<number>((n, v) => n + (Array.isArray(v) ? v.length : 0), 0));
  } catch { return 1; }
}

/** The price of this request. A batch costs what its items cost, as its answer says; it was $0.01 for up to 150 lookups. */
export async function getPriceForRequest(request: NextRequest): Promise<number> {
  const price = getPriceForPath(request.nextUrl.pathname);
  if (!isUnder(request.nextUrl.pathname, '/api/v1/batch') || request.method !== 'POST') return price;
  try {
    const b = await request.clone().json() as Record<string, unknown>;
    const n = (v: unknown) => (Array.isArray(v) ? v.length : 0);
    return Math.max(price, (n(b.addresses) * 1 + n(b.activity) * 2) / 100);
  } catch {
    return price;
  }
}

const baseUnits = (price: number) => String(Math.round(price * 1_000_000));

// ============ FACILITATOR CONFIG ============

export const FACILITATORS = {
  base: {
    url: process.env.X402_FACILITATOR_URL || 'https://x402.org/facilitator',
    network: 'base' as const,
    asset: 'USDC',
    assetAddress: process.env.USDC_ADDRESS || '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    payTo: process.env.TREASURY_ADDRESS_BASE || '0xA6Bba2453673196ae22fb249C7eA9FA118a87150',
    provider: 'Coinbase x402 Facilitator',
  },
  solana: {
    url: process.env.NLX402_URL || 'https://thrt.ai/nlx402',
    network: 'solana' as const,
    asset: 'USDC',
    assetAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    payTo: process.env.TREASURY_ADDRESS_SOLANA || '8f2LTSW8ffDHE1UgkkUjJXpuXpvSq8gGXtWVrGX2uRqQ',
    provider: 'NLx402 (PCEF 501c3)',
  },
};

const DEFAULT_NETWORK = process.env.X402_NETWORK || 'base';

// ============ NETWORK DETECTION ============

export function detectNetwork(request: NextRequest): string {
  const header = request.headers.get('X-Payment-Network')
    || request.headers.get('x-payment-network');
  if (header && (header === 'base' || header === 'solana')) return header;
  return DEFAULT_NETWORK;
}

// ============ 402 RESPONSE (V2 SPEC — HEADERS) ============

export function create402Response(pathname: string, _network: string, price = getPriceForPath(pathname)): NextResponse {
  const facilitator = FACILITATORS.base; // the only network that is open

  const amountBaseUnits = baseUnits(price);

  return NextResponse.json(
    {
      error: 'Payment Required',
      code: 402,
      message: `This endpoint requires $${price} USDC`,
      paymentRequirements: {
        scheme: 'exact',
        network: facilitator.network,
        maxAmountRequired: amountBaseUnits,
        resource: pathname,
        payTo: facilitator.payTo,
        asset: facilitator.assetAddress,
        facilitator: facilitator.url,
        maxTimeoutSeconds: 300,
      },
    },
    {
      status: 402,
      headers: {
        'X-Payment-Required': 'true',
        'X-Payment-Amount': price.toString(),
        'X-Payment-Currency': 'USDC',
        'X-Payment-Networks': 'base',
      },
    }
  );
}

// ============ PAYMENT VERIFICATION ============

/**
 * 2026-12-24. Before, a payment was only looked at (/verify) and never collected (/settle), and nothing stopped the same payment from
 * being sent again: one signature opened every request until it ran out, and no money moved. Now, in this order:
 *   1. our own look: network, receiver, amount, time (Base; a Solana payment cannot be read here);
 *   2. the payment is claimed in Redis: a second request with it is refused. No Redis, no paid access;
 *   3. the facilitator checks it;
 *   4. the facilitator collects it. Only a clear "success" opens the door, before the work is done.
 * On Base the number inside the payment can also be used only once on the chain: the second lock against a repeat.
 */
interface Payment { network: string; id: string; payload: Record<string, unknown> }

const same = (a: unknown, b: string) => typeof a === 'string' && a.toLowerCase() === b.toLowerCase();

async function sha256(text: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(h)).map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function readPayment(header: string, network: string, amount: string, now = Date.now()): Promise<Payment | { reason: string }> {
  if (header.length > 20_000) return { reason: 'payment_too_long' };
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(header.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
  } catch {
    return { reason: 'payment_not_readable' };
  }
  if (!payload || typeof payload !== 'object') return { reason: 'payment_not_readable' };
  if (payload.network !== network) return { reason: 'wrong_network' };
  if (network !== 'base') return { network, id: await sha256(JSON.stringify(payload.payload ?? payload)), payload };

  const auth = (payload.payload as { authorization?: Record<string, unknown> } | undefined)?.authorization;
  if (payload.scheme !== 'exact' || !auth) return { reason: 'wrong_scheme' };
  if (!same(auth.to, FACILITATORS.base.payTo)) return { reason: 'wrong_receiver' };
  const digits = (v: unknown) => (/^\d{1,30}$/.test(String(v)) ? BigInt(String(v)) : null);
  const value = digits(auth.value), after = digits(auth.validAfter), before = digits(auth.validBefore);
  if (value === null || value < BigInt(amount)) return { reason: 'amount_too_low' };
  if (value > BigInt(amount)) return { reason: 'amount_too_high' }; // the whole amount would move
  const seconds = BigInt(Math.floor(now / 1000));
  if (after === null || before === null || after > seconds || before <= seconds + BigInt(5) || before > seconds + BigInt(86_400)) return { reason: 'wrong_time' };
  if (!/^0x[0-9a-fA-F]{64}$/.test(String(auth.nonce)) || !/^0x[0-9a-fA-F]{40}$/.test(String(auth.from))) return { reason: 'payment_not_readable' };
  return { network, id: await sha256(`${String(auth.from).toLowerCase()}:${String(auth.nonce).toLowerCase()}`), payload };
}

async function askFacilitator(url: string, step: 'verify' | 'settle', body: unknown): Promise<Record<string, unknown> | null> {
  const r = await fetch(`${url}/${step}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(step === 'settle' ? 30_000 : 15_000), body: JSON.stringify(body) });
  return r.ok ? await r.json() : null;
}

export async function takePayment(header: string, pathname: string, network: string, price: number): Promise<{ paid: boolean; reason?: string; paidFor?: PaidFor }> {
  const facilitator = FACILITATORS[network as keyof typeof FACILITATORS] || FACILITATORS.base;
  const amount = baseUnits(price);

  // Development only: never at Vercel or in a production build, also when somebody sets it there
  if (process.env.DEV_MODE_BYPASS === 'true' && process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
    console.warn('[x402] DEV MODE BYPASS ACTIVE');
    return { paid: true };
  }

  // The content of a Solana payment is not read here, so neither amount nor receiver nor "the same payment in another wrapping" can be seen
  if (facilitator.network !== 'base') return { paid: false, reason: 'solana_not_open' };

  const p = await readPayment(header, facilitator.network, amount);
  if ('reason' in p) return { paid: false, reason: p.reason };

  const claim = `x402:used:${p.network}:${p.id}`;
  let redis: ReturnType<typeof getRedis>;
  try {
    redis = getRedis();
    if (!(await redis.set(claim, '1', { nx: true, ex: 30 * 86_400 }))) return { paid: false, reason: 'payment_already_used' };
  } catch (err) {
    console.error('[x402] claim failed:', (err as Error)?.message);
    return { paid: false, reason: 'payment_check_unavailable' };
  }

  const a = (p.payload.payload as { authorization: Record<string, string> } | undefined)?.authorization;
  const paidFor: PaidFor = { path: pathname, amount, from: String(a?.from), nonce: String(a?.nonce), until: Number(a?.validBefore), clear: true };
  const body = {
    x402Version: 1,
    paymentPayload: p.payload,
    paymentHeader: header,
    paymentRequirements: {
      scheme: 'exact', network: facilitator.network, maxAmountRequired: amount, resource: `https://btcfi.aiindigo.com${pathname}`, description: 'BTCFi API Query',
      mimeType: 'application/json', payTo: facilitator.payTo, asset: facilitator.assetAddress, maxTimeoutSeconds: 300,
      ...(network === 'solana' ? {} : { extra: { name: 'USD Coin', version: '2' } }),
    },
    ...(network === 'solana' ? { expectedPayTo: facilitator.payTo, expectedAsset: facilitator.assetAddress } : {}),
  };
  let verified: Record<string, unknown> | null = null;
  try { verified = await askFacilitator(facilitator.url, 'verify', body); } catch (err) { console.error('[x402] verify:', (err as Error)?.message); }
  if (!verified || (verified.isValid !== true && verified.valid !== true)) {
    await redis.del(claim).catch(() => 0); // nothing was collected: the same payment may be sent again
    return { paid: false, reason: verified ? 'payment_refused' : 'facilitator_unreachable' };
  }
  try {
    const settled = await askFacilitator(facilitator.url, 'settle', body);
    if (settled?.success === true) return { paid: true, paidFor };
    console.error('[x402] not settled');
  } catch (err) {
    console.error('[x402] settle:', (err as Error)?.message);
  }
  return { paid: false, reason: 'payment_not_collected', paidFor: { ...paidFor, clear: false } }; // it stays claimed: it is not known if the money moved
}

// ============ PAID, BUT NO ANSWER ============

/** What was paid for. clear: we know that the money moved. */
export interface PaidFor { path: string; amount: string; from: string; nonce: string; until: number; clear: boolean }

/** A note for somebody who paid and got nothing. Only its hash is stored; it holds for one day. */
export async function giveRetry(paid: PaidFor): Promise<string | null> {
  const note = `retry_${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '')}`;
  try { await getRedis().set(`x402:retry:${await sha256(note)}`, JSON.stringify(paid), { ex: 86_400 }); return note; } catch (err) {
    console.error('[x402] PAID WITHOUT ANSWER, no note could be stored:', JSON.stringify(paid), (err as Error)?.message);
    return null;
  }
}

const USED = '0x98de503528ee59b575ef0c0a2576a82497bfc029a5685b209e9ec333479b10a5'; // AuthorizationUsed(address,bytes32)

/** Did the USDC of this payment reach us? Looked up on the chain, never taken from the customer. */
async function arrived(paid: PaidFor): Promise<boolean> {
  const topic = (a: string) => `0x${a.toLowerCase().replace('0x', '').padStart(64, '0')}`;
  const top = parseInt(String(await evmRpc('base', 'eth_blockNumber', [])), 16);
  const used = await evmRpc('base', 'eth_getLogs', [{ address: FACILITATORS.base.assetAddress, fromBlock: `0x${Math.max(0, top - 9_000).toString(16)}`, toBlock: 'latest',
    topics: [USED, topic(paid.from), paid.nonce.toLowerCase()] }]) as { transactionHash: string }[];
  if (used.length !== 1) return false;
  const tx = await evmRpc('base', 'eth_getTransactionReceipt', [used[0].transactionHash]) as { status: string; logs: { address: string; topics: string[]; data: string }[] };
  // USDC writes "this number is used" and right behind it the transfer that belongs to it. Only that one counts: somebody could put many
  // numbers with a transfer to himself and one real payment to us into the same transaction, and every number would have opened.
  const at = tx.logs.findIndex((l) => same(l.address, FACILITATORS.base.assetAddress) && l.topics[0] === USED && l.topics[1] === topic(paid.from) && l.topics[2] === paid.nonce.toLowerCase());
  const l = at < 0 ? undefined : tx.logs[at + 1];
  return tx.status === '0x1' && !!l && same(l.address, FACILITATORS.base.assetAddress) && l.topics[0] === '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
    && l.topics[1] === topic(paid.from) && l.topics[2] === topic(FACILITATORS.base.payTo) && BigInt(l.data) >= BigInt(paid.amount);
}

/** The note opens the same address once. */
export async function takeRetry(note: string, pathname: string, amount: string): Promise<{ paid: boolean; reason?: string; paidFor?: PaidFor }> {
  if (!/^retry_[0-9a-f]{64}$/.test(note)) return { paid: false, reason: 'note_not_valid' };
  const redis = getRedis(), name = `x402:retry:${await sha256(note)}`;
  const paid = await redis.get<PaidFor>(name);
  if (!paid || paid.path !== pathname || BigInt(paid.amount) < BigInt(amount)) return { paid: false, reason: 'note_not_valid' };
  if (!paid.clear) {
    try { if (!(await arrived(paid))) return { paid: false, reason: Date.now() / 1000 > paid.until + 120 ? 'payment_did_not_arrive' : 'payment_not_seen_yet' }; }
    catch (err) { console.error('[x402] chain:', (err as Error)?.message); return { paid: false, reason: 'payment_not_seen_yet' }; }
  }
  return (await redis.del(name)) === 1 ? { paid: true, paidFor: { ...paid, clear: true } } : { paid: false, reason: 'note_not_valid' };
}

// ============ MIDDLEWARE HELPER ============

export const x402Enabled = paymentsOn;

/** `paidFor` when the payment was collected; else the answer to send. */
export async function checkPayment(request: NextRequest, header: string | null, note: string | null): Promise<{ no: NextResponse; unclear: boolean; paidFor?: undefined } | { paidFor: PaidFor; no?: undefined }> {
  const network = detectNetwork(request), path = request.nextUrl.pathname, price = await getPriceForRequest(request);
  const result = note ? await takeRetry(note, path, baseUnits(price)) : await takePayment(header!, path, network, price);
  if (result.paid) return { paidFor: result.paidFor! };
  const retry = result.reason === 'payment_not_collected' && result.paidFor ? await giveRetry(result.paidFor) : null;
  return { unclear: !!retry, no: NextResponse.json({
    error: 'Payment not accepted', code: 402, reason: result.reason, network, ...(retry ? { retry } : {}),
    message: retry
      ? 'It is not clear if your payment was collected. Do not pay again. Call the same address in a minute with the header X-Payment-Retry: if the money arrived, you get the answer.'
      : 'The payment was not accepted.',
  }, { status: 402, headers: { 'Cache-Control': 'no-store' } }) };
}

// ============ STATUS ============

/** Null while payments are off: then nothing about them is shown. */
export function getX402Status() {
  if (!paymentsOn()) return null;
  return {
    enabled: true,
    version: '2.0',
    sdk: 'custom x402',
    pricing: PRICING,
    networks: {
      base: {
        facilitator: FACILITATORS.base.url,
        provider: FACILITATORS.base.provider,
        payTo: `${FACILITATORS.base.payTo.slice(0, 6)}...${FACILITATORS.base.payTo.slice(-4)}`,
      },
    },
    manifest: '/.well-known/x402-manifest.json',
  };
}
