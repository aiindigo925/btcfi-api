/**
 * BTCFi Telegram Bot — Local Webhook Server
 *
 * A self-hosted bot process. It receives Telegram updates and calls the public API (btcfi.aiindigo.com).
 *
 * It listens on 127.0.0.1 only; PORT sets the port. Put your own HTTPS proxy in front of it for Telegram.
 * Start, in the folder of this repository: npx tsx scripts/telegram-bot-webhook.ts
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
