/**
 * The address check of the /safe page, the dashboard and the browser extension: GET /api/v1/safe?addr=
 * 2026-12-24: only our internal key opened it, which a page cannot have, so the check failed for everybody. Now it is one of the free
 * reads (lib/free-tier-middleware.ts): 20 an hour for each visitor. More with an API key.
 */
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { lookForPatterns } from '@/lib/address-patterns';
import { isValidBitcoinAddress } from '@/lib/validation';

async function get(request: NextRequest) {
  const addr = request.nextUrl.searchParams.get('addr');
  if (!addr || !isValidBitcoinAddress(addr)) {
    return NextResponse.json({ error: 'Invalid Bitcoin address' }, { status: 400 });
  }

  try {
    const report = await lookForPatterns(addr);
    return NextResponse.json({ success: true, data: report });
  } catch (err) {
    console.error('Safe check error:', (err as Error)?.message);
    return NextResponse.json({ success: false, error: 'The source did not answer. Try again in a moment.' }, { status: 503 });
  }
}

export const GET = locked('/api/v1/safe', get);
