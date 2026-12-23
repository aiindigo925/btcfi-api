/**
 * BTCFi API Middleware — x402 Payment Enforcement, API Key Auth, Rate Limiting, CORS, Security Headers
 *
 * This is the critical enforcement layer that:
 * 1. Adds CORS headers to all API responses
 * 2. Adds security headers
 * 3. Validates API keys (X-API-Key header) with daily quota enforcement
 * 4. Checks x402 payment for paid endpoints (when X402_ENABLED=true)
 * 5. Applies rate limiting by tier (free/paid/staked)
 * 6. Records payments for revenue tracking
 * 7. Handles encrypted response setup
 *
 * Auth priority:
 *   1. Internal service key (X-Internal-Key) — full bypass
 *   2. API key (X-API-Key) — tier-based daily quota, free tier bypasses x402
 *   3. x402 payment (X-Payment), collected before the request goes on. Switched off (lib/offer.ts)
 *   4. Free tier — IP-based hourly limits
 *
 * 2026-12-24: this file is ONE lock. Next.js has had holes that go around it, so a route that holds money, keys or data of a
 * person checks again by itself (lib/require-key.ts, isCron, the admin key).
 */

import { NextRequest, NextResponse } from 'next/server';
import { checkPayment, getPriceForRequest, detectNetwork, isUnder, itemsOf, x402Enabled, type PaidFor } from '@/lib/x402';
import { RATE_LIMITS, type SignerTier } from '@/lib/request-signing';
import { recordPaymentV2 } from '@/lib/revenue';
import { generatePEACReceipt } from '@/lib/peac';
import { handleFreeTier } from '@/lib/free-tier-middleware';
import { validateApiKey, takeQuota } from '@/lib/api-keys';
import { clientIp } from '@/lib/client-ip';
import { hit, hitHere, hits } from '@/lib/limits';
import { PASS, makePass } from '@/lib/pass';
import { closedText, CONTACT, goneAnswer } from '@/lib/offer';
import { callerKey, sameSecret } from '@/lib/require-key';
import { cleanPath, whichRoute } from '@/lib/routes';

// ============ RATE LIMITING (UPSTASH REDIS) ============

import { getRedis } from '@/lib/redis';

const WINDOW_MS = 60_000; // 1 minute

async function checkRateLimit(ip: string, tier: SignerTier): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {
  const limit = RATE_LIMITS[tier];
  if (limit === Infinity) return { allowed: true, remaining: Infinity, resetAt: 0 };

  try {
    const redis = getRedis();
    const key = `ratelimit:${tier}:${ip}`;
    const now = Date.now();

    // Atomic sliding window via Lua script — prevents race conditions
    // where concurrent requests could all see count < limit and all add entries
    const luaScript = `
      local key = KEYS[1]
      local window = tonumber(ARGV[1])
      local limit = tonumber(ARGV[2])
      local now = tonumber(ARGV[3])
      redis.call('zremrangebyscore', key, 0, now - window)
      local count = redis.call('zcard', key)
      if count < limit then
        redis.call('zadd', key, now, now .. ':' .. ARGV[4])
        redis.call('expire', key, math.ceil(window / 1000))
        return {1, count}
      end
      return {0, count}
    `;
    const result = await redis.eval(luaScript, [key], [WINDOW_MS, limit, now, crypto.randomUUID()]) as number[];
    const allowed = result[0] === 1;
    const count = result[1] as number;

    if (!allowed) {
      // Get oldest entry to calculate reset time (only on denied path)
      // the client gives [member, score]; reading it as an object made the answer a 500 instead of a 429 (2026-12-24)
      const oldest = await redis.zrange(key, 0, 0, { withScores: true }) as [string, number] | [];
      const resetAt = (Number(oldest[1]) || now) + WINDOW_MS;
      return { allowed: false, remaining: 0, resetAt };
    }

    return { allowed: true, remaining: limit - count - 1, resetAt: now + WINDOW_MS };
  } catch {
    const h = hitHere(`${tier}:${ip}`, limit, WINDOW_MS / 1000);
    return { allowed: h.ok, remaining: h.left, resetAt: Date.now() + h.resetSeconds * 1000 };
  }
}

// ============ CORS & SECURITY HEADERS ============

