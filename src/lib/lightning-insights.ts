/**
 * Lightning Channel Insights
 * Deep analysis of Lightning Network nodes, channels, and routing.
 * Uses 1ML API and public Lightning data.
 */

import { safeGet, safeSet } from './redis';

const CACHE_TTL_NODE = 300; // 5 minutes for node info
const CACHE_TTL_CHANNEL = 300; // 5 minutes for channel info

const ONEML_API = 'https://1ml.com';

// ============ HELPERS ============

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

function satsToBtc(sats: number): string {
  return (sats / 1e8).toFixed(8);
}

/** Null only when 1ML says that it does not know it; an error when it does not answer. */
async function fetch1ML<T>(path: string, cacheTtl: number): Promise<T | null> {
  const key = `ln:1ml:${path.replace(/[^a-zA-Z0-9?=&_/-]/g, '_')}`;
  const cached = await safeGet(key);
  if (cached) {
    try { return JSON.parse(cached) as T; } catch { /* fall through */ }
  }

  const res = await fetch(`${ONEML_API}${path}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`1ML ${res.status}`);
  const data = await res.json();
  await safeSet(key, JSON.stringify(data), cacheTtl);
  return data as T;
}

// ============ NODE INFO ============

/**
 * Get detailed Lightning node info including peers, capacity, and routing fees.
 */
export async function getNodeInfo(pubkey: string) {
  const data = await fetch1ML<any>(`/node/${pubkey}?json`, CACHE_TTL_NODE);
  if (!data || !data.pub_key) return null;

  // Parse peers from channels
  const peersMap = new Map<string, { publicKey: string; alias: string; capacity: number; channels: number }>();
  if (Array.isArray(data.channels)) {
    for (const ch of data.channels) {
      const peerPub = ch.node1Pub === pubkey ? ch.node2Pub : ch.node1Pub;
      const peerAlias = ch.node1Pub === pubkey ? (ch.node2Alias || 'no name given') : (ch.node1Alias || 'no name given');
      const existing = peersMap.get(peerPub);
      if (existing) {
        existing.channels += 1;
        existing.capacity += ch.capacity || 0;
      } else {
        peersMap.set(peerPub, {
          publicKey: peerPub,
          alias: peerAlias,
          capacity: ch.capacity || 0,
          channels: 1,
        });
      }
    }
  }

  // 2026-12-24: what 1ML does not say is null. Here stood a fee of 1000, a delay of 144, "0 USD" and an uptime of 99
  return {
    publicKey: pubkey,
    alias: data.alias ?? null,
    capacity: num(data.capacity),
    capacityBtc: num(data.capacity) === null ? null : satsToBtc(data.capacity),
    channels: num(data.channelcount) ?? num(data.num_channels) ?? (Array.isArray(data.channels) ? data.channels.length : null),
    lastUpdate: num(data.last_update),
    peers: Array.from(peersMap.values()).sort((a, b) => b.capacity - a.capacity).slice(0, 50),
  };
}

const policy = (p: any) => (p ? { feeRatePpm: num(p.fee_rate), baseFeeMsat: num(p.base_fee_msat), timelockDelta: num(p.timelock_delta), disabled: typeof p.disabled === 'boolean' ? p.disabled : null } : null);

/** One channel by its short ID or outpoint. */
export async function getChannelInfo(chanId: string) {
  const data = await fetch1ML<any>(`/channel/${chanId}?json`, CACHE_TTL_CHANNEL);
  if (!data || !data.channelID) return null;
  return {
    channelId: chanId,
    capacity: num(data.capacity),
    capacityBtc: num(data.capacity) === null ? null : satsToBtc(data.capacity),
    node1: { publicKey: data.node1Pub ?? null, alias: data.node1Alias ?? null },
    node2: { publicKey: data.node2Pub ?? null, alias: data.node2Alias ?? null },
    policy1: policy(data.node1Policy),
    policy2: policy(data.node2Policy),
    lastUpdate: num(data.last_update),
  };
}
