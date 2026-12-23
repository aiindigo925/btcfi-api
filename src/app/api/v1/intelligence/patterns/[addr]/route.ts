/** What 8 plain rules see in the last transactions of an address. No points, no level. GET /api/v1/intelligence/patterns/:addr */
import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { lookForPatterns } from '@/lib/address-patterns';
import { isValidBitcoinAddress, ERRORS } from '@/lib/validation';

async function get(_request: NextRequest, { params }: { params: Promise<{ addr: string }> }) {
  const { addr } = await params;
  if (!isValidBitcoinAddress(addr)) return NextResponse.json(ERRORS.INVALID_ADDRESS, { status: 400 });
  try {
    return NextResponse.json({ success: true, data: await lookForPatterns(addr), meta: { endpoint: 'address-patterns', pricing: priced('$0.02/call'), source: 'mempool.space' } });
  } catch {
    return NextResponse.json({ success: false, error: 'The source did not answer.', code: 'PATTERNS_FAILED' }, { status: 503 });
  }
}

export const GET = locked('/api/v1/intelligence/patterns/[addr]', get);
