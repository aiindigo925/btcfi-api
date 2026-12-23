/**
 * Lightning Channel Info
 * GET /api/v1/lightning/channels/:chanId
 */
import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { getChannelInfo } from '@/lib/lightning-insights';

export const dynamic = 'force-dynamic';

async function get(
  _request: NextRequest,
  { params }: { params: Promise<{ chanId: string }> },
) {
  const { chanId } = await params;

  if (!/^(?:\d{5,20}|\d{1,8}x\d{1,6}x\d{1,5}|[0-9a-fA-F]{64}:\d{1,5})$/.test(chanId)) {
    return NextResponse.json(
      { success: false, error: 'Invalid channel ID', code: 'INVALID_CHANNEL_ID' },
      { status: 400 },
    );
  }

  try {
    const result = await getChannelInfo(chanId);
    if (!result) {
      return NextResponse.json(
        { success: false, error: 'Channel not found', code: 'NOT_FOUND' },
        { status: 404 },
      );
    }
    return NextResponse.json({
      success: true,
      data: result,
      meta: {
        endpoint: 'lightning-channel',
        pricing: priced('$0.02/call'),
        source: '1ML',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: 'Channel info lookup failed',
        code: 'LIGHTNING_CHANNEL_FAILED',
      },
      { status: 500 },
    );
  }
}

export const GET = locked('/api/v1/lightning/channels/[chanId]', get);
