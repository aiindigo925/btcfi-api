/**
 * Fee Prediction Engine — MP0 Task 2.2
 */
import { priced } from '@/lib/offer';
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { getFeePredictions } from '@/lib/intelligence';
import { sanitizeInt } from '@/lib/validation';

async function get(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const hours = sanitizeInt(searchParams.get('hours'), 6, 1, 24);
    const predictions = await getFeePredictions(hours);
    return NextResponse.json({
      success: true,
      data: predictions,
      meta: { endpoint: 'fee-predictions', pricing: priced('$0.02/call') },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Fee prediction failed', code: 'PREDICTION_FAILED' },
      { status: 500 }
    );
  }
}

export const GET = locked('/api/v1/intelligence/fees', get);
