import { NextResponse } from 'next/server';
import { paymentsOn } from '@/lib/offer';
import manifest from '@/data/x402-manifest.json';

export const dynamic = 'force-dynamic';

/** Was a fixed file in public/. Only shown while payments are on (lib/offer.ts). Check its prices against lib/x402.ts before that. */
export async function GET() {
  if (!paymentsOn()) return NextResponse.json({ error: 'Payments are not open.', code: 404 }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return NextResponse.json(manifest, { headers: { 'Access-Control-Allow-Origin': '*' } });
}
