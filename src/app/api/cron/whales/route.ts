/**
 * Whale Alert Cron — MP5 Phase 1+3
 * Runs every 15 min via Vercel Cron.
 * Fetches whale txs, deduplicates via Redis, posts to @BTCFi_Whales + X.
 */

import { isCron } from '@/lib/require-key';
import { NextRequest, NextResponse } from 'next/server';
import { getWhaleTransactions } from '@/lib/intelligence';
import { getRedis } from '@/lib/redis';
import { postWhaleToChannel } from '@/lib/telegram-bot';
import { postWhaleToX } from '@/lib/twitter';

const CRON_SECRET = process.env.CRON_SECRET || '';
const DEFAULT_MIN_BTC = 10; // Minimum BTC to alert
const DEDUP_TTL = 86400; // 24h TTL for seen txids

export async function GET(request: NextRequest) {
  // Verify Vercel Cron authorization — fail closed if CRON_SECRET not set
  if (!CRON_SECRET) {
    return NextResponse.json({ error: 'Service unavailable: CRON_SECRET not configured' }, { status: 503 });
  }
  const authHeader = request.headers.get('authorization');
  if (!isCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // Allow ?min=N for testing, default to 10 BTC
    const { searchParams } = new URL(request.url);
    const minBtc = parseFloat(searchParams.get('min') || '') || DEFAULT_MIN_BTC;
    const whales = await getWhaleTransactions(minBtc);
    if (!whales.length) {
      return NextResponse.json({ success: true, posted: 0, tweeted: 0, message: 'No whales found' });
    }

    const redis = getRedis();
    let posted = 0;
    let tweeted = 0;
    let deduped = 0;

    for (const whale of whales.slice(0, 10)) {
      const key = `whale:seen:${whale.txid}`;

      // Atomic dedup: SET NX returns null if key already exists.
      // This prevents race conditions from concurrent cron runs.
      const wasSet = await redis.set(key, '1', { ex: DEDUP_TTL, nx: true });
      if (!wasSet) { deduped++; continue; }

      // Post to Telegram channel
      try {
        await postWhaleToChannel(whale);
        posted++;
      } catch (err) {
        console.error(`Failed to post whale ${whale.txid}:`, err);
      }

      // Post to X (only ≥50 BTC, handled internally by postWhaleToX)
      try {
        const didTweet = await postWhaleToX(whale);
        if (didTweet) tweeted++;
      } catch (err) {
        console.error(`Failed to tweet whale ${whale.txid}:`, err);
      }

      // Store for daily summary
      const today = new Date().toISOString().split('T')[0];
      const dayKey = `whale:day:${today}`;
      try {
        const existingDay = await redis.get(dayKey) || [];
        const dayData = Array.isArray(existingDay) ? existingDay : [];
        dayData.push({ txid: whale.txid, btc: parseFloat(whale.totalValueBtc), usd: parseFloat(whale.totalValueUsd), pattern: whale.pattern, ts: Date.now() });
        await redis.set(dayKey, JSON.stringify(dayData), { ex: 777600 }); // 9 days: the weekly report reads 7 of them, with 2 it saw only the last two
      } catch (err) {
        console.error(`Failed to store whale day data ${whale.txid}:`, err);
      }

      // Small delay between posts to avoid rate limits
      if (posted > 0) await new Promise(r => setTimeout(r, 500));
    }

    return NextResponse.json({
      success: true,
      checked: whales.length,
      posted,
      tweeted,
      deduped,
      threshold: `${minBtc} BTC`,
    });
  } catch (err) {
    console.error('Whale cron error:', err);
    return NextResponse.json({ success: false, error: 'Whale cron failed' }, { status: 500 });
  }
}
