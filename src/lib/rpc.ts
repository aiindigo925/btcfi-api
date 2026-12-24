/**
 * Centralized RPC Configuration
 *
 * Solana: only the free public address of Solana, no key and no setting. SOLANA_RPC_URL has no effect any more (2026-12-24).
 * EVM chains: public addresses without a key, tried one after the other; one of your own can be set. Read calls only.
 */

// ============ SOLANA RPC ============

const SOLANA_RPC = 'https://api.mainnet-beta.solana.com';

/**
 * Make a JSON-RPC call to Solana
 */
export async function solanaRpcCall(method: string, params: unknown[] = [], _retries = 0): Promise<unknown> {
  const MAX_RETRIES = 1;
  try {
    const res = await fetch(SOLANA_RPC, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method,
        params,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      throw new Error(`Solana RPC ${res.status}`);
    }

    const data = await res.json();
    if (data.error) {
      throw new Error(`RPC error: ${data.error.message || 'no text'}`); // the text of the server goes to the log, never to a caller
    }
    return data.result;
  } catch (error) {
    // one more try after a short pause: the public address refuses single calls when it is busy
    if (_retries < MAX_RETRIES) {
      await new Promise((r) => setTimeout(r, 400));
      return solanaRpcCall(method, params, _retries + 1);
    }
    throw error;
  }
}

// ============ EVM RPC ============

/** Public addresses that need no key, in this order; one of your own (…_RPC_URL) comes first. Named by their operators, 2026-12-24. */
const EVM_RPCS: Record<string, { chainId: number; own: string | undefined; open: string[] }> = {
  ethereum: { chainId: 1, own: process.env.ETH_RPC_URL, open: ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org', 'https://eth.api.onfinality.io/public'] },
  bnb: { chainId: 56, own: process.env.BNB_RPC_URL, open: ['https://bsc-dataseed.bnbchain.org', 'https://bsc-dataseed-public.bnbchain.org'] },
  arbitrum: { chainId: 42161, own: process.env.ARB_RPC_URL, open: ['https://arb1.arbitrum.io/rpc'] },
  base: { chainId: 8453, own: process.env.BASE_RPC_URL, open: ['https://mainnet.base.org'] },
  avalanche: { chainId: 43114, own: process.env.AVAX_RPC_URL, open: ['https://api.avax.network/ext/bc/C/rpc'] },
};
const CALL_MS = 4_000; // one call to one address
const ALL_MS = 15_000; // all addresses and all calls of one question together
const CHECKED_MS = 10 * 60_000; // so long we trust that an address is still on the right chain
const rightChain = new Map<string, number>();

export type Ask = (method: string, params?: unknown[]) => Promise<unknown>;

/** One call, never a batch. Anything but a proper answer is an error: a refusal, a web page, an error of the server. */
async function askEvm(url: string, method: string, params: unknown[], until: number): Promise<unknown> {
  const left = until - Date.now();
  if (left <= 0) throw new Error('RPC: no time left');
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(Math.min(CALL_MS, left)) });
  if (!res.ok) throw new Error(`RPC ${res.status}`);
  const j = await res.json() as { result?: unknown; error?: { message?: string } } | null;
  if (!j || j.error || j.result === undefined) throw new Error(`RPC error: ${j?.error?.message || 'no result'}`); // the first words are ours, so no route takes a foreign text for its own
  return j.result;
}

/**
 * Lets `run` ask one address after the other, until one gives everything it needs. All values of one answer come from the same address.
 * An address on another chain is passed over. Throws when nobody answers: no value is made up. `host` is what may be shown.
 */
export async function withEvm<T>(chain: string, run: (ask: Ask) => Promise<T>): Promise<{ value: T; host: string }> {
  const config = EVM_RPCS[chain.toLowerCase()];
  if (!config) throw new Error(`Unknown chain: ${chain}`);
  const until = Date.now() + ALL_MS;
  let last: unknown;
  for (const url of [...(config.own ? [config.own] : []), ...config.open]) {
    if (last && Date.now() >= until) break;
    try {
      if (Date.now() - (rightChain.get(url) ?? -Infinity) > CHECKED_MS) {
        if (Number(await askEvm(url, 'eth_chainId', [], until)) !== config.chainId) throw new Error('another chain');
        rightChain.set(url, Date.now());
      }
      const value = await run((method, params = []) => askEvm(url, method, params, until));
      return { value, host: url === config.own ? 'own setting' : new URL(url).host };
    } catch (err) { last = err; }
  }
  throw last;
}

/** Any read call to an EVM chain. */
export const evmRpc = async (chain: string, method: string, params: unknown[]): Promise<unknown> => (await withEvm(chain, (ask) => ask(method, params))).value;

/**
 * Make an eth_call to an EVM chain (read-only)
 */
export const evmCall = async (chain: string, to: string, data: string): Promise<string> => String(await evmRpc(chain, 'eth_call', [{ to, data }, 'latest']));

/**
 * Read ERC-20 totalSupply from a contract
 */
export async function erc20TotalSupply(chain: string, contract: string): Promise<bigint> {
  // totalSupply() selector: 0x18160ddd
  const result = await evmCall(chain, contract, '0x18160ddd');
  return BigInt(result);
}

/**
 * Read ERC-20 balanceOf from a contract
 */
export async function erc20BalanceOf(chain: string, contract: string, address: string): Promise<bigint> {
  // balanceOf(address) selector: 0x70a08231 + address padded to 32 bytes
  const paddedAddr = address.toLowerCase().replace('0x', '').padStart(64, '0');
  const result = await evmCall(chain, contract, `0x70a08231${paddedAddr}`);
  return BigInt(result);
}

// ============ HEALTH CHECK ============

type Health = { status: 'ok' | 'down'; latencyMs?: number; host?: string };
export interface RpcHealth { solana: Health; evm: Record<string, Health> }

/**
 * Check health of all configured RPCs, side by side. `host` is the one that answered.
 */
export async function checkRpcHealth(): Promise<RpcHealth> {
  const timed = async (ask: () => Promise<string | undefined>): Promise<Health> => {
    const start = Date.now();
    try { const host = await ask(); return { status: 'ok', latencyMs: Date.now() - start, ...(host ? { host } : {}) }; } catch { return { status: 'down' }; }
  };
  const [solana, ...evm] = await Promise.all([
    timed(async () => { if (typeof await solanaRpcCall('getSlot', [], 1) !== 'number') throw new Error('no slot number'); return undefined; }),
    ...Object.keys(EVM_RPCS).map((chain) => timed(async () => (await withEvm(chain, async (ask) => { if (!/^0x[0-9a-f]+$/i.test(String(await ask('eth_blockNumber')))) throw new Error('no block number'); })).host)),
  ]);
  return { solana, evm: Object.fromEntries(Object.keys(EVM_RPCS).map((chain, i) => [chain, evm[i]])) };
}

/**
 * Get available chains list
 */
export function getAvailableChains(): string[] {
  return Object.keys(EVM_RPCS);
}
