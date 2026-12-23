/**
 * Watchlist Balance Check Cron — MP5 Phase 5
 * Runs every 10 min via Vercel Cron.
 * Checks balances for all watched addresses, DMs users on change.
 */

import { isCron } from '@/lib/require-key';
import { NextRequest, NextResponse } from 'next/server';
import { getAddressInfo } from '@/lib/bitcoin';
import {
  getAllWatchedAddresses,
  getWatchers,
  getStoredBalance,
  setStoredBalance,
  getAlerts,
} from '@/lib/watchlist';

const CRON_SECRET = process.env.CRON_SECRET || '';
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';

async function sendTelegramDM(chatId: string, text: string) {
  if (!TOKEN) return;
  await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'MarkdownV2',
      link_preview_options: { is_disabled: true },
    }),
  });
}

function esc(s: string): string {
  return String(s).replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, '\\$&');
}

export async function GET(request: NextRequest) {
  // Fail closed if CRON_SECRET not set
  if (!CRON_SECRET) {
    return NextResponse.json({ error: 'Service unavailable: CRON_SECRET not configured' }, { status: 503 });
  }
  const authHeader = request.headers.get('authorization');
  if (!isCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const addresses = await getAllWatchedAddresses();
    if (!addresses.length) {
      return NextResponse.json({ success: true, checked: 0, alerts: 0 });
    }

    let checked = 0;
    let alerts = 0;

    for (const addr of addresses.slice(0, 50)) { // Cap at 50 per run
      try {
        const info = await getAddressInfo(addr);
        const sats = info?.chain_stats?.funded_txo_sum - info?.chain_stats?.spent_txo_sum;
        if (!Number.isFinite(sats)) continue; // no answer is not a balance of 0
        const currentSats = String(sats);
        // Redis gives a number back, so "5" was never the same as 5: every run saw a change of 0 (2026-12-24)
        const stored = await getStoredBalance(addr), previousSats = stored === null ? null : String(stored);

        await setStoredBalance(addr, currentSats);
        checked++;

        // Skip if first check (no previous balance) or no change
        if (previousSats === null || currentSats === previousSats) continue;

        // Balance changed — notify watchers
        const diff = BigInt(currentSats) - BigInt(previousSats);
        const diffBtc = Number(diff) / 1e8;
        const sign = diffBtc >= 0 ? '+' : '';
        const emoji = diffBtc >= 0 ? '📈' : '📉';

        const watchers = await getWatchers(addr);
        for (const chatId of watchers) {
          const enabled = await getAlerts(chatId);
          if (!enabled) continue;

          const short = esc(addr.slice(0, 12));
          const msg = `${emoji} *Balance Changed*\n\n`
            + `\`${short}\\.\\.\\.\`\n`
            + `${esc(sign + diffBtc.toFixed(8))} BTC\n` // the plus must be escaped too, else Telegram refuses the message
            + `New: ${esc((Number(currentSats) / 1e8).toFixed(8))} BTC\n\n`
            + `_Use /watchlist to see all_`;

          try {
            await sendTelegramDM(chatId, msg);
            alerts++;
          } catch (e) { /* individual address error — skip */ }
        }

        // Small delay between addresses
        await new Promise(r => setTimeout(r, 200));
      } catch (e) {
        // individual address error — skip
      }
    }

    return NextResponse.json({ success: true, checked, alerts });
  } catch (err) {
    console.error('Watchlist cron error:', err);
    return NextResponse.json({ success: false, error: 'Watchlist cron failed' }, { status: 500 });
  }
}
