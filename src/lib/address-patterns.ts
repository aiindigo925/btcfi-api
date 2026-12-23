/**
 * What can be seen in the last transactions of a Bitcoin address: 8 plain rules. It says what is there and how often, never what it means
 * for a person: no points, no level, no "clean", no "theft" (2026-12-24; ordinary change back to the same address was "CRITICAL, wash trading").
 */
import { getAddressTxs, getAddressUtxos, type Transaction, type UTXO } from './bitcoin';

export interface SeenPattern { id: string; count: number; text: string; tip?: string }
export interface PatternReport { address: string; transactionsLookedAt: number; unspentOutputs: number; rules: number; seen: SeenPattern[]; message: string }

const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const inputValue = (tx: Transaction) => tx.vin.reduce((sum, v) => sum + (v.prevout?.value || 0), 0);
type Rule = (txs: Transaction[], address: string, utxos: UTXO[]) => SeenPattern | null;

const RULES: Rule[] = [
  (txs) => { const n = txs.slice(0, 10).filter((tx) => tx.vin.length > 3 && inputValue(tx) / tx.vin.length < 100_000).length;
    return n >= 3 ? { id: 'small_inputs', count: n, text: `${s(n, 'transaction')} of the last 10 joined more than 3 small inputs (under 0.001 BTC on average).` } : null; },
  (txs) => {
    const times = new Map<string, number>();
    for (const tx of txs.slice(0, 20)) for (const v of tx.vout) if (v.scriptpubkey_address) times.set(v.scriptpubkey_address, (times.get(v.scriptpubkey_address) ?? 0) + 1);
    const n = txs.slice(0, 10).filter((tx) => tx.vout.length <= 2).flatMap((tx) => tx.vout).filter((v) => v.value > 1e8 && times.get(v.scriptpubkey_address) === 1).length;
    return n >= 2 ? { id: 'large_outputs', count: n, text: `${s(n, 'output')} of more than 1 BTC went to addresses that appear only once in the last 20 transactions.` } : null; },
  (_t, _a, utxos) => { const n = utxos.filter((u) => u.value <= 546).length;
    return n > 10 ? { id: 'tiny_outputs', count: n, text: `${s(n, 'unspent output')} of 546 sats or less.`, tip: 'Spending such tiny amounts together with others shows everybody that the addresses belong together.' } : null; },
  (txs, address) => { const n = txs.slice(0, 20).filter((tx) => tx.vout.some((v) => v.scriptpubkey_address === address) && tx.vin.some((v) => v.prevout?.scriptpubkey_address === address)).length;
    return n >= 3 ? { id: 'back_to_same_address', count: n, text: `${s(n, 'payment')} sent a part back to the same address.`, tip: 'Common with change. A new address for the change shows less to others.' } : null; },
  (txs) => { const n = txs.slice(0, 10).filter((tx) => { const c = new Map<number, number>(); for (const v of tx.vout) c.set(v.value, (c.get(v.value) ?? 0) + 1); return Math.max(0, ...c.values()) >= 3; }).length;
    return n >= 1 ? { id: 'equal_outputs', count: n, text: `${s(n, 'transaction')} of the last 10 ${n === 1 ? 'has' : 'have'} 3 or more outputs of exactly the same amount.` } : null; },
  (txs) => { const c = new Map<number, number>(); for (const tx of txs.slice(0, 50)) if (tx.status.block_height) c.set(tx.status.block_height, (c.get(tx.status.block_height) ?? 0) + 1);
    const n = [...c.values()].filter((x) => x >= 3).length;
    return n >= 2 ? { id: 'many_in_one_block', count: n, text: `${s(n, 'block')} hold 3 or more transactions of this address.` } : null; },
  (txs) => { const n = txs.slice(0, 20).filter((tx) => { if (tx.vout.length !== 2) return false; const all = inputValue(tx), [a, b] = tx.vout.map((v) => v.value).sort((x, y) => x - y); return a < all * 0.05 && b > all * 0.9; }).length;
    return n >= 3 ? { id: 'small_and_large_output', count: n, text: `${s(n, 'transaction')} of the last 20 had two outputs, one of them under 5 percent of the amount.` } : null; },
  (txs) => { const n = txs.slice(0, 10).filter((tx) => tx.vin.length > 5 && tx.vout.length <= 2).length;
    return n >= 2 ? { id: 'many_inputs_joined', count: n, text: `${s(n, 'transaction')} of the last 10 joined more than 5 inputs into 1 or 2 outputs.` } : null; },
];

export async function lookForPatterns(address: string): Promise<PatternReport> {
  const [utxos, txs] = await Promise.all([getAddressUtxos(address), getAddressTxs(address)]);
  const seen = RULES.map((rule) => rule(txs, address, utxos)).filter((x): x is SeenPattern => x !== null);
  const message = !txs.length && !utxos.length ? 'Nothing to look at: this address has no transactions.'
    : seen.length ? `${s(seen.length, 'thing')} of our 8 rules seen. This says nothing about the owner, and it is no proof of anything.`
    : `None of our 8 rules fits the last ${s(txs.length, 'transaction')}. This does not mean that the address is safe.`;
  return { address, transactionsLookedAt: txs.length, unspentOutputs: utxos.length, rules: RULES.length, seen, message };
}
