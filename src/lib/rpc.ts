/**
 * Centralized RPC Configuration
 *
 * Solana: only the free public address of Solana, no key and no setting (Ai, 2026-12-24). Whistle is out: it did not answer, and its
 * key stood in SOLANA_RPC_URL, which the public index printed. That setting has no effect any more.
 * EVM chains: configurable via environment variables.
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
      throw new Error(data.error.message || 'RPC error');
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

interface EvmRpcConfig {
  url: string;
  chainId: number;
  name: string;
}

const EVM_RPCS: Record<string, EvmRpcConfig> = {
  ethereum: {
    url: process.env.ETH_RPC_URL || 'https://eth.llamarpc.com',
    chainId: 1,
    name: 'Ethereum',
  },
  bnb: {
    url: process.env.BNB_RPC_URL || 'https://bsc-dataseed1.binance.org',
    chainId: 56,
    name: 'BNB Chain',
  },
  arbitrum: {
    url: process.env.ARB_RPC_URL || 'https://arb1.arbitrum.io/rpc',
    chainId: 42161,
    name: 'Arbitrum',
  },
  base: {
    url: process.env.BASE_RPC_URL || 'https://mainnet.base.org',
    chainId: 8453,
    name: 'Base',
  },
  avalanche: {
    url: process.env.AVAX_RPC_URL || 'https://api.avax.network/ext/bc/C/rpc',
    chainId: 43114,
    name: 'Avalanche',
  },
};

/**
 * Get EVM RPC URL for a chain
 */
export function getEvmRpc(chain: string): EvmRpcConfig {
  const config = EVM_RPCS[chain.toLowerCase()];
  if (!config) throw new Error(`Unknown chain: ${chain}`);
  return config;
}

/**
 * Make an eth_call to an EVM chain (read-only)
 */
export async function evmCall(
  chain: string,
  to: string,
  data: string
): Promise<string> {
  const rpc = getEvmRpc(chain);
  const res = await fetch(rpc.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_call',
      params: [{ to, data }, 'latest'],
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) throw new Error(`${rpc.name} RPC ${res.status}`);
  const result = await res.json();
  if (result.error) throw new Error(result.error.message || `${rpc.name} RPC error`);
  return result.result;
}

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

export interface RpcHealth {
  solana: { url: string; status: 'ok' | 'down'; latencyMs?: number };
  evm: Record<string, { url: string; status: 'ok' | 'down'; latencyMs?: number }>;
}

/**
 * Check health of all configured RPCs
 */
export async function checkRpcHealth(): Promise<RpcHealth> {
  const health: RpcHealth = {
    solana: { url: SOLANA_RPC, status: 'ok' },
    evm: {},
  };

  // Solana health
  try {
    const start = Date.now();
    await solanaRpcCall('getSlot');
    health.solana.latencyMs = Date.now() - start;
  } catch {
    health.solana.status = 'down';
  }

  // EVM health (check each chain)
  for (const [chain, config] of Object.entries(EVM_RPCS)) {
    try {
      const start = Date.now();
      const res = await fetch(config.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
      });
      health.evm[chain] = {
        url: config.url,
        status: res.ok ? 'ok' : 'down',
        latencyMs: Date.now() - start,
      };
    } catch {
      health.evm[chain] = { url: config.url, status: 'down' };
    }
  }

  return health;
}

/**
 * Get available chains list
 */
export function getAvailableChains(): string[] {
  return Object.keys(EVM_RPCS);
}

/** Any read call to an EVM chain. */
export async function evmRpc(chain: string, method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch(getEvmRpc(chain).url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(10_000) });
  const j = await res.json() as { result?: unknown; error?: { message?: string } };
  if (!res.ok || j.error || j.result === undefined) throw new Error(j.error?.message || `RPC ${res.status}`);
  return j.result;
}
