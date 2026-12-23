/**
 * Alert Rules Evaluation — GET or POST /api/v1/alerts/evaluate
 * Only our own scheduler: Authorization: Bearer <CRON_SECRET>.
 * 2026-12-24: any API key could start this. It sends the messages of ALL users, and its answer named their rules and owners.
 */

import { NextRequest, NextResponse } from 'next/server';
import { evaluateRules } from '@/lib/alert-rules';
import { isCron } from '@/lib/require-key';

export const dynamic = 'force-dynamic';

async function run(request: NextRequest) {
  if (!isCron(request)) return NextResponse.json({ success: false, error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 });
  try {
    const result = await evaluateRules();
    return NextResponse.json({ success: true, data: { evaluated: result.evaluated, triggered: result.triggered, errors: result.errors.length }, meta: { endpoint: 'alert-rules-evaluate' } });
  } catch (err) {
    console.error('[alert-rules-evaluate]', err);
    return NextResponse.json({ success: false, error: 'Evaluation failed', code: 'EVALUATE_FAILED' }, { status: 500 });
  }
}

export const GET = run; // Vercel Cron calls with GET
export const POST = run;
