/**
 * BTCFi Intelligence Library
 * Smart analysis on top of raw Bitcoin data.
 * Phase 2 (MP0) — what Engrave mocks up, we ship.
 */

import {
  getAddressUtxos,
  getAddressInfo,
  getAddressTxs,
  getRecommendedFees,
  getMempoolSummary,
  getMempoolRecent,
  getBlockHeight,
  getLatestBlocks,
  getBtcPrice,
  getDifficultyAdjustment,
  averageInterval,
  type Transaction,
} from './bitcoin';

/** How much is waiting, in blocks: one block has room for 1 million vbytes. */
export const blocksWaiting = (vsize: number) => Math.ceil(vsize / 1_000_000);

// ============ JOINING SMALL OUTPUTS ============

/** Size of one input by the kind of address, in vbytes. For 3... the most common kind is taken, for long bc1q... the size is not known. */
const inputSize = (a: string): number | null => (a.startsWith('1') ? 148 : a.startsWith('3') ? 91 : a.startsWith('bc1p') ? 58 : a.startsWith('bc1q') && a.length === 42 ? 68 : null);

export async function getConsolidationAdvice(address: string) {
  const [utxos, fees, price] = await Promise.all([getAddressUtxos(address), getRecommendedFees(), getBtcPrice()]);
  const input = inputSize(address), n = utxos.length;
  const base = { address, utxoCount: n, dustUtxos: utxos.filter((u) => u.value <= 546).length, feeRates: { now: fees.fastestFee, hour: fees.hourFee, economy: fees.economyFee } };
  if (input === null) return { ...base, note: 'The size of an input of this kind of address cannot be told from the address, so no cost is given.' };
  if (n < 2) return { ...base, note: 'There is nothing to join.' };
  const cost = (sats: number) => ({ sats, usd: (sats / 1e8 * price.USD).toFixed(2) });
  const vsize = 42 + n * input; // one output and the rest of the transaction: 42
  return {
    ...base, inputVsize: input, estimatedVsize: vsize,
    joinNow: cost(vsize * fees.economyFee),
    spendAllLaterUnjoined: cost(n * input * fees.hourFee),
    spendOneLaterJoined: cost(input * fees.hourFee),
    difference: cost((n - 1) * input * fees.hourFee - vsize * fees.economyFee),
    note: 'Joining now costs the economy fee of this moment. The comparison takes the one-hour fee of this moment for one later payment that uses all outputs. Nobody knows the fee of later. Joining shows everybody that these outputs have one owner.',
  };
}

// ============ THE QUEUE AND FEES ============

export interface QueueStep { window: string; blocks: number; feeRate: number | null; reasoning: string }

/**
 * Where a fee rate stands in the queue of this moment. No forecast: it counts 1 million vbytes for a block and 6 blocks an hour, and nothing new
 * coming in. (Before: 2 million a block, and the lowest fee for a queue of up to 60 blocks, with a made-up "confidence".)
 */
export async function getFeePredictions(hours: number = 6) {
  const [fees, mempool] = await Promise.all([getRecommendedFees(), getMempoolSummary()]);
  const steps = [...mempool.fee_histogram].sort((a, b) => b[0] - a[0]);
  const predictions: QueueStep[] = [1, 2, 4, 6].filter((h) => h <= hours).map((h) => {
    const blocks = h * 6; let sum = 0;
    const at = steps.find(([, size]) => (sum += size) >= blocks * 1_000_000);
    return at
      ? { window: `${h}h`, blocks, feeRate: Math.ceil(at[0]), reasoning: `Above ${Math.ceil(at[0])} sat/vB you stand in the first ${blocks} blocks of the queue of this moment.` }
      : { window: `${h}h`, blocks, feeRate: null, reasoning: `The whole queue of this moment fits into ${blocks} blocks.` };
  });
  return {
    currentFees: fees, blocksWaiting: blocksWaiting(mempool.vsize), predictions,
    rule: 'No forecast. It shows the queue of this moment: 1 million vbytes for each block, 6 blocks an hour, nothing new coming in. New transactions do come in, so more may be needed.',
  };
}

