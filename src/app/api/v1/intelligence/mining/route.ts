/**
 * Mining Analytics — Pool distribution, hashrate, difficulty.
 * GET /api/v1/intelligence/mining
 */
import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextResponse } from 'next/server';
import { getMiningAnalytics } from '@/lib/mining';

async function get() {
  try {
    const result = await getMiningAnalytics();

    return NextResponse.json({
      success: true,
      data: result,
      meta: {
        endpoint: 'mining-analytics',
        pricing: priced('$0.02/call'),
        source: 'mempool.space',
        cache: '10min TTL',
      },
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: 'Mining analytics failed',
        code: 'MINING_ANALYTICS_FAILED',
      },
      { status: 500 },
    );
  }
}

export const GET = locked('/api/v1/intelligence/mining', get);
