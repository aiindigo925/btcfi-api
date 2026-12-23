/**
 * Get Portfolio
 * GET /api/v1/portfolio/:userId
 */
import { NextRequest, NextResponse } from 'next/server';
import { getPortfolio } from '@/lib/portfolio-v2';

import { requireKey } from '@/lib/require-key';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ userId: string }> },
) {
  const auth = await requireKey(request);
  if (auth.no) return auth.no;
  const { userId } = await params;

  if (!userId || userId.length < 1 || userId.length > 128) {
    return NextResponse.json(
      { success: false, error: 'Invalid user ID', code: 'INVALID_USER_ID' },
      { status: 400 },
    );
  }

  try {
    const result = await getPortfolio(auth.owner, userId);
    if (!result) {
      return NextResponse.json(
        { success: false, error: 'Your key has no portfolio with this name. One that was saved before 2026-12-24 without a key can be moved to your key: https://aiindigo.com/contact', code: 'NOT_FOUND' },
        { status: 404 },
      );
    }
    return NextResponse.json({
      success: true,
      data: result,
      meta: {
        endpoint: 'portfolio',
        pricing: 'free',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: 'Portfolio fetch failed',
        code: 'PORTFOLIO_FETCH_FAILED',
      },
      { status: 500 },
    );
  }
}
