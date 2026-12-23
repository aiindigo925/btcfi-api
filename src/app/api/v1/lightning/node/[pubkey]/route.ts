/**
 * Lightning Node Info
 * GET /api/v1/lightning/node/:pubkey
 */
import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { getNodeInfo } from '@/lib/lightning-insights';

export const dynamic = 'force-dynamic';

async function get(
  _request: NextRequest,
  { params }: { params: Promise<{ pubkey: string }> },
) {
  const { pubkey } = await params;

  if (!/^0[23][0-9a-fA-F]{64}$/.test(pubkey)) {
    return NextResponse.json(
      { success: false, error: 'Invalid Lightning node public key', code: 'INVALID_PUBKEY' },
      { status: 400 },
    );
  }

  try {
    const result = await getNodeInfo(pubkey);
    if (!result) {
      return NextResponse.json(
        { success: false, error: 'Node not found', code: 'NOT_FOUND' },
        { status: 404 },
      );
    }
    return NextResponse.json({
      success: true,
      data: result,
      meta: {
        endpoint: 'lightning-node',
        pricing: priced('$0.02/call'),
        source: '1ML',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: 'Lightning node lookup failed',
        code: 'LIGHTNING_NODE_FAILED',
      },
      { status: 500 },
    );
  }
}

export const GET = locked('/api/v1/lightning/node/[pubkey]', get);
