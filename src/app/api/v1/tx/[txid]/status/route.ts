import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { getTxStatus, getBlockHeight } from '@/lib/bitcoin';
import { isValidTxid, ERRORS } from '@/lib/validation';

async function get(
  request: NextRequest,
  { params }: { params: Promise<{ txid: string }> }
) {
  const { txid } = await params;

  if (!isValidTxid(txid)) {
    return NextResponse.json(ERRORS.INVALID_TXID, { status: 400 });
  }

  try {
    const [status, currentHeight] = await Promise.all([
      getTxStatus(txid),
      getBlockHeight(),
    ]);

    const confirmations = status.confirmed && status.block_height
      ? currentHeight - status.block_height + 1
      : 0;

    return NextResponse.json({
      success: true,
      txid,
      status: {
        confirmed: status.confirmed,
        blockHeight: status.block_height || null,
        blockHash: status.block_hash || null,
        blockTime: status.block_time
          ? new Date(status.block_time * 1000).toISOString()
          : null,
        confirmations,
        currentBlockHeight: currentHeight,
      },
      _meta: {
        source: 'mempool.space',
        timestamp: new Date().toISOString(),
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'The source does not know this transaction, or it did not answer.', code: 'NO_ANSWER' },
      { status: 404 }
    );
  }
}

export const GET = locked('/api/v1/tx/[txid]/status', get);
