/**
 * API Key Management — Developer API Key System
 *
 * Provides generate, validate, track, and revoke operations for API keys.
 * Keys are stored in Upstash Redis as hashes with usage counters.
 *
 * Redis key schema:
 *   apikey:{key_hash}     — Hash: { preview, tier, label, created, expires, active } (rows from before 2026-12-24 also hold `key`)
 *   apikey:{key_hash}:usage:{date} — Hash: { endpoint: count, ... }
 *   apikey:{key_hash}:daily:{date} — String: total count for the day
 *   apikey:index          — Set of all active key hashes
 *   apikey:revoked        — Set of revoked key hashes
 */

import { getRedis } from '@/lib/redis';

/** Web Crypto API helpers (Edge Runtime compatible) */
function getRandomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ============ TYPES ============

export type ApiKeyTier = 'free' | 'pro' | 'enterprise';

export interface ApiKeyInfo {
  key: string;          // preview only (btcfi_xxxxx...yyyy); the key itself is shown once, when it is made
  keyHash: string;      // SHA256 hash used as Redis key
  tier: ApiKeyTier;
  label: string;
  created: string;      // ISO date
  expires: string | null;
  active: boolean;
}

export interface ApiKeyUsageStats {
  keyHash: string;
  tier: ApiKeyTier;
  label: string;
  totalToday: number;
  dailyBreakdown: Record<string, number>;       // date → count
  endpointBreakdown: Record<string, number>;     // endpoint → total count
  dailyEndpointBreakdown: Record<string, Record<string, number>>; // date → {endpoint: count}
  createdAt: string;
}

export interface TierConfig {
  label: string;
  dailyLimit: number;
  monthlyPrice: number;
}

// ============ TIER CONFIGURATION ============

export const TIER_CONFIGS: Record<ApiKeyTier, TierConfig> = {
  free: {
    label: 'Free',
    dailyLimit: 100,
    monthlyPrice: 0,
  },
  pro: {
    label: 'Pro',
    dailyLimit: 1000,
    monthlyPrice: 29,
  },
  enterprise: {
    label: 'Enterprise',
    dailyLimit: Infinity,
    monthlyPrice: 299,
  },
};

// ============ KEY GENERATION ============

/**
 * Generate a random API key with prefix 'btcfi_'.
 * The key is 32 hex chars (128 bits of entropy) + prefix.
 */
export async function generateApiKey(): Promise<{ key: string; keyHash: string }> {
  const randomHex = getRandomHex(16);
  const key = `btcfi_${randomHex}`;
  const keyHash = await hashKey(key);
  return { key, keyHash };
}

/**
 * Hash an API key for storage. Uses SHA-256 to avoid storing raw keys.
 */
export async function hashKey(key: string): Promise<string> {
  return await sha256Hex(key);
}

export const keyPreview = (key: string) => `${key.slice(0, 11)}...${key.slice(-4)}`;
/** The client gives 'true' back as true, so `!== 'true'` refused every key (found 2026-12-24). */
const isOn = (v: unknown) => String(v) === 'true';

// ============ KEY CRUD ============

/**
 * Store a new API key in Redis.
 */
export async function createApiKey(
  key: string,
  keyHash: string,
  tier: ApiKeyTier,
  label: string,
  expiresDays?: number
): Promise<ApiKeyInfo> {
  const redis = getRedis();
  const now = new Date().toISOString();
  const expires = expiresDays
    ? new Date(Date.now() + expiresDays * 86400000).toISOString()
    : null;

  const data = {
    preview: keyPreview(key), // 2026-12-24: the key itself is not stored any more, only its hash (the name of this row)
    tier,
    label,
    created: now,
    expires: expires || '',
    active: 'true',
  };

  // Store key info as hash
  await redis.hset(`apikey:${keyHash}`, data);
  // Add to active index
  await redis.sadd('apikey:index', keyHash);

  return {
    key: keyPreview(key),
    keyHash,
    tier,
    label,
    created: now,
    expires,
    active: true,
  };
}

/**
 * Validate an API key against Redis. Returns key info if valid, null otherwise.
 */
export async function validateApiKey(
  key: string
): Promise<{ valid: boolean; info?: ApiKeyInfo; error?: string }> {
  if (!key || !/^btcfi_[0-9a-f]{32}$/.test(key)) {
    return { valid: false, error: 'Invalid key format' };
  }

  const redis = getRedis();
  const keyHash = await hashKey(key);

  // Check if revoked
  const isRevoked = await redis.sismember('apikey:revoked', keyHash);
  if (isRevoked) {
    return { valid: false, error: 'Key has been revoked' };
  }

  // Fetch key info
  const info = await redis.hgetall(`apikey:${keyHash}`) as Record<string, string>;

  if (!info || !Object.hasOwn(TIER_CONFIGS, String(info.tier))) {
    return { valid: false, error: 'Key not found' };
  }

  if (!isOn(info.active)) {
    return { valid: false, error: 'Key is inactive' };
  }

  // Check expiration
  if (info.expires && !(new Date(info.expires) > new Date())) {
    return { valid: false, error: 'Key has expired' };
  }

  return {
    valid: true,
    info: {
      key: keyPreview(key),
      keyHash,
      tier: info.tier as ApiKeyTier,
      label: String(info.label ?? ''),
      created: info.created,
      expires: info.expires || null,
      active: true,
    },
  };
}

/**
 * Revoke an API key.
 */
