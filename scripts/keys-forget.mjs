#!/usr/bin/env node
/**
 * Takes the readable API key out of old records (before 2026-12-24). A key is checked by its hash, which is the name of the record, so
 * every key goes on working. Without --apply it only counts. Never prints a key. Can be run again.
 */
import { createHash } from 'node:crypto';
import { Redis } from '@upstash/redis';
if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) { console.error('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are needed.'); process.exit(1); }
const redis = Redis.fromEnv({ automaticDeserialization: false }), apply = process.argv.includes('--apply');
const names = new Set(); let cursor = '0';
do { const [next, part] = await redis.scan(cursor, { match: 'apikey:*', count: 500 }); part.forEach((n) => /^apikey:[0-9a-f]{64}$/.test(n) && names.add(n)); cursor = String(next); } while (cursor !== '0'); // all, also revoked ones
let readable = 0, done = 0, odd = 0;
for (const n of names) {
  const key = await redis.hget(n, 'key');
  if (key === null) continue;
  readable++;
  if (createHash('sha256').update(key).digest('hex') !== n.slice(7)) { odd++; continue; } // not the key of this record: leave it, look at it by hand
  if (apply) { await redis.hset(n, { preview: `${key.slice(0, 11)}...${key.slice(-4)}` }); done += await redis.hdel(n, 'key'); }
}
console.log(`${names.size} records, ${readable} with a readable key, ${odd} that do not fit. ${apply ? `${done} cleaned.` : 'Nothing was changed; add --apply.'}`);
