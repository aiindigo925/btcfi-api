/**
 * Multi-Address Portfolio Analytics — V2
 * Track and analyze portfolios across multiple Bitcoin addresses.
 * Saves portfolios to Redis, aggregates analytics across all addresses.
 */

import { getRedis, safeGet, safeSet } from './redis';
import { getAddressUtxos, getAddressInfo, getBtcPrice, type UTXO } from './bitcoin';

const ANALYTICS_CACHE_TTL = 120; // 2 minutes (lighter cache since heavier compute)
/**
 * 2026-12-24: a portfolio belongs to the API key that made it. The hash of that key is part of the name under which it is stored,
 * so another key cannot even ask for it, whatever user id it sends.
 * Portfolios from before (`portfolio:v2:<userId>`) had no owner. They are not touched and not readable through the API any more;
 * scripts/portfolio-old.mjs copies one to the key of its owner after we have checked who he is.
 */
const PORTFOLIO_KEY_PREFIX = 'portfolio:v3:';
export const MAX_ADDRESSES = 100;
const nameOf = (owner: string, userId: string) => {
  if (!/^[0-9a-f]{64}$/.test(owner)) throw new Error('portfolio without an owner');
  return `${owner}:${userId}`;
};

// ============ TYPES ============

export interface PortfolioAddress {
  address: string;
  label?: string;
  addedAt: string;
}

export interface Portfolio {
  userId: string;
  addresses: PortfolioAddress[];
  createdAt: string;
  updatedAt: string;
}

interface AgeStep { label: string; count: number; sats: number; percent: number }
interface Money { sats: number; btc: number; usd: number }
export interface AddressAnalytics { address: string; label?: string; balance: Money; utxoCount: number; waitingUtxoCount: number; ageDistribution: AgeStep[]; allocation: number }
export interface PortfolioAnalytics {
  userId: string; totalAddresses: number; answeredAddresses: number;
  /** these are not in the numbers below: the source did not answer for them */
  noAnswer: string[];
  totalBalance: Money; ageDistribution: AgeStep[]; addresses: AddressAnalytics[]; timestamp: string;
}

// ============ AGE BUCKETS ============

const AGE_RANGES: { label: string; maxDays: number }[] = [
  { label: '<1d', maxDays: 1 },
  { label: '1-7d', maxDays: 7 },
  { label: '7-30d', maxDays: 30 },
  { label: '1-3m', maxDays: 90 },
  { label: '3-6m', maxDays: 180 },
  { label: '6-12m', maxDays: 365 },
  { label: '1-2yr', maxDays: 730 },
  { label: '2-5yr', maxDays: 1825 },
  { label: '5yr+', maxDays: Infinity },
];

// ============ PORTFOLIO CRUD ============

/**
 * Create or update a portfolio for a user.
 */
export async function createPortfolio(
  owner: string,
  userId: string,
  addresses: string[],
): Promise<Portfolio> {
  const redis = getRedis();
  const key = PORTFOLIO_KEY_PREFIX + nameOf(owner, userId);

  // Redis itself, not safeGet: when it does not answer, saving must fail and not write a portfolio without the old addresses
  const existing = await redis.get<Portfolio>(key);
  const existingAddresses: PortfolioAddress[] = existing?.addresses ?? [];

  const now = new Date().toISOString();

  // Merge: keep existing labels, add new addresses
  const addressSet = new Set(existingAddresses.map(a => a.address));
  const mergedAddresses: PortfolioAddress[] = [...existingAddresses];

  for (const addr of addresses) {
    if (!addressSet.has(addr)) {
      addressSet.add(addr);
      mergedAddresses.push({
        address: addr,
        addedAt: now,
      });
    }
  }

  if (mergedAddresses.length > MAX_ADDRESSES) throw new RangeError('too many addresses');

  const portfolio: Portfolio = {
    userId,
    addresses: mergedAddresses,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await redis.set(key, JSON.stringify(portfolio), { ex: 31536000 });
  return portfolio;
}

/**
 * Get a saved portfolio by userId.
 */
export async function getPortfolio(owner: string, userId: string): Promise<Portfolio | null> {
  const key = PORTFOLIO_KEY_PREFIX + nameOf(owner, userId);
  const cached = await safeGet(key);
  if (!cached) return null;

  try {
    return JSON.parse(cached) as Portfolio;
  } catch {
    return null;
  }
}

// ============ ANALYTICS ============

/** Coins by age. A coin that waits for a block has no age and is not in here (it was shown as "younger than a day"). */
function ages(utxos: UTXO[]): AgeStep[] {
  const now = Date.now() / 1000, steps = AGE_RANGES.map((r) => ({ label: r.label, count: 0, sats: 0, percent: 0 }));
  for (const u of utxos) {
    if (!u.status.block_time) continue;
    const step = steps[AGE_RANGES.findIndex((r) => Math.max(0, (now - u.status.block_time!) / 86400) < r.maxDays)];
    step.count++; step.sats += u.value;
  }
  const all = steps.reduce((s, x) => s + x.sats, 0);
  return steps.map((x) => ({ ...x, percent: all ? Math.round(x.sats / all * 10000) / 100 : 0 }));
}

/** All addresses of a portfolio. 2026-12-24: without invented owners and without a risk grade ("no answer" counted as "A, low risk"). */
export async function analyzePortfolio(owner: string, userId: string): Promise<PortfolioAnalytics | null> {
  const portfolio = await getPortfolio(owner, userId);
  if (!portfolio || portfolio.addresses.length === 0) return null;

  const key = `portfolio:analytics:v4:${nameOf(owner, userId)}:${portfolio.updatedAt}`, cached = await safeGet(key);
  if (cached) { try { return JSON.parse(cached); } catch { /* ask again */ } }

  const price = await getBtcPrice();
  const money = (sats: number): Money => ({ sats, btc: sats / 1e8, usd: Math.round(sats / 1e8 * price.USD * 100) / 100 });
  const asked = await Promise.allSettled(portfolio.addresses.map(async (a) => {
    const [utxos, info] = await Promise.all([getAddressUtxos(a.address), getAddressInfo(a.address)]);
    return { a, utxos, sats: info.chain_stats.funded_txo_sum - info.chain_stats.spent_txo_sum };
  }));
  const got = asked.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (!got.length) throw new Error('no address answered');
  const total = got.reduce((s, g) => s + g.sats, 0);
  const result: PortfolioAnalytics = {
    userId, totalAddresses: portfolio.addresses.length, answeredAddresses: got.length,
    noAnswer: portfolio.addresses.filter((_, i) => asked[i].status === 'rejected').map((a) => a.address),
    totalBalance: money(total), ageDistribution: ages(got.flatMap((g) => g.utxos)),
    addresses: got.map(({ a, utxos, sats }) => ({
      address: a.address, label: a.label, balance: money(sats), utxoCount: utxos.length, waitingUtxoCount: utxos.filter((u) => !u.status.confirmed).length,
      ageDistribution: ages(utxos), allocation: total ? Math.round(sats / total * 10000) / 100 : 0,
    })).sort((x, y) => y.balance.sats - x.balance.sats),
    timestamp: new Date().toISOString(),
  };
  if (!result.noAnswer.length) await safeSet(key, JSON.stringify(result), ANALYTICS_CACHE_TTL);
  return result;
}
