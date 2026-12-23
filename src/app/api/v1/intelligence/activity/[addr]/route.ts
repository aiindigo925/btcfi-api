/** Counts of an address: transactions, unspent outputs, balance. No score. GET /api/v1/intelligence/activity/:addr */
import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { getAddressActivity } from '@/lib/intelligence';
import { isValidBitcoinAddress, ERRORS } from '@/lib/validation';

async function get(_request: NextRequest, { params }: { params: Promise<{ addr: string }> }) {
  const { addr } = await params;
  if (!isValidBitcoinAddress(addr)) return NextResponse.json(ERRORS.INVALID_ADDRESS, { status: 400 });
  try {
    return NextResponse.json({ success: true, data: await getAddressActivity(addr), meta: { endpoint: 'address-activity', pricing: priced('$0.02/call'), source: 'mempool.space' } });
  } catch {
    return NextResponse.json({ success: false, error: 'The source did not answer.', code: 'ACTIVITY_FAILED' }, { status: 503 });
  }
}

export const GET = locked('/api/v1/intelligence/activity/[addr]', get);
