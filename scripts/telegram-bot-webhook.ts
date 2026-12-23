/**
 * BTCFi Telegram Bot — Local Webhook Server
 *
 * Runs on the Mac, receives Telegram updates through the Cloudflare tunnel.
 * API calls go to Vercel (btcfi.aiindigo.com) — no self-referencing.
 *
 * Port: 3400, on 127.0.0.1 only (2026-12-24: it listened on every network card of the Mac)
 * CF tunnel: btcfi-bot.aiindigo.com → localhost:3400
 * Start: cd ~/btcfi-api && npx tsx scripts/telegram-bot-webhook.ts
 *
 * Needs TELEGRAM_BOT_TOKEN and TELEGRAM_SECRET_TOKEN (the secret_token that was given to Telegram with setWebhook). Without the
 * secret it does not start: everybody who knew the address could send made-up messages in the name of any chat.
 */

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import { main } from './telegram-bot-server';

process.on('unhandledRejection', (reason) => {
  console.error('[BTCFi Bot] Unhandled rejection:', reason);
});

main().catch((err) => {
  console.error('[BTCFi Bot] Fatal:', err instanceof Error ? err.message : err);
  process.exit(1);
});
