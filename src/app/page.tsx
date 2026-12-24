/**
 * BTCFi API Landing Page — Human-First Redesign
 * Humans see free tools first. Devs scroll down.
 */

import { getMempoolSummary, getRecommendedFees, getBlockHeight, getBtcPrice, getBtcPriceExtended } from '@/lib/bitcoin';
import type { BtcPriceExtended } from '@/lib/bitcoin';
import WhaleFeed from '@/components/WhaleFeed';

const css = {
  container: { maxWidth: '900px', margin: '0 auto', padding: '40px 24px', overflowX: 'hidden' } as React.CSSProperties,
  hero: { textAlign: 'center' as const, marginBottom: '48px', paddingTop: '40px' },
  title: { fontSize: 'clamp(32px, 8vw, 48px)', fontWeight: 700, color: '#f7931a', margin: '0 0 8px 0', letterSpacing: '-1px' },
  subtitle: { fontSize: '18px', color: '#888', margin: '0 0 24px 0', fontWeight: 400 },
  live: { display: 'inline-flex', gap: '24px', background: '#111', border: '1px solid #222', borderRadius: '8px', padding: '12px 24px', fontSize: '14px', flexWrap: 'wrap' as const, justifyContent: 'center', maxWidth: '100%' },
  liveLabel: { color: '#666' },
  liveValue: { color: '#f7931a', fontWeight: 600 },
  section: { marginBottom: '48px' },
  sectionTitle: { fontSize: '20px', color: '#fff', marginBottom: '16px', borderBottom: '1px solid #222', paddingBottom: '8px' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '12px' } as React.CSSProperties,
  card: { background: '#111', border: '1px solid #1a1a1a', borderRadius: '8px', padding: '16px' },
  endpoint: { fontSize: '13px', color: '#f7931a', fontFamily: 'monospace', marginBottom: '4px' },
  desc: { fontSize: '13px', color: '#888', margin: 0 },
  price: { fontSize: '12px', color: '#4ade80', marginTop: '8px', display: 'inline-block', background: '#0a1f0a', padding: '2px 8px', borderRadius: '4px' },
  code: { background: '#111', border: '1px solid #222', borderRadius: '8px', padding: '16px', fontSize: '13px', color: '#ccc', overflowX: 'auto' as const, whiteSpace: 'pre' as const, maxWidth: '100%' },
  link: { color: '#f7931a', textDecoration: 'none' },
  badge: { display: 'inline-block', fontSize: '11px', padding: '2px 8px', borderRadius: '4px', marginLeft: '8px' },
  footer: { textAlign: 'center' as const, color: '#444', fontSize: '13px', borderTop: '1px solid #1a1a1a', paddingTop: '24px', marginTop: '60px' },
};
// ============ compact price format helper ============
const compactPrice = (currency: string, value: number): string => {
  if (value === 0) return `${currency} —`;
  if (currency === 'usd') return `$${value.toLocaleString()}`;
  if (currency === 'jpy') {
    if (value >= 1_000_000) return `¥${(value / 1_000_000).toFixed(1)}M`;
    if (value >= 1_000) return `¥${(value / 1_000).toFixed(0)}K`;
    return `¥${value.toLocaleString()}`;
  }
  // eur, gbp, aud, cad, chf — abbreviate thousands
  const prefixes: Record<string, string> = {
    eur: '€',
    gbp: '£',
    aud: 'A$',
    cad: 'C$',
    chf: 'CHF ',
  };
  const prefix = prefixes[currency] ?? currency;
  if (value >= 1_000) return `${prefix}${(value / 1_000).toFixed(0)}K`;
  return `${prefix}${value.toLocaleString()}`;
};

// ============ Hero section ============
/** The numbers of this page are at most a minute old. Without this line they would stay as they were at the build. */
export const revalidate = 60;

