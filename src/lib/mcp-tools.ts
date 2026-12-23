/**
 * The tools of the hosted MCP server, POST /api/mcp. (The npm package in mcp/ has its own list and runs on the user's computer.)
 *
 * 2026-12-24, repaired after the attack test:
 *   - every argument has a kind; anything else is refused, and every value is encoded before it goes into an address;
 *   - our internal key is not used here any more. Free tools are called like any visitor would; for the others the caller's own
 *     BTCFi API key goes along, and his plan and his daily limit count;
 *   - only tools that do what they say are on the list. Left out until they do:
 *       zk_*          no zero-knowledge proof is made: the numbers are made up and "verify" accepts any of them (lib/zk.ts)
 *       rune*         invented holders, transfers and volumes when the source does not answer, and random volumes always (lib/runes.ts)
 *       staking       there is no staking contract, and the answer told people where to send USDC (lib/staking.ts)
 *       solv_*        "backing 1.000, verified" is a fixed text, the yield is not a real one, and a chain that does not answer counts
 *                     as a supply of 0 (lib/solv.ts)
 *       taproot_*     "no assets" is also the answer when the index does not answer (lib/taproot-assets.ts)
 *       *_alert(s)    nothing starts the evaluation of the rules, so no alert is ever sent (vercel.json has no such job)
 *       taproot_*, routing fee, risk score, threat level, owner names: see lib/offer.ts
 *     All but the alerts are closed everywhere (lib/offer.ts).
 */
import { isValidBitcoinAddress, isValidRawTxHex, isValidTxid, parseBlockId } from '@/lib/validation';
import { getPriceForPath } from '@/lib/x402';

interface Kind { schema: Record<string, unknown>; ok: (v: unknown) => boolean; say: string }

const text = (description: string, ok: (s: string) => boolean, say: string, extra: Record<string, unknown> = {}): Kind =>
  ({ schema: { type: 'string', description, ...extra }, ok: (v) => typeof v === 'string' && ok(v), say });
const whole = (description: string, min: number, max: number): Kind =>
  ({ schema: { type: 'integer', minimum: min, maximum: max, description }, ok: (v) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max, say: `a whole number from ${min} to ${max}` });

const ADDRESS = text('Bitcoin address', (s) => s.length <= 100 && isValidBitcoinAddress(s), 'a Bitcoin address');
const TXID = text('Transaction ID, 64 hex letters', isValidTxid, 'a transaction ID of 64 hex letters');
const BLOCK: Kind = { schema: { type: ['string', 'integer'], description: 'Block height or block hash' }, ok: (v) => (typeof v === 'string' || Number.isInteger(v)) && parseBlockId(String(v)) !== null, say: 'a block height or a block hash' };
const NODE = text('Lightning node public key, 66 hex letters', (s) => /^0[23][0-9a-fA-F]{64}$/.test(s), 'a node public key of 66 hex letters');
const CHANNEL = text('Channel ID, short channel ID (123x4x5) or outpoint (txid:0)', (s) => /^(?:\d{5,20}|\d{1,8}x\d{1,6}x\d{1,5}|[0-9a-fA-F]{64}:\d{1,5})$/.test(s), 'a channel ID or outpoint');
const NAME = text('Name of your portfolio', (s) => /^[A-Za-z0-9._@:-]{1,64}$/.test(s) && !/^\.+$/.test(s), '1 to 64 letters, digits or . _ @ : -');
const RAW_TX = text('Signed transaction in hex', (s) => s.length <= 200_000 && s.length % 2 === 0 && isValidRawTxHex(s), 'a signed transaction in hex');
const list = (description: string): Kind =>
  ({ schema: { type: 'array', items: { type: 'string' }, maxItems: 50, description }, ok: (v) => Array.isArray(v) && v.length <= 50 && v.every((x) => ADDRESS.ok(x)), say: 'a list of at most 50 Bitcoin addresses' });

type Args = Record<string, unknown>;
export interface ToolDef {
  name: string;
  description: string;
  /** what the call reaches; the price comes from the price list of the API for this address */
  endpoint: string;
  method: 'GET' | 'POST';
  args: Record<string, Kind>;
  required: string[];
  /** the rest of the address, from arguments that were checked; `e` encodes */
  path?: (a: Args, e: (v: unknown) => string) => string;
  body?: (a: Args) => unknown;
}

