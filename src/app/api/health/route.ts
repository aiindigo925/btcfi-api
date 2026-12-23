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
  const checks: Record<string, { status: string; latencyMs?: number; detail?: string }> = {};

  // 1. mempool.space
  try {
    const start = Date.now();
    const res = await fetch('https://mempool.space/api/blocks/tip/height', { signal: AbortSignal.timeout(10000) });
    checks.mempool = {
      status: res.ok ? 'ok' : 'degraded',
      latencyMs: Date.now() - start,
    };
  } catch {
    checks.mempool = { status: 'down' };
  }

  // 2. RPC health (Solana + EVM chains)
  try {
    const rpcHealth = await checkRpcHealth();
    checks.solana_rpc = {
      status: rpcHealth.solana.status,
      latencyMs: rpcHealth.solana.latencyMs,
      detail: 'Solana public RPC',
    };
    for (const [chain, health] of Object.entries(rpcHealth.evm)) {
      checks[`evm_${chain}`] = {
        status: health.status,
        latencyMs: health.latencyMs,
      };
    }
  } catch {
    checks.rpc = { status: 'error', detail: 'RPC health check failed' };
  }

  // 3. The payment service, only while payments are on
  for (const [network, config] of paymentsOn() ? [['base', FACILITATORS.base] as const] : []) {
    try {
      const start = Date.now();
      const res = await fetch(config.url, { method: 'HEAD', signal: AbortSignal.timeout(10000) }).catch(() => null);
      checks[`facilitator_${network}`] = {
        status: res ? 'reachable' : 'unreachable',
        latencyMs: Date.now() - start,
        detail: config.provider,
      };
    } catch {
      checks[`facilitator_${network}`] = { status: 'unreachable' };
    }
  }

  // Overall status
  const allOk = Object.values(checks).every(c => c.status === 'ok' || c.status === 'reachable');
  const anyDown = Object.values(checks).some(c => c.status === 'down' || c.status === 'error');
  const overallStatus = anyDown ? 'degraded' : allOk ? 'healthy' : 'partial';

  return NextResponse.json({
    status: overallStatus,
    version: '3.0.0',
    checks,
    ...(paymentsOn() ? { x402: { enabled: true, networks: ['base'] } } : {}),
    timestamp: new Date().toISOString(),
  });
}