export async function revokeApiKey(keyHash: string): Promise<boolean> {
  const redis = getRedis();
  await redis.hset(`apikey:${keyHash}`, { active: 'false' });
  await redis.srem('apikey:index', keyHash);
  await redis.sadd('apikey:revoked', keyHash);
  return true;
}

/**
 * List all API keys (admin use).
 */
export async function listApiKeys(): Promise<ApiKeyInfo[]> {
  const redis = getRedis();
  const keyHashes = await redis.smembers('apikey:index');

  const keys: ApiKeyInfo[] = [];
  for (const hash of keyHashes) {
    const info = await redis.hgetall(`apikey:${hash}`) as Record<string, string>;
    if (info && info.tier) {
      keys.push({
        key: info.preview || (info.key ? keyPreview(String(info.key)) : ''),
        keyHash: hash,
        tier: info.tier as ApiKeyTier,
        label: info.label,
        created: info.created,
        expires: info.expires || null,
        active: isOn(info.active),
      });
    }
  }

  return keys;
}

// ============ USAGE TRACKING ============

/**
 * Get today's date string (YYYY-MM-DD).
 */
function getToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Take one call from today's quota, in one atomic step (2026-12-24). It was "read, then count later", so many calls at the same
 * moment all saw the old number and got through. A batch counts as many calls as it has items. Throws when Redis does not answer.
 */
export async function takeQuota(keyHash: string, tier: ApiKeyTier, endpoint: string, calls = 1): Promise<{ allowed: boolean; remaining: number; usedToday: number }> {
  const redis = getRedis();
  const today = getToday();
  const limit = TIER_CONFIGS[tier].dailyLimit;
  const used = Number(await redis.eval(
    `local n = tonumber(redis.call('GET', KEYS[1]) or '0')
     if tonumber(ARGV[1]) >= 0 and n + tonumber(ARGV[4]) > tonumber(ARGV[1]) then return -1 - n end
     n = redis.call('INCRBY', KEYS[1], ARGV[4]); redis.call('EXPIRE', KEYS[1], ARGV[2])
     redis.call('HINCRBY', KEYS[2], ARGV[3], ARGV[4]); redis.call('EXPIRE', KEYS[2], ARGV[2])
     return n`,
    [`apikey:${keyHash}:daily:${today}`, `apikey:${keyHash}:usage:${today}`], [limit === Infinity ? -1 : limit, 31 * 86400, endpoint.slice(0, 200), calls]));
  return used < 0 ? { allowed: false, remaining: Math.max(0, limit + used + 1), usedToday: -used - 1 } : { allowed: true, remaining: limit === Infinity ? Infinity : limit - used, usedToday: used };
}

/**
 * Check if a key has remaining quota for today.
 * Returns { allowed, remaining, limit, usedToday }
 */
export async function checkQuota(
  keyHash: string,
  tier: ApiKeyTier
): Promise<{ allowed: boolean; remaining: number; limit: number | string; usedToday: number }> {
  const redis = getRedis();
  const today = getToday();
  const config = TIER_CONFIGS[tier];

  if (config.dailyLimit === Infinity) {
    return { allowed: true, remaining: Infinity, limit: 'unlimited', usedToday: 0 };
  }

  const usedToday = await redis.get<number>(`apikey:${keyHash}:daily:${today}`) || 0;
  const remaining = Math.max(0, config.dailyLimit - usedToday);

  return {
    allowed: remaining > 0,
    remaining,
    limit: config.dailyLimit,
    usedToday,
  };
}

/**
 * Get usage statistics for an API key.
 * Returns last 30 days of data.
 */
export async function getUsageStats(
  keyHash: string,
  tier: ApiKeyTier,
  label: string,
  createdAt: string
): Promise<ApiKeyUsageStats> {
  const redis = getRedis();
  const today = getToday();
  const endpointBreakdown: Record<string, number> = {};
  const dailyBreakdown: Record<string, number> = {};
  const dailyEndpointBreakdown: Record<string, Record<string, number>> = {};

  // Get last 30 days
  for (let i = 0; i < 30; i++) {
    const date = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const dailyCount = await redis.get<number>(`apikey:${keyHash}:daily:${date}`);
    if (dailyCount && dailyCount > 0) {
      dailyBreakdown[date] = dailyCount;
    }

    // Get per-endpoint breakdown for this day
    const endpointData = await redis.hgetall(`apikey:${keyHash}:usage:${date}`) as Record<string, string>;
    if (endpointData) {
      dailyEndpointBreakdown[date] = {};
      for (const [ep, count] of Object.entries(endpointData)) {
        const numCount = parseInt(count, 10);
        endpointBreakdown[ep] = (endpointBreakdown[ep] || 0) + numCount;
        dailyEndpointBreakdown[date][ep] = numCount;
      }
    }
  }

  // Today's count
  const todayCount = dailyBreakdown[today] || 0;

  return {
    keyHash,
    tier,
    label,
    totalToday: todayCount,
    dailyBreakdown,
    endpointBreakdown,
    dailyEndpointBreakdown,
    createdAt,
  };
}

/**
 * Get all usage stats for all keys (admin use).
 */
export async function getAllUsageStats(): Promise<Record<string, ApiKeyUsageStats>> {
  const keys = await listApiKeys();
  const stats: Record<string, ApiKeyUsageStats> = {};

  for (const keyInfo of keys) {
    stats[keyInfo.keyHash] = await getUsageStats(
      keyInfo.keyHash,
      keyInfo.tier,
      keyInfo.label,
      keyInfo.created
    );
  }

  return stats;
}
