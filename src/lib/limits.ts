/**
 * Counters in Redis (2026-12-24). One atomic step: count, and forget the count when its window is over. Works in the middleware too.
 * Throws when Redis does not answer: whoever protects money, keys or data then refuses.
 */
import { getRedis } from '@/lib/redis';

const HIT = `
  local n = redis.call('INCR', KEYS[1])
  if n == 1 or redis.call('TTL', KEYS[1]) < 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  return {n, redis.call('TTL', KEYS[1])}`;

export interface Hit { ok: boolean; left: number; resetSeconds: number }

export async function hit(name: string, limit: number, windowSeconds: number): Promise<Hit> {
  const [n, ttl] = (await getRedis().eval(HIT, [`limit:${name}`], [windowSeconds])) as [number, number];
  return { ok: Number(n) <= limit, left: Math.max(0, limit - Number(n)), resetSeconds: Math.max(1, Number(ttl)) };
}

/** How often it was counted so far, without counting. */
export async function hits(name: string): Promise<number> {
  return Number(await getRedis().get(`limit:${name}`)) || 0;
}

/** When Redis is away: each server counts for itself. Weaker, but not open. */
const own = new Map<string, { n: number; until: number }>();
export function hitHere(name: string, limit: number, windowSeconds: number, now = Date.now()): Hit {
  if (own.size > 10_000) { for (const [k, v] of own) if (v.until <= now) own.delete(k); if (own.size > 10_000) own.clear(); }
  const e = own.get(name), v = e && e.until > now ? e : { n: 0, until: now + windowSeconds * 1000 };
  v.n++; own.set(name, v);
  return { ok: v.n <= limit, left: Math.max(0, limit - v.n), resetSeconds: Math.max(1, Math.ceil((v.until - now) / 1000)) };
}