const ALLOWED_ORIGINS = ['https://btcfi.aiindigo.com', 'http://localhost:3000', 'http://localhost:3001'];
function getCorsHeaders(request: NextRequest): Record<string, string> {
  const origin = request.headers.get('origin') || '';
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Payment, X-Payment-Network, X-Payment-Retry, Authorization, X-Internal-Key, X-API-Key',
    'Access-Control-Expose-Headers': 'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-Payment-Required, X-Payment-Amount, X-Payment-Currency, X-Payment-Networks, X-PEAC-Receipt, X-API-Key-Tier, X-API-Key-Remaining, X-API-Key-Daily-Limit',
    'Access-Control-Max-Age': '86400',
  };
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Powered-By': 'BTCFi API',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data:; connect-src 'self' https://btcfi.aiindigo.com;",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

// ============ PATH MATCHING ============

/** Internal API key for bot/service bypass */
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || '';

/** Paths that skip x402 payment entirely */
const FREE_PATHS = [
  '/api/health',
  '/api/v1/payment-test',
  '/api/admin',
  '/api/newsletter',
  '/api/docs',
  '/api/cron',
  '/api/telegram',
  '/api/mcp',
  '/api/v1/agent-skills',
  '/api/v1/api-keys',
  // These belong to an API key, not to a payment: the route asks for the key by itself (2026-12-24). Without this line somebody
  // could pay and then be refused, and our own scheduler could not start the evaluation.
  '/api/v1/webhooks',
  '/api/v1/alerts',
  '/api/v1/portfolio',
  '/api/v1/marketplace',
];

/** Paths that don't go through middleware at all */
const SKIP_PATHS = [
  '/_next',
  '/favicon.ico',
  '/openapi.json',
  '/.well-known',
  '/llms.txt',
];

function isApiPath(pathname: string): boolean {
  return pathname.startsWith('/api/');
}

function isFreePath(pathname: string): boolean {
  return cleanPath(pathname) === '/api/v1' || FREE_PATHS.some(p => isUnder(pathname, p));
}

function shouldSkip(pathname: string): boolean {
  return SKIP_PATHS.some(p => pathname.startsWith(p));
}

// ============ MIDDLEWARE ============

