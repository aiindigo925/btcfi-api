/**
 * The second lock of the pay wall. The middleware decides who may pass and signs that; every paid route is wrapped in `locked` and opens only
 * with that signature. A way around the middleware (Next.js had several) brings no signature, so the route stays shut.
 * The signature holds for 60 seconds, for this method and this address only. `pattern` is written in the route itself: a pass that was
 * given for a cheap address cannot open an expensive route behind it.
 * Also with payments off: then the wall asks for an API key instead of money, and the pass says that the middleware has seen one (or a
 * free read within its limit).
 * Signed with INTERNAL_API_KEY, or the Redis token when that is missing. Without both these routes answer 503.
 */
import { NextResponse } from 'next/server';
import { sameSecret } from '@/lib/require-key';
import { closedText, goneAnswer, GET_KEY, paymentsOn } from '@/lib/offer';
import { cleanPath as clean, patternOf } from '@/lib/routes';
import { giveRetry, type PaidFor } from '@/lib/x402';

export const PASS = 'x-btcfi-pass';

async function sign(text: string): Promise<string> {
  const secret = process.env.INTERNAL_API_KEY || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!secret) throw new Error('no secret to sign with');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(`btcfi-pass:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)))).map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function makePass(method: string, path: string, paid?: PaidFor): Promise<string> {
  const body = btoa(JSON.stringify({ m: method, p: clean(path), t: Date.now(), ...(paid ? { paid } : {}) }));
  return `${body}.${await sign(body)}`;
}

async function readPass(request: Request, pattern: RegExp): Promise<{ paid?: PaidFor } | null> {
  const [body, mac] = (request.headers.get(PASS) ?? '').split('.');
  if (!body || !mac || !sameSecret(mac, await sign(body))) return null;
  const b = JSON.parse(atob(body)) as { m: string; p: string; t: number; paid?: PaidFor };
  const age = Date.now() - b.t;
  return b.m === request.method && b.p === clean(new URL(request.url).pathname) && pattern.test(b.p) && age > -5_000 && age < 60_000 ? b : null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (request: any, ctx: any) => Response | Promise<Response>;
export function locked(route: string, handler: Handler) {
  const pattern = patternOf(route), closed = closedText(route);
  return async (request: Request, ctx: unknown): Promise<Response> => {
    if (closed) return goneAnswer(closed);
    let pass: { paid?: PaidFor } | null = null;
    try { pass = await readPass(request, pattern); } catch (err) {
      console.error('[pass]', (err as Error)?.message);
      return NextResponse.json({ error: 'Your access cannot be checked right now.', code: 503 }, { status: 503 });
    }
    if (!pass) return NextResponse.json(paymentsOn() ? { error: 'Payment Required', code: 402 } : { error: 'API key needed', code: 401, message: `This address needs a BTCFi API key. ${GET_KEY}` }, { status: paymentsOn() ? 402 : 401, headers: { 'Cache-Control': 'no-store' } });
    let res: Response;
    try { res = await handler(request, ctx); } catch (err) {
      console.error(`[${route}]`, (err as Error)?.message);
      res = NextResponse.json({ success: false, error: 'Internal error' }, { status: 500 });
    }
    if (!pass.paid || res.status < 500) return res;
    // paid, but we could not deliver: a note lets him call once more without paying
    const retry = await giveRetry(pass.paid);
    return NextResponse.json({ success: false, error: 'You have paid, but we could not answer.', ...(retry ? { retry, message: 'Call the same address again with the header X-Payment-Retry. It works once and costs nothing.' } : {}) }, { status: res.status, headers: { 'Cache-Control': 'no-store' } });
  };
}
