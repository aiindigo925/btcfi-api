/**
 * Admin Stats API — Task 19
 * Dashboard-oriented stats: revenue, rate limits, top endpoints, recent payments.
 * Auth via X-Admin-Key header.
 */

import { sameSecret } from '@/lib/require-key';
import { NextRequest, NextResponse } from 'next/server';
import { FACILITATORS } from '@/lib/x402';
import { getRevenueStats, getRevenueStatsV2 } from '@/lib/revenue';

const ADMIN_KEY = process.env.ADMIN_API_KEY || '';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const adminKey = request.headers.get('X-Admin-Key') || '';

  if (!sameSecret(adminKey, ADMIN_KEY)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // what was written down for each payment, not number of requests times an average price
  const [stats, money] = await Promise.all([getRevenueStats(), getRevenueStatsV2()]);
  const today = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
  const dayRequests = stats.daily[today] || 0;
  const weekUsd = Object.entries(money.dailyUsd).reduce((sum, [d, usd]) => (d >= from ? sum + usd : sum), 0);

  // Payments by price group
  const topEndpoints = Object.entries(stats.byTier)
    .sort(([, a], [, b]) => b - a)
    .map(([tier, count]) => ({
      path: tier === 'standard' ? '/api/v1/fees (+ core)' :
            tier === 'intelligence' ? '/api/v1/intelligence/*' :
            tier === 'security' ? '/api/v1/security/threat/*' :
            tier === 'solv' ? '/api/v1/solv/*' :
            tier === 'broadcast' ? '/api/v1/tx/broadcast' :
            tier === 'zk' ? '/api/v1/zk/*' :
            tier === 'stream' ? '/api/v1/stream/*' : `/api/v1/${tier}`,
      count,
    }));

  return NextResponse.json({
    revenue: {
      day: (money.dailyUsd[today] || 0).toFixed(2),
      week: weekUsd.toFixed(2),
      total: money.totalUsd.toFixed(2),
      requestsDay: dayRequests,
      paidRequestsDay: dayRequests,
      byTier: money.byEndpoint,
      source: stats.source,
      treasury: {
        base: FACILITATORS.base.payTo,
        solana: FACILITATORS.solana.payTo,
      },
    },
    topEndpoints,
    daily: stats.daily,
    timestamp: new Date().toISOString(),
  });
}