/** Lets the request through. The pass for the route is made here and nowhere else; one that came from outside is thrown away. */
async function goOn(request: NextRequest, paid?: PaidFor): Promise<NextResponse> {
  const headers = new Headers(request.headers);
  headers.delete(PASS);
  if (!isFreePath(request.nextUrl.pathname)) headers.set(PASS, await makePass(request.method, request.nextUrl.pathname, paid));
  return NextResponse.next({ request: { headers } });
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Skip static assets and non-API paths
  if (shouldSkip(pathname)) return NextResponse.next();

  // Dashboard, docs, and safe pages — pass through
  if (pathname.startsWith('/dashboard') || pathname.startsWith('/docs') || pathname.startsWith('/safe') || pathname === '/') {
    return NextResponse.next();
  }

  // CORS preflight
  if (request.method === 'OPTIONS') {
    return new NextResponse(null, { status: 204, headers: getCorsHeaders(request) });
  }

  // Only apply payment/rate-limit logic to API routes
  if (!isApiPath(pathname)) return NextResponse.next();

  // Closed for everybody, before anything is counted or paid. Then: no such address, or not with this method
  const refuse = (response: Response) => { const r = new NextResponse(response.body, response); Object.entries({ ...getCorsHeaders(request), ...SECURITY_HEADERS }).forEach(([k, v]) => r.headers.set(k, v)); return r; };
  const closed = closedText(cleanPath(pathname));
  if (closed) return refuse(goneAnswer(closed));
  const route = isFreePath(pathname) ? 200 : whichRoute(request.method, pathname);
  if (route !== 200) return refuse(NextResponse.json({ success: false, error: route === 404 ? 'There is no such address.' : 'Not with this method.', code: route }, { status: route }));

  // Internal service bypass (Telegram bot, etc.) — BEFORE rate limiting
  const internalKey = request.headers.get('X-Internal-Key');
  if (sameSecret(internalKey, INTERNAL_API_KEY)) {
    const response = await goOn(request);
    Object.entries(getCorsHeaders(request)).forEach(([k, v]) => response.headers.set(k, v));
    Object.entries(SECURITY_HEADERS).forEach(([k, v]) => response.headers.set(k, v));
    return response;
  }

  // Get client IP for rate limiting
  const ip = clientIp(request.headers);
  const network = detectNetwork(request);

  // ============ PAYMENT ============
  // 2026-12-24: any text in X-Payment used to lift the limit, on every path. Now only a payment that was collected does.
  const mayPay = x402Enabled() && request.method !== 'HEAD' && !isFreePath(pathname) && !callerKey(request.headers);
  const paymentHeader = mayPay ? request.headers.get('x-payment') : null, retryNote = mayPay ? request.headers.get('x-payment-retry') : null;
  let paidFor: PaidFor | undefined;
  let paidUnits = '';
  if (paymentHeader || retryNote) {
    let paymentResponse: NextResponse | null;
    try {
      const wrong = `payfail:${ip}`;
      if ((await hits(wrong)) >= 20) paymentResponse = NextResponse.json({ error: 'Too many payments that were not accepted. Wait a minute.', code: 429 }, { status: 429 });
      else {
        const price = await getPriceForRequest(request);
        const c = await checkPayment(request, paymentHeader, retryNote);
        paidFor = c.paidFor; paymentResponse = c.no ?? null;
        if (c.no) { if (!c.unclear) await hit(wrong, 20, 60); }
        else if (retryNote) paidUnits = paidFor!.amount;
        else { paidUnits = String(Math.round(price * 1_000_000)); recordPaymentV2(network, pathname); }
      }
    } catch (err) {
      console.error('[Middleware] payment check:', (err as Error)?.message);
      paymentResponse = NextResponse.json({ error: 'Payments cannot be checked right now. Nothing was collected.', code: 503 }, { status: 503 });
    }
    if (paymentResponse) {
      Object.entries({ ...getCorsHeaders(request), ...SECURITY_HEADERS }).forEach(([k, v]) => paymentResponse!.headers.set(k, v));
      return paymentResponse;
    }
  }

  // Determine tier
  const tier: SignerTier = paidUnits ? 'paid' : 'free';

  // ============ API KEY ============
  // The MCP server reads the key by itself: it must also answer without one, and a call would count twice.
  const apiKeyHeader = isUnder(pathname, '/api/mcp') ? null : callerKey(request.headers);
  let keyInfo: Awaited<ReturnType<typeof validateApiKey>>['info'];
  let keyError = '';
  if (apiKeyHeader) {
    try {
      const v = await validateApiKey(apiKeyHeader);
      if (v.valid) keyInfo = v.info; else keyError = v.error || 'Invalid API key';
    } catch (err) {
      console.error('[Middleware] API key validation error:', err);
      return NextResponse.json({ error: 'Auth service unavailable' }, { status: 503 });
    }
  }

  // Rate limit check: per key for somebody with a valid key, else per visitor (also for a wrong key, against guessing)
  const rateResult = await checkRateLimit(keyInfo ? `key:${keyInfo.keyHash}` : ip, tier);
  if (!rateResult.allowed) {
    return NextResponse.json(
      {
        error: 'Rate limit exceeded',
        code: 429,
        tier,
        limit: RATE_LIMITS[tier],
        resetAt: new Date(rateResult.resetAt).toISOString(),
      },
      {
        status: 429,
        headers: {
          ...getCorsHeaders(request),
          ...SECURITY_HEADERS,
          'X-RateLimit-Limit': String(RATE_LIMITS[tier]),
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': String(Math.ceil(rateResult.resetAt / 1000)),
          'Retry-After': String(Math.ceil((rateResult.resetAt - Date.now()) / 1000)),
        },
      }
    );
  }

  // ============ API KEY AUTH ============
  if (apiKeyHeader) {
    try {
      if (!keyInfo) {
        return NextResponse.json(
          {
            error: 'Unauthorized',
            code: 401,
            message: keyError,
          },
          {
            status: 401,
            headers: {
              ...getCorsHeaders(request),
              ...SECURITY_HEADERS,
            },
          }
        );
      }

      const tierConfig = {
        free: { dailyLimit: 100 },
        pro: { dailyLimit: 1000 },
        enterprise: { dailyLimit: Infinity },
      }[keyInfo.tier];

      // Check daily quota
      const quota = await takeQuota(keyInfo.keyHash, keyInfo.tier, pathname, await itemsOf(request));
      if (!quota.allowed) {
        return NextResponse.json(
          {
            error: 'Daily quota exceeded',
            code: 429,
            tier: keyInfo.tier,
            usedToday: quota.usedToday,
            dailyLimit: tierConfig.dailyLimit,
            resetAt: new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString(),
            more: `For a higher limit ask at ${CONTACT}`,
          },
          {
            status: 429,
            headers: {
              ...getCorsHeaders(request),
              ...SECURITY_HEADERS,
              'X-API-Key-Tier': keyInfo.tier,
              'X-API-Key-Remaining': String(quota.remaining),
              'X-API-Key-Daily-Limit': String(tierConfig.dailyLimit),
              'X-RateLimit-Limit': String(tierConfig.dailyLimit),
              'X-RateLimit-Remaining': '0',
            },
          }
        );
      }

      // Free tier API keys bypass x402 payment
      if (keyInfo.tier === 'free') {
        const response = await goOn(request);
        Object.entries(getCorsHeaders(request)).forEach(([k, v]) => response.headers.set(k, v));
        Object.entries(SECURITY_HEADERS).forEach(([k, v]) => response.headers.set(k, v));
        response.headers.set('X-API-Key-Tier', keyInfo.tier);
        response.headers.set('X-API-Key-Remaining', String(quota.remaining));
        response.headers.set('X-API-Key-Daily-Limit', String(tierConfig.dailyLimit));
        response.headers.set('X-RateLimit-Limit', String(tierConfig.dailyLimit));
        response.headers.set('X-RateLimit-Remaining', String(quota.remaining));
        return response;
      }

      // Pro/Enterprise keys: skip x402 payment, just pass through with tracking
      const response = await goOn(request);
      Object.entries(getCorsHeaders(request)).forEach(([k, v]) => response.headers.set(k, v));
      Object.entries(SECURITY_HEADERS).forEach(([k, v]) => response.headers.set(k, v));
      response.headers.set('X-API-Key-Tier', keyInfo.tier);
      response.headers.set('X-API-Key-Remaining', String(quota.remaining === Infinity ? 'unlimited' : quota.remaining));
      response.headers.set('X-API-Key-Daily-Limit', String(tierConfig.dailyLimit === Infinity ? 'unlimited' : tierConfig.dailyLimit));
      response.headers.set('X-RateLimit-Limit', tierConfig.dailyLimit === Infinity ? 'unlimited' : String(tierConfig.dailyLimit));
      response.headers.set('X-RateLimit-Remaining', quota.remaining === Infinity ? 'unlimited' : String(quota.remaining));
      return response;
    } catch (err) {
      console.error('[Middleware] API key validation error:', err);
      return NextResponse.json({ error: 'Auth service unavailable' }, { status: 503 });
    }
  }

  // No key, no payment: only the free reads of our own pages, else how to get a key
  if (!isFreePath(pathname) && !paidUnits) {
    const freeTierResponse = await handleFreeTier(request);
    if (freeTierResponse) {
      // Free tier blocked (402 or rate limit) — return with CORS
      Object.entries(getCorsHeaders(request)).forEach(([k, v]) => freeTierResponse.headers.set(k, v));
      Object.entries(SECURITY_HEADERS).forEach(([k, v]) => freeTierResponse.headers.set(k, v));
      return freeTierResponse;
    }
  }

  // Pass through to route handler, then add headers to response
  const response = await goOn(request, paidFor);

  // Add standard headers
  Object.entries(getCorsHeaders(request)).forEach(([k, v]) => response.headers.set(k, v));
  Object.entries(SECURITY_HEADERS).forEach(([k, v]) => response.headers.set(k, v));

  // Rate limit headers
  response.headers.set('X-RateLimit-Limit', tier === 'paid' ? 'unlimited' : String(RATE_LIMITS[tier]));
  response.headers.set('X-RateLimit-Remaining', String(rateResult.remaining === Infinity ? 'unlimited' : rateResult.remaining));
  if (rateResult.resetAt > 0) {
    response.headers.set('X-RateLimit-Reset', String(Math.ceil(rateResult.resetAt / 1000)));
  }

  // PEAC receipt: only for a payment that was collected (any text in X-Payment used to get a signed receipt)
  if (paidUnits) {
    try {
      const receipt = await generatePEACReceipt(pathname, paidUnits, network, '');
      if (receipt) response.headers.set('X-PEAC-Receipt', receipt);
    } catch (e) { console.error('[PEAC] Receipt error:', e); }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all paths except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
