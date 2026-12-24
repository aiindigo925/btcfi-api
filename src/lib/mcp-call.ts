/**
 * Runs a tool of the MCP server inside this process. No network call to ourselves: such a call can be stopped by whatever stands in
 * front of the site, and it is not needed. Nothing is skipped on the way:
 *   1. the arguments and the finished address are checked; a tool reaches its own route in ROUTES and no other;
 *   2. the same middleware that stands in front of the REST API decides: closed, method, key, limit of the minute, daily limit;
 *   3. the route is called with the pass that the middleware has signed, and checks it, or the key, by itself.
 * The request is built here. From the caller come only his key, the checked arguments and the address of the visitor, for the limits.
 */
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';
import { isFreeTool, wrongArguments, type Args, type ToolDef } from '@/lib/mcp-tools';
import { PASS } from '@/lib/pass';
import { patternOf } from '@/lib/routes';

const TIMEOUT_MS = 20_000;
export type Route = Partial<Record<'GET' | 'POST', unknown>>;
type Handler = (request: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Response | Promise<Response>;

const ROUTES: Record<string, [route: string, load: () => Promise<Route>]> = {
  btcfi_get_fees: ['/api/v1/fees', () => import('@/app/api/v1/fees/route')],
  btcfi_get_mempool: ['/api/v1/mempool', () => import('@/app/api/v1/mempool/route')],
  btcfi_get_address: ['/api/v1/address/[addr]', () => import('@/app/api/v1/address/[addr]/route')],
  btcfi_get_utxos: ['/api/v1/address/[addr]/utxos', () => import('@/app/api/v1/address/[addr]/utxos/route')],
  btcfi_get_address_txs: ['/api/v1/address/[addr]/txs', () => import('@/app/api/v1/address/[addr]/txs/route')],
  btcfi_get_tx: ['/api/v1/tx/[txid]', () => import('@/app/api/v1/tx/[txid]/route')],
  btcfi_get_tx_status: ['/api/v1/tx/[txid]/status', () => import('@/app/api/v1/tx/[txid]/status/route')],
  btcfi_broadcast_tx: ['/api/v1/tx/broadcast', () => import('@/app/api/v1/tx/broadcast/route')],
  btcfi_get_block: ['/api/v1/block/[id]', () => import('@/app/api/v1/block/[id]/route')],
  btcfi_get_latest_blocks: ['/api/v1/block/latest', () => import('@/app/api/v1/block/latest/route')],
  btcfi_consolidation_advice: ['/api/v1/intelligence/consolidate/[addr]', () => import('@/app/api/v1/intelligence/consolidate/[addr]/route')],
  btcfi_fee_queue: ['/api/v1/intelligence/fees', () => import('@/app/api/v1/intelligence/fees/route')],
  btcfi_whale_alert: ['/api/v1/intelligence/whales', () => import('@/app/api/v1/intelligence/whales/route')],
  btcfi_address_activity: ['/api/v1/intelligence/activity/[addr]', () => import('@/app/api/v1/intelligence/activity/[addr]/route')],
  btcfi_network_health: ['/api/v1/intelligence/network', () => import('@/app/api/v1/intelligence/network/route')],
  btcfi_cluster_analysis: ['/api/v1/intelligence/cluster/[addr]', () => import('@/app/api/v1/intelligence/cluster/[addr]/route')],
  btcfi_address_graph: ['/api/v1/intelligence/graph/[addr]', () => import('@/app/api/v1/intelligence/graph/[addr]/route')],
  btcfi_batch_query: ['/api/v1/batch', () => import('@/app/api/v1/batch/route')],
  btcfi_address_patterns: ['/api/v1/intelligence/patterns/[addr]', () => import('@/app/api/v1/intelligence/patterns/[addr]/route')],
  btcfi_lightning_node: ['/api/v1/lightning/node/[pubkey]', () => import('@/app/api/v1/lightning/node/[pubkey]/route')],
  btcfi_lightning_channel: ['/api/v1/lightning/channels/[chanId]', () => import('@/app/api/v1/lightning/channels/[chanId]/route')],
  btcfi_portfolio_get: ['/api/v1/portfolio/[userId]', () => import('@/app/api/v1/portfolio/[userId]/route')],
  btcfi_portfolio_analytics: ['/api/v1/portfolio/[userId]/analytics', () => import('@/app/api/v1/portfolio/[userId]/analytics/route')],
  btcfi_health: ['/api/health', () => import('@/app/api/health/route')],
  btcfi_api_index: ['/api/v1', () => import('@/app/api/v1/route')],
};

/** The values of [name] in a route, as Next.js gives them to it. */
function paramsOf(route: string, path: string): Record<string, string> {
  const values = path.split('/');
  return Object.fromEntries(route.split('/').flatMap((part, i) => (part.startsWith('[') ? [[part.slice(1, -1), decodeURIComponent(values[i])]] : [])));
}

/** Middleware, then route. Each gets a request of its own, because a body can be read only once. */
export async function run(url: URL, method: 'GET' | 'POST', headers: Record<string, string>, body: string | undefined, route: string, load: () => Promise<Route>): Promise<Response> {
  const decided = await middleware(new NextRequest(url, { method, headers, body }));
  if (decided.headers.get('x-middleware-next') !== '1') return decided; // an answer of its own: refused
  const pass = decided.headers.get(`x-middleware-request-${PASS}`); // none for routes that check the key themselves
  const handler = (await load())[method] as Handler | undefined;
  if (!handler) throw new Error('no such method');
  return handler(new NextRequest(url, { method, headers: pass ? { ...headers, [PASS]: pass } : headers, body }), { params: Promise.resolve(paramsOf(route, url.pathname)) });
}

export async function callTool(t: ToolDef, args: Args, apiKey: string | null, visitor: string): Promise<{ ok: boolean; text: string }> {
  const wrong = wrongArguments(t, args);
  if (wrong) return { ok: false, text: wrong };
  const free = isFreeTool(t);
  if (!free && !apiKey) return { ok: false, text: 'This tool needs a BTCFi API key.' };

  const own = Object.hasOwn(ROUTES, t.name) ? ROUTES[t.name] : undefined;
  const base = 'https://btcfi.aiindigo.com', url = new URL(`${base}${t.endpoint}${t.path?.(args, (v) => encodeURIComponent(String(v))) ?? ''}`);
  if (!own || url.origin !== base || !patternOf(own[0]).test(url.pathname)) return { ok: false, text: 'These arguments are not possible.' };

  const headers: Record<string, string> = { accept: 'application/json', 'x-forwarded-for': visitor };
  if (!free) headers['x-api-key'] = apiKey!;
  if (t.body) headers['content-type'] = 'application/json';
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('no answer in time')), TIMEOUT_MS); });
    const answer = run(url, t.method, headers, t.body ? JSON.stringify(t.body(args)) : undefined, ...own).then(async (r) => ({ ok: r.ok, text: JSON.stringify(await r.json(), null, 2) }));
    return await Promise.race([answer, late]);
  } catch (err) {
    console.error(`[mcp] ${t.name}:`, (err as Error)?.message);
    return { ok: false, text: 'The BTCFi API did not answer. Try again in a moment.' };
  } finally {
    clearTimeout(timer);
  }
}
