/**
 * ZK Balance Range Proof — POST /api/v1/zk/balance-proof
 * Prove "address has balance >= threshold" without revealing exact balance.
 * Price: $0.03 USDC
 */

import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { generateBalanceProof } from '@/lib/zk';
import { isValidBitcoinAddress } from '@/lib/validation';

async function post(request: NextRequest) {
  try {
    const body = await request.json();
    const { address, threshold, unit = 'sats' } = body;

    if (!address || !isValidBitcoinAddress(address)) {
      return NextResponse.json({ success: false, error: 'Valid Bitcoin address required', code: 'INVALID_ADDRESS' }, { status: 400 });
    }

    if (typeof threshold !== 'number' || threshold <= 0) {
      return NextResponse.json({ success: false, error: 'Positive threshold required', code: 'INVALID_THRESHOLD' }, { status: 400 });
    }

    if (unit !== 'btc' && unit !== 'sats') {
      return NextResponse.json({ success: false, error: 'Unit must be "btc" or "sats"', code: 'INVALID_UNIT' }, { status: 400 });
    }

    const result = await generateBalanceProof({ address, threshold, unit });

    return NextResponse.json({
      success: true,
      proofType: 'balance_range',
      proof: result.proof,
      publicInputs: result.publicInputs,
      verified: result.verified,
      proofTimeMs: result.proofTimeMs,
      metadata: result.metadata,
      _meta: {
        description: 'Simulated. No zero-knowledge proof is made; the numbers are made up. Do not rely on it.',
        verify: '/api/v1/zk/verify',
        source: 'btcfi',
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error('POST /api/v1/zk/balance-proof failed:', error);
    return NextResponse.json({
      success: false, error: 'Proof generation failed', code: 'ZK_ERROR',
    }, { status: 500 });
  }
}

export const POST = locked('/api/v1/zk/balance-proof', post);
