/**
 * UTXO Consolidation Advisor — MP0 Task 2.1
 */
import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { getConsolidationAdvice } from '@/lib/intelligence';
import { isValidBitcoinAddress, ERRORS } from '@/lib/validation';

async function get(
  request: NextRequest,
  { params }: { params: Promise<{ addr: string }> }
) {
  const { addr } = await params;

  if (!isValidBitcoinAddress(addr)) {
    return NextResponse.json(ERRORS.INVALID_ADDRESS, { status: 400 });
  }

  try {
    const advice = await getConsolidationAdvice(addr);
    return NextResponse.json({
      success: true,
      data: advice,
      meta: { endpoint: 'consolidation-advisor', pricing: priced('$0.02/call') },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Consolidation analysis failed', code: 'ANALYSIS_FAILED' },
      { status: 500 }
    );
  }
}

export const GET = locked('/api/v1/intelligence/consolidate/[addr]', get);
