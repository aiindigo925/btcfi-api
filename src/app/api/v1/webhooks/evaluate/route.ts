/**
 * Webhook Trigger Evaluation — GET or POST /api/v1/webhooks/evaluate
 * Only our own scheduler: Authorization: Bearer <CRON_SECRET>.
 * 2026-12-24: any API key could start this. It sends the messages of ALL users, and its answer named their rules and owners.
 */

import { NextRequest, NextResponse } from 'next/server';
import { evaluateTriggers } from '@/lib/webhooks';
import { isCron } from '@/lib/require-key';

export const dynamic = 'force-dynamic';

async function run(request: NextRequest) {
  if (!isCron(request)) return NextResponse.json({ success: false, error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 });
  try {
    const result = await evaluateTriggers();
    return NextResponse.json({ success: true, data: { fired: result.fired, errors: result.errors.length }, meta: { endpoint: 'webhooks-evaluate' } });
  } catch (err) {
    console.error('[webhooks-evaluate]', err);
    return NextResponse.json({ success: false, error: 'Evaluation failed', code: 'EVALUATE_FAILED' }, { status: 500 });
  }
}

export const GET = run; // Vercel Cron calls with GET
export const POST = run;
