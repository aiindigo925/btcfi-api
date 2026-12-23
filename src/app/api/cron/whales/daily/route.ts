/**
 * Daily Whale Summary Cron
 * Runs at 09:00 UTC daily via Vercel Cron.
 * Aggregates whale data stored by the 15-min whale cron and posts a daily summary.
 */

import { isCron } from '@/lib/require-key';
import { NextRequest, NextResponse } from 'next/server';
import { getRedis } from '@/lib/redis';
import { SAMPLE_NOTE, countShapes, dayKeyOf, dollars, onlyOnce, readDay } from '@/lib/whale-report';

const CRON_SECRET = process.env.CRON_SECRET || '';
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const WHALE_CHANNEL_ID = process.env.WHALE_CHANNEL_ID || '';

/** Escape MarkdownV2 special characters */
function esc(s: string): string {
  return String(s).replace(/[_*\[\]()~`>#+\-=|{}.!\\]/g, '\\$&');
}

/** Send a plain-text message to the whale channel */
async function sendMessage(text: string): Promise<boolean> {
  if (!WHALE_CHANNEL_ID || !TELEGRAM_BOT_TOKEN) return false;
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: WHALE_CHANNEL_ID,
          text,
          parse_mode: 'MarkdownV2',
          link_preview_options: { is_disabled: true },
        }),
        signal: AbortSignal.timeout(10_000),
      }
    );
    return res.ok;
  } catch (err) {
    console.error('[DailyWhale] Telegram sendMessage failed:', err);
    return false;
  }
}

export async function GET(request: NextRequest) {
  // Verify Vercel Cron authorization
  if (!CRON_SECRET) {
    return NextResponse.json({ error: 'Service unavailable: CRON_SECRET not configured' }, { status: 503 });
  }
  const authHeader = request.headers.get('authorization');
  if (!isCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const redis = getRedis();
    const today = dayKeyOf(1); // the last whole day (UTC). It was the day that had only just begun: 9 of 24 hours
    const dayKey = `whale:day:${today}`;

    const raw = await redis.get(dayKey);
    const dayData = readDay(raw) ?? [];

    if (dayData.length === 0) {
      return NextResponse.json({
        success: true,
        date: today,
        count: 0,
        message: 'No whale transactions on this day',
      });
    }

    // Aggregate
    const count = dayData.length;
    const totalBtc = dayData.reduce((sum, w) => sum + (w.btc || 0), 0);
    const totalUsd = dollars(dayData);

    const shapes = countShapes(dayData);

    // Build MarkdownV2 message
    const msg = `📊 *Daily Whale Summary* — ${esc(today)}\n\n`
      + `🐋 *${count}* large transaction${count !== 1 ? 's' : ''} seen\n`
      + `💰 Together: *${esc(totalBtc.toFixed(2))}* BTC${totalUsd === null ? '' : ` \\($${esc(totalUsd.toLocaleString('en-US', { maximumFractionDigits: 0 }))}\\)`}\n\n`
      + shapes.map(s => `${s.label}: *${s.count}* \\(${esc(s.btc.toFixed(2))} BTC\\)\n`).join('')
      + (shapes.length ? '\n' : '')
      + `_${SAMPLE_NOTE}_\n\n`
      + `_btcfi\\.aiindigo\\.com \\| @BTC\\_Fi\\_Bot_`;

    const once = await onlyOnce(`day:${today}`);
    if (!once.first) return NextResponse.json({ success: true, date: today, count, message: 'Already posted' });
    const sent = await sendMessage(msg);
    if (!sent) await once.giveBack();

    // Return JSON for monitoring (Vercel logs)
    return NextResponse.json({
      success: true,
      date: today,
      count,
      totalBtc: parseFloat(totalBtc.toFixed(2)),
      totalUsd: totalUsd === null ? null : parseFloat(totalUsd.toFixed(2)),
      shapes: shapes.map(({ pattern, count: n, btc }) => ({ pattern, count: n, btc })),
      telegramSent: sent,
    });
  } catch (err) {
    console.error('[DailyWhale] Error:', err);
    return NextResponse.json({ success: false, error: 'Daily whale summary failed' }, { status: 500 });
  }
}
