/**
 * BTCFi Telegram Bot — grammY
 *
 * Commands: /price, /fees, /mempool, /address, /tx, /whale, /risk, /network,
 *           /mining, /lightning, /l2, /block, /entity, /portfolio, /staking, /threat, /eth_addr, /sol_addr,
 *           /watch, /unwatch, /watchlist, /alerts, /help
 * Inline mode: @BTC_Fi_Bot <address>
 * Channel posting: @BTCFi_Whales large transactions, only what is seen in them
 *
 * Security: Redis-backed per-user rate limiting on all commands.
 * Lazy-initialized: grammY throws on empty token, so Bot is only
 * created when TELEGRAM_BOT_TOKEN is set and first update arrives.
 */

import { OFFERED } from '@/lib/offer';
import { Bot, InlineKeyboard } from 'grammy';
import { addWatch, removeWatch, getWatchlist, setAlerts, getAlerts } from './watchlist';
import { getRedis } from './redis';
import {
  portfolioAdd,
  portfolioRemove,
  portfolioList,
  portfolioCount,
  setDigestEnabled,
  getAlertList,
  removeAlert,
  MAX_PORTFOLIO,
} from './telegram-premium';

const API = process.env.BTCFI_API_URL || 'https://btcfi.aiindigo.com';
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const INTERNAL_KEY = process.env.INTERNAL_API_KEY || '';
const WHALE_CHANNEL_ID = process.env.WHALE_CHANNEL_ID || '';

// Footer for DM bot responses
const FOOTER =
  '\n\n\u2014\n'
  + '_\ud83d\udca1 Full API:_ [btcfi\\.aiindigo\\.com](https://btcfi.aiindigo.com)\n'
  + '[AI Indigo](https://aiindigo.com) _\\|_ [FutureTools AI](https://futuretoolsai.com) _\\|_ [OpenClaw Terrace](https://openclawterrace.com)';

// Plain footer for non-markdown responses
const PLAIN_FOOTER =
  '\n\n\u2014\n\ud83d\udca1 btcfi.aiindigo.com | @BTC_Fi_Bot | @BTCFi_Whales\nAI Indigo | FutureTools AI | OpenClaw Terrace';

// HTML footer for price responses (avoids MarkdownV2 escaping issues with URLs)
const HTML_PRICE_FOOTER =
  '\n\n\u2014\n'
  + '\ud83d\udca1 <i>Full API:</i> <a href="https://btcfi.aiindigo.com">btcfi.aiindigo.com</a>\n'
  + '<a href="https://aiindigo.com">AI Indigo</a> | <a href="https://futuretoolsai.com">FutureTools AI</a> | <a href="https://openclawterrace.com">OpenClaw Terrace</a>';

// Footer for channel posts
const CH_FOOTER =
  '\n\n\u2014\n'
  + '\ud83d\udd17 <a href="https://btcfi.aiindigo.com">btcfi.aiindigo.com</a> | <a href="https://t.me/BTC_Fi_Bot">@BTC_Fi_Bot</a>\n'
  + '<a href="https://aiindigo.com">AI Indigo</a> | <a href="https://futuretoolsai.com">FutureTools AI</a> | <a href="https://openclawterrace.com">OpenClaw Terrace</a>\n'
  + '<i>Free for humans</i>';

// Lazy singleton
let _bot: Bot | null = null;
let _initialized = false;

async function getBot(): Promise<Bot> {
  if (!_bot) {
    if (!TOKEN) throw new Error('TELEGRAM_BOT_TOKEN not set');
    _bot = new Bot(TOKEN);
    registerCommands(_bot);
  }
  if (!_initialized) {
    await _bot.init();
    // Register commands with Telegram so they appear in the native / menu
    await _bot.api.setMyCommands([
      { command: 'price', description: 'Live BTC price' },
      { command: 'fees', description: 'Fee recommendations' },
      { command: 'mempool', description: 'Mempool summary' },
      { command: 'address', description: 'Balance & stats' },
      { command: 'tx', description: 'TX details' },
      { command: 'whale', description: 'Large transactions seen now' },
      { command: 'risk', description: 'Counts of an address' },
      { command: 'network', description: 'Network health' },
      { command: 'mining', description: 'Mining analytics' },
      { command: 'lightning', description: 'Lightning Network stats' },
      { command: 'l2', description: 'Bitcoin L2 ecosystem' },
      { command: 'block', description: 'Latest blocks' },
      { command: 'portfolio', description: 'Portfolio management' },
      { command: 'threat', description: 'What 8 plain rules see in an address' },
      { command: 'eth_addr', description: 'ETH address lookup' },
      { command: 'sol_addr', description: 'SOL address lookup' },
      { command: 'watch', description: 'Watch address' },
      { command: 'unwatch', description: 'Stop watching' },
      { command: 'watchlist', description: 'Your watched addresses' },
      { command: 'alerts', description: 'Balance alerts on or off' },
      { command: 'help', description: 'Show commands' },
      { command: 'digest', description: 'Price, fees, large transactions now' },
      { command: 'eth_gas', description: 'ETH gas prices' },
      { command: 'sol_fees', description: 'SOL network fees' },
      { command: 'help', description: 'Show all commands' },
    ]).catch(() => { /* ignore if already set */ });
    _initialized = true;
  }
  return _bot;
}

/** Export for webhook route */
export const bot = {
  handleUpdate: async (update: any) => {
    const b = await getBot();
    return b.handleUpdate(update);
  },
};

// ============ RATE LIMITING (Redis, per-user, tier-aware) ============

/**
 * Telegram bot is always free — no per-user rate limit.
 * Returns true (allowed) for all users.
 */
async function checkCommandRateLimit(_userId: number): Promise<boolean> {
  return true;
}

// ============ WHALE CHANNEL POSTING (MP5 Phase 1) =

export async function postWhaleToChannel(whale: {
  txid: string;
  totalValueBtc: string;
  totalValueUsd: string;
  fee: number;
  feeRate: string;
  inputs: number | null;
  outputs: number | null;
  patternText?: string;
}): Promise<void> {
  if (!WHALE_CHANNEL_ID || !TOKEN) return;

  try {
    const b = await getBot();

    const usdFormatted = parseFloat(whale.totalValueUsd).toLocaleString('en-US');
    const txShort = whale.txid.slice(0, 16);

    // Scale emoji count by BTC value:
    // 10-50 BTC = 1, 50-100 = 2, 100-250 = 3, 250-500 = 4, 500-1000 = 5,
    // 1000-2500 = 6, 2500-5000 = 7, 5000-10000 = 8, 10000-25000 = 9, 25000+ = 10
    const btcVal = parseFloat(whale.totalValueBtc) || 0;
    const scale = btcVal >= 25000 ? 10 : btcVal >= 10000 ? 9 : btcVal >= 5000 ? 8
      : btcVal >= 2500 ? 7 : btcVal >= 1000 ? 6 : btcVal >= 500 ? 5
      : btcVal >= 250 ? 4 : btcVal >= 100 ? 3 : btcVal >= 50 ? 2 : 1;

    const fish = '\ud83d\udc0b'.repeat(scale);
    const header = fish + ' <b>LARGE TRANSACTION</b>';
    const patternLine = whale.patternText ? '\ud83d\udd0e <i>' + escHtml(whale.patternText) + '</i>\n' : '';

    // I/O line (only if we have data)
    let ioLine = '';
    if (whale.inputs !== null && whale.outputs !== null) {
      ioLine = '\ud83d\udce5 Inputs: ' + whale.inputs + ' \u00b7 \ud83d\udce4 Outputs: ' + whale.outputs + '\n';
    }

    const msg = header + '\n\n'
      + '\ud83d\udcb0 ' + escHtml(whale.totalValueBtc) + ' BTC (<code>$' + escHtml(usdFormatted) + '</code>)\n'
      + '\ud83d\udcc4 TX: <code>' + escHtml(txShort) + '...</code>\n'
      + '\u26fd Fee: ' + escHtml(whale.feeRate) + '\n'
      + ioLine
      + patternLine
      + CH_FOOTER;

    await b.api.sendMessage(WHALE_CHANNEL_ID, msg, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    });
  } catch (err) {
    console.error('[Telegram] postWhaleToChannel failed:', err);
  }
}