// ============ WHALE DETECTION ============

/** Only what is seen in the transaction. Who moved the coins and why is not known: until 2026-12-24 every one was called "buy" or "sell". */
export type WhalePattern = 'merged' | 'single' | 'spread' | 'other' | 'pending';

export interface WhaleTransaction {
  txid: string;
  totalValueSats: number;
  totalValueBtc: string;
  totalValueUsd: string;
  fee: number;
  feeRate: string;
  /** null: still waiting for a block, the source does not name them */
  inputs: number | null;
  outputs: number | null;
  pattern: WhalePattern;
  patternText: string;
}

export function whalePattern(inputs: number, outputs: number): { pattern: WhalePattern; patternText: string } {
  const n = (x: number, word: string) => `${x} ${word}${x === 1 ? '' : 's'}`;
  if (inputs >= 3 && outputs <= 2) return { pattern: 'merged', patternText: `${n(inputs, 'input')} merged into ${n(outputs, 'output')}` };
  if (outputs === 1) return { pattern: 'single', patternText: 'Moved to one output' };
  if (outputs >= 5 && inputs <= 3) return { pattern: 'spread', patternText: `Spread from ${n(inputs, 'input')} over ${n(outputs, 'output')}` };
  return { pattern: 'other', patternText: `${n(inputs, 'input')}, ${n(outputs, 'output')}` };
}

export async function getWhaleTransactions(minBtc: number = 10): Promise<WhaleTransaction[]> {
  const [recentResult, priceResult, blocksResult] = await Promise.allSettled([
    getMempoolRecent(),
    getBtcPrice(),
    getLatestBlocks(1),
  ]);

  const recent = recentResult.status === 'fulfilled' ? recentResult.value : [];
  if (priceResult.status === 'rejected') throw new Error('no price'); // here stood a made-up price of $100,000
  const price = priceResult.value;
  const blocks = blocksResult.status === 'fulfilled' ? blocksResult.value : [];

  if (recentResult.status === 'rejected') {
    console.warn('[Whales] Mempool fetch failed, using block data only:', recentResult.reason?.message);
  }

  const minSats = minBtc * 1e8;
  const seen = new Set<string>();
  const whales: WhaleTransaction[] = [];

  // Source 1: Pending mempool txs (flat format: { txid, fee, vsize, value })
  for (const tx of recent) {
    const val = tx.value || 0;
    if (val < minSats || seen.has(tx.txid)) continue;
    seen.add(tx.txid);
    const feeRate = tx.vsize ? (tx.fee / tx.vsize) : 0;
    whales.push({
      txid: tx.txid,
      totalValueSats: val,
      totalValueBtc: (val / 1e8).toFixed(8),
      totalValueUsd: (val / 1e8 * price.USD).toFixed(2),
      fee: tx.fee,
      feeRate: `${feeRate.toFixed(1)} sat/vB`,
      inputs: null,
      outputs: null,
      pattern: 'pending',
      patternText: 'Waiting for a block',
    });
  }

  let blockRead = false;
  // Source 2: Latest block txs (full format with vout[])
  if (blocks.length > 0) {
    try {
      const blockHash = blocks[0].id;
      const res = await fetch(`https://mempool.space/api/block/${blockHash}/txs/0`);
      if (res.ok) {
        const blockTxs: any[] = await res.json();
        blockRead = true;
        for (const tx of blockTxs) {
          if (seen.has(tx.txid)) continue;
          const vouts: any[] = tx.vout || [];
          const totalOut = vouts.reduce((s: number, v: any) => s + (v.value || 0), 0);
          if (totalOut < minSats) continue;
          seen.add(tx.txid);
          const feeRate = tx.weight ? (tx.fee / tx.weight * 4) : 0;
          const ins = (tx.vin || []).length;
          const outs = vouts.length;

          whales.push({
            txid: tx.txid,
            totalValueSats: totalOut,
            totalValueBtc: (totalOut / 1e8).toFixed(8),
            totalValueUsd: (totalOut / 1e8 * price.USD).toFixed(2),
            fee: tx.fee || 0,
            feeRate: `${feeRate.toFixed(1)} sat/vB`,
            inputs: ins,
            outputs: outs,
            ...whalePattern(ins, outs),
          });
        }
      }
    } catch { /* block fetch failed, continue with mempool data */ }
  }
  if (recentResult.status === 'rejected' && !blockRead) throw new Error('no source answered'); // not "no large transactions"

  return whales.sort((a, b) => b.totalValueSats - a.totalValueSats);
}

