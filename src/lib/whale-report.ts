/** What the daily and the weekly post to the channel share. Counts only what was seen (2026-12-24: were "buys", "sells" and a "sentiment"). */
import { getRedis } from './redis';

export interface WhaleDayEntry { txid: string; btc: number; usd: number; pattern: string; ts: number }

const SHAPES: [string, string][] = [['merged', '🔀 Inputs merged into 1 or 2 outputs'], ['single', '➡️ Moved to one output'], ['spread', '🌿 Spread over 5 or more outputs'], ['other', '▫️ Other'], ['pending', '⏳ Seen while waiting for a block']];

/** The entries of a day; null when nothing was kept. Entries from before the change (no pattern) are left out: their dollars may rest on a made-up price. */
export function readDay(raw: unknown): WhaleDayEntry[] | null {
  const l = Array.isArray(raw) ? raw.filter((w) => w && typeof w.pattern === 'string' && Number.isFinite(w.btc)) : [];
  return l.length ? l : null;
}
export function countShapes(list: WhaleDayEntry[]) {
  return SHAPES.map(([pattern, label]) => { const l = list.filter((w) => w.pattern === pattern); return { pattern, label, count: l.length, btc: Math.round(l.reduce((s, w) => s + w.btc, 0) * 100) / 100 }; }).filter((x) => x.count > 0);
}
/** The sum in dollars, or null when one entry has none: then no dollars are shown, and the post still goes out. */
export const dollars = (list: { usd?: number }[]) => (list.every((w) => Number.isFinite(w.usd)) ? list.reduce((s, w) => s + w.usd!, 0) : null);
export const dayKeyOf = (daysAgo: number, now = Date.now()) => new Date(now - daysAgo * 86_400_000).toISOString().split('T')[0];

/** Vercel may start a job twice. The first one gets the right to post; `giveBack` when Telegram did not take the post. Throws without Redis: no post. */
export async function onlyOnce(name: string): Promise<{ first: boolean; giveBack: () => Promise<unknown> }> {
  const redis = getRedis(), key = `whale:posted:${name}`;
  return { first: (await redis.set(key, '1', { nx: true, ex: 10 * 86_400 })) !== null, giveBack: () => redis.del(key).catch(() => 0) };
}
export const SAMPLE_NOTE = 'Seen in our sample, not all of the network\\. Amounts are the sum of all outputs, change included\\.';
