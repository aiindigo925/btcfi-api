import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { getEthAddress } from '@/lib/ethereum';

async function get(_req: NextRequest, { params }: { params: Promise<{ addr: string }> }) {
  const { addr } = await params;
  try {
    const data = await getEthAddress(addr);
    return NextResponse.json({ success: true, data, meta: { endpoint: 'eth-address', pricing: priced('$0.01/call') } });
  } catch (err) {
    const msg = err instanceof Error && err.message.startsWith('Invalid') ? err.message : 'Failed to fetch ETH address'; // no inner texts: they can hold the address of our RPC
    const status = msg.includes('Invalid') ? 400 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}

export const GET = locked('/api/v1/eth/address/[addr]', get);
