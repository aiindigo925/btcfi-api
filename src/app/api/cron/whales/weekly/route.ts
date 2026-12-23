/**
 * Weekly Whale Report Cron
 * Runs at 09:00 UTC every Monday via Vercel Cron.
 * Aggregates the past 7 days of whale data and posts a weekly report.
 */

import { isCron } from '@/lib/require-key';
import { NextRequest, NextResponse } from 'next/server';
import { getRedis } from '@/lib/redis';
import { SAMPLE_NOTE, countShapes, dayKeyOf, dollars, onlyOnce, readDay, type WhaleDayEntry } from '@/lib/whale-report';

const CRON_SECRET = process.env.CRON_SECRET || '';
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const WHALE_CHANNEL_ID = process.env.WHALE_CHANNEL_ID || '';

/** Escape MarkdownV2 special characters */
function esc(s: string): string {
  return String(s).replace(/[_*\[\]()~`>#+\-=|{}.!\\]/g, '\\$&');
}

/** Send a MarkdownV2 message to the whale channel */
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
    console.error('[WeeklyWhale] Telegram sendMessage failed:', err);
    return false;
  }
}

/** Get ISO week key: YYYY-Www */
function getWeekKey(date: Date): string {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const week1 = new Date(d.getFullYear(), 0, 4);
  const weekNum = 1 + Math.round(((d.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
  return `${d.getFullYear()}-W${String(weekNum).padStart(2, '0')}`;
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
    const days = Array.from({ length: 7 }, (_, i) => dayKeyOf(i + 1)); // the last 7 whole days

    // Fetch all 7 days of data in parallel
    const dayKeys = days.map(d => `whale:day:${d}`);
    const rawData = await Promise.all(dayKeys.map(k => redis.get(k)));

    // Aggregate
    const allWhales: WhaleDayEntry[] = [];
    const dayCounts: { date: string; count: number | null; btc: number }[] = [];

    for (let i = 0; i < days.length; i++) {
      const raw = rawData[i];
      const day = readDay(raw), dayData = day ?? [];
      const dayBtc = dayData.reduce((sum, w) => sum + (w.btc || 0), 0);
      dayCounts.push({ date: days[i], count: day && day.length, btc: dayBtc });
      allWhales.push(...dayData);
    }

    if (allWhales.length === 0) {
      return NextResponse.json({
        success: true,
        weekKey: getWeekKey(new Date()),
        count: 0,
        message: 'No whale transactions in the past 7 days',
      });
    }

    const totalCount = allWhales.length;
    const totalBtc = allWhales.reduce((sum, w) => sum + (w.btc || 0), 0);
    const totalUsd = dollars(allWhales);

    const shapes = countShapes(allWhales);
    const missing = dayCounts.filter(d => d.count === null).length;

    // Top 5 whale transactions
    const top5 = [...allWhales].sort((a, b) => b.btc - a.btc).slice(0, 5);

    // Date range
    const weekEnd = days[0];
    const weekStart = days[days.length - 1];

    // Build daily breakdown string
    const dailyBreakdown = dayCounts
      .reverse()
      .map(d => d.count === null ? `${esc(d.date)}: no data` : `${esc(d.date)}: *${d.count}* txs \\(${esc(d.btc.toFixed(2))} BTC\\)`)
      .join('\n');

    // Build top 5 string
    const top5Str = top5
      .map((w, i) => `${i + 1}\\. *${esc(w.btc.toFixed(2))}* BTC${Number.isFinite(w.usd) ? ` \\($${esc(w.usd.toLocaleString('en-US', { maximumFractionDigits: 0 }))}\\)` : ''}`)
      .join('\n');

    // Build MarkdownV2 message
    const msg = `📊 *Weekly Whale Report*\n`
      + `${esc(weekStart)} — ${esc(weekEnd)}\n\n`
      + `🐋 *${totalCount}* large transactions seen in 7 days\n`
      + `💰 Together: *${esc(totalBtc.toFixed(2))}* BTC${totalUsd === null ? '' : ` \\($${esc(totalUsd.toLocaleString('en-US', { maximumFractionDigits: 0 }))}\\)`}\n\n`
      + shapes.map(s => `${s.label}: *${s.count}* \\(${esc(s.btc.toFixed(2))} BTC\\)\n`).join('')
      + (missing ? `\n_${missing} of 7 days have no data_\n` : '')
      + '\n'
      + `*📅 Daily Breakdown*\n${dailyBreakdown}\n\n`
      + `*🏆 Largest seen*\n${top5Str}\n\n`
      + `_${SAMPLE_NOTE}_\n\n`
      + `_btcfi\\.aiindigo\\.com \\| @BTC\\_Fi\\_Bot_`;

    const once = await onlyOnce(`week:${getWeekKey(new Date())}`);
    if (!once.first) return NextResponse.json({ success: true, weekKey: getWeekKey(new Date()), message: 'Already posted' });
    const sent = await sendMessage(msg);
    if (!sent) await once.giveBack();

    // Store weekly report in Redis (30-day TTL)
    const weekKey = `whale:week:${getWeekKey(new Date())}`;
    const weekReport = {
      weekStart,
      weekEnd,
      totalCount,
      totalBtc: parseFloat(totalBtc.toFixed(2)),
      totalUsd: totalUsd === null ? null : parseFloat(totalUsd.toFixed(2)),
      shapes: shapes.map(({ pattern, count, btc }) => ({ pattern, count, btc })),
      dailyBreakdown: dayCounts,
      top5: top5.map(w => ({ txid: w.txid, btc: w.btc, usd: w.usd })),
    };
    try {
      await redis.set(weekKey, JSON.stringify(weekReport), { ex: 2592000 }); // 30 days
    } catch (err) {
      console.error('[WeeklyWhale] Failed to store weekly report:', err);
    }

    return NextResponse.json({
      success: true,
      weekKey,
      totalCount,
      totalBtc: parseFloat(totalBtc.toFixed(2)),
      totalUsd: totalUsd === null ? null : parseFloat(totalUsd.toFixed(2)),
      shapes: shapes.map(({ pattern, count, btc }) => ({ pattern, count, btc })),
      telegramSent: sent,
    });
  } catch (err) {
    console.error('[WeeklyWhale] Error:', err);
    return NextResponse.json({ success: false, error: 'Weekly whale report failed' }, { status: 500 });
  }
}
