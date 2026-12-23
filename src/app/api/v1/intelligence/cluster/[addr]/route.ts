/**
 * Address Cluster Analysis
 * GET /api/v1/intelligence/cluster/:addr
 *
 * Addresses that paid together with this one (inputs of the same transaction).
 */
import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { analyzeAddress } from '@/lib/address-graph';
import { isValidBitcoinAddress, ERRORS } from '@/lib/validation';

export const dynamic = 'force-dynamic';

async function get(
  _request: NextRequest,
  { params }: { params: Promise<{ addr: string }> },
) {
  const { addr } = await params;

  if (!isValidBitcoinAddress(addr)) {
    return NextResponse.json(ERRORS.INVALID_ADDRESS, { status: 400 });
  }

  try {
    const result = await analyzeAddress(addr);

    return NextResponse.json({
      success: true,
      data: result,
      meta: {
        endpoint: 'address-cluster',
        pricing: priced('$0.02/call'),
        source: 'mempool.space',
      },
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: 'Cluster analysis failed',
        code: 'CLUSTER_ANALYSIS_FAILED',
      },
      { status: 500 },
    );
  }
}

export const GET = locked('/api/v1/intelligence/cluster/[addr]', get);
