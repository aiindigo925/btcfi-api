#!/usr/bin/env node
/**
 * The portfolios from before 2026-12-24 (`portfolio:v2:<userId>`) had no owner, so the API does not show them any more. Nothing is
 * deleted. This tool keeps them and gives one to its owner. Without --apply it only says what it would do.
 *
 *   node scripts/portfolio-old.mjs                                      how many there are and when the first one expires
 *   node scripts/portfolio-old.mjs --keep --apply                       take the expiry date off all of them (they had one year)
 *   node scripts/portfolio-old.mjs --user <userId> --key-hash <hash>    copy one to the key of its owner (--apply)
 *
 * The hash of a key is in the admin list of keys (keyHash). Check first that the person really is the owner: he should be able to
 * name addresses that are in it. Never paste a key here. A portfolio that the owner has made in the meantime is not overwritten.
 * Needs UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in the environment (node --env-file=.env.local ...).
 */
import { parseArgs } from 'node:util';
import { Redis } from '@upstash/redis';

const { values: o } = parseArgs({ options: { apply: { type: 'boolean' }, keep: { type: 'boolean' }, user: { type: 'string' }, 'key-hash': { type: 'string' } } });
const stop = (text) => { console.error(text); process.exit(1); };
if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) stop('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are needed.');
const redis = Redis.fromEnv({ automaticDeserialization: false });
const OLD = 'portfolio:v2:', NEW = 'portfolio:v3:', dry = o.apply ? '' : ' (nothing was changed; add --apply)';

if (o.user || o['key-hash']) {
  const hash = o['key-hash'] ?? '';
  if (!o.user || !/^[0-9a-f]{64}$/.test(hash)) stop('Both are needed: --user <userId> and --key-hash <64 letters 0-9 a-f>.');
  if (!(await redis.exists(`apikey:${hash}`))) stop('There is no API key with this hash.');
  if (!/^[A-Za-z0-9._@:-]{1,64}$/.test(o.user)) console.warn('The MCP tools do not take this user id; the REST API does.');
  const text = await redis.get(OLD + o.user);
  if (text === null) stop('There is no old portfolio with this user id.');
  const count = JSON.parse(text).addresses.length, name = `${NEW}${hash}:${o.user}`;
  if (o.apply ? (await redis.set(name, text, { nx: true })) === null : await redis.exists(name)) stop('This key already has a portfolio with this name. Nothing was changed.');
  console.log(`Portfolio with ${count} addresses ${o.apply ? 'copied' : 'would be copied'} to the key ${hash.slice(0, 8)}...${dry}`);
} else {
  const names = new Set();
  let cursor = '0';
  do { const [next, part] = await redis.scan(cursor, { match: `${OLD}*`, count: 500 }); part.forEach((n) => names.add(n)); cursor = String(next); } while (cursor !== '0');
  let first = Infinity, kept = 0;
  for (const n of names) { const s = await redis.ttl(n); if (s >= 0) { first = Math.min(first, s); if (o.keep && o.apply) kept += await redis.persist(n); } }
  console.log(`${names.size} old portfolios. ${first === Infinity ? 'None of them expires.' : `The first one expires in ${Math.floor(first / 86400)} days.`}`);
  if (o.keep) console.log(o.apply ? `The expiry date was taken off ${kept}.` : `The expiry dates would be taken off${dry}.`);
}
