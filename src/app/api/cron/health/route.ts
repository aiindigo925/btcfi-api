/**
 * Cron Health Check — Task 6
 *
 * Vercel Cron hits this every 5 minutes.
 * Checks all upstream services and logs failures.
 */

import { run, type Route } from '@/lib/mcp-call';
import { isCron } from '@/lib/require-key';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // seconds; an answer can wait for several outside sources

async function check(timeoutMs: number, ask: () => Promise<Response>): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('no answer in time')), timeoutMs); });
    const res = await Promise.race([ask(), late]);
    return { ok: res.ok, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: err instanceof Error ? err.message : 'Unknown' };
  } finally {
    clearTimeout(timer);
  }
}

/** Our own part: middleware and route in this process, no network call to ourselves. Every check is a visitor of its own, so no limit stops it. */
const inside = (path: string, load: () => Promise<Route>) =>
  run(new URL(`https://btcfi.aiindigo.com${path}`), 'GET', { accept: 'application/json', 'x-forwarded-for': `scheduler-${crypto.randomUUID()}` }, undefined, path, load);

const CRON_SECRET = process.env.CRON_SECRET || '';

export async function GET(request: Request) {
  if (!CRON_SECRET) {
    return NextResponse.json({ error: 'Cron secret not configured' }, { status: 503 });
  }

  if (CRON_SECRET) {
    const auth = request.headers.get('authorization');
    if (!isCron(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }

  const checks = await Promise.all([
    check(20_000, () => inside('/api/health', () => import('@/app/api/health/route'))), // it asks all sources, one after the other
    check(5_000, () => inside('/api/v1', () => import('@/app/api/v1/route'))),
    check(5_000, () => fetch('https://mempool.space/api/v1/fees/recommended', { signal: AbortSignal.timeout(5_000) })),
  ]);

  const [health, index, mempool] = checks;
  const allOk = checks.every(c => c.ok);

  const result = {
    timestamp: new Date().toISOString(),
    status: allOk ? 'healthy' : 'degraded',
    checks: {
      'btcfi-health': health,
      'btcfi-index': index,
      'mempool-upstream': mempool,
    },
  };

  if (!allOk) {
    console.error('[CRON] Health check degraded:', JSON.stringify(result));
  }

  return NextResponse.json(result, {
    status: allOk ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
