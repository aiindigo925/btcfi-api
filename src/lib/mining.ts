/**
 * Mining: hashrate, difficulty, pools and blocks, all from mempool.space. What the source does not say is null, never a filler
 * (2026-12-24: "Unknown 100 %", "600 s", "blocks 24h" for the 15 blocks of the list). Kept for 10 minutes.
 */
import { averageInterval, fetchBitcoinData, getDifficultyAdjustment, getLatestBlocks } from './bitcoin';
import { safeGet, safeSet } from './redis';

const CACHE_KEY = 'mining:analytics:v2';
const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : null);
const hashes = (h: number | null) => (h === null ? null : h >= 1e21 ? `${(h / 1e21).toFixed(2)} ZH/s` : `${(h / 1e18).toFixed(1)} EH/s`);

export async function getMiningAnalytics() {
  const cached = await safeGet(CACHE_KEY);
  if (cached) { try { return JSON.parse(cached); } catch { /* ask again */ } }

  const [rate, pools, change, blocks] = await Promise.all([
    fetchBitcoinData('/v1/mining/hashrate/3d').catch(() => null), fetchBitcoinData('/v1/mining/pools/24h').catch(() => null), getDifficultyAdjustment(), getLatestBlocks(15).catch(() => []),
  ]);
  const day = num(pools?.blockCount), interval = averageInterval(blocks);
  const list = (Array.isArray(pools?.pools) ? pools.pools : []).filter((p: { name?: string; blockCount?: number }) => p.name && num(p.blockCount));
  const hashrate = num(rate?.currentHashrate), difficulty = num(rate?.currentDifficulty) ?? num(blocks[0]?.difficulty);
  if (hashrate === null && difficulty === null && !list.length) throw new Error('mining source did not answer');

  const result = {
    hashrate: { hashrate: hashes(hashrate), hashesPerSecond: hashrate },
    difficulty: { current: difficulty, expectedChangePercent: change },
    poolDistribution: day ? list.map((p: { name: string; blockCount: number }) => ({ name: p.name, blockCount: p.blockCount, sharePercent: Math.round(p.blockCount / day * 1000) / 10 })) : [],
    blockStats: { blocksLast24h: day, avgBlockTime: interval ? `${interval}s` : null, avgBlockTimeOverBlocks: blocks.length },
    timestamp: new Date().toISOString(),
  };
  await safeSet(CACHE_KEY, JSON.stringify(result), 600);
  return result;
}
