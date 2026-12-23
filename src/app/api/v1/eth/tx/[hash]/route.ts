import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { getEthTx } from '@/lib/ethereum';

async function get(_req: NextRequest, { params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  try {
    const data = await getEthTx(hash);
    return NextResponse.json({ success: true, data, meta: { endpoint: 'eth-tx', pricing: priced('$0.01/call') } });
  } catch (err) {
    console.error('[ETH-TX] Error:', err);
    const msg = err instanceof Error && (err.message.includes('Invalid') || err.message.includes('not found'))
      ? 'Transaction not found'
      : 'Failed to fetch ETH transaction';
    const status = msg === 'Transaction not found' ? 404 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}

export const GET = locked('/api/v1/eth/tx/[hash]', get);
