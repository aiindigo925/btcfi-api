/**
 * Price Oracle — Real-time BTC prices across currencies.
 * GET /api/v1/price
 */
import { locked } from '@/lib/pass';
import { NextRequest, NextResponse } from 'next/server';
import { getBtcPriceExtended } from '@/lib/bitcoin';
import { getBtcPriceOracle } from '@/lib/price-oracle';

async function get(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const source = searchParams.get('source') ?? 'mempool';
    const currency = searchParams.get('currency')?.toLowerCase();

    if (source === 'coingecko') {
      // CoinGecko multi-currency source
      const allPrices = await getBtcPriceExtended();
      if (!Object.keys(allPrices).length) throw new Error('CoinGecko did not answer');
      if (currency && allPrices[currency] === undefined) return NextResponse.json({ success: false, error: 'No price in this currency.', code: 'UNKNOWN_CURRENCY' }, { status: 404 });
      let btc: Record<string, number>;
      if (currency && allPrices[currency] !== undefined) {
        btc = { [currency]: allPrices[currency] };
      } else {
        btc = allPrices;
      }
      return NextResponse.json({
        success: true,
        data: {
          btc,
          source: 'coingecko',
        },
      });
    }

    // Default: mempool source (USD + EUR)
    const oracle = await getBtcPriceOracle();
    const prices = oracle.btc; // { usd, eur }
    if (currency && prices[currency] === undefined) return NextResponse.json({ success: false, error: 'This source has usd and eur. For others: source=coingecko', code: 'UNKNOWN_CURRENCY' }, { status: 404 });
    let btc: Record<string, number>;
    if (currency && prices[currency] !== undefined) {
      btc = { [currency]: prices[currency] };
    } else {
      btc = prices;
    }
    return NextResponse.json({
      success: true,
      data: {
        btc,
        source: 'mempool',
      },
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: 'Price oracle fetch failed',
        code: 'PRICE_ORACLE_FAILED',
      },
      { status: 500 },
    );
  }
}

export const GET = locked('/api/v1/price', get);