const get = (name: string, description: string, endpoint: string, args: ToolDef['args'] = {}, path?: ToolDef['path'], optional: string[] = []): ToolDef =>
  ({ name, description, endpoint, method: 'GET', args, required: Object.keys(args).filter((k) => !optional.includes(k)), path });

export const TOOLS: ToolDef[] = [
  // Core
  get('btcfi_get_fees', 'Current Bitcoin fee rates with USD estimates.', '/api/v1/fees'),
  get('btcfi_get_mempool', 'Bitcoin mempool summary: transaction count, size, fee histogram.', '/api/v1/mempool'),
  get('btcfi_get_address', 'Bitcoin address: balance, transaction count, received and spent.', '/api/v1/address', { address: ADDRESS }, (a, e) => `/${e(a.address)}`),
  get('btcfi_get_utxos', 'Unspent outputs (UTXOs) of a Bitcoin address.', '/api/v1/address', { address: ADDRESS }, (a, e) => `/${e(a.address)}/utxos`),
  get('btcfi_get_address_txs', 'Recent transactions of a Bitcoin address.', '/api/v1/address', { address: ADDRESS }, (a, e) => `/${e(a.address)}/txs`),
  get('btcfi_get_tx', 'Details of a Bitcoin transaction.', '/api/v1/tx', { txid: TXID }, (a, e) => `/${e(a.txid)}`),
  get('btcfi_get_tx_status', 'Is a Bitcoin transaction confirmed, and in which block.', '/api/v1/tx', { txid: TXID }, (a, e) => `/${e(a.txid)}/status`),
  { name: 'btcfi_broadcast_tx', description: 'Send a transaction that its owner has already signed to the Bitcoin network. This cannot be undone. Nothing is signed here and no keys are held.', endpoint: '/api/v1/tx/broadcast', method: 'POST', args: { txHex: RAW_TX }, required: ['txHex'], body: (a) => ({ txHex: a.txHex }) },
  get('btcfi_get_block', 'A Bitcoin block by height or hash.', '/api/v1/block', { id: BLOCK }, (a, e) => `/${e(a.id)}`),
  get('btcfi_get_latest_blocks', 'The most recent Bitcoin blocks.', '/api/v1/block/latest', { limit: whole('Number of blocks (default 5)', 1, 15) }, (a, e) => (a.limit === undefined ? '' : `?limit=${e(a.limit)}`), ['limit']),
  // Analysis: rules and estimates, no AI model
  get('btcfi_consolidation_advice', 'What it costs now to join the unspent outputs of an address, against the size they would add to a later payment.', '/api/v1/intelligence/consolidate', { address: ADDRESS }, (a, e) => `/${e(a.address)}`),
  get('btcfi_fee_queue', 'Where fee rates stand in the queue of waiting transactions at this moment, for the next 6, 12, 24 and 36 blocks. No forecast.', '/api/v1/intelligence/fees'),
  get('btcfi_whale_alert', 'Large Bitcoin transactions seen recently.', '/api/v1/intelligence/whales'),
  get('btcfi_address_activity', 'Counts of a Bitcoin address: balance, transactions, unspent outputs, average inputs and outputs. No score and no verdict.', '/api/v1/intelligence/activity', { address: ADDRESS }, (a, e) => `/${e(a.address)}`),
  get('btcfi_network_health', 'Bitcoin network now: waiting transactions, block times, fees, blocks until the next difficulty change.', '/api/v1/intelligence/network'),
  get('btcfi_cluster_analysis', 'Addresses that paid together with a Bitcoin address (inputs of the same transaction), with those transactions. They may have the same owner; joint payments break the rule.', '/api/v1/intelligence/cluster', { address: ADDRESS }, (a, e) => `/${e(a.address)}`),
  get('btcfi_address_graph', 'The same links as nodes and edges, up to 5 steps and 60 addresses.', '/api/v1/intelligence/graph', { address: ADDRESS, depth: whole('Steps (default 2)', 1, 5) }, (a, e) => `/${e(a.address)}${a.depth === undefined ? '' : `?depth=${e(a.depth)}`}`, ['depth']),
  { name: 'btcfi_batch_query', description: 'Balances and counts for many Bitcoin addresses in one call, at most 50 of each. Each address counts as one call.', endpoint: '/api/v1/batch', method: 'POST', args: { addresses: list('Addresses for the balance'), activity: list('Addresses for the counts of transactions and outputs') }, required: [], body: (a) => ({ addresses: a.addresses ?? [], activity: a.activity ?? [] }) },
  get('btcfi_address_patterns', 'What 8 plain rules see in the last transactions of a Bitcoin address, such as change sent back to the same address. Says nothing about the owner.', '/api/v1/intelligence/patterns', { address: ADDRESS }, (a, e) => `/${e(a.address)}`),
  // Lightning, from 1ML
  get('btcfi_lightning_node', 'Lightning node: name, capacity, channels, peers (source: 1ML).', '/api/v1/lightning/node', { pubkey: NODE }, (a, e) => `/${e(a.pubkey)}`),
  get('btcfi_lightning_channel', 'Lightning channel: both ends, capacity, fee settings (source: 1ML).', '/api/v1/lightning/channels', { chanId: CHANNEL }, (a, e) => `/${e(a.chanId)}`),
  // Your own portfolios
  get('btcfi_portfolio_get', 'A portfolio that you saved with your own API key.', '/api/v1/portfolio', { userId: NAME }, (a, e) => `/${e(a.userId)}`),
  get('btcfi_portfolio_analytics', 'Balance and age of the coins over all addresses of a portfolio that you saved with your own API key.', '/api/v1/portfolio', { userId: NAME }, (a, e) => `/${e(a.userId)}/analytics`),
  // System
  get('btcfi_health', 'Does the BTCFi API work, and do its sources answer.', '/api/health'),
  get('btcfi_api_index', 'All addresses of the BTCFi API and what each one needs.', '/api/v1'),
];

