import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { getSolAddress } from '@/lib/solana-data';

async function get(_req: NextRequest, { params }: { params: Promise<{ addr: string }> }) {
  const { addr } = await params;
  try {
    const data = await getSolAddress(addr);
    return NextResponse.json({ success: true, data, meta: { endpoint: 'sol-address', pricing: priced('$0.01/call') } });
  } catch (err) {
    const bad = err instanceof Error && err.message === 'Invalid Solana address'; // our own text, word for word
    if (!bad) console.error('[sol/address]', err);
    const msg = bad ? 'Invalid Solana address' : 'Failed to fetch SOL address'; // no inner texts: they can hold the address of our RPC
    const status = bad ? 400 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}

export const GET = locked('/api/v1/sol/address/[addr]', get);
