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
    const none = err instanceof Error && ['Invalid transaction hash', 'Transaction not found'].includes(err.message); // our own texts, word for word
    if (!none) console.error('[eth/tx]', err);
    const msg = none
      ? 'Transaction not found'
      : 'No Ethereum source answered. This says nothing about the transaction.';
    const status = none ? 404 : 503;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}

export const GET = locked('/api/v1/eth/tx/[hash]', get);
