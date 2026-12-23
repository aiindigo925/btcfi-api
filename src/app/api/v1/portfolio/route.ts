/**
 * Create/Update Portfolio
 * POST /api/v1/portfolio
 * Body: { userId: string, addresses: string[] }; needs X-API-Key. userId is only a name inside your own key.
 */
import { NextRequest, NextResponse } from 'next/server';
import { createPortfolio } from '@/lib/portfolio-v2';
import { requireKey } from '@/lib/require-key';
import { isValidBitcoinAddress } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await requireKey(request);
  if (auth.no) return auth.no;
  let body: { userId?: string; addresses?: string[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON body', code: 'INVALID_BODY' },
      { status: 400 },
    );
  }

  const { userId, addresses } = body;

  if (!userId || typeof userId !== 'string' || userId.length < 1 || userId.length > 128) {
    return NextResponse.json(
      { success: false, error: 'Missing or invalid userId', code: 'INVALID_USER_ID' },
      { status: 400 },
    );
  }

  if (!Array.isArray(addresses) || addresses.length === 0) {
    return NextResponse.json(
      { success: false, error: 'Must provide at least one address', code: 'INVALID_ADDRESSES' },
      { status: 400 },
    );
  }

  if (addresses.length > 100) {
    return NextResponse.json(
      { success: false, error: 'Maximum 100 addresses per portfolio', code: 'TOO_MANY_ADDRESSES' },
      { status: 400 },
    );
  }

  for (const addr of addresses) {
    if (!isValidBitcoinAddress(addr)) {
      return NextResponse.json(
        { success: false, error: `Invalid Bitcoin address: ${addr}`, code: 'INVALID_ADDRESS' },
        { status: 400 },
      );
    }
  }

  try {
    const result = await createPortfolio(auth.owner, userId, addresses);
    return NextResponse.json({
      success: true,
      data: result,
      meta: {
        endpoint: 'portfolio-create',
        pricing: 'free',
      },
    });
  } catch (err) {
    if (err instanceof RangeError) return NextResponse.json({ success: false, error: 'Maximum 100 addresses per portfolio', code: 'TOO_MANY_ADDRESSES' }, { status: 400 });
    return NextResponse.json(
      {
        success: false,
        error: 'Portfolio creation failed',
        code: 'PORTFOLIO_CREATE_FAILED',
      },
      { status: 500 },
    );
  }
}