// ============ HELPERS ============

async function api(path: string): Promise<any> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (INTERNAL_KEY) headers['X-Internal-Key'] = INTERNAL_KEY;
  const res = await fetch(`${API}${path}`, {
    headers,
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

function esc(s: string): string {
  return String(s).replace(/[_*\[\]()~`>#+\-=|{}.!\\]/g, '\\$&');
}

/** A value for MarkdownV2, or a dash when the source did not give one. Never 0 for "not known". */
const show = (v: unknown): string => (v === null || v === undefined || v === '' || Number.isNaN(v) ? '\u2014' : esc(typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 8 }) : String(v)));

/** Escape text for HTML parse_mode. */
function escHtml(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Strip MarkdownV2 escapes and markup for plain-text fallback. */
function stripMdV2(s: string): string {
  return s
    .replace(/(?<!\\)[*_~]/g, '')
    .replace(/\\([_*\[\]()~\`>#+\-=|{}.!\\])/g, '$1')
    .replace(/`/g, '');
}

/** Reply with MarkdownV2; on parse failure, strip markup and retry as plain text. */
async function replySafe(ctx: any, text: string, opts: Record<string, any> = {}, cmdName = '') {
  try {
    return await ctx.reply(text, opts);
  } catch (err: any) {
    if (err?.description?.includes("can't parse entities") && opts.parse_mode === 'MarkdownV2') {
      const plain = stripMdV2(text);
      console.error(`[Telegram] ${cmdName || 'unknown'} MarkdownV2 parse failed, retrying plain: ${err.description}`);
      return await ctx.reply(plain);
    }
    throw err;
  }
}

function looksLikeBtcAddress(s: string): boolean {
  return /^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62}$/.test(s);
}

function looksLikeTxid(s: string): boolean {
  return /^[a-fA-F0-9]{64}$/.test(s);
}

function maxLen(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) : s;
}

// ============ PRICE HELPERS ============

const SIMPLE_CURRENCIES = [
  { key: 'usd',  flag: '\ud83c\uddfa\ud83c\uddf8', symbol: '$',   prefix: '' },
  { key: 'eur',  flag: '\ud83c\uddea\ud83c\uddfa', symbol: '\u20ac', prefix: '' },
  { key: 'gbp',  flag: '\ud83c\uddec\ud83c\udde7', symbol: '\u00a3', prefix: '' },
  { key: 'jpy',  flag: '\ud83c\uddef\ud83c\uddf5', symbol: '\u00a5', prefix: '' },
  { key: 'aud',  flag: '\ud83c\udde6\ud83c\uddfa', symbol: 'A$',  prefix: 'A$' },
  { key: 'cad',  flag: '\ud83c\udde8\ud83c\udde6', symbol: 'C$',  prefix: 'C$' },
  { key: 'chf',  flag: '\ud83c\udde8\ud83c\udded', symbol: 'CHF', prefix: 'CHF ' },
] as const;

const REGION_CURRENCIES = {
  'Americas': ['usd', 'cad', 'brl', 'mxn', 'ars', 'clp', 'cop'],
  'Europe': ['eur', 'gbp', 'sek', 'nok', 'dkk', 'pln', 'czk', 'uah', 'ils', 'chf'],
  'Asia-Pacific': ['jpy', 'cny', 'inr', 'kwd', 'hkd', 'sgd', 'twd', 'thb', 'myr', 'idr', 'php', 'vnd', 'pkr', 'bdt'],
  'Middle East & Africa': ['sar', 'aed', 'egp', 'zar', 'ngn', 'gel'],
};

const REGION_FLAGS: Record<string, string> = {
  usd: '\ud83c\uddfa\ud83c\uddf8', cad: '\ud83c\udde8\ud83c\udde6', brl: '\ud83c\udde7\ud83c\uddf7', mxn: '\ud83c\uddf2\ud83c\uddfd', ars: '\ud83c\udde6\ud83c\uddf7', clp: '\ud83c\udde8\ud83c\uddf1', cop: '\ud83c\udde8\ud83c\uddf4',
  eur: '\ud83c\uddea\ud83c\uddfa', gbp: '\ud83c\uddec\ud83c\udde7', sek: '\ud83c\uddf8\ud83c\uddea', nok: '\ud83c\uddf3\ud83c\uddf4', dkk: '\ud83c\udde9\ud83c\uddf0', pln: '\ud83c\uddf5\ud83c\uddf1', czk: '\ud83c\udde8\ud83c\uddff', uah: '\ud83c\uddfa\ud83c\udde6', ils: '\ud83c\uddee\ud83c\uddf1', chf: '\ud83c\udde8\ud83c\udded',
  jpy: '\ud83c\uddef\ud83c\uddf5', cny: '\ud83c\udde8\ud83c\uddf3', inr: '\ud83c\uddee\ud83c\uddf3', kwd: '\ud83c\uddf0\ud83c\uddfc', hkd: '\ud83c\udded\ud83c\uddf0', sgd: '\ud83c\uddf8\ud83c\uddec', twd: '\ud83c\uddf9\ud83c\uddfc', thb: '\ud83c\uddf9\ud83c\udded', myr: '\ud83c\uddf2\ud83c\uddfe', idr: '\ud83c\uddee\ud83c\udde9', php: '\ud83c\uddf5\ud83c\udded', vnd: '\ud83c\uddfb\ud83c\uddf3', pkr: '\ud83c\uddf5\ud83c\uddf0', bdt: '\ud83c\udde7\ud83c\udde9',
  sar: '\ud83c\uddf8\ud83c\udde6', aed: '\ud83c\udde6\ud83c\uddea', egp: '\ud83c\uddea\ud83c\uddec', zar: '\ud83c\uddff\ud83c\udde6', ngn: '\ud83c\uddf3\ud83c\uddec', gel: '\ud83c\uddec\ud83c\uddea',
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  usd: '$', eur: '\u20ac', gbp: '\u00a3', jpy: '\u00a5', aud: 'A$', cad: 'C$', chf: 'CHF ',
  brl: 'R$', mxn: 'MX$', ars: 'AR$', clp: 'CL$', cop: 'COP',
  sek: 'SEK', nok: 'NOK', dkk: 'DKK', pln: 'PLN', czk: 'CZK', uah: 'UAH', ils: 'ILS',
  cny: '\u00a5', inr: '\u20b9', kwd: 'KWD', hkd: 'HK$', sgd: 'S$', twd: 'NT$', thb: '\u0e3f', myr: 'RM', idr: 'Rp', php: '\u20b1', vnd: '\u20ab', pkr: 'PKR', bdt: '\u09f3',
  sar: 'SAR', aed: 'AED', egp: 'EGP', zar: 'ZAR', ngn: 'NGN', gel: 'GEL',
};

const CURRENCY_NAMES: Record<string, string> = {
  usd: 'US Dollar', eur: 'Euro', gbp: 'British Pound', jpy: 'Japanese Yen',
  aud: 'Australian Dollar', cad: 'Canadian Dollar', chf: 'Swiss Franc',
  brl: 'Brazilian Real', mxn: 'Mexican Peso', ars: 'Argentine Peso',
  clp: 'Chilean Peso', cop: 'Colombian Peso', sek: 'Swedish Krona',
  nok: 'Norwegian Krone', dkk: 'Danish Krone', pln: 'Polish Zloty',
  czk: 'Czech Koruna', uah: 'Ukrainian Hryvnia', ils: 'Israeli Shekel',
  cny: 'Chinese Yuan', inr: 'Indian Rupee', kwd: 'Kuwaiti Dinar',
  hkd: 'Hong Kong Dollar', sgd: 'Singapore Dollar', twd: 'Taiwan Dollar',
  thb: 'Thai Baht', myr: 'Malaysian Ringgit', idr: 'Indonesian Rupiah',
  php: 'Philippine Peso', vnd: 'Vietnamese Dong', pkr: 'Pakistani Rupee',
  bdt: 'Bangladeshi Taka', sar: 'Saudi Riyal', aed: 'UAE Dirham',
  egyptian: 'Egyptian Pound', zar: 'South African Rand', ngn: 'Nigerian Naira',
  gel: 'Georgian Lari', egp: 'Egyptian Pound',
};

/**
 * Format a numeric price value for display. Returns HTML-safe text.
 * No MarkdownV2 escaping needed — dots/commas are safe in HTML mode.
 */
function formatPriceValue(val: number, currency: string): string {
  const symbol = CURRENCY_SYMBOLS[currency] || currency.toUpperCase();
  // For JPY and similar low-value currencies, use no decimals
  const decimals = ['jpy', 'clp', 'cop', 'ars', 'vnd', 'idr', 'pkr', 'bdt', 'sek', 'nok', 'dkk', 'pln', 'czk', 'uah', 'thb', 'myr', 'php'].includes(currency) ? 0 : 2;
  const formatted = val.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return escHtml(symbol + formatted);
}

/**
 * Build simple price view (7 currencies). Returns HTML text.
 */
function buildSimplePriceText(btcData: Record<string, number>): string {
  let text = '📈 <b>BTC Price</b>\n\n';
  for (const c of SIMPLE_CURRENCIES) {
    const val = btcData[c.key];
    if (val === undefined || val === null) continue;
    text += c.flag + ' <b>' + escHtml(c.key.toUpperCase()) + '</b> ' + formatPriceValue(val, c.key) + '\n';
  }
  return text + '💡 <i>Tap buttons below for more currencies</i>';
}

/**
 * Build expanded price view (all currencies by region). Returns HTML text.
 */
function buildExpandedPriceText(btcData: Record<string, number>): string {
  let text = '📈 <b>BTC Price — All Currencies</b>\n\n';
  for (const [region, currencies] of Object.entries(REGION_CURRENCIES)) {
    text += '<b>' + escHtml(region) + '</b>\n';
    for (const cur of currencies) {
      const val = btcData[cur];
      if (val === undefined || val === null) continue;
      const flag = REGION_FLAGS[cur] || '';
      text += flag + ' <b>' + escHtml(cur.toUpperCase()) + '</b> ' + formatPriceValue(val, cur) + '\n';
    }
    text += '\n';
  }
  return text.trimEnd();
}

/**
 * Fetch BTC prices from CoinGecko. Returns { btc: Record<string, number> }.
 */
async function fetchCoinGeckoPrices(): Promise<Record<string, number>> {
  const data = await api('/api/v1/price?source=coingecko');
  // Handle different response shapes
  if (data.data?.btc) return data.data.btc;
  if (data.price) return data.price;
  if (data.btc) return data.btc;
  return data as Record<string, number>;
}

const PRICE_SIMPLE_KB = new InlineKeyboard()
  .text('\ud83c\udf0d More currencies', 'price_expand')
  .text('\ud83d\udd04 Refresh', 'price_refresh');

const PRICE_EXPANDED_KB = new InlineKeyboard()
  .text('\ud83d\udd19 Simple View', 'price_simple')
  .text('\ud83d\udd04 Refresh', 'price_refresh');

// ============ COMMAND REGISTRATION ============

function registerCommands(b: Bot): void {
  b.command('start', (ctx) => replySafe(ctx, 
    '\u20bf *BTCFi Bot* \u2014 Bitcoin Intelligence\n\n'
    + '/price \u2014 BTC price\n'
    + '/fees \u2014 Fee estimates\n'
    + '/mempool \u2014 Mempool status\n'
    + '/address \u2014 Address info\n'
    + '/tx \u2014 Transaction details\n'
    + '/whale \u2014 Recent whale movements\n'
    + '/risk \u2014 Counts of an address\n'
    + '/network \u2014 Network health\n'
    + '/mining \u2014 Mining analytics\n'
    + '/lightning \u2014 Lightning Network\n'
    + '/l2 \u2014 Bitcoin L2 ecosystem\n'
    + '/block \u2014 Latest blocks\n'
    + '/portfolio \u2014 Portfolio management\n'
    + '/watch \u2014 Watch an address\n'
    + '/unwatch \u2014 Stop watching\n'
    + '/watchlist \u2014 Your watched addresses\n'
    + '/alerts \u2014 Balance alerts on or off\n'
    + '/digest \u2014 Price, fees, large transactions now\n'
    + '/help \u2014 This message\n'
    + FOOTER,
    { parse_mode: 'MarkdownV2' }, 'start'
  ));

  b.command('help', (ctx) => replySafe(ctx, 
    '\u20bf *BTCFi Commands*\n\n'
    + '*Price & Fees*\n'
    + '/price \u2014 Live BTC price\n'
    + '/fees \u2014 Fee recommendations\n\n'
    + '*Blockchain*\n'
    + '/mempool \u2014 Mempool summary\n'
    + '/address \u2014 Balance & stats\n'
    + '/tx \u2014 TX details\n'
    + '/block \u2014 Latest blocks\n\n'
    + '*Intelligence*\n'
    + '/whale \u2014 Whale alert feed\n'
    + '/risk \u2014 Counts of an address\n'
    + '/network \u2014 Network health\n'
    + '/mining \u2014 Mining analytics\n'
    + '/lightning \u2014 Lightning Network\n'
    + '/l2 \u2014 Bitcoin L2 ecosystem\n'
    + '*Multi\\-Chain*\n'
    + '/eth\\_addr \u2014 ETH address lookup\n'
    + '/sol\\_addr \u2014 SOL address lookup\n'
    + '\n'
    + '*Watchlist*\n'
    + '/watch \u2014 Watch address\n'
    + '/unwatch \u2014 Stop watching\n'
    + '/watchlist \u2014 Your watched addresses\n'
    + '/alerts \u2014 Balance alerts on or off\n\n'
    
    
    + '/portfolio \u2014 Multi\\-address portfolio\n'
    + '/digest \u2014 Price, fees, large transactions now'
    + FOOTER,
    { parse_mode: 'MarkdownV2' }, 'help'
  ));

  // ---- PRICE & FEES ----

  b.command('price', async (ctx) => {
    // Rate limit check
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    const arg = (ctx.match || '').trim().toLowerCase();
    if (arg && /^[a-z]{3}$/.test(arg)) {
      // Single-currency shortcut: /price eur
      try {
        const data = await api('/api/v1/price?source=coingecko&currency=' + arg);
        const btc = data.data?.btc || data.price || data.btc || {};
        const val = btc[arg];
        if (val === undefined || val === null) {
          return replySafe(ctx, '\u274c Currency <b>' + escHtml(arg.toUpperCase()) + '</b> not supported. Try: usd, eur, gbp, jpy, aud, cad, chf...', { parse_mode: 'HTML' });
        }
        const symbol = CURRENCY_SYMBOLS[arg] || arg.toUpperCase() + ' ';
        return replySafe(ctx, 
          '📈 <b>BTC Price</b>\n\n'
          + '\ud83d\udcb0 BTC = <b>' + escHtml(symbol + Number(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
          + '</b> (' + escHtml(arg.toUpperCase()) + ')',
          { parse_mode: 'HTML' }
        );
      } catch (err) {
        console.error('[Telegram] /price single-currency failed:', err);
        return replySafe(ctx, '\u274c Failed to fetch price for ' + escHtml(arg.toUpperCase()), { parse_mode: 'HTML' });
      }
    }
    try {
      const btcData = await fetchCoinGeckoPrices();
      await replySafe(ctx, 
        buildSimplePriceText(btcData) + HTML_PRICE_FOOTER,
        { parse_mode: 'HTML', reply_markup: PRICE_SIMPLE_KB }
      );
    } catch (err) {
      console.error('[Telegram] /price failed:', err);
      await replySafe(ctx, '\u274c Failed to fetch price');
    }
  });

  b.command('fees', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const data = await api('/api/v1/fees');
      const r = data.fees?.recommended || {};
      const e = data.estimate || {};
      const fast = e.fastest?.usd ? ' \\($' + esc(e.fastest.usd) + '\\)' : '';
      const med = e.medium?.usd ? ' \\($' + esc(e.medium.usd) + '\\)' : '';
      const slow = e.slow?.usd ? ' \\($' + esc(e.slow.usd) + '\\)' : '';
      await replySafe(ctx, 
        '\u26fd *Fees now* \\(in dollars for a payment of 250 vB\\)\n\n'
        + '\ud83d\ude80 Fast: ' + esc(r.fastestFee || '\u2014') + ' sat/vB' + fast + '\n'
        + '\u23f1 Medium: ' + esc(r.halfHourFee || '\u2014') + ' sat/vB' + med + '\n'
        + '\ud83d\udc0c Slow: ' + esc(r.hourFee || '\u2014') + ' sat/vB' + slow + '\n'
        + '\ud83d\udccf Economy: ' + esc(r.economyFee || '\u2014') + ' sat/vB' + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'fees'
      );
    } catch (err) {
      console.error('[Telegram] /fees failed:', err);
      await replySafe(ctx, '\u274c Failed to fetch fees');
    }
  });

  // ---- BLOCKCHAIN ----

  b.command('mempool', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const data = await api('/api/v1/mempool');
      const m = data.mempool || {};
      await replySafe(ctx, 
        '\ud83c\udfca *Mempool*\n\n'
        + '\ud83d\udcca Transactions: ' + show(m.count) + '\n'
        + '\ud83d\udcbe Size: ' + esc(m.vsizeMB || '\u2014') + ' MB\n'
        + '\ud83d\udcb0 Total fees: ' + esc(m.totalFeeBTC || '\u2014') + ' BTC' + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'mempool'
      );
    } catch (err) {
      console.error('[Telegram] /mempool failed:', err);
      await replySafe(ctx, '\u274c Failed to fetch mempool');
    }
  });

  b.command('address', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    const addr = ctx.match?.trim();
    if (!addr || !looksLikeBtcAddress(addr)) {
      return replySafe(ctx, '\u274c Invalid Bitcoin address.\nExpected format:\n\u2022 bc1q... (Bech32)\n\u2022 1... (Legacy)\n\u2022 3... (P2SH)');
    }
    try {
      const data = await api('/api/v1/address/' + encodeURIComponent(addr));
      const bal = data.balance?.confirmed || {};
      const s = data.stats || {};
      await replySafe(ctx, 
        '\ud83d\udccd *Address*\n\n'
        + '`' + esc(addr.slice(0, 12)) + '\\.\\.\\.' + esc(addr.slice(-6)) + '`\n\n'
        + '\ud83d\udcb0 Balance: ' + show(bal.btc) + ' BTC \\(\\$' + show(bal.usd) + '\\)\n'
        + '\ud83d\udcca Transactions: ' + show(s.txCount) + '\n'
        + '\ud83d\udce5 Funded: ' + show(s.fundedTxos) + ' \u00b7 \ud83d\udce4 Spent: ' + show(s.spentTxos) + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'address'
      );
    } catch (err) {
      console.error('[Telegram] /address failed:', err);
      if (err instanceof TypeError || (err as any)?.code === 'ECONNREFUSED' || (err as any)?.name === 'AbortError') {
        await replySafe(ctx, '\u26a0\ufe0f Network error \u2014 try again in a moment.');
      } else {
        await replySafe(ctx, '\u274c The source did not answer. This says nothing about the address.');
      }
    }
  });

  b.command('tx', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    const txid = ctx.match?.trim();
    if (!txid || !looksLikeTxid(txid)) {
      return replySafe(ctx, 'Usage: /tx <transaction_id>\n(64 hex characters)');
    }
    try {
      const data = await api('/api/v1/tx/' + encodeURIComponent(txid));
      const tx = data.transaction || {};
      const st = tx.status || {};
      const confirmed = st.confirmed ? '\u2705 Confirmed' : '\u23f3 Pending';
      let msg = '\ud83d\udcc4 *Transaction*\n\n'
        + '`' + esc(txid.slice(0, 16)) + '\\.\\.\\.' + '`\n\n'
        + esc(confirmed) + '\n';
      if (st.blockHeight) msg += '\ud83d\udce6 Block: ' + st.blockHeight + '\n';
      if (st.confirmations) msg += '\ud83d\udd22 Confirmations: ' + st.confirmations + '\n';
      msg += '\ud83d\udccf Size: ' + (tx.size || '\u2014') + ' bytes\n'
        + '\u2696\ufe0f Weight: ' + (tx.weight || '\u2014') + '\n'
        + '\ud83d\udcb0 Fee: ' + esc(tx.fee?.sats ? tx.fee.sats + ' sats (' + (tx.fee.rate || '\u2014') + ')' : '\u2014') + FOOTER;
      await replySafe(ctx, msg, { parse_mode: 'MarkdownV2' }, 'tx');
    } catch (err) {
      console.error('[Telegram] /tx failed:', err);
      await replySafe(ctx, '\u274c The source does not know this transaction, or it did not answer.');
    }
  });

  b.command('block', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const data = await api('/api/v1/block/latest');
      const blocks = (data.blocks || []).slice(0, 5);
      if (!blocks.length) return replySafe(ctx, '\u274c No blocks available');
      const lines = blocks.map((bl: any) => {
        const time = new Date(bl.time || bl.timestamp * 1000);
        const ago = Math.max(0, Math.round((Date.now() - time.getTime()) / 60000)); // a block may carry a time a little ahead
        return '\ud83d\udce6 \\#' + bl.height + ' \u2014 ' + show(bl.txCount) + ' txs \u2014 ' + ago + 'm ago';
      });
      await replySafe(ctx, 
        '\ud83d\udce6 *Latest Blocks*\n\n'
        + lines.join('\n') + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'block'
      );
    } catch (err) {
      console.error('[Telegram] /block failed:', err);
      await replySafe(ctx, '\u274c Failed to fetch blocks');
    }
  });

  // ---- INTELLIGENCE ----

  b.command('whale', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const data = await api('/api/v1/intelligence/whales');
      const whales = data.data?.transactions || [];
      if (!whales.length) return replySafe(ctx, '\ud83d\udc0b No large transactions in our sample right now');
      const lines = whales.slice(0, 5).map((w: any) => {
        const btcVal = w.totalValueBtc || '?';
        const usdVal = w.totalValueUsd ? '$' + parseFloat(w.totalValueUsd).toLocaleString('en-US', { maximumFractionDigits: 0 }) : '';
        let timeAgo = '';
        if (w.timestamp) {
          const diff = Date.now() - new Date(w.timestamp).getTime();
          const mins = Math.floor(diff / 60000);
          if (mins < 1) timeAgo = 'just now';
          else if (mins < 60) timeAgo = mins + 'm ago';
          else if (mins < 1440) timeAgo = Math.floor(mins / 60) + 'h ago';
          else timeAgo = Math.floor(mins / 1440) + 'd ago';
        }
        return '\ud83d\udc0b ' + esc(btcVal) + ' BTC'
          + (usdVal ? ' \\(' + esc(usdVal) + '\\)' : '')
          + (timeAgo ? ' \u2014 ' + esc(timeAgo) : '')
          + (w.patternText ? '\n   ' + esc(w.patternText) : '');
      });
      await replySafe(ctx, '\ud83d\udc0b *Recent Whales*\n\n' + lines.join('\n') + FOOTER, { parse_mode: 'MarkdownV2' }, 'whale');
    } catch (err) {
      console.error('[Telegram] /whale failed:', err);
      await replySafe(ctx, '\u274c Failed to fetch whale data');
    }
  });

  b.command('risk', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    const addr = ctx.match?.trim();
    if (!addr || !looksLikeBtcAddress(addr)) return replySafe(ctx, 'Usage: /risk <bitcoin_address>');
    try {
      const d = (await api('/api/v1/intelligence/activity/' + encodeURIComponent(addr))).data;
      await replySafe(ctx, '*Counts of an address*\n\n`' + esc(addr.slice(0, 12)) + '\\.\\.\\.' + esc(addr.slice(-6)) + '`\n\n' + [
        'Balance: ' + show(d.balanceBtc) + ' BTC', 'Transactions: ' + show(d.txCount), 'Waiting for a block: ' + show(d.waitingTxCount), 'Unspent outputs: ' + show(d.utxoCount) + ' \\(' + show(d.dustUtxoCount) + ' of 546 sats or less\\)', '', '_Counts, no verdict\\. We do not give risk scores\\._',
      ].join('\n') + FOOTER, { parse_mode: 'MarkdownV2' }, 'risk');
    } catch (err) {
      console.error('[Telegram] /risk failed:', err);
      await replySafe(ctx, '\u274c The source did not answer');
    }
  });

  b.command('network', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const d = (await api('/api/v1/intelligence/network')).data;
      await replySafe(ctx, '*Network now*\n\n' + [
        'Waiting: ' + show(d.mempool.count) + ' transactions, about ' + show(d.mempool.blocksWaiting) + ' blocks',
        'Block: ' + show(d.blockProduction.height),
        'Time between the last ' + show(d.blockProduction.blocksLookedAt) + ' blocks: ' + show(d.blockProduction.avgIntervalSec) + ' s',
        'Fast fee: ' + show(d.feeMarket.fastestFee) + ' sat/vB',
        'Difficulty change in ' + show(d.difficultyAdjustment.blocksUntil) + ' blocks, expected: ' + show(d.difficultyAdjustment.expectedChangePercent) + ' %',
        'BTC: $' + show(d.price.usd),
      ].join('\n') + FOOTER, { parse_mode: 'MarkdownV2' }, 'network');
    } catch (err) {
      console.error('[Telegram] /network failed:', err);
      await replySafe(ctx, '\u274c The source did not answer');
    }
  });

  b.command('mining', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const d = (await api('/api/v1/intelligence/mining')).data;
      await replySafe(ctx, '*Mining*\n\n' + [
        'Hashrate: ' + show(d.hashrate.hashrate),
        'Difficulty change expected: ' + show(d.difficulty.expectedChangePercent) + ' %',
        'Blocks in 24 hours: ' + show(d.blockStats.blocksLast24h),
        'Time between the last ' + show(d.blockStats.avgBlockTimeOverBlocks) + ' blocks: ' + show(d.blockStats.avgBlockTime),
        '', '*Pools, 24 hours:*',
        ...(d.poolDistribution.length ? d.poolDistribution.slice(0, 5).map((p: { name: string; sharePercent: number }) => show(p.name) + ': ' + show(p.sharePercent) + ' %') : ['no answer']),
      ].join('\n') + FOOTER, { parse_mode: 'MarkdownV2' }, 'mining');
    } catch (err) {
      console.error('[Telegram] /mining failed:', err);
      await replySafe(ctx, '\u274c The source did not answer');
    }
  });

  b.command('lightning', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const d = (await api('/api/v1/intelligence/lightning')).data;
      await replySafe(ctx, '*Lightning*\n\n' + [
        'Capacity: ' + show(d.totalCapacity / 1e8) + ' BTC', 'Channels: ' + show(d.channelCount), 'Nodes: ' + show(d.nodeCount), 'Average channel: ' + show(d.avgChannelSize) + ' sats',
        '', '*Largest nodes:*',
        ...(d.topNodes.length ? d.topNodes.slice(0, 5).map((n: { alias: string; capacity: number }) => show(n.alias) + ': ' + show(n.capacity / 1e8) + ' BTC') : ['no answer']),
      ].join('\n') + FOOTER, { parse_mode: 'MarkdownV2' }, 'lightning');
    } catch (err) {
      console.error('[Telegram] /lightning failed:', err);
      await replySafe(ctx, '\u274c The source did not answer');
    }
  });

  b.command('signal', async (ctx) => {
    if (!OFFERED.market) return replySafe(ctx, 'Market signals are not offered.');
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const data = await api('/api/v1/intelligence/signal');
      const d = data.data || {};
      const sig = d.signal || 'neutral';
      const confidence = d.confidence || 0;
      const score = d.score || 0;
      const sigEmoji = sig.includes('buy') ? '\ud83d\udfe2' : sig.includes('sell') ? '\ud83d\udd34' : '\ud83d\udfe0';
      const sigLabel = sig.replace(/_/g, ' ').toUpperCase();
      const bar = '\u2588'.repeat(Math.round(Math.abs(score) * 10)) + '\u2591'.repeat(10 - Math.round(Math.abs(score) * 10));
      const components = (d.components || []).map((c: any) =>
        '  ' + (c.score > 0.2 ? '\ud83d\udfe2' : c.score < -0.2 ? '\ud83d\udd34' : '\ud83d\udfe0') + ' ' + esc(c.name) + ': ' + esc(c.score.toFixed(2))
      );
      await replySafe(ctx, 
        sigEmoji + ' *Cycle Signal: ' + sigLabel + '*\n\n'
        + 'Confidence: ' + esc(confidence) + '%\n'
        + 'Score: ' + esc(score.toFixed(3)) + ' ' + bar + '\n\n'
        + '*Components:*\n'
        + (components.length ? components.join('\n') : '\u2014') + '\n\n'
        + '_' + esc(d.reasoning || '') + '_' + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'signal'
      );
    } catch (err) {
      console.error('[Telegram] /signal failed:', err);
      await replySafe(ctx, '\u274c Signal data unavailable');
    }
  });

  b.command('l2', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const d = (await api('/api/v1/intelligence/l2')).data;
      await replySafe(ctx, '*Value on Bitcoin and chains around it*\n\n' + [
        ...d.chains.map((c: { name: string; tvl: number }) => show(c.name) + ': $' + show(Math.round(c.tvl / 1e5) / 10) + 'M'),
        '', 'Together: $' + show(Math.round(d.totalTVL / 1e5) / 10) + 'M', '_Source: DefiLlama_',
      ].join('\n') + FOOTER, { parse_mode: 'MarkdownV2' }, 'l2');
    } catch (err) {
      console.error('[Telegram] /l2 failed:', err);
      await replySafe(ctx, '\u274c The source did not answer');
    }
  });

  b.command('entity', (ctx) => replySafe(ctx, 'Names of address owners are not offered.'));

  // ---- PORTFOLIO MANAGEMENT ----

  b.command('portfolio', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    const userId = ctx.from?.id || 0;
    const sub = (ctx.match?.trim() || '').toLowerCase();
    const parts = (ctx.match?.trim() || '').split(/\s+/);

    if (!sub || sub === 'help') {
      const max = MAX_PORTFOLIO;
      const count = await portfolioCount(userId);
      return replySafe(ctx, 
        '\ud83d\udcca *Portfolio Management*\n\n'
        + '\ud83d\udccc ' + count + '/' + max + ' addresses\n\n'
        + '*Commands:*\n'
        + '/portfolio add <address\\> <label\\> \u2014 Add address\n'
        + '/portfolio list \u2014 Show saved addresses\n'
        + '/portfolio remove <address\\> \u2014 Remove address\n'
        + '/portfolio summary \u2014 Aggregate stats\n\n'
        + '_Or pass a BTC address directly for single\\-address analysis_'
        + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'portfolio'
      );
    }

    // /portfolio add <address> <label>
    if (parts[0] === 'add') {
      const addr = parts[1];
      const label = parts.slice(2).join(' ') || '';
      if (!addr || !looksLikeBtcAddress(addr)) {
        return replySafe(ctx, 'Usage: /portfolio add <bitcoin_address> <label>');
      }
      const result = await portfolioAdd(userId, addr, label);
      return replySafe(ctx, (result.ok ? '\u2705 ' : '\u274c ') + result.message + PLAIN_FOOTER);
    }

    // /portfolio list
    if (parts[0] === 'list') {
      const items = await portfolioList(userId);
      if (!items.length) {
        return replySafe(ctx, '\ud83d\udccd No addresses in portfolio. Use /portfolio add <address> <label>' + PLAIN_FOOTER);
      }
      const lines = items.map((item, i) =>
        (i + 1) + '\\. `' + esc(item.address.slice(0, 12)) + '\\.\\.\\.` \u2014 ' + esc(item.label)
      );
      const max = MAX_PORTFOLIO;
      return replySafe(ctx, 
        '\ud83d\udcca *Your Portfolio* \\( ' + items.length + '/' + max + ' \\\)\n\n'
        + lines.join('\n') + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'portfolio'
      );
    }

    // /portfolio remove <address>
    if (parts[0] === 'remove') {
      const addr = parts[1];
      if (!addr) {
        return replySafe(ctx, 'Usage: /portfolio remove <address>');
      }
      const result = await portfolioRemove(userId, addr);
      return replySafe(ctx, (result.ok ? '\u2705 ' : '\u274c ') + result.message + PLAIN_FOOTER);
    }

    // /portfolio summary
    if (parts[0] === 'summary') {
      const items = await portfolioList(userId);
      if (!items.length) {
        return replySafe(ctx, '\ud83d\udccd No addresses in portfolio.' + PLAIN_FOOTER);
      }
      try {
        let totalBtc = 0;
        let totalUsd = 0;
        const addressData: { label: string; address: string; btc: number | null }[] = []; // null: no answer

        // Fetch balances for all addresses
        for (const item of items) {
          try {
            const data = await api('/api/v1/address/' + encodeURIComponent(item.address));
            const bal = data.balance?.confirmed || {};
            const btc = parseFloat(bal.btc);
            if (!Number.isFinite(btc)) throw new Error('no balance');
            const usd = parseFloat(bal.usd) || 0;
            totalBtc += btc;
            totalUsd += usd;
            addressData.push({ label: item.label, address: item.address, btc });
          } catch {
            addressData.push({ label: item.label, address: item.address, btc: null });
          }
        }

        const noAnswer = addressData.filter((a) => a.btc === null).length;
        const lines = addressData.map((a) => {
          if (a.btc === null) return esc(a.label) + ': no answer';
          const pct = totalBtc > 0 ? ((a.btc / totalBtc) * 100).toFixed(1) : '0.0';
          return esc(a.label) + ': ' + esc(a.btc.toFixed(8)) + ' BTC \\(' + esc(pct) + '%\\)';
        });

        return replySafe(ctx, 
          '\ud83d\udcca *Portfolio Summary*\n\n'
          + '\ud83d\udcb0 *Total:* ' + esc(totalBtc.toFixed(8)) + ' BTC\n'
          + '\ud83d\udcb5 *USD:* $' + esc(Math.round(totalUsd).toLocaleString()) + '\n'
          + '\ud83d\udcce *Addresses:* ' + items.length + (noAnswer ? ' \\(' + noAnswer + ' without an answer, not in the total\\)' : '') + '\n\n'
          + '*Allocation:*\n'
          + lines.join('\n') + FOOTER,
          { parse_mode: 'MarkdownV2' }, 'portfolio'
        );
      } catch (err) {
        console.error('[Telegram] /portfolio summary failed:', err);
        return replySafe(ctx, '\u274c Failed to compute summary');
      }
    }

    // Fallback: treat as single-address analysis (backward compat)
    const addr = parts[0]; // not `sub`: in small letters an old address (1..., 3...) is another one
    if (looksLikeBtcAddress(addr)) {
      try {
        const data = await api('/api/v1/intelligence/portfolio/' + encodeURIComponent(addr));
        const d = data.data || {};
        // The fields that the API has. It asked for others, so every address showed $0 and 0 BTC (2026-12-24)
        if (typeof d.totalBalance?.btc !== 'number') throw new Error('no balance');
        const ages = (d.ageDistribution || []).filter((a: any) => a.count > 0).map((a: any) => '  ' + esc(a.label) + ': ' + esc(String(a.percentOfValue)) + '% \\(' + a.count + '\\)');
        await replySafe(ctx, 
          '\ud83d\udcca *Portfolio*\n\n'
          + '`' + esc(addr.slice(0, 12)) + '\\.\\.\\.' + '`\n\n'
          + '\ud83d\udcb0 ' + esc(String(d.totalBalance.btc)) + ' BTC \\($' + esc(Math.round(d.totalBalance.usd).toLocaleString('en-US')) + '\\)\n'
          + '\ud83d\udcc4 Coins \\(unspent outputs\\): ' + (d.utxoCount ?? 0) + '\n\n'
          + '*Age of the coins:*\n'
          + (ages.length ? ages.join('\n') : '\u2014') + FOOTER,
          { parse_mode: 'MarkdownV2' }, 'portfolio'
        );
      } catch (err) {
        console.error('[Telegram] /portfolio failed:', err);
        await replySafe(ctx, '\u274c Portfolio lookup failed');
      }
    } else {
      await replySafe(ctx, 'Usage: /portfolio <address> or /portfolio add|list|remove|summary');
    }
  });

  // ---- ON-CHAIN METRICS ----

  b.command('mvrv', async (ctx) => {
    if (!OFFERED.market) return replySafe(ctx, 'Market signals are not offered.');
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const data = await api('/api/v1/intelligence/mvrv');
      const d = data.data || {};
      const zscore = d.zscore ?? '\u2014';
      const mvrv = d.mvrv ?? '\u2014';
      const zone = d.zone || '\u2014';
      await replySafe(ctx, 
        '\ud83d\udcc8 *MVRV Z\\-Score*\n\n'
        + 'Z\\-Score: ' + esc(String(zscore)) + '\n'
        + 'MVRV Ratio: ' + esc(String(mvrv)) + '\n'
        + 'Zone: ' + esc(zone) + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'mvrv'
      );
    } catch (err) {
      console.error('[Telegram] /mvrv failed:', err);
      await replySafe(ctx, '\u274c MVRV data unavailable');
    }
  });

  b.command('sopr', async (ctx) => {
    if (!OFFERED.market) return replySafe(ctx, 'Market signals are not offered.');
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const data = await api('/api/v1/intelligence/sopr');
      const d = data.data || {};
      const sopr = d.sopr ?? '\u2014';
      const window = d.window || '\u2014';
      const emoji = typeof sopr === 'number' ? (sopr < 1 ? '\ud83d\udfe2' : sopr > 1.15 ? '\ud83d\udd34' : '\ud83d\udfe0') : '';
      await replySafe(ctx, 
        emoji + ' *SOPR*\n\n'
        + 'Value: ' + esc(String(sopr)) + '\n'
        + 'Window: ' + esc(window) + '\n\n'
        + '< 1 \\= loss selling \\(buy signal\\)\n'
        + '\\> 1\\.15 \\= profit taking \\(sell signal\\)' + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'sopr'
      );
    } catch (err) {
      console.error('[Telegram] /sopr failed:', err);
      await replySafe(ctx, '\u274c SOPR data unavailable');
    }
  });

  b.command('nupl', async (ctx) => {
    if (!OFFERED.market) return replySafe(ctx, 'Market signals are not offered.');
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const data = await api('/api/v1/intelligence/nupl');
      const d = data.data || {};
      const nupl = d.nupl ?? '\u2014';
      const zone = d.zone || '\u2014';
      const emoji = typeof nupl === 'number' ? (nupl < 0.25 ? '\ud83d\udfe2' : nupl > 0.75 ? '\ud83d\udd34' : '\ud83d\udfe0') : '';
      await replySafe(ctx, 
        emoji + ' *Net Unrealized P/L*\n\n'
        + 'NUPL: ' + esc(String(nupl)) + '\n'
        + 'Zone: ' + esc(zone) + '\n\n'
        + '< 0\\.25 \\= capitulation \\(buy\\)\n'
        + '\\> 0\\.75 \\= euphoria \\(sell\\)' + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'nupl'
      );
    } catch (err) {
      console.error('[Telegram] /nupl failed:', err);
      await replySafe(ctx, '\u274c NUPL data unavailable');
    }
  });

  // ---- MULTI-CHAIN ----

  b.command('eth_addr', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    const addr = ctx.match?.trim();
    if (!addr || !/^0x[a-fA-F0-9]{40}$/.test(addr)) return replySafe(ctx, 'Usage: /eth_addr <0x... address>');
    try {
      const d = (await api('/api/v1/eth/address/' + encodeURIComponent(addr))).data;
      await replySafe(ctx, '*ETH address*\n\n`' + esc(addr.slice(0, 12)) + '\\.\\.\\.' + esc(addr.slice(-6)) + '`\n\n' + [
        'Balance: ' + show(d.balance?.eth) + ' ETH', 'Transactions sent: ' + show(d.transactionCount), d.isContract ? 'This is a contract\\.' : '',
      ].join('\n') + FOOTER, { parse_mode: 'MarkdownV2' }, 'eth_addr');
    } catch (err) {
      console.error('[Telegram] /eth_addr failed:', err);
      await replySafe(ctx, '\u274c ETH address lookup failed');
    }
  });

  b.command('sol_addr', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    const addr = ctx.match?.trim();
    if (!addr || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) return replySafe(ctx, 'Usage: /sol_addr <Solana address>');
    try {
      const d = (await api('/api/v1/sol/address/' + encodeURIComponent(addr))).data;
      await replySafe(ctx, '*SOL address*\n\n`' + esc(addr.slice(0, 12)) + '\\.\\.\\.' + esc(addr.slice(-6)) + '`\n\n' + [
        'Balance: ' + show(d.balance?.sol) + ' SOL', 'Token accounts: ' + (d.tokenAccounts ? show(d.tokenAccounts.length) + (d.tokenAccounts.length === 10 ? ' or more' : '') : 'no answer'),
      ].join('\n') + FOOTER, { parse_mode: 'MarkdownV2' }, 'sol_addr');
    } catch (err) {
      console.error('[Telegram] /sol_addr failed:', err);
      await replySafe(ctx, '\u274c SOL address lookup failed');
    }
  });

  b.command('staking', async (ctx) => {
    if (!OFFERED.staking) return replySafe(ctx, 'Staking is not offered.');
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const data = await api('/api/v1/staking/status');
      const d = data.data || data;
      await replySafe(ctx, 
        '\ud83d\udcb0 *Staking Status*\n\n'
        + esc(d.status || '\u2014') + '\n'
        + (d.apy ? 'APY: ' + esc(String(d.apy)) + '%\n' : '')
        + (d.tvl ? 'TVL: $' + esc(d.tvl) + '\n' : '')
        + (d.detail ? '\n' + esc(d.detail) : '') + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'staking'
      );
    } catch (err) {
      console.error('[Telegram] /staking failed:', err);
      await replySafe(ctx, '\u274c Staking data unavailable');
    }
  });

  b.command('threat', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    const addr = ctx.match?.trim();
    if (!addr || !looksLikeBtcAddress(addr)) return replySafe(ctx, 'Usage: /threat <bitcoin_address>');
    try {
      const d = (await api('/api/v1/intelligence/patterns/' + encodeURIComponent(addr))).data;
      await replySafe(ctx, '*What 8 plain rules see*\n\n`' + esc(addr.slice(0, 12)) + '\\.\\.\\.' + esc(addr.slice(-6)) + '`\n\n' + [...d.seen.map((s: { text: string; tip?: string }) => '\u2022 ' + esc(s.text) + (s.tip ? ' ' + esc(s.tip) : '')), '', '_' + esc(d.message) + '_'].join('\n') + FOOTER, { parse_mode: 'MarkdownV2' }, 'threat');
    } catch (err) {
      console.error('[Telegram] /threat failed:', err);
      await replySafe(ctx, '\u274c The source did not answer');
    }
  });

  // ---- LEGACY MULTI-CHAIN ----

  b.command('eth_gas', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const data = await api('/api/v1/eth/gas');
      const d = data.data || {};
      await replySafe(ctx, 
        '\u26fd *ETH Gas*\n\n'
        + '\ud83d\udcb0 Gas Price: ' + esc(d.gasPrice?.gwei || '\u2014') + ' gwei\n'
        + '\ud83c\udfe0 Base Fee: ' + esc(d.baseFee?.gwei || '\u2014') + ' gwei\n'
        + '\ud83d\ude80 Max Fee: ' + esc(d.maxFeePerGas?.gwei || '\u2014') + ' gwei\n'
        + '\u2699\ufe0f Priority: ' + esc(d.maxPriorityFeePerGas?.gwei || '\u2014') + ' gwei\n'
        + '\ud83d\udce6 Block: ' + (d.blockNumber || '\u2014') + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'eth_gas'
      );
    } catch (err) {
      console.error('[Telegram] /eth_gas failed:', err);
      await replySafe(ctx, '\u274c Failed to fetch ETH gas');
    }
  });

  b.command('sol_fees', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const data = await api('/api/v1/sol/fees');
      const d = data.data || {};
      const pf = d.priorityFees || {};
      await replySafe(ctx, 
        '\u26a1 *SOL Fees*\n\n'
        + '\ud83d\udcca Median Priority: ' + esc(pf.median || '\u2014') + '\n'
        + '\ud83d\udcc8 P75 Priority: ' + esc(pf.p75 || '\u2014') + '\n'
        + '\ud83c\udfaf Base Fee: ' + esc(d.baseFee || '\u2014') + '\n'
        + '\ud83d\ude80 TPS: ' + show(d.tps) + '\n'
        + '\ud83d\udce6 Slot: ' + (d.slot || '\u2014') + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'sol_fees'
      );
    } catch (err) {
      console.error('[Telegram] /sol_fees failed:', err);
      await replySafe(ctx, '\u274c Failed to fetch SOL fees');
    }
  });

  // ---- PREMIUM SUBSCRIPTION ----

  b.command('premium', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    const userId = ctx.from?.id || 0;

    await replySafe(ctx, 
      '\u2b50 *BTCFi \u2014 Everything is Free\\!*\n\n'
      + 'All features are available to everyone:\n\n'
      + '\u2022 All commands of the bot\n'
      + '\u2022 Portfolio tracking \\(50 addresses\\)\n'
      + '\u2022 Balance alerts for 5 addresses\n'
      + '\u2022 The channel with large transactions\n\n'
      + '_For the API you need a key: aiindigo\\.com/contact_'
      + FOOTER,
      { parse_mode: 'MarkdownV2' }, 'premium'
    );
  });

  // ---- DIGEST (Pro only) ----

  b.command('digest', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    if (/^(enable|on)$/i.test(ctx.match?.trim() || '')) return replySafe(ctx, 'A daily message is not running, nothing would be sent. /digest shows the numbers of this moment.');
    if (/^(disable|off)$/i.test(ctx.match?.trim() || '')) { await setDigestEnabled(ctx.from?.id || 0, false); return replySafe(ctx, 'Off. A daily message is not running anyway.'); }
    const [whales, price, fees] = await Promise.all(['/api/v1/intelligence/whales', '/api/v1/price', '/api/v1/fees'].map((p) => api(p).catch(() => null)));
    const list: { totalValueBtc: string; txid: string }[] | undefined = whales?.data?.transactions;
    await replySafe(ctx, '*Right now*\n\n' + [
      'BTC: $' + show(price?.data?.btc?.usd), 'Fast fee: ' + show(fees?.fees?.recommended?.fastestFee) + ' sat/vB', 'Medium fee: ' + show(fees?.fees?.recommended?.halfHourFee) + ' sat/vB',
      '', '*Large transactions seen now:* ' + show(list?.length), ...(list ?? []).slice(0, 3).map((w) => show(w.totalValueBtc) + ' BTC, ' + esc(w.txid.slice(0, 10)) + '\\.\\.\\.'),
    ].join('\n') + FOOTER, { parse_mode: 'MarkdownV2' }, 'digest');
  });

  // ---- WATCHLIST COMMANDS (MP5 Phase 5) ----

  b.command('watch', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    const addr = ctx.match?.trim();
    if (!addr || !looksLikeBtcAddress(addr)) {
      return replySafe(ctx, 'Usage: /watch <bitcoin_address>');
    }
    try {
      const chatId = String(ctx.chat.id);
      const result = await addWatch(chatId, addr);
      await replySafe(ctx, (result.ok ? '\u2705 ' + result.message : '\u274c ' + result.message) + PLAIN_FOOTER);
    } catch (err) {
      console.error('[Telegram] /watch failed:', err);
      await replySafe(ctx, '\u274c Failed to add watch');
    }
  });

  b.command('unwatch', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    const addr = ctx.match?.trim();
    if (!addr || !looksLikeBtcAddress(addr)) {
      return replySafe(ctx, 'Usage: /unwatch <bitcoin_address>');
    }
    try {
      const chatId = String(ctx.chat.id);
      const result = await removeWatch(chatId, addr);
      await replySafe(ctx, '\u2705 ' + result.message + PLAIN_FOOTER);
    } catch (err) {
      console.error('[Telegram] /unwatch failed:', err);
      await replySafe(ctx, '\u274c Failed to remove watch');
    }
  });

  b.command('watchlist', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    try {
      const chatId = String(ctx.chat.id);
      const addresses = await getWatchlist(chatId);
      if (!addresses.length) {
        return replySafe(ctx, '\ud83d\udccd No watched addresses\\. Use /watch to add one\\.', { parse_mode: 'MarkdownV2' }, 'watchlist');
      }
      const alertsOn = await getAlerts(chatId);
      const lines = addresses.map((a, i) => i + 1 + '\\. \\`' + esc(a.slice(0, 16)) + '\\.\\.\\.\\`');
      await replySafe(ctx, 
        '\ud83d\udccd *Your Watchlist* \\(' + addresses.length + '/5\\)\n\n'
        + lines.join('\n') + '\n\n'
        + 'Alerts: ' + (alertsOn ? '\u2705 ON' : '\u274c OFF')
        + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'watchlist'
      );
    } catch (err) {
      console.error('[Telegram] /watchlist failed:', err);
      await replySafe(ctx, '\u274c Failed to fetch watchlist');
    }
  });

  b.command('alerts', async (ctx) => {
    if (!await checkCommandRateLimit(ctx.from?.id || 0)) {
      return replySafe(ctx, '\u23f0 Rate limit exceeded. Try again in a minute.');
    }
    const userId = ctx.from?.id || 0;
    const raw = (ctx.match?.trim() || '').toLowerCase();
    const parts = (ctx.match?.trim() || '').split(/\s+/);

    // /alerts on or /alerts off — legacy toggle
    if (raw === 'on' || raw === 'off') {
      try {
        const chatId = String(ctx.chat.id);
        await setAlerts(chatId, raw === 'on');
        await replySafe(ctx, (raw === 'on'
          ? "\u2705 Alerts enabled \u2014 you'll get DMs when watched balances change"
          : "\u274c Alerts disabled") + PLAIN_FOOTER);
      } catch (err) {
        console.error('[Telegram] /alerts failed:', err);
        await replySafe(ctx, '\u274c Failed to update alerts');
      }
      return;
    }

    // /alerts list — show active alerts
    if (parts[0] === 'list') {
      const alerts = await getAlertList(userId);
      if (!alerts.length) {
        return replySafe(ctx, 'No saved rules. Alerts for price, fees and large transactions are not running.');
      }
      const lines = alerts.map((a) => {
        let desc = '';
        if (a.type === 'whale') desc = 'Whale tx >= ' + a.threshold + ' BTC';
        else if (a.type === 'price') desc = 'Price ' + a.threshold;
        else if (a.type === 'fee') desc = 'Fee ' + a.threshold + ' sat/vB';
        return '`' + esc(a.id) + '` \u2014 ' + esc(desc);
      });
      
      return replySafe(ctx, 
        '*Rules that you saved*\n\n' + lines.join('\n') + '\n\nThey are not running, nothing is sent\\.' + FOOTER,
        { parse_mode: 'MarkdownV2' }, 'alerts'
      );
    }

    // /alerts remove <id>
    if (parts[0] === 'remove') {
      const alertId = parts[1];
      if (!alertId) {
        return replySafe(ctx, 'Usage: /alerts remove <alert_id>');
      }
      const result = await removeAlert(userId, alertId);
      return replySafe(ctx, (result.ok ? '\u2705 ' : '\u274c ') + result.message + PLAIN_FOOTER);
    }

    // 2026-12-24: these rules were saved with "Alert created", and nothing ever read them
    if (['whale', 'price', 'fee'].includes(parts[0])) return replySafe(ctx, 'Alerts for price, fees and large transactions are not running, nothing would be sent. What works: /watch <address> tells you when its balance changes.');

    // Default: show help
    await replySafe(ctx, [
      '*Alerts*', '', '/watch <address\\> tells you when its balance changes \\(looked at every 10 minutes\\)', '/alerts on', '/alerts off', '',
      'Alerts for price, fees and large transactions are not running\\.', '/alerts list shows rules that you saved earlier, /alerts remove <id\\> takes one out\\.',
    ].join('\n') + FOOTER, { parse_mode: 'MarkdownV2' }, 'alerts');
  });

  // ---- CALLBACK QUERY HANDLERS ----

  b.on('callback_query:data', async (ctx) => {
    const data = ctx.callbackQuery.data;

    // Price-related callbacks
    if (data === 'price_expand' || data === 'price_simple' || data === 'price_refresh') {
      try {
        await ctx.answerCallbackQuery(); // acknowledge the callback immediately

        const btcData = await fetchCoinGeckoPrices();
        // Determine current view from existing message buttons
        const currentButtons = ctx.callbackQuery.message?.reply_markup?.inline_keyboard as { callback_data?: string }[][] | undefined;
        const currentView = currentButtons?.[0]?.[0]?.callback_data === 'price_simple' ? 'expanded' : 'simple';
        const showExpanded = data === 'price_expand' || (data === 'price_refresh' && currentView === 'expanded');

        const text = showExpanded
          ? buildExpandedPriceText(btcData) + HTML_PRICE_FOOTER
          : buildSimplePriceText(btcData) + HTML_PRICE_FOOTER;
        const keyboard = showExpanded ? PRICE_EXPANDED_KB : PRICE_SIMPLE_KB;

        if (ctx.callbackQuery.message) {
          await ctx.api.editMessageText(
            ctx.callbackQuery.message.chat.id,
            ctx.callbackQuery.message.message_id,
            text,
            { parse_mode: 'HTML', reply_markup: keyboard }
          );
        }
      } catch (err) {
        console.error('[Telegram] price callback failed:', err);
        await ctx.answerCallbackQuery({ text: 'Failed to refresh price', show_alert: true }).catch(() => {});
      }
      return;
    }
  });

  // ---- INLINE QUERY ----

  b.on('inline_query', async (ctx) => {
    // Rate limit: 10 inline queries per minute per user
    try {
      const redis = getRedis();
      const rlKey = `tg:inline:${ctx.from?.id}`;
      const count = await redis.incr(rlKey);
      if (count === 1) await redis.expire(rlKey, 60);
      if (count > 10) return;
    } catch { /* fail open — skip rate limit on Redis error */ }

    const query = ctx.inlineQuery.query.trim();
    if (!query || !looksLikeBtcAddress(query)) return;
    try {
      const data = await api('/api/v1/address/' + encodeURIComponent(query));
      const bal = data.balance?.confirmed || {};
      await ctx.answerInlineQuery([{
        type: 'article',
        id: 'addr-' + query.slice(0, 8),
        title: (bal.btc || '\u2014') + ' BTC',
        description: query.slice(0, 20) + '... \u2014 $' + (bal.usd || '\u2014'),
        input_message_content: {
          message_text: '\u20bf ' + query
            + '\nBalance: ' + (bal.btc || '\u2014') + ' BTC ($' + (bal.usd || '\u2014') + ')'
            + '\nTxs: ' + (data.stats?.txCount ?? '\u2014')
            + '\n\n\ud83d\udca1 btcfi.aiindigo.com | aiindigo.com | futuretoolsai.com | openclawterrace.com',
        },
      }]);
    } catch {
      console.error('[Telegram] Inline query failed');
      /* ignore inline failures */
    }
  });
}
