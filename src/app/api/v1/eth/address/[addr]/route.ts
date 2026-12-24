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
    const bad = err instanceof Error && err.message === 'Invalid Ethereum address'; // our own text, word for word
    if (!bad) console.error('[eth/address]', err);
    const msg = bad ? 'Invalid Ethereum address' : 'No Ethereum source answered. This says nothing about the address.'; // no inner texts: they can hold the address of our RPC
    const status = bad ? 400 : 503;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}

export const GET = locked('/api/v1/eth/address/[addr]', get);
