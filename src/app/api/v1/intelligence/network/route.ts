/**
 * Network Health Dashboard — MP0 Task 2.5
 */
import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { getNetworkHealth } from '@/lib/intelligence';
async function get(_request: NextRequest) {
  try {
    const health = await getNetworkHealth();
    return NextResponse.json({
      success: true,
      data: health,
      meta: { endpoint: 'network-health', pricing: priced('$0.02/call') },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Network health check failed', code: 'HEALTH_CHECK_FAILED' },
      { status: 500 }
    );
  }
}

export const GET = locked('/api/v1/intelligence/network', get);
