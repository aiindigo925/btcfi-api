/**
 * Shared Upstash Redis client
 * Used by: whale cron (dedup), watchlist (Phase 2), revenue tracking
 */

import { Redis } from '@upstash/redis/cloudflare';

let _redis: Redis | null = null;

export function getRedis(): Redis {
  if (!_redis) {
    _redis = Redis.fromEnv({
      UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL!,
      UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN!,
    });
  }
  return _redis;
}

export async function safeGet(key: string): Promise<string | null> {
  try {
    // The client turns stored JSON back into an object by itself. Every caller here expects the text and parses it, so nothing that
    // was stored could be read again: no cache, no portfolio, no alert (found 2026-12-24).
    const v: unknown = await getRedis().get(key);
    return v === null || v === undefined ? null : typeof v === 'string' ? v : JSON.stringify(v);
  } catch {
    return null;
  }
}

export async function safeSet(key: string, value: string, ttlSeconds?: number): Promise<void> {
  try {
    const redis = getRedis();
    if (ttlSeconds) {
      await redis.set(key, value, { ex: ttlSeconds } as any);
    } else {
      await redis.set(key, value);
    }
  } catch {}
}