export default async function Home() {
  let blockHeight = 0;
  let fees: { fastestFee: number; economyFee: number } | null = null;
  let waiting = 0;
  // BtcPriceExtended = Record<string, number> with lowercase keys (usd, eur, gbp, …)
  let btcPrice: BtcPriceExtended = {};
  // Real numbers or nothing, and one source that is away does not take the others along. Here stood the fixed words "cheap", "calm" and
  // "Good time to send" (2026-12-24)
  const [height, basic, extended, feesNow, count] = await Promise.all([
    getBlockHeight().catch(() => 0), getBtcPrice().catch(() => null), getBtcPriceExtended().catch(() => ({} as BtcPriceExtended)),
    getRecommendedFees().catch(() => null), getMempoolSummary().then((m) => m.count).catch(() => 0),
  ]);
  blockHeight = height; fees = feesNow; waiting = count;
  btcPrice = { ...extended, ...(extended.usd ?? basic?.USD ? { usd: extended.usd ?? basic!.USD } : {}), ...(extended.eur ?? basic?.EUR ? { eur: extended.eur ?? basic!.EUR } : {}) };

  const endpoints = [
    { path: 'GET /api/v1/fees', desc: 'Recommended fees + USD estimates', access: 'free, limited' },
    { path: 'GET /api/v1/mempool', desc: 'Mempool summary + recent txs', access: 'free, limited' },
    { path: 'GET /api/v1/address/{addr}', desc: 'Address balance + stats', access: 'free, limited' },
    { path: 'GET /api/v1/address/{addr}/utxos', desc: 'Unspent outputs', access: 'API key' },
    { path: 'GET /api/v1/address/{addr}/txs', desc: 'Address transaction history', access: 'API key' },
    { path: 'GET /api/v1/tx/{txid}', desc: 'Transaction details', access: 'API key' },
    { path: 'GET /api/v1/tx/{txid}/status', desc: 'Transaction confirmation status', access: 'API key' },
    { path: 'POST /api/v1/tx/broadcast', desc: 'Broadcast signed tx', access: 'API key' },
    { path: 'GET /api/v1/block/latest', desc: 'Latest blocks', access: 'API key' },
    { path: 'GET /api/v1/block/{id}', desc: 'Block by hash or height', access: 'API key' },
    { path: 'GET /api/v1/intelligence/fees', desc: 'Fee rates in the queue of this moment', access: 'free, limited' },
    { path: 'GET /api/v1/intelligence/whales', desc: 'Large transactions seen now', access: 'free, limited' },
    { path: 'GET /api/v1/intelligence/activity/{addr}', desc: 'Counts of an address', access: 'free, limited' },
    { path: 'GET /api/v1/intelligence/network', desc: 'Waiting transactions, block times, next difficulty change', access: 'free, limited' },
    { path: 'GET /api/v1/intelligence/consolidate/{addr}', desc: 'What joining the outputs of an address costs', access: 'API key' },
    { path: 'GET /api/v1/intelligence/patterns/{addr}', desc: 'What 8 plain rules see in an address', access: 'API key' },
    { path: 'GET /api/v1/stream', desc: 'SSE: blocks, fees, mempool', access: 'API key' },
    { path: 'GET /api/v1/stream/whales', desc: 'SSE: whale tx alerts', access: 'API key' },
    { path: 'GET /api/health', desc: 'System health + RPC status', access: 'free' },
    { path: 'GET /api/v1/eth/gas', desc: 'ETH gas prices in gwei', access: 'API key' },
    { path: 'GET /api/v1/eth/address/{addr}', desc: 'ETH balance', access: 'API key' },
    { path: 'GET /api/v1/eth/tx/{hash}', desc: 'ETH transaction details + gas', access: 'API key' },
    { path: 'GET /api/v1/sol/fees', desc: 'SOL priority fees and transactions a second', access: 'API key' },
    { path: 'GET /api/v1/sol/address/{addr}', desc: 'SOL balance + token accounts', access: 'API key' },
  ];

  return (
    <div style={css.container}>

      {/* ═══ 1. HERO ═══ */}
      <div style={css.hero}>
        <h1 style={css.title}>₿ BTCFi</h1>
        <p style={css.subtitle}>Bitcoin intelligence for humans and AI agents</p>
        <p style={{ fontSize: '15px', color: '#aaa', margin: '0 0 16px 0' }}>The tools below are free, no signup</p>
        <div style={css.live}>
          {blockHeight ? <span><span style={css.liveLabel}>Block </span><span style={css.liveValue}>#{blockHeight.toLocaleString()}</span></span> : null}
          {btcPrice.usd ? <span><span style={css.liveLabel}>BTC </span><span style={css.liveValue}>${btcPrice.usd.toLocaleString()}</span></span> : null}
          {btcPrice.gbp ? <span><span style={css.liveValue}>· £{(btcPrice.gbp / 1000).toFixed(0)}K</span></span> : null}
          {btcPrice.jpy ? <span><span style={css.liveValue}>· ¥{(btcPrice.jpy / 1_000_000).toFixed(1)}M</span></span> : null}
          {btcPrice.aud ? <span><span style={css.liveValue}>· A${(btcPrice.aud / 1000).toFixed(0)}K</span></span> : null}
          {btcPrice.cad ? <span><span style={css.liveValue}>· C${(btcPrice.cad / 1000).toFixed(0)}K</span></span> : null}
          {btcPrice.chf ? <span><span style={css.liveValue}>· CHF {(btcPrice.chf / 1000).toFixed(0)}K</span></span> : null}
          <span><span style={css.liveLabel}>RPC </span><span style={css.liveValue}>Solana public</span></span>
        </div>
      </div>

      {/* ═══ TELEGRAM BOT — PRIMARY PORTAL ═══ */}
      <div style={{ marginBottom: '12px' }}>
        <a href="https://t.me/BTC_Fi_Bot" target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', background: '#0a1a0a', border: '1px solid #1a3a1a', borderRadius: '10px', padding: '16px 24px', textDecoration: 'none' }}>
          <span style={{ fontSize: '28px' }}>🤖</span>
          <div>
            <div style={{ color: '#4ade80', fontSize: '16px', fontWeight: 700 }}>@BTC_Fi_Bot — Free Bitcoin Bot on Telegram</div>
            <div style={{ color: '#888', fontSize: '13px', marginTop: '2px' }}>/price /fees /whale /risk /watch and more · No signup needed</div>
          </div>
          <span style={{ color: '#4ade80', fontSize: '14px', fontWeight: 600, marginLeft: 'auto', whiteSpace: 'nowrap' }}>Open →</span>
        </a>
      </div>

      {/* ═══ WHALE ALERTS CHANNEL ═══ */}
      <div style={{ marginBottom: '48px' }}>
        <a href="https://t.me/BTCFi_Whales" target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', background: '#0f0a1a', border: '1px solid #2a1a4a', borderRadius: '10px', padding: '14px 24px', textDecoration: 'none', flexWrap: 'wrap' as const }}>
          <span style={{ fontSize: '24px' }}>🐋</span>
          <div>
            <div style={{ color: '#c084fc', fontSize: '15px', fontWeight: 700 }}>@BTCFi_Whales — Live Whale Alerts Channel</div>
            <div style={{ color: '#888', fontSize: '13px', marginTop: '2px' }}>Large transactions, looked for every 15 min · Just join</div>
          </div>
          <span style={{ color: '#c084fc', fontSize: '14px', fontWeight: 600, marginLeft: 'auto' }}>Join →</span>
        </a>
      </div>

      {/* ═══ BINANCE REFERRAL BANNER ═══ */}
      <div style={{ marginBottom: '48px' }}>
        <a href="https://www.binance.com/activity/referral-entry/CPA?ref=CPA_005M12A6FE&utm_medium=app_share_link_telegram" target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', background: 'linear-gradient(135deg, #0a0a0a 0%, #1a1400 100%)', border: '1px solid #f0b90b33', borderRadius: '10px', padding: '16px 24px', textDecoration: 'none', flexWrap: 'wrap' as const }}>
          <span style={{ fontSize: '24px' }}>₿</span>
          <div>
            <div style={{ color: '#f0b90b', fontSize: '15px', fontWeight: 700 }}>Advertisement: sign up on Binance</div>
            <div style={{ color: '#888', fontSize: '13px', marginTop: '2px' }}>A partner link: we may get a commission when you register. The terms of Binance count</div>
          </div>
          <span style={{ color: '#f0b90b', fontSize: '14px', fontWeight: 600, marginLeft: 'auto', whiteSpace: 'nowrap' as const }}>To Binance →</span>
        </a>
      </div>

      {/* ═══ 2. FREE FOR HUMANS ═══ */}
      <div style={css.section}>
        <h2 style={css.sectionTitle}>Free for Humans <span style={{ ...css.badge, background: '#001a0a', color: '#4ade80' }}>no signup</span></h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '12px' }}>
          <div style={css.card}>
            <div style={{ fontSize: '24px', marginBottom: '8px' }}>🌐</div>
            <div style={{ color: '#fff', fontSize: '15px', fontWeight: 600, marginBottom: '4px' }}>Dashboard</div>
            <p style={css.desc}>Overview, address lookup, large transactions, fee calculator</p>
            <a href="/dashboard" style={{ ...css.link, fontSize: '13px', display: 'inline-block', marginTop: '8px' }}>Open →</a>
          </div>
          <div style={css.card}>
            <div style={{ fontSize: '24px', marginBottom: '8px' }}>🤖</div>
            <div style={{ color: '#fff', fontSize: '15px', fontWeight: 600, marginBottom: '4px' }}>Telegram Bot</div>
            <p style={css.desc}>/price /fees /mempool /address /whale /risk and more, also inline</p>
            <a href="https://t.me/BTC_Fi_Bot" target="_blank" rel="noopener noreferrer" style={{ ...css.link, fontSize: '13px', display: 'inline-block', marginTop: '8px' }}>Open @BTC_Fi_Bot →</a>
          </div>
          <div style={css.card}>
            <div style={{ fontSize: '24px', marginBottom: '8px' }}>🐋</div>
            <div style={{ color: '#fff', fontSize: '15px', fontWeight: 600, marginBottom: '4px' }}>Whale Alerts Channel</div>
            <p style={css.desc}>Large transactions, looked for every 15 min</p>
            <a href="https://t.me/BTCFi_Whales" target="_blank" rel="noopener noreferrer" style={{ ...css.link, fontSize: '13px', display: 'inline-block', marginTop: '8px' }}>Join @BTCFi_Whales →</a>
          </div>
          <div style={css.card}>
            <div style={{ fontSize: '24px', marginBottom: '8px' }}>🧩</div>
            <div style={{ color: '#fff', fontSize: '15px', fontWeight: 600, marginBottom: '4px' }}>Chrome Extension</div>
            <p style={css.desc}>BTC price badge, fees, address look, large transactions</p>
            <span style={{ color: '#666', fontSize: '12px', display: 'inline-block', marginTop: '8px' }}>Source code in our repository, not in a store</span>
          </div>
        </div>
      </div>

      {/* ═══ 3. ADDRESS LOOK ═══ */}
      <div style={css.section}>
        <a href="/safe" style={{ textDecoration: 'none', display: 'block' }}>
          <div style={{ background: '#111', border: '2px solid #f7931a', borderRadius: '12px', padding: '32px', textAlign: 'center' as const }}>
            <div style={{ fontSize: '36px', marginBottom: '12px' }}>🔎</div>
            <h2 style={{ fontSize: '24px', color: '#fff', margin: '0 0 8px 0', fontWeight: 700 }}>What does the chain show?</h2>
            <p style={{ color: '#aaa', fontSize: '15px', margin: '0 0 16px 0' }}>Paste a Bitcoin address and see what 8 plain rules find in its last transactions</p>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: '#1a1a1a', border: '1px solid #333', borderRadius: '8px', padding: '12px 20px' }}>
              <span style={{ color: '#666', fontSize: '14px' }}>bc1q...</span>
              <span style={{ background: '#f7931a', color: '#000', padding: '6px 16px', borderRadius: '6px', fontSize: '14px', fontWeight: 600 }}>Look →</span>
            </div>
            <p style={{ color: '#4ade80', fontSize: '12px', margin: '12px 0 0 0' }}>Free · 20 an hour · No score, no verdict</p>
          </div>
        </a>
      </div>

      {/* ═══ 4. LIVE WHALE FEED ═══ */}
      <div style={css.section}>
        <WhaleFeed />
      </div>

      {/* ═══ 5. WHAT'S BITCOIN DOING RIGHT NOW? ═══ */}
      <div style={css.section}>
        <div style={{ background: '#111', border: '1px solid #1a1a1a', borderRadius: '12px', padding: '24px', textAlign: 'center' as const }}>
          <h2 style={{ fontSize: '18px', color: '#fff', margin: '0 0 12px 0' }}>What&apos;s Bitcoin Doing Right Now?</h2>
          <p style={{ fontSize: '16px', color: '#ccc', margin: 0, lineHeight: 1.6 }}>
            {btcPrice.usd ? <span>Bitcoin is <span style={{ color: '#f7931a', fontWeight: 700 }}>${btcPrice.usd.toLocaleString()}</span></span> : <span>No price right now</span>}
            {btcPrice.eur ? <span> / €{btcPrice.eur.toLocaleString()}</span> : null}
            {btcPrice.gbp ? <span> / £{btcPrice.gbp.toLocaleString()}</span> : null}
            {btcPrice.jpy ? <span> / ¥{btcPrice.jpy.toLocaleString()}</span> : null}
            {btcPrice.aud ? <span> / A${btcPrice.aud.toLocaleString()}</span> : null}
            {btcPrice.cad ? <span> / C${btcPrice.cad.toLocaleString()}</span> : null}
            {btcPrice.chf ? <span> / CHF {btcPrice.chf.toLocaleString()}</span> : null}
            .
            {fees ? <span>{' '}A fast transaction costs <span style={{ color: '#4ade80', fontWeight: 600 }}>{fees.fastestFee} sat/vB</span>, a slow one <span style={{ color: '#4ade80', fontWeight: 600 }}>{fees.economyFee} sat/vB</span>.</span> : null}
            {waiting ? <span>{' '}<span style={{ color: '#4ade80', fontWeight: 600 }}>{waiting.toLocaleString()}</span> transactions are waiting.</span> : null}
          </p>
          <p style={{ fontSize: '12px', color: '#555', margin: '12px 0 0 0' }}>{blockHeight ? `Data from block #${blockHeight.toLocaleString()}` : ''}</p>
        </div>
      </div>

      {/* ═══ 6. NEWSLETTER SIGNUP ═══ */}
      <div style={css.section}>
        <div style={{ background: '#0a0f1f', border: '1px solid #1a2a4a', borderRadius: '12px', padding: '28px', textAlign: 'center' as const }}>
          <h2 style={{ fontSize: '18px', color: '#fff', margin: '0 0 4px 0' }}>Newsletter</h2>
          <p style={{ color: '#888', fontSize: '14px', margin: '0 0 16px 0' }}>Large Bitcoin transactions and fees, by email</p>
          <form action="https://magic.beehiiv.com/v1/bc0d7f7c-aae5-4ca8-9774-d186d626070b" method="GET" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' as const, justifyContent: 'center', maxWidth: '100%' }}>
            <input type="email" name="email" placeholder="your@email.com" required style={{ background: '#111', border: '1px solid #222', color: '#fff', borderRadius: '6px', padding: '10px 16px', fontSize: '14px', fontFamily: 'inherit', outline: 'none', width: '240px', maxWidth: '100%', minWidth: '0' }} />
            <button type="submit" style={{ background: '#f7931a', color: '#000', border: 'none', borderRadius: '6px', padding: '10px 20px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Subscribe</button>
          </form>
          <p style={{ color: '#444', fontSize: '11px', margin: '10px 0 0 0' }}>No spam · Unsubscribe anytime</p>
        </div>
      </div>

      {/* ═══ 7. HOW IT WORKS (dev section starts) ═══ */}
      <div style={css.section}>
        <h2 style={css.sectionTitle}>For AI Agents & Developers</h2>
        <div style={css.code}>{`# 1. Ask for an API key: https://aiindigo.com/contact
# 2. Send it with every call

curl -H "X-API-Key: btcfi_your_key" \\
     https://btcfi.aiindigo.com/api/v1/block/latest`}</div>
      </div>

      {/* ═══ 8. ENDPOINTS ═══ */}
      <div style={css.section}>
        <h2 style={css.sectionTitle}>Endpoints, the most used</h2>
        <p style={{ ...css.desc, marginBottom: '12px' }}>All of them: <a href="/docs" style={css.link}>docs</a> · <a href="/api/v1" style={css.link}>list as JSON</a></p>
        <div style={css.grid}>
          {endpoints.map((ep) => (
            <div key={ep.path} style={css.card}>
              <div style={css.endpoint}>{ep.path}</div>
              <p style={css.desc}>{ep.desc}</p>
              <span style={{
                ...css.price,
                ...(ep.access.startsWith('free') ? { color: '#60a5fa', background: '#0a0f1f' } : {}),
              }}>{ep.access}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ═══ 10. SECURITY ═══ */}
      <div style={css.section}>
        <h2 style={css.sectionTitle}>Security</h2>
        <div style={css.code}>{`API keys with a daily limit, new ones stored only as a hash
Limits for every visitor
Webhooks only to outside addresses, over https`}</div>
      </div>

      {/* ═══ 11. MCP INTEGRATION ═══ */}
      <div style={css.section}>
        <h2 style={css.sectionTitle}>MCP Integration <span style={{ ...css.badge, background: '#001a0a', color: '#4ade80' }}>25 tools</span></h2>
        <div style={css.code}>{`# Hosted, nothing to install. Claude Code, Cursor, VS Code: /docs#mcp-server
# btcfi_health and btcfi_api_index are free,
# the other tools need a BTCFi API key: https://aiindigo.com/contact
{
  "mcpServers": {
    "btcfi": {
      "type": "http",
      "url": "https://btcfi.aiindigo.com/api/mcp",
      "headers": { "X-API-Key": "your BTCFi API key" }
    }
  }
}`}</div>
      </div>

      {/* ═══ 12. DEV TOOLS ═══ */}
      <div style={css.section}>
        <h2 style={css.sectionTitle}>Developer Tools</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '12px' }}>
          <a href="/api/docs" style={{ ...css.card, textDecoration: 'none' }}>
            <div style={{ color: '#4ade80', fontSize: '13px', fontWeight: 600 }}>📖 Interactive Docs</div>
            <p style={{ ...css.desc, marginTop: '4px' }}>OpenAPI 3.1 + Swagger UI</p>
          </a>
          <a href="/docs#from-code" style={{ ...css.card, textDecoration: 'none' }}>
            <div style={{ color: '#f7931a', fontSize: '13px', fontWeight: 600 }}>📦 From code</div>
            <p style={{ ...css.desc, marginTop: '4px' }}>Plain HTTP and JSON, with examples</p>
          </a>
          <a href="/docs#mcp-server" style={{ ...css.card, textDecoration: 'none' }}>
            <div style={{ color: '#60a5fa', fontSize: '13px', fontWeight: 600 }}>🔧 MCP Server</div>
            <p style={{ ...css.desc, marginTop: '4px' }}>Hosted, nothing to install</p>
          </a>
        </div>
      </div>

      {/* ═══ 13. PROTOCOLS ═══ */}
      <div style={css.section}>
        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' as const }}>
          <a href="/.well-known/peac.txt" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#111', border: '1px solid #222', borderRadius: '6px', padding: '6px 14px', textDecoration: 'none', color: '#888', fontSize: '12px' }}>PEAC Protocol <span style={{ color: '#4ade80' }}>✓</span></a>
          <a href="https://aiindigo.com/tool/btcfi" target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#111', border: '1px solid #222', borderRadius: '6px', padding: '6px 14px', textDecoration: 'none', color: '#888', fontSize: '12px' }}>Available on <span style={{ color: '#818cf8', fontWeight: 600 }}>AI Indigo</span></a>
        </div>
      </div>

      {/* ═══ 14. FOOTER ═══ */}
      <div style={css.footer}>
        <p>Built by <a href="https://aiindigo.com" target="_blank" rel="noopener noreferrer" style={css.link}>AI Indigo</a> · <a href="https://futuretoolsai.com" target="_blank" rel="noopener noreferrer" style={css.link}>FutureTools AI</a> · <a href="https://openclawterrace.com" target="_blank" rel="noopener noreferrer" style={css.link}>OpenClaw Terrace</a> · <a href="https://github.com/aiindigo925/btcfi-api" target="_blank" rel="noopener noreferrer" style={css.link}>GitHub</a></p>
        <p style={{ marginTop: '8px' }}>Powered by <a href="https://mempool.space/" target="_blank" rel="noopener noreferrer" style={css.link}>mempool.space</a></p>
      </div>
    </div>
  );
}
