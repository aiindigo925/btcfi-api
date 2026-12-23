/** The Lightning network in numbers, from mempool.space. No answer is an error, not a zero (2026-12-24). */
import { fetchBitcoinData } from './bitcoin';

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

export async function getLightningStats() {
  const [stats, ranking] = await Promise.all([fetchBitcoinData('/v1/lightning/statistics/latest'), fetchBitcoinData('/v1/lightning/nodes/rankings').catch(() => null)]);
  const s = stats?.latest, totalCapacity = num(s?.total_capacity), channelCount = num(s?.channel_count);
  if (totalCapacity === null || !channelCount) throw new Error('Lightning statistics not readable');
  return {
    totalCapacity, channelCount, nodeCount: num(s.node_count), avgChannelSize: Math.round(totalCapacity / channelCount), asOf: s.added ?? null,
    topNodes: (Array.isArray(ranking?.topByCapacity) ? ranking.topByCapacity : []).filter((n: { alias?: string; capacity?: number }) => n.alias && num(n.capacity) !== null).slice(0, 10).map((n: { alias: string; capacity: number }) => ({ alias: n.alias, capacity: n.capacity })),
  };
}
