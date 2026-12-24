/**
 * Ethereum, read only: gas, one address, one transaction. Asked at the public addresses of lib/rpc.ts, one after the other.
 * What a source does not give is null, and nobody answering is an error. No value is ever 0 instead.
 */

import { ethers } from 'ethers';
import { withEvm, type Ask } from '@/lib/rpc';

/** A number of the chain ("0x1f"). Anything else is no answer, and the next address is asked. */
const int = (v: unknown): bigint => {
  if (typeof v !== 'string' || !/^0x[0-9a-f]+$/i.test(v)) throw new Error('RPC gave no number');
  return BigInt(v);
};
const gwei = (v: bigint | null) => (v === null ? null : (Number(v) / 1e9).toFixed(2));
const maybe = (v: unknown) => (v === null || v === undefined ? null : int(v));
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object';

export async function getEthGas() {
  const { value } = await withEvm('ethereum', async (ask) => {
    const [block, price, tip] = await Promise.all([ask('eth_getBlockByNumber', ['latest', false]), ask('eth_gasPrice'), ask('eth_maxPriorityFeePerGas').catch(() => null)]);
    if (!isObj(block)) throw new Error('RPC gave no block');
    const base = maybe(block.baseFeePerGas), priority = maybe(tip);
    return {
      gasPrice: { gwei: gwei(int(price)) },
      baseFee: { gwei: gwei(base) },
      maxFeePerGas: { gwei: base === null || priority === null ? null : gwei(base * BigInt(2) + priority) },
      maxPriorityFeePerGas: { gwei: gwei(priority) },
      blockNumber: Number(int(block.number)),
      timestamp: Number(int(block.timestamp)),
    };
  });
  return value;
}

export async function getEthAddress(addr: string) {
  if (!ethers.isAddress(addr)) throw new Error('Invalid Ethereum address');
  const { value } = await withEvm('ethereum', async (ask) => {
    const [balance, count, code] = await Promise.all([ask('eth_getBalance', [addr, 'latest']), ask('eth_getTransactionCount', [addr, 'latest']), ask('eth_getCode', [addr, 'latest'])]);
    if (typeof code !== 'string' || !/^0x([0-9a-f]{2})*$/i.test(code)) throw new Error('RPC gave no code');
    const wei = int(balance);
    return { address: addr, balance: { wei: wei.toString(), eth: ethers.formatEther(wei) }, transactionCount: Number(int(count)), isContract: code !== '0x' };
  });
  return value;
}

/** The transaction and its receipt. One address may not know it yet, so the others are asked too before we say "not found". */
class Unknown extends Error {}
async function lookUp(ask: Ask, hash: string) {
  const tx = await ask('eth_getTransactionByHash', [hash]);
  if (tx === null) throw new Unknown('Transaction not found');
  if (!isObj(tx) || String(tx.hash).toLowerCase() !== hash.toLowerCase()) throw new Error('RPC gave another transaction');
  const block = maybe(tx.blockNumber);
  const [receipt, head] = block === null ? [null, null] : await Promise.all([ask('eth_getTransactionReceipt', [hash]), ask('eth_blockNumber').then(int)]);
  if (block !== null && !isObj(receipt)) throw new Error('RPC gave no receipt');
  const r = receipt as Obj | null, wei = int(tx.value), gasPrice = maybe(tx.gasPrice), paid = maybe(r?.effectiveGasPrice);
  return {
    hash: String(tx.hash),
    from: ethers.getAddress(String(tx.from)),
    to: tx.to ? ethers.getAddress(String(tx.to)) : null,
    value: { wei: wei.toString(), eth: ethers.formatEther(wei) },
    gasLimit: int(tx.gas).toString(),
    gasPrice: gasPrice === null ? null : `${gwei(gasPrice)} gwei`,
    nonce: Number(int(tx.nonce)),
    blockNumber: block === null ? null : Number(block),
    status: r ? (r.status === undefined ? null : int(r.status) === BigInt(1) ? 'success' : 'failed') : 'pending',
    gasUsed: maybe(r?.gasUsed)?.toString() ?? null,
    effectiveGasPrice: paid === null ? null : `${gwei(paid)} gwei`,
    confirmations: block === null || head === null ? 0 : Math.max(1, Number(head - block) + 1), // the block of the transaction is the first
  };
}

export async function getEthTx(hash: string) {
  if (!/^0x[a-fA-F0-9]{64}$/.test(hash)) throw new Error('Invalid transaction hash');
  let unknown: Unknown | undefined; // somebody answered properly and does not know it
  try {
    return (await withEvm('ethereum', async (ask) => { try { return await lookUp(ask, hash); } catch (err) { if (err instanceof Unknown) unknown = err; throw err; } })).value;
  } catch (err) {
    throw unknown ?? err;
  }
}
