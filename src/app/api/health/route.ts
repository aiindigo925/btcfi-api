/**
 * Health Check — Task 14.4
 * API status, upstream status, RPC health, facilitator status, version
 */

import { paymentsOn } from '@/lib/offer';
import { NextRequest, NextResponse } from 'next/server';
import { checkRpcHealth } from '@/lib/rpc';
import { getBlockHeight } from '@/lib/bitcoin';
import { FACILITATORS } from '@/lib/x402';


export async function GET(request: NextRequest) {
  // side by side: one slow service does not add its time to the others
  const mempool = async () => {
    try {
      const start = Date.now();
      const res = await fetch('https://mempool.space/api/blocks/tip/height', { signal: AbortSignal.timeout(10000) });
      return { status: res.ok ? 'ok' : 'degraded', latencyMs: Date.now() - start };
    } catch {
      return { status: 'down' };
    }
  };
  const payment = async () => { // only while payments are on
    if (!paymentsOn()) return null;
    const start = Date.now(), { url, provider } = FACILITATORS.base;
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(10000) }).catch(() => null);
    return { status: res ? 'reachable' : 'unreachable', latencyMs: Date.now() - start, detail: provider };
  };
  const [pool, rpc, paid] = await Promise.all([mempool(), checkRpcHealth().catch(() => null), payment()]);

  const checks: Record<string, { status: string; latencyMs?: number; detail?: string }> = { mempool: pool };
  if (rpc) {
    checks.solana_rpc = { status: rpc.solana.status, latencyMs: rpc.solana.latencyMs, detail: 'Solana public RPC' };
    for (const [chain, health] of Object.entries(rpc.evm)) {
      checks[`evm_${chain}`] = {
        status: health.status,
        latencyMs: health.latencyMs,
        ...(health.host ? { detail: health.host } : {}), // the source that answered, only its host name
      };
    }
  } else checks.rpc = { status: 'error', detail: 'RPC health check failed' };
  if (paid) checks.facilitator_base = paid;

  // Overall status
  const allOk = Object.values(checks).every(c => c.status === 'ok' || c.status === 'reachable');
  const anyDown = Object.values(checks).some(c => c.status === 'down' || c.status === 'error');
  const overallStatus = anyDown ? 'degraded' : allOk ? 'healthy' : 'partial';

  return NextResponse.json({
    status: overallStatus,
    version: '5.0.0',
    checks,
    ...(paymentsOn() ? { x402: { enabled: true, networks: ['base'] } } : {}),
    timestamp: new Date().toISOString(),
  });
}
