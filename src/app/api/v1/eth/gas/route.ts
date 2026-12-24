import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextResponse } from 'next/server';
import { getEthGas } from '@/lib/ethereum';

async function get() {
  try {
    const data = await getEthGas();
    return NextResponse.json({ success: true, data, meta: { endpoint: 'eth-gas', pricing: priced('$0.01/call') } });
  } catch {
    return NextResponse.json({ success: false, error: 'No Ethereum source answered. Try again in a moment.' }, { status: 503 });
  }
}

export const GET = locked('/api/v1/eth/gas', get);
