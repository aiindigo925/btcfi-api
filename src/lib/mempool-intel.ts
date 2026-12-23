/** The queue of waiting transactions: size, fee steps, large ones. Only what mempool.space says at this moment. Kept for 30 seconds. */
import { getMempoolRecent, getMempoolSummary, getRecommendedFees } from './bitcoin';
import { blocksWaiting } from './intelligence';
import { safeGet, safeSet } from './redis';

const CACHE_KEY = 'mempool-intel:v2';
const STEPS: [label: string, upTo: number][] = [['0-1', 1], ['1-2', 2], ['2-5', 5], ['5-10', 10], ['10-20', 20], ['20-50', 50], ['50+', Infinity]];
const r2 = (x: number) => Math.round(x * 100) / 100;

export async function getMempoolIntel() {
  const cached = await safeGet(CACHE_KEY);
  if (cached) { try { return JSON.parse(cached); } catch { /* ask again */ } }

  const [summary, recent, fees] = await Promise.all([getMempoolSummary(), getMempoolRecent().catch(() => null), getRecommendedFees()]);
  const sizes = STEPS.map(() => 0);
  for (const [rate, size] of summary.fee_histogram) sizes[STEPS.findIndex(([, upTo]) => rate <= upTo)] += size;
  const all = sizes.reduce((a, b) => a + b, 0);

  const result = {
    mempool: { txCount: summary.count, vsizeMb: r2(summary.vsize / 1e6), totalFeesBtc: Math.round(summary.total_fee / 1e4) / 1e4, blocksWaiting: blocksWaiting(summary.vsize) },
    feeBands: STEPS.map(([label], i) => ({ range: `${label} sat/vB`, vsizeMb: r2(sizes[i] / 1e6), sharePercent: all ? r2(sizes[i] / all * 100) : 0 })),
    /** the names are the ones of mempool.space */
    feeMarket: { fastest: fees.fastestFee, halfHour: fees.halfHourFee, hour: fees.hourFee, economy: fees.economyFee, minimum: fees.minimumFee },
    largeAmongLast: recent && { lookedAt: recent.length, fromBtc: 10, transactions: recent.filter((tx) => tx.value >= 10e8).map((tx) => ({ txid: tx.txid, valueBtc: tx.value / 1e8, feeRate: tx.vsize ? Math.round(tx.fee / tx.vsize * 10) / 10 : null, vsize: tx.vsize ?? null })) },
    timestamp: new Date().toISOString(),
  };
  await safeSet(CACHE_KEY, JSON.stringify(result), 30);
  return result;
}
