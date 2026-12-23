/**
 * Mempool Intelligence — Fee bands, congestion, RBF, large tx alerts.
 * GET /api/v1/intelligence/mempool-intel
 */
import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextResponse } from 'next/server';
import { getMempoolIntel } from '@/lib/mempool-intel';

async function get() {
  try {
    const result = await getMempoolIntel();

    return NextResponse.json({
      success: true,
      data: result,
      meta: {
        endpoint: 'mempool-intelligence',
        pricing: priced('$0.02/call'),
        source: 'mempool.space',
        cache: '30s TTL',
      },
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: 'Mempool intelligence failed',
        code: 'MEMPOOL_INTEL_FAILED',
      },
      { status: 500 },
    );
  }
}

export const GET = locked('/api/v1/intelligence/mempool-intel', get);
