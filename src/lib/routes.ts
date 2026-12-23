/**
 * Every address behind the wall (each one is wrapped in `locked` in its own route file; a test keeps both lists the same).
 * The middleware uses it to answer 404 and 405 before a payment is collected or a call of a key is counted (2026-12-24).
 */
const ROUTES: [method: string, route: string][] = [
  ['GET', '/api/v1/address/[addr]'],
  ['GET', '/api/v1/address/[addr]/txs'],
  ['GET', '/api/v1/address/[addr]/utxos'],
  ['POST', '/api/v1/batch'],
  ['GET', '/api/v1/block/[id]'],
  ['GET', '/api/v1/block/latest'],
  ['GET', '/api/v1/eth/address/[addr]'],
  ['GET', '/api/v1/eth/gas'],
  ['GET', '/api/v1/eth/tx/[hash]'],
  ['GET', '/api/v1/fees'],
  ['GET', '/api/v1/intelligence/activity/[addr]'],
  ['GET', '/api/v1/intelligence/cluster/[addr]'],
  ['GET', '/api/v1/intelligence/consolidate/[addr]'],
  ['GET', '/api/v1/intelligence/entity/[addr]'],
  ['GET', '/api/v1/intelligence/fees'],
  ['GET', '/api/v1/intelligence/graph/[addr]'],
  ['GET', '/api/v1/intelligence/graph/[addr]/svg'],
  ['GET', '/api/v1/intelligence/history/[metric]'],
  ['GET', '/api/v1/intelligence/hodl-waves'],
  ['GET', '/api/v1/intelligence/l2'],
  ['GET', '/api/v1/intelligence/lightning'],
  ['GET', '/api/v1/intelligence/mempool-intel'],
  ['GET', '/api/v1/intelligence/mining'],
  ['GET', '/api/v1/intelligence/mvrv'],
  ['GET', '/api/v1/intelligence/network'],
  ['GET', '/api/v1/intelligence/nupl'],
  ['GET', '/api/v1/intelligence/patterns/[addr]'],
  ['GET', '/api/v1/intelligence/portfolio/[addr]'],
  ['GET', '/api/v1/intelligence/risk/[addr]'],
  ['GET', '/api/v1/intelligence/signal'],
  ['GET', '/api/v1/intelligence/sopr'],
  ['GET', '/api/v1/intelligence/whales'],
  ['GET', '/api/v1/lightning/channels/[chanId]'],
  ['GET', '/api/v1/lightning/node/[pubkey]'],
  ['GET', '/api/v1/lightning/routing-fee'],
  ['GET', '/api/v1/mempool'],
  ['GET', '/api/v1/ordinals'],
  ['GET', '/api/v1/price'],
  ['GET', '/api/v1/runes'],
  ['GET', '/api/v1/runes/[ticker]'],
  ['GET', '/api/v1/runes/[ticker]/holders'],
  ['GET', '/api/v1/runes/[ticker]/transfers'],
  ['GET', '/api/v1/runes/trending'],
  ['GET', '/api/v1/safe'],
  ['GET', '/api/v1/security/threat/[addr]'],
  ['GET', '/api/v1/sol/address/[addr]'],
  ['GET', '/api/v1/sol/fees'],
  ['GET', '/api/v1/solv/liquidity'],
  ['GET', '/api/v1/solv/reserves'],
  ['GET', '/api/v1/solv/risk'],
  ['GET', '/api/v1/solv/yield'],
  ['GET', '/api/v1/stream'],
  ['GET', '/api/v1/stream/whales'],
  ['GET', '/api/v1/taproot/assets/[addr]'],
  ['GET', '/api/v1/taproot/assets/[addr]/[assetId]'],
  ['GET', '/api/v1/tx/[txid]'],
  ['GET', '/api/v1/tx/[txid]/status'],
  ['POST', '/api/v1/tx/broadcast'],
  ['POST', '/api/v1/zk/age-proof'],
  ['POST', '/api/v1/zk/balance-proof'],
  ['POST', '/api/v1/zk/membership'],
  ['POST', '/api/v1/zk/verify'],
];

export const patternOf = (route: string) => new RegExp(`^${route.replace(/\[[^\]]+\]/g, '[^/]+')}$`);
export const cleanPath = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);

const LIST = ROUTES.map(([method, route]) => ({ method, pattern: patternOf(route) }));

/** 200: there is such an address for this method, 405: only for another one, 404: none. */
export function whichRoute(method: string, path: string): 200 | 404 | 405 {
  const found = LIST.filter((r) => r.pattern.test(cleanPath(path)));
  if (!found.length) return 404;
  return found.some((r) => r.method === (method === 'HEAD' ? 'GET' : method)) ? 200 : 405;
}
