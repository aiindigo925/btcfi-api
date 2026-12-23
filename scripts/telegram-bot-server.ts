/** The server of telegram-bot-webhook.ts, apart so that it can be tested without a bot. */
import { createHash, timingSafeEqual } from 'crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http';

const HOST = '127.0.0.1';
const MAX_BODY = 1024 * 1024;
const TIMEOUT_MS = 15_000;

const digest = (s: string) => createHash('sha256').update(s).digest();
const send = (res: ServerResponse, status: number, body: object) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > MAX_BODY) return null; chunks.push(c as Buffer); }
  return Buffer.concat(chunks).toString('utf8');
}

/** What Telegram allows. A short one is accepted, so that a bot that runs today goes on running, but it is reported. */
export const goodSecret = (s: string | undefined): s is string => !!s && /^[A-Za-z0-9_-]{1,256}$/.test(s);

export function botServer(secret: string, handleUpdate: (update: { update_id: number }) => Promise<unknown>): Server {
  if (!goodSecret(secret)) throw new Error('TELEGRAM_SECRET_TOKEN is missing or not usable (letters, digits, _ or -). The bot does not start without it.');
  const want = digest(secret);
  const server = createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/health') return send(res, 200, { status: 'ok', bot: 'BTCFi Telegram Bot', mode: 'webhook-local' });
    if (req.method !== 'POST' || req.url !== '/webhook') return send(res, 404, { error: 'Not found' });

    // The secret first, before a byte of the message is read
    const got = req.headers['x-telegram-bot-api-secret-token'];
    if (typeof got !== 'string' || !timingSafeEqual(digest(got), want)) { res.setHeader('Connection', 'close'); return send(res, 403, { error: 'Forbidden' }); }
    try {
      const raw = await readBody(req);
      if (raw === null) { res.setHeader('Connection', 'close'); return send(res, 413, { error: 'Too large' }); }
      let update: { update_id?: unknown } | null = null;
      try { update = JSON.parse(raw); } catch { /* below */ }
      if (!update || typeof update.update_id !== 'number') return send(res, 400, { error: 'Invalid update' });
      await handleUpdate(update as { update_id: number });
    } catch (err) {
      console.error('[BTCFi Bot] Webhook error:', err); // still 200: Telegram would send the same message again and again
    }
    if (!res.headersSent) send(res, 200, { ok: true });
  });
  server.requestTimeout = TIMEOUT_MS;
  server.headersTimeout = TIMEOUT_MS;
  return server;
}

export async function main() {
  const secret = process.env.TELEGRAM_SECRET_TOKEN;
  if (!process.env.TELEGRAM_BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN is missing.');
  if (!goodSecret(secret)) throw new Error('TELEGRAM_SECRET_TOKEN is missing or not usable (letters, digits, _ or -). The bot does not start without it.');
  if (secret.length < 16) console.warn('[BTCFi Bot] TELEGRAM_SECRET_TOKEN is short. Make a new one of 32 letters or more and give it to Telegram with setWebhook.');
  const port = Number(process.env.PORT) || 3400;
  // Imported only now, so that the settings are already loaded
  const { bot } = await import('../src/lib/telegram-bot');
  const server = botServer(secret, (u) => bot.handleUpdate(u));
  server.on('error', (err) => { console.error('[BTCFi Bot] Cannot listen:', err.message); process.exit(1); });
  server.listen(port, HOST, () => console.log(`[BTCFi Bot] Webhook server on ${HOST}:${port}, secret checked`));
}
