/**
 * MVRV Z-Score + Realized Price
 * On-chain cycle metric: market cap vs realized cap ratio.
 */
import { MODEL_NOTE, priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextResponse } from 'next/server';
import { getMvrvMetrics } from '@/lib/cycle-metrics';

async function get() {
  try {
    const result = await getMvrvMetrics();

    return NextResponse.json({
      success: true,
      data: result.data,
      meta: {
        endpoint: 'mvrv-zscore',
        cached: result.cached,
        pricing: priced('$0.02/call'),
        note: MODEL_NOTE,
        source: 'mempool.space (sampled)',
        cache: '1h TTL',
      },
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: 'MVRV computation failed',
        code: 'MVRV_FAILED',
      },
      { status: 500 },
    );
  }
}

export const GET = locked('/api/v1/intelligence/mvrv', get);
