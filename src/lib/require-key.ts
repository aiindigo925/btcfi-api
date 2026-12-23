/**
 * Second lock for routes that hold data of a key owner (2026-12-24): the route checks the key itself and does not rely on the
 * middleware. Gives the hash of the key, which is the name under which the data is stored; or the answer to send.
 */
import { NextResponse } from 'next/server';
import { validateApiKey, type ApiKeyTier } from '@/lib/api-keys';
import { GET_KEY } from '@/lib/offer';

const no = (error: string, status: number, code: string) => ({ no: NextResponse.json({ success: false, error, code }, { status, headers: { 'Cache-Control': 'no-store' } }) });

/** The caller's API key: X-API-Key, or Authorization: Bearer btcfi_... (our SDK sends it like that; it was never read, 2026-12-24). */
export const callerKey = (h: Headers): string | null => h.get('x-api-key') || /^Bearer (btcfi_\S+)$/i.exec(h.get('authorization') ?? '')?.[1] || null;

export async function requireKey(request: Request): Promise<{ owner: string; tier: ApiKeyTier; no?: undefined } | { no: NextResponse }> {
  const key = callerKey(request.headers);
  if (!key) return no(`This needs a BTCFi API key. ${GET_KEY}`, 401, 'MISSING_API_KEY');
  try {
    const v = await validateApiKey(key);
    return v.valid && v.info ? { owner: v.info.keyHash, tier: v.info.tier } : no(v.error || 'Invalid API key', 401, 'INVALID_API_KEY');
  } catch {
    return no('Your key could not be checked. Try again in a moment.', 503, 'KEY_CHECK_FAILED');
  }
}

/** Constant time, no early end at the first different letter. Empty never matches. */
export function sameSecret(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < y.length; i++) diff |= (x[i % x.length] ?? 0) ^ y[i];
  return diff === 0;
}

/** Only our own scheduler: Authorization: Bearer <CRON_SECRET>. Closed while the setting is missing. */
export const isCron = (request: Request) => !!process.env.CRON_SECRET && sameSecret(request.headers.get('authorization'), `Bearer ${process.env.CRON_SECRET}`);
