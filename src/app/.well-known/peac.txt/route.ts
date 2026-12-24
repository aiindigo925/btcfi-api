import { NextResponse } from 'next/server';

export async function GET() {
  const peacTxt = `version: 0.9.15
provider: BTCFi API
provider_url: https://btcfi.aiindigo.com
operator: AI Indigo
operator_url: https://aiindigo.com

usage: conditional
purposes: [research, commercial, agent-automation, analytics]
attribution: optional

rate_limit: 100/minute

access: API key in the header X-API-Key, a few reads are free
get_key: https://aiindigo.com/contact

data_source: mempool.space, CoinGecko, 1ML, DefiLlama, public Ethereum and Solana servers
data_freshness: read live, some answers are kept for up to 10 minutes
data_license: open data (Bitcoin blockchain is public)

prohibited_uses: [surveillance, sanctions-evasion, money-laundering]

contact: security@aiindigo.com
terms_updated: 2026-12-24`;

  return new NextResponse(peacTxt, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
