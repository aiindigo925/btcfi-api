import { NextResponse } from 'next/server';
import { paymentsOn } from '@/lib/offer';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!paymentsOn()) return NextResponse.json({ error: 'Payments are not open.', code: 404 }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const discovery = {
    version: '2.0',
    provider: {
      name: 'BTCFi API',
      url: 'https://btcfi.aiindigo.com',
      description: 'Bitcoin data, intelligence, and security for AI agents',
    },
    payment: {
      networks: [
        {
          chain_id: 'eip155:8453',
          name: 'Base',
          asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
          asset_symbol: 'USDC',
          facilitator: 'https://x402.org/facilitator',
          facilitator_provider: 'Coinbase',
        },
      ],
      currency: 'USD',
      min_amount: '0.01',
      max_amount: '0.05',
    },
    openapi: '/openapi.json',
    peac: '/.well-known/peac.txt',
    mcp: { url: 'https://btcfi.aiindigo.com/api/mcp', transport: 'streamable-http', tools: 25 },
  };

  return NextResponse.json(discovery, {
    headers: {
      'Cache-Control': 'public, s-maxage=3600',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
