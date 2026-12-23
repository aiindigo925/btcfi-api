/**
 * Portfolio Analytics
 * GET /api/v1/portfolio/:userId/analytics
 */
import { priced } from '@/lib/offer';
import { NextRequest, NextResponse } from 'next/server';
import { analyzePortfolio } from '@/lib/portfolio-v2';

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
    const result = await analyzePortfolio(auth.owner, userId);
    if (!result) {
      return NextResponse.json(
        {
          success: false,
          error: 'Portfolio not found or empty. Create a portfolio first with POST /api/v1/portfolio',
          code: 'PORTFOLIO_EMPTY',
        },
        { status: 404 },
      );
    }
    return NextResponse.json({
      success: true,
      data: result,
      meta: {
        endpoint: 'portfolio-analytics',
        pricing: priced('$0.03/call'),
        source: 'mempool.space',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: 'Portfolio analytics failed',
        code: 'PORTFOLIO_ANALYTICS_FAILED',
      },
      { status: 500 },
    );
  }
}
