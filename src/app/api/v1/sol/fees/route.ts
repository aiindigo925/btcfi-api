import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextResponse } from 'next/server';
import { getSolFees } from '@/lib/solana-data';

async function get() {
  try {
    const data = await getSolFees();
    return NextResponse.json({ success: true, data, meta: { endpoint: 'sol-fees', pricing: priced('$0.01/call') } });
  } catch (err) {
    return NextResponse.json({ success: false, error: 'Failed to fetch SOL fee data' }, { status: 500 });
  }
}

export const GET = locked('/api/v1/sol/fees', get);
