/**
 * SOPR — Spend Output Profit Ratio
 * On-chain cycle metric: profitability of spent outputs.
 */
import { MODEL_NOTE, priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextResponse } from 'next/server';
import { getSoprMetrics } from '@/lib/cycle-metrics';

async function get() {
  try {
    const result = await getSoprMetrics();

    return NextResponse.json({
      success: true,
      data: result.data,
      meta: {
        endpoint: 'sopr',
        cached: result.cached,
        pricing: priced('$0.02/call'),
        note: MODEL_NOTE,
        source: 'mempool.space (sampled + mempool.recent)',
        cache: '1h TTL',
      },
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: 'SOPR computation failed',
        code: 'SOPR_FAILED',
      },
      { status: 500 },
    );
  }
}

export const GET = locked('/api/v1/intelligence/sopr', get);
