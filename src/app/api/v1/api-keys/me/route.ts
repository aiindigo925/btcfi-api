/**
 * API Key Self-Serve Endpoint — GET /api/v1/api-keys/me
 *
 * Returns key info, usage stats, payment history, and rate limit status
 * for the authenticated API key.
 * Auth: X-API-Key header.
 */

import { callerKey } from '@/lib/require-key';
import { NextRequest, NextResponse } from 'next/server';
import { validateApiKey, getUsageStats, checkQuota, TIER_CONFIGS } from '@/lib/api-keys';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const apiKeyHeader = callerKey(request.headers);

  if (!apiKeyHeader) {
    return NextResponse.json(
      { success: false, error: 'X-API-Key header required' },
      { status: 401 }
    );
  }

  try {
    const validation = await validateApiKey(apiKeyHeader);

    if (!validation.valid || !validation.info) {
      return NextResponse.json(
        { success: false, error: validation.error || 'Invalid API key' },
        { status: 401 }
      );
    }

    const { info } = validation;
    const usage = await getUsageStats(info.keyHash, info.tier, info.label, info.created);
    const quota = await checkQuota(info.keyHash, info.tier);
    const tierConfig = TIER_CONFIGS[info.tier];

    // 2026-12-24: this showed the revenue of the whole company to every key holder. Payments are not stored per key, so there is
    // nothing to show here; the shape stays for the dashboard page.
    const paymentHistory: { dailyUsd: Record<string, number>; totalUsd: number; byEndpoint: Record<string, number> } = { dailyUsd: {}, totalUsd: 0, byEndpoint: {} };

    // Rate limit status
    const rateLimitStatus = {
      tier: info.tier,
      dailyLimit: tierConfig.dailyLimit === Infinity ? 'unlimited' : tierConfig.dailyLimit,
      usedToday: quota.usedToday,
      remaining: quota.remaining === Infinity ? 'unlimited' : quota.remaining,
      allowed: quota.allowed,
    };

    // Recent failed requests (from Redis if available)
    let recentErrors: Array<{ timestamp: string; endpoint: string; statusCode: number; message: string }> = [];
    try {
      const { getRedis } = await import('@/lib/redis');
      const kv = getRedis();
      const errorKey = `apikey:${info.keyHash}:errors`;
      const rawErrors = await kv.lrange(errorKey, 0, 4);
      if (rawErrors && rawErrors.length > 0) {
        recentErrors = rawErrors.map((e: any) => {
          try { return typeof e === 'string' ? JSON.parse(e) : e; }
          catch { return { timestamp: '', endpoint: '', statusCode: 0, message: 'parse error' }; }
        });
      }
    } catch {
      // Non-fatal
    }

    // API uptime (last 7 days)
    let uptimeData: { totalChecks: number; healthyChecks: number; uptimePercent: number | null; dailyHealth: Record<string, boolean> } = {
      totalChecks: 0,
      healthyChecks: 0,
      uptimePercent: null,
      dailyHealth: {},
    };
    try {
      const { getRedis } = await import('@/lib/redis');
      const kv = getRedis();
      let totalChecks = 0;
      let healthyChecks = 0;
      const dailyHealth: Record<string, boolean> = {};
      for (let i = 0; i < 7; i++) {
        const date = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        const checkResult = await kv.get(`health:daily:${date}`);
        if (checkResult !== null) {
          totalChecks++;
          const isHealthy = checkResult !== false && checkResult !== 0;
          if (isHealthy) healthyChecks++;
          dailyHealth[date] = isHealthy;
        }
      }
      uptimeData = {
        totalChecks,
        healthyChecks,
        uptimePercent: totalChecks > 0 ? Math.round((healthyChecks / totalChecks) * 10000) / 100 : null,
        dailyHealth,
      };
    } catch {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      key: {
        keyHash: info.keyHash,
        keyPreview: info.key,
        tierInfo: {
          tier: info.tier,
          label: tierConfig.label,
          dailyLimit: tierConfig.dailyLimit === Infinity ? 'unlimited' : tierConfig.dailyLimit,
          monthlyPrice: null, // we name no prices for plans; the field stays for programs that read it
        },
        label: info.label,
        created: info.created,
        expires: info.expires,
        active: info.active,
      },
      usage: {
        totalToday: usage.totalToday,
        dailyBreakdown: usage.dailyBreakdown,
        endpointBreakdown: usage.endpointBreakdown,
      },
      rateLimitStatus,
      paymentHistory,
      uptime: uptimeData,
      recentErrors,
      timestamp: new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error('[api-keys/me]', error);
    const message = 'Your key data could not be loaded';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
