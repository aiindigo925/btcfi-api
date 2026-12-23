/**
 * Cycle Composite Signal — Aggregated buy/sell signal with confidence.
 * GET /api/v1/intelligence/signal
 */
import { MODEL_NOTE, priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextResponse } from 'next/server';
import { getCompositeSignal } from '@/lib/signal';

async function get() {
  try {
    const result = await getCompositeSignal();

    return NextResponse.json({
      success: true,
      data: result,
      meta: {
        endpoint: 'composite-signal',
        pricing: priced('$0.05/call (premium)'),
        note: MODEL_NOTE,
        source: 'cycle-metrics (MVRV, SOPR, NUPL, HODL Waves)',
        cache: '1h TTL',
      },
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: 'Composite signal computation failed',
        code: 'SIGNAL_FAILED',
      },
      { status: 500 },
    );
  }
}

export const GET = locked('/api/v1/intelligence/signal', get);
