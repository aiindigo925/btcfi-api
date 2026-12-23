/**
 * Addresses that paid together: they stand as inputs in the same transaction. Usually one owner signs all inputs, so they MAY belong
 * together; joint payments of several people (CoinJoin) break the rule. Each link names its transactions, so anybody can look.
 *
 * Taken out on 2026-12-24: names of owners (invented), "same block = same owner" (strangers), change by the smaller or rounder amount (a
 * weak rule, and the round amount is rather the payment), all confidence numbers and the risk score.
 */
import { getAddressInfo, getAddressTxs, type Transaction } from './bitcoin';
import { safeGet, safeSet } from './redis';

export interface LinkedAddress { address: string; txids: string[] }
export interface GraphNode { address: string; depth: number; transactionsLookedAt: number | null }
export interface GraphEdge { from: string; to: string; txid: string; sharedTransactions: number }
export interface GraphData { root: string; max_depth: number; rule: string; complete: boolean; nodes: GraphNode[]; edges: GraphEdge[]; total_addresses: number; total_connections: number }

export const LINK_RULE = 'Inputs of the same transaction. They may belong to the same owner; joint payments (CoinJoin) break this rule. Only the most recent transactions are looked at.';
const TTL = 600;
const MAX_NODES = 60; // each one is a call to the source

function paidTogether(addr: string, txs: Transaction[]): LinkedAddress[] {
  const linked = new Map<string, string[]>();
  for (const tx of txs) {
    const inputs = new Set(tx.vin.map((v) => v.prevout?.scriptpubkey_address as string | undefined).filter((a): a is string => !!a));
    if (!inputs.delete(addr)) continue;
    for (const a of inputs) linked.set(a, [...(linked.get(a) ?? []), tx.txid]);
  }
  return [...linked].map(([address, txids]) => ({ address, txids })).sort((a, b) => b.txids.length - a.txids.length);
}

export async function analyzeAddress(addr: string) {
  const key = `cluster:v2:${addr}`, cached = await safeGet(key);
  if (cached) { try { return JSON.parse(cached); } catch { /* ask again */ } }
  const [txs, info] = await Promise.all([getAddressTxs(addr), getAddressInfo(addr)]);
  const linked = paidTogether(addr, txs);
  const result = {
    address: addr, rule: LINK_RULE, transactionsLookedAt: txs.length, linked_count: linked.length, linked_addresses: linked,
    balance_btc: ((info.chain_stats.funded_txo_sum - info.chain_stats.spent_txo_sum) / 1e8).toFixed(8),
  };
  await safeSet(key, JSON.stringify(result), TTL);
  return result;
}

export async function getGraph(addr: string, depth: number = 2): Promise<GraphData> {
  const max = Math.min(depth, 5), key = `cluster:v2:graph:${addr}:${max}`, cached = await safeGet(key);
  if (cached) { try { return JSON.parse(cached); } catch { /* ask again */ } }
  const nodes = new Map<string, GraphNode>([[addr, { address: addr, depth: 0, transactionsLookedAt: null }]]), edges: GraphEdge[] = [], drawn = new Set<string>();
  let complete = true;
  for (const node of nodes.values()) { // grows while it runs: nearest first
    if (node.depth >= max) continue;
    let txs: Transaction[];
    try { txs = await getAddressTxs(node.address); } catch (err) { if (node.depth === 0) throw err; complete = false; continue; }
    node.transactionsLookedAt = txs.length;
    for (const l of paidTogether(node.address, txs)) {
      if (!nodes.has(l.address)) {
        if (nodes.size >= MAX_NODES) { complete = false; continue; }
        nodes.set(l.address, { address: l.address, depth: node.depth + 1, transactionsLookedAt: null });
      }
      const pair = [node.address, l.address].sort().join();
      if (!drawn.has(pair)) { drawn.add(pair); edges.push({ from: node.address, to: l.address, txid: l.txids[0], sharedTransactions: l.txids.length }); }
    }
  }
  const result: GraphData = { root: addr, max_depth: max, rule: LINK_RULE, complete, nodes: [...nodes.values()], edges, total_addresses: nodes.size, total_connections: edges.length };
  await safeSet(key, JSON.stringify(result), TTL);
  return result;
}