/** Free = its address costs 0 in the price list of the API. These need no key. */
export const isFreeTool = (t: ToolDef) => getPriceForPath(t.endpoint) === 0;
export const priceText = (t: ToolDef) => (isFreeTool(t) ? 'Free, no key needed.' : 'Needs a BTCFi API key.');
export const inputSchema = (t: ToolDef) => ({ type: 'object', properties: Object.fromEntries(Object.entries(t.args).map(([k, v]) => [k, v.schema])), required: t.required, additionalProperties: false });

/** The first thing that is wrong with the arguments, or null. */
export function wrongArguments(t: ToolDef, args: unknown): string | null {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return 'The arguments must be an object.';
  const a = args as Args;
  for (const k of Object.keys(a)) if (!Object.hasOwn(t.args, k)) return `This tool has no argument "${k.slice(0, 40)}".`;
  for (const k of t.required) if (a[k] === undefined || a[k] === null) return `The argument "${k}" is missing: ${t.args[k].say}.`;
  for (const [k, v] of Object.entries(a)) if (v !== undefined && !t.args[k].ok(v)) return `The argument "${k}" must be ${t.args[k].say}.`;
  return null;
}

/**
 * Calls our own REST API the way a visitor does: with the caller's key for tools that need one, with nothing for free ones.
 * Second lock: the finished address must still be below the address of the tool.
 */
export async function callTool(t: ToolDef, args: Args, apiKey: string | null): Promise<{ ok: boolean; text: string }> {
  const wrong = wrongArguments(t, args);
  if (wrong) return { ok: false, text: wrong };
  if (!isFreeTool(t) && !apiKey) return { ok: false, text: 'This tool needs a BTCFi API key.' };

  const base = process.env.BTCFI_API_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'https://btcfi.aiindigo.com');
  const url = new URL(`${base}${t.endpoint}${t.path?.(args, (v) => encodeURIComponent(String(v))) ?? ''}`);
  if (url.origin !== new URL(base).origin || !(url.pathname === t.endpoint || url.pathname.startsWith(`${t.endpoint}/`))) return { ok: false, text: 'These arguments are not possible.' };

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (!isFreeTool(t)) headers['X-API-Key'] = apiKey!;
  if (t.body) headers['Content-Type'] = 'application/json';
  try {
    const r = await fetch(url, { method: t.method, headers, body: t.body ? JSON.stringify(t.body(args)) : undefined, signal: AbortSignal.timeout(20_000), redirect: 'error', cache: 'no-store' });
    return { ok: r.ok, text: JSON.stringify(await r.json(), null, 2) };
  } catch (err) {
    console.error(`[mcp] ${t.name}:`, (err as Error)?.message);
    return { ok: false, text: 'The BTCFi API did not answer. Try again in a moment.' };
  }
}
