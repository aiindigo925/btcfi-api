/**
 * NUPL — Net Unrealized Profit/Loss
 * On-chain cycle metric: aggregate profit/loss state of the market.
 */
import { MODEL_NOTE, priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextResponse } from 'next/server';
import { getNuplMetrics } from '@/lib/cycle-metrics';

async function get() {
  try {
    const result = await getNuplMetrics();

    return NextResponse.json({
      success: true,
      data: result.data,
      meta: {
        endpoint: 'nupl',
        cached: result.cached,
        pricing: priced('$0.02/call'),
        note: MODEL_NOTE,
        source: 'mempool.space (derived from MVRV)',
        cache: '1h TTL',
      },
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: 'NUPL computation failed',
        code: 'NUPL_FAILED',
      },
      { status: 500 },
    );
  }
}

export const GET = locked('/api/v1/intelligence/nupl', get);
