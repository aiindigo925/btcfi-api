/**
 * POST /api/v1/batch: many addresses in one call.
 * { "addresses": [...] } balances, { "activity": [...] } counts of transactions and outputs. At most 50 of each; each item counts as one call.
 * 2026-12-24: "risk" and "entity" are not offered any more.
 */
import { paymentsOn } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { getAddressInfo, getBtcPrice } from '@/lib/bitcoin';
import { getAddressActivity } from '@/lib/intelligence';
import { isValidBitcoinAddress } from '@/lib/validation';

export const dynamic = 'force-dynamic';

const MAX_ITEMS = 50;
const no = (error: string, code: string) => NextResponse.json({ success: false, error, code }, { status: 400 });

async function post(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return no('Invalid JSON body', 'INVALID_BODY'); }
  if (!body || typeof body !== 'object') return no('Invalid JSON body', 'INVALID_BODY');
  if (body.risk !== undefined || body.entity !== undefined) return no('Risk scores and names of address owners are not offered. Use "addresses" for balances and "activity" for counts.', 'NOT_OFFERED');
  const { addresses = [], activity = [] } = body as { addresses?: unknown; activity?: unknown };
  if (!Array.isArray(addresses) || !Array.isArray(activity)) return no('addresses and activity must be lists', 'INVALID_INPUT');
  if (!addresses.length && !activity.length) return no('Give at least one address in "addresses" or "activity"', 'EMPTY_REQUEST');
  if (addresses.length > MAX_ITEMS || activity.length > MAX_ITEMS) return no(`At most ${MAX_ITEMS} in each list`, 'TOO_MANY_ITEMS');
  const bad = [...addresses, ...activity].find((a) => typeof a !== 'string' || !isValidBitcoinAddress(a));
  if (bad !== undefined) return no(`Invalid Bitcoin address: ${String(bad).slice(0, 100)}`, 'INVALID_ADDRESS');

  const usd = addresses.length ? await getBtcPrice().then((p) => p.USD).catch(() => null) : null; // no price: null, not 0 dollars
  const money = (sats: number) => ({ sats, btc: (sats / 1e8).toFixed(8), usd: usd === null ? null : (sats / 1e8 * usd).toFixed(2) });
  const work: [kind: string, input: string, run: () => Promise<unknown>][] = [
    ...addresses.map((a: string): [string, string, () => Promise<unknown>] => ['balance', a, async () => {
      const { chain_stats: c, mempool_stats: m } = await getAddressInfo(a);
      return {
        address: a, balance: { confirmed: money(c.funded_txo_sum - c.spent_txo_sum), pending: money(m.funded_txo_sum - m.spent_txo_sum) },
        stats: { txCount: c.tx_count, fundedTxos: c.funded_txo_count, spentTxos: c.spent_txo_count },
      };
    }]),
    ...activity.map((a: string): [string, string, () => Promise<unknown>] => ['activity', a, () => getAddressActivity(a)]),
  ];
  const done = await Promise.allSettled(work.map(([, , run]) => run()));
  const results = done.flatMap((d, i) => (d.status === 'fulfilled' ? [{ kind: work[i][0], input: work[i][1], result: d.value }] : []));
  const errors = done.flatMap((d, i) => (d.status === 'rejected' ? [{ kind: work[i][0], input: work[i][1], error: 'The source did not answer' }] : []));

  return NextResponse.json({
    success: true, results, errors,
    meta: { totalItems: work.length, successful: results.length, failed: errors.length, ...(paymentsOn() ? { pricing: { addresses: '$0.01 each', activity: '$0.02 each' } } : {}) },
  });
}

export const POST = locked('/api/v1/batch', post);
