/**
 * The free part of the API without a key (Ai, 2026-12-24): only what our own pages show (dashboard, whale feed on the home page, /safe)
 * and what the browser extension asks. Everything else needs an API key, or a payment when payments are on.
 *
 * Where the numbers come from: a page or the extension asks for its live numbers once a minute. 180 an hour for one address of the API
 * is enough for the dashboard, the home page and the extension open at the same time.
 */
import { NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/client-ip';
import { hit, hitHere } from '@/lib/limits';
import { CONTACT, GET_KEY, paymentsOn } from '@/lib/offer';
import { cleanPath, patternOf } from '@/lib/routes';
import { create402Response, detectNetwork, getPriceForRequest } from '@/lib/x402';

const HOUR = 3600;
export const FREE_READS: { route: string; perHour: number }[] = [
  { route: '/api/v1/fees', perHour: 180 },
  { route: '/api/v1/mempool', perHour: 180 },
  { route: '/api/v1/intelligence/network', perHour: 180 },
  { route: '/api/v1/intelligence/whales', perHour: 180 },
  { route: '/api/v1/intelligence/fees', perHour: 60 },
  { route: '/api/v1/address/[addr]', perHour: 30 },
  { route: '/api/v1/intelligence/activity/[addr]', perHour: 20 },
  { route: '/api/v1/safe', perHour: 20 },
];
const READS = FREE_READS.map((r) => ({ ...r, pattern: patternOf(r.route) }));

const freeText = FREE_READS.map((r) => `${r.route.replace(/\[(\w+)\]/g, '{$1}')} (${r.perHour} an hour)`);

/** Null: go on. Else the answer: 401 how to get a key, 429 the free part is used up, or 402 with the price when payments are on. */
export async function handleFreeTier(request: NextRequest): Promise<NextResponse | null> {
  const path = cleanPath(request.nextUrl.pathname);
  const read = request.method === 'GET' || request.method === 'HEAD' ? READS.find((r) => r.pattern.test(path)) : undefined;
  let used: { left: number; resetSeconds: number } | undefined;
  if (read) {
    const name = `free:${read.route}:${clientIp(request.headers)}`;
    const h = await hit(name, read.perHour, HOUR).catch(() => hitHere(name, read.perHour, HOUR)); // Redis away: each server counts for itself
    if (h.ok) return null;
    used = h;
  }
  const answer = paymentsOn()
    ? create402Response(path, detectNetwork(request), await getPriceForRequest(request))
    : NextResponse.json(
      read
        ? { error: 'Free calls used up', code: 429, message: `This address is free ${read.perHour} times an hour. With a BTCFi API key you can call it more often. ${GET_KEY}`, contact: CONTACT }
        : { error: 'API key needed', code: 401, message: `This address needs a BTCFi API key. ${GET_KEY}`, contact: CONTACT, freeWithoutKey: freeText },
      { status: read ? 429 : 401 });
  if (read && used) {
    answer.headers.set('X-RateLimit-Limit', String(read.perHour));
    answer.headers.set('X-RateLimit-Remaining', '0');
    answer.headers.set('X-RateLimit-Reset', String(Math.ceil(Date.now() / 1000) + used.resetSeconds));
    answer.headers.set('Retry-After', String(used.resetSeconds));
  }
  answer.headers.set('Cache-Control', 'no-store');
  return answer;
}