// ============ ACTIVITY OF AN ADDRESS ============

/** Counts from the chain. Here stood a risk score from 0 to 100 and a grade from A to F, made of our own points (2026-12-24). */
export interface AddressActivity {
  address: string; balanceBtc: string; txCount: number; waitingTxCount: number; utxoCount: number; dustUtxoCount: number;
  lastTransactions: { count: number; averageInputs: number | null; averageOutputs: number | null };
  oldestUtxoBlock: number | null; newestUtxoBlock: number | null; summary: string;
}

export async function getAddressActivity(address: string): Promise<AddressActivity> {
  const [info, utxos, txs] = await Promise.all([getAddressInfo(address), getAddressUtxos(address), getAddressTxs(address)]);
  const last = txs.slice(0, 20), avg = (f: (t: Transaction) => number) => (last.length ? Math.round(last.reduce((s, t) => s + f(t), 0) / last.length * 10) / 10 : null);
  const heights = utxos.map((u) => u.status.block_height).filter((h): h is number => typeof h === 'number');
  const sats = info.chain_stats.funded_txo_sum - info.chain_stats.spent_txo_sum, n = info.chain_stats.tx_count;
  return {
    address, balanceBtc: (sats / 1e8).toFixed(8), txCount: n, waitingTxCount: info.mempool_stats.tx_count,
    utxoCount: utxos.length, dustUtxoCount: utxos.filter((u) => u.value <= 546).length,
    lastTransactions: { count: last.length, averageInputs: avg((t) => t.vin.length), averageOutputs: avg((t) => t.vout.length) },
    oldestUtxoBlock: heights.length ? Math.min(...heights) : null, newestUtxoBlock: heights.length ? Math.max(...heights) : null,
    summary: n ? `${n} confirmed transactions, ${utxos.length} unspent outputs, ${(sats / 1e8).toFixed(8)} BTC. These are counts, not a verdict.` : 'No confirmed transactions.',
  };
}

// ============ THE NETWORK NOW ============

export async function getNetworkHealth() {
  const [mempool, fees, blocks, height, price, adjustment] = await Promise.all([
    getMempoolSummary(), getRecommendedFees(), getLatestBlocks(10), getBlockHeight(), getBtcPrice(), getDifficultyAdjustment(),
  ]);
  const interval = averageInterval(blocks);
  return {
    mempool: { count: mempool.count, vsizeMB: (mempool.vsize / 1_000_000).toFixed(2), totalFeeBtc: (mempool.total_fee / 1e8).toFixed(4), blocksWaiting: blocksWaiting(mempool.vsize) },
    blockProduction: {
      height, blocksLookedAt: blocks.length, avgIntervalSec: interval, blocksPerHour: interval ? (3600 / interval).toFixed(1) : null,
      lastBlockAgeSec: blocks.length ? Math.max(0, Math.round(Date.now() / 1000 - blocks[0].timestamp)) : null,
    },
    feeMarket: fees,
    difficultyAdjustment: { blocksUntil: 2016 - (height % 2016), expectedChangePercent: adjustment },
    price: { usd: price.USD, eur: price.EUR },
  };
}
