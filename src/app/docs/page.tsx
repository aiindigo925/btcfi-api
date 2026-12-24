/**
 * Documentation Site — Task 20
 * Comprehensive BTCFi API documentation
 */

import Link from 'next/link';

const css = {
  container: { maxWidth: '800px', margin: '0 auto', padding: '40px 24px' } as React.CSSProperties,
  h1: { fontSize: '32px', fontWeight: 700, color: '#f7931a', marginBottom: '8px' },
  h2: { fontSize: '22px', fontWeight: 600, color: '#fff', marginTop: '48px', marginBottom: '16px', borderBottom: '1px solid #222', paddingBottom: '8px' },
  h3: { fontSize: '16px', fontWeight: 600, color: '#f7931a', marginTop: '32px', marginBottom: '8px' },
  p: { color: '#aaa', fontSize: '14px', lineHeight: '1.7', marginBottom: '16px' },
  code: { background: '#111', border: '1px solid #222', borderRadius: '8px', padding: '16px', fontSize: '13px', color: '#ccc', display: 'block' as const, overflowX: 'auto' as const, whiteSpace: 'pre' as const, marginBottom: '16px' },
  inline: { background: '#111', border: '1px solid #222', borderRadius: '4px', padding: '2px 6px', fontSize: '12px', color: '#f7931a', fontFamily: 'monospace' },
  table: { width: '100%', borderCollapse: 'collapse' as const, marginBottom: '16px', fontSize: '13px' },
  th: { textAlign: 'left' as const, padding: '8px 12px', borderBottom: '2px solid #222', color: '#888', fontSize: '11px', textTransform: 'uppercase' as const },
  td: { padding: '8px 12px', borderBottom: '1px solid #1a1a1a', color: '#ccc' },
  tdCode: { padding: '8px 12px', borderBottom: '1px solid #1a1a1a', color: '#f7931a', fontFamily: 'monospace', fontSize: '12px' },
  nav: { background: '#111', border: '1px solid #1a1a1a', borderRadius: '8px', padding: '16px', marginBottom: '32px' },
  navLink: { color: '#888', textDecoration: 'none', fontSize: '13px', display: 'block', padding: '4px 0' },
  badge: { display: 'inline-block', fontSize: '11px', padding: '2px 8px', borderRadius: '4px', marginLeft: '8px' },
  link: { color: '#f7931a', textDecoration: 'none' },
};

export default function DocsPage() {
  return (
    <div style={css.container}>
      <h1 style={css.h1}>₿ BTCFi API Documentation</h1>
      <p style={{ ...css.p, fontSize: '16px', color: '#888' }}>
        Bitcoin data and analysis for developers and AI agents.
      </p>

      {/* Quick nav */}
      <div style={css.nav}>
        <div style={{ color: '#666', fontSize: '11px', marginBottom: '8px', textTransform: 'uppercase' }}>Contents</div>
        {['Quick Start', 'Authentication', 'API Keys', 'Core Endpoints', 'Batch Queries', 'Intelligence', 'Address Links', 'Lightning', 'Portfolio', 'Smart Alerts', 'Streams', 'Other Addresses', 'From Code', 'MCP Server', 'Rate Limits', 'Error Codes'].map(s => (
          <a key={s} href={`#${s.toLowerCase().replace(/ /g, '-')}`} style={css.navLink}>{s}</a>
        ))}
      </div>

      {/* Address Cluster / Graph */}
      <h2 style={css.h2} id="address-links">Address Links</h2>
      <p style={css.p}>Addresses that paid together: they stand as inputs in the same transaction. Usually one owner signs all of them, so they may belong together. Joint payments of several people (CoinJoin) break this rule. Each link names its transactions.</p>
      <div style={css.code}>{`# Addresses that paid together with this one
curl -H "X-API-Key: btcfi_your_key" \\
     https://btcfi.aiindigo.com/api/v1/intelligence/cluster/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa

# The same as nodes and edges, up to 5 steps and 60 addresses
curl -H "X-API-Key: btcfi_your_key" \\
     "https://btcfi.aiindigo.com/api/v1/intelligence/graph/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa?depth=2"

# As a picture
curl -H "X-API-Key: btcfi_your_key" \\
     "https://btcfi.aiindigo.com/api/v1/intelligence/graph/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa/svg"`}</div>
      <table style={css.table}>
        <thead><tr><th style={css.th}>Endpoint</th><th style={css.th}>Method</th><th style={css.th}>Access</th><th style={css.th}>Description</th></tr></thead>
        <tbody>
          <tr><td style={css.tdCode}>{'/api/v1/intelligence/cluster/{addr}'}</td><td style={css.td}>GET</td><td style={css.td}>API key</td><td style={css.td}>Linked addresses with their shared transactions</td></tr>
          <tr><td style={css.tdCode}>{'/api/v1/intelligence/graph/{addr}'}</td><td style={css.td}>GET</td><td style={css.td}>API key</td><td style={css.td}>Connection graph data (nodes + edges). Query: ?depth=2</td></tr>
          <tr><td style={css.tdCode}>{'/api/v1/intelligence/graph/{addr}/svg'}</td><td style={css.td}>GET</td><td style={css.td}>API key</td><td style={css.td}>SVG visualization of the address graph</td></tr>
        </tbody>
      </table>

      {/* Quick Start */}
      <h2 style={css.h2} id="quick-start">Quick Start</h2>
      <p style={css.p}>A few reads are free and need nothing, see the table below. For everything else ask for an API key at <a href="https://aiindigo.com/contact" style={css.link}>aiindigo.com/contact</a>.</p>
      <div style={css.code}>{`# 1. Free, limited for each visitor
curl https://btcfi.aiindigo.com/api/v1/fees

# 2. With your key
curl -H "X-API-Key: btcfi_your_key" \\
     https://btcfi.aiindigo.com/api/v1/block/latest`}</div>

      {/* Authentication */}
      <h2 style={css.h2} id="authentication">Authentication</h2>
      <p style={css.p}>
        Without a key only the reads of our own pages are free. An address without a key that needs one answers 401 and says how to get it.
      </p>
      <table style={css.table}>
        <thead><tr><th style={css.th}>Tier</th><th style={css.th}>Rate Limit</th><th style={css.th}>How</th></tr></thead>
        <tbody>
          <tr><td style={css.td}>Free</td><td style={css.td}>fees, mempool, network, whales: 180 an hour each. Fee queue: 60. One address: 30. Counts of an address, and /api/v1/safe: 20</td><td style={css.td}>No headers needed</td></tr>
          <tr><td style={css.td}>API Key</td><td style={css.td}>100 a day or more, 100 a minute</td><td style={css.td}>X-API-Key header (tier-based)</td></tr>
        </tbody>
      </table>

      {/* API Keys */}
      <h2 style={css.h2} id="api-keys">API Keys</h2>
      <p style={css.p}>
        AI Indigo gives out the keys: ask at <a href="https://aiindigo.com/contact" style={css.link}>aiindigo.com/contact</a>. Send your key in the <span style={css.inline}>X-API-Key</span> header. Each call counts on the daily limit of your key; a batch counts one for each item.
      </p>
      <div style={css.code}>{`# Include your API key
curl -H "X-API-Key: btcfi_your_key_here" \\
     https://btcfi.aiindigo.com/api/v1/fees

# Response headers include usage info:
# X-API-Key-Tier: free
# X-API-Key-Remaining: 99
# X-API-Key-Daily-Limit: 100`}</div>
      <table style={css.table}>
        <thead><tr><th style={css.th}>Tier</th><th style={css.th}>Price</th><th style={css.th}>Daily Limit</th></tr></thead>
        <tbody>
          <tr><td style={css.td}>Free</td><td style={css.td}>Free</td><td style={css.td}>100 calls/day</td></tr>
          <tr><td style={css.td}>Pro</td><td style={css.td}>ask us</td><td style={css.td}>1,000 calls/day</td></tr>
          <tr><td style={css.td}>Enterprise</td><td style={css.td}>ask us</td><td style={css.td}>No daily limit, 100 a minute</td></tr>
        </tbody>
      </table>
      <p style={css.p}>
        See what your key has used at <a href="/dashboard/api-keys" style={css.link}>/dashboard/api-keys</a>.
      </p>

      {/* Core Endpoints */}
      <h2 style={css.h2} id="core-endpoints">Core Endpoints</h2>
      <table style={css.table}>
        <thead><tr><th style={css.th}>Endpoint</th><th style={css.th}>Access</th><th style={css.th}>Description</th></tr></thead>
        <tbody>
          {[
            ['GET /api/v1/fees', 'free, limited', 'Recommended fees + USD estimates'],
            ['GET /api/v1/mempool', 'free, limited', 'Mempool summary, fee histogram, recent txs'],
            ['GET /api/v1/address/{addr}', 'free, limited', 'Balance, tx count, funded/spent stats'],
            ['GET /api/v1/address/{addr}/utxos', 'API key', 'Unspent transaction outputs'],
            ['GET /api/v1/address/{addr}/txs', 'API key', 'Transaction history'],
            ['GET /api/v1/tx/{txid}', 'API key', 'Transaction details'],
            ['GET /api/v1/tx/{txid}/status', 'API key', 'Confirmation status'],
            ['POST /api/v1/tx/broadcast', 'API key', 'Broadcast signed tx (body: { txHex })'],
            ['GET /api/v1/block/latest', 'API key', 'Latest blocks (?limit=N)'],
            ['GET /api/v1/block/{id}', 'API key', 'Block by height or hash'],
          ].map(([ep, price, desc]) => (
            <tr key={ep as string}><td style={css.tdCode}>{ep}</td><td style={css.td}>{price}</td><td style={css.td}>{desc}</td></tr>
          ))}
        </tbody>
      </table>

      {/* Batch Queries */}
      <h2 style={css.h2} id="batch-queries">Batch Queries</h2>
      <p style={css.p}>Run multiple lookups in parallel with a single request. Max 50 items per category. Processed in parallel via <code style={css.inline}>Promise.allSettled</code>.</p>
      <div style={css.code}>{`POST /api/v1/batch
Content-Type: application/json

{
  "addresses": ["bc1q...", "1A1zP1..."],  // balances (max 50)
  "activity": ["bc1q..."]                 // counts of transactions and outputs (max 50)
}

// Answer (the numbers are only an example):
{
  "success": true,
  "results": [
    { "kind": "balance", "input": "bc1q...", "result": { "balance": { "confirmed": { "sats": 150000, "btc": "0.00150000", "usd": "..." } } } },
    { "kind": "activity", "input": "bc1q...", "result": { "txCount": 12, "utxoCount": 3, "balanceBtc": "0.00150000" } }
  ],
  "errors": [{ "kind": "balance", "input": "1A1zP1...", "error": "The source did not answer" }],
  "meta": { "totalItems": 3, "successful": 2, "failed": 1 }
}`}</div>
      <table style={css.table}>
        <thead><tr><th style={css.th}>Array</th><th style={css.th}>Max</th><th style={css.th}>Access</th><th style={css.th}>Description</th></tr></thead>
        <tbody>
          <tr><td style={css.tdCode}>addresses</td><td style={css.td}>50</td><td style={css.td}>1 call each</td><td style={css.td}>Balance lookup (confirmed + pending, BTC + USD)</td></tr>
          <tr><td style={css.tdCode}>activity</td><td style={css.td}>50</td><td style={css.td}>1 call each</td><td style={css.td}>Counts of transactions and unspent outputs, no score</td></tr>
        </tbody>
      </table>

      {/* Intelligence */}
      <h2 style={css.h2} id="intelligence">Intelligence</h2>
      <p style={css.p}>Analysis by fixed rules, no AI model. For a large transaction we say what is seen in it, not who moved the coins or why.</p>
      <table style={css.table}>
        <thead><tr><th style={css.th}>Endpoint</th><th style={css.th}>Description</th></tr></thead>
        <tbody>
          {[
            ['GET /api/v1/intelligence/whales', 'Large transactions in our sample: the newest block (first 25) and a few waiting ones'],
            ['GET /api/v1/intelligence/network', 'Waiting transactions, block times, fees, next difficulty change'],
            ['GET /api/v1/intelligence/fees', 'Fee rates in the queue of this moment for the next 6, 12, 24 and 36 blocks. No forecast'],
            ['GET /api/v1/intelligence/activity/{addr}', 'Counts of an address: transactions, outputs, balance. No score'],
            ['GET /api/v1/intelligence/patterns/{addr}', 'What 8 plain rules see in the last transactions. Says nothing about the owner'],
            ['GET /api/v1/intelligence/portfolio/{addr}', 'Balance and age of the coins of one address'],
            ['GET /api/v1/intelligence/consolidate/{addr}', 'What joining the unspent outputs costs now, against a later payment'],
            ['GET /api/v1/intelligence/mempool-intel', 'The waiting transactions by fee step'],
            ['GET /api/v1/intelligence/mining', 'Hashrate, difficulty, pools of the last 24 hours'],
            ['GET /api/v1/intelligence/lightning', 'Size of the Lightning network, largest nodes'],
            ['GET /api/v1/intelligence/l2', 'Value on Bitcoin and chains around it, from DefiLlama'],
          ].map(([ep, desc]) => (
            <tr key={ep as string}><td style={css.tdCode}>{ep}</td><td style={css.td}>{desc}</td></tr>
          ))}
        </tbody>
      </table>

      {/* Lightning Insights */}
      <h2 style={css.h2} id="lightning">Lightning</h2>
      <p style={css.p}>One node or one channel, as 1ML knows it. What 1ML does not say is null.</p>
      <table style={css.table}>
        <thead><tr><th style={css.th}>Endpoint</th><th style={css.th}>Access</th><th style={css.th}>Description</th></tr></thead>
        <tbody>
          {[
            ['GET /api/v1/lightning/node/{pubkey}', 'API key', 'Name, capacity, channels, peers'],
            ['GET /api/v1/lightning/channels/{chanId}', 'API key', 'Both ends, capacity, fee settings'],
          ].map(([ep, price, desc]) => (
            <tr key={ep as string}><td style={css.tdCode}>{ep}</td><td style={css.td}>{price}</td><td style={css.td}>{desc}</td></tr>
          ))}
        </tbody>
      </table>

      {/* Portfolio V2 */}
      <h2 style={css.h2} id="portfolio">Portfolio</h2>
      <p style={css.p}>Several addresses under one name. A portfolio is only there for the key that saved it. Addresses for which the source did not answer are named and not counted.</p>
      <div style={css.code}>{`# Create a portfolio
curl -X POST https://btcfi.aiindigo.com/api/v1/portfolio \\
  -H "X-API-Key: btcfi_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{"userId": "alice", "addresses": ["bc1q...", "3Kzh9q...", "1NDyJt..."]} '

# Get portfolio
curl -H "X-API-Key: btcfi_your_key" https://btcfi.aiindigo.com/api/v1/portfolio/alice

# Full analytics
curl -H "X-API-Key: btcfi_your_key" https://btcfi.aiindigo.com/api/v1/portfolio/alice/analytics`}</div>
      <table style={css.table}>
        <thead><tr><th style={css.th}>Endpoint</th><th style={css.th}>Method</th><th style={css.th}>Access</th><th style={css.th}>Description</th></tr></thead>
        <tbody>
          <tr><td style={css.tdCode}>{'/api/v1/portfolio/{userId}'}</td><td style={css.td}>GET</td><td style={css.td}>API key</td><td style={css.td}>Get saved portfolio</td></tr>
          <tr><td style={css.tdCode}>/api/v1/portfolio</td><td style={css.td}>POST</td><td style={css.td}>API key</td><td style={css.td}>Create/update portfolio (body: userId + addresses[])</td></tr>
          <tr><td style={css.tdCode}>{'/api/v1/portfolio/{userId}/analytics'}</td><td style={css.td}>GET</td><td style={css.td}>API key</td><td style={css.td}>Total balance, age of the coins, share of each address</td></tr>
        </tbody>
      </table>

      {/* Smart Alerts */}
      <h2 style={css.h2} id="smart-alerts">Smart Alerts</h2>
      <p style={css.p}><strong>Not running yet:</strong> you can save rules and see them, but nothing checks them by itself, so no alert is sent.</p>
      <div style={css.code}>{`# Create a threshold alert (BTC price crosses $100k)
curl -X POST https://btcfi.aiindigo.com/api/v1/alerts/rules \\
  -H "X-API-Key: btcfi_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "type": "threshold",
    "metric": "price",
    "op": "crosses_above",
    "value": 100000,
    "delivery": {
      "type": "webhook",
      "url": "https://your-app.com/webhook",
      "secret": "whsec_your_secret"
    }
  }'

# Create an anomaly alert (fee z-score > 3.0)
curl -X POST https://btcfi.aiindigo.com/api/v1/alerts/rules \\
  -H "X-API-Key: btcfi_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "type": "anomaly",
    "metric": "fees",
    "op": ">",
    "value": 0,
    "zscore_threshold": 3.0,
    "delivery": {
      "type": "telegram",
      "userId": "YOUR_TELEGRAM_CHAT_ID"
    }
  }'

# List all alerts
curl https://btcfi.aiindigo.com/api/v1/alerts/rules \\
  -H "X-API-Key: btcfi_your_key"

# Delete an alert
curl -X DELETE https://btcfi.aiindigo.com/api/v1/alerts/rules/ar_123 \\
  -H "X-API-Key: btcfi_your_key"

# Get alert history
curl "https://btcfi.aiindigo.com/api/v1/alerts/history?limit=20" \\
  -H "X-API-Key: btcfi_your_key"`}</div>
      <p style={css.p}><strong>Rule Types:</strong> <code style={css.inline}>threshold</code> (single metric comparison), <code style={css.inline}>compound</code> (AND/OR logic across conditions), <code style={css.inline}>anomaly</code> (z-score based, tracks rolling average), <code style={css.inline}>scheduled</code> (cron-based periodic checks).</p>
      <p style={css.p}><strong>Available Metrics:</strong> price (BTC/USD), fees (sat/vB), whale_btc (whale tx value), whale_count (large transactions seen now), mempool_size (MB), block_time (seconds).</p>
      <table style={css.table}>
        <thead><tr><th style={css.th}>Endpoint</th><th style={css.th}>Method</th><th style={css.th}>Access</th><th style={css.th}>Description</th></tr></thead>
        <tbody>
          <tr><td style={css.tdCode}>/api/v1/alerts/rules</td><td style={css.td}>GET</td><td style={css.td}>API key</td><td style={css.td}>List all alert rules</td></tr>
          <tr><td style={css.tdCode}>/api/v1/alerts/rules</td><td style={css.td}>POST</td><td style={css.td}>API key</td><td style={css.td}>Create a new alert rule</td></tr>
          <tr><td style={css.tdCode}>{'/api/v1/alerts/rules/{id}'}</td><td style={css.td}>DELETE</td><td style={css.td}>API key</td><td style={css.td}>Delete an alert rule</td></tr>
          <tr><td style={css.tdCode}>/api/v1/alerts/history</td><td style={css.td}>GET</td><td style={css.td}>API key</td><td style={css.td}>Get recent triggered alert events</td></tr>
        </tbody>
      </table>
      <p style={css.p}><strong>Rule Limits:</strong> Free tier: 5 rules, Pro tier: 25 rules, Enterprise: 100 rules.</p>

      {/* Streams */}
      <h2 style={css.h2} id="streams">Streams</h2>
      <p style={css.p}>Server-Sent Events (SSE). They need your API key in a header, which the EventSource of a browser cannot send. Use curl or a client for servers.</p>
      <div style={css.code}>{`# New blocks, fee changes, mempool surges
curl -N -H "X-API-Key: btcfi_your_key" https://btcfi.aiindigo.com/api/v1/stream

# Large transactions, from 50 BTC
curl -N -H "X-API-Key: btcfi_your_key" "https://btcfi.aiindigo.com/api/v1/stream/whales?min=50"`}</div>

      {/* Other addresses */}
      <h2 style={css.h2} id="other-addresses">Other Addresses</h2>
      <table style={css.table}>
        <thead><tr><th style={css.th}>Endpoint</th><th style={css.th}>Access</th><th style={css.th}>Description</th></tr></thead>
        <tbody>
          {[
            ['GET /api/v1/safe?addr=', 'free, limited', 'What 8 plain rules see in the last transactions of an address'],
            ['GET /api/v1/price', 'API key', 'Bitcoin price in USD and EUR, more currencies with source=coingecko'],
            ['GET /api/v1/eth/gas', 'API key', 'Ethereum: gas price, base fee, priority fee'],
            ['GET /api/v1/eth/address/{addr}', 'API key', 'Ethereum: balance, number of sent transactions'],
            ['GET /api/v1/eth/tx/{hash}', 'API key', 'Ethereum: one transaction'],
            ['GET /api/v1/sol/fees', 'API key', 'Solana: priority fees of recent slots'],
            ['GET /api/v1/sol/address/{addr}', 'API key', 'Solana: balance, token accounts'],
            ['GET /api/v1/api-keys/me', 'API key', 'Your key: limit and use'],
          ].map(([ep, access, desc]) => (
            <tr key={ep as string}><td style={css.tdCode}>{ep}</td><td style={css.td}>{access}</td><td style={css.td}>{desc}</td></tr>
          ))}
        </tbody>
      </table>
      <p style={css.p}>The full list with every method and limit: <a href="https://github.com/aiindigo925/btcfi-api/blob/main/docs/API.md" style={css.link}>docs/API.md</a>.</p>

      {/* Code */}
      <h2 style={css.h2} id="from-code">From Code</h2>
      <p style={css.p}>Plain HTTP and JSON, no package needed. The npm package @aiindigo/btcfi 3.0.0 is out of date.</p>
      <div style={css.code}>{`const get = (path) => fetch(\`https://btcfi.aiindigo.com\${path}\`, { headers: { 'X-API-Key': 'btcfi_your_key' } }).then((r) => r.json());

const { fees } = await get('/api/v1/fees');            // fees.recommended.fastestFee, in sat/vB
const { blocks } = await get('/api/v1/block/latest');  // blocks[0].height
const info = await get('/api/v1/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'); // info.balance.confirmed.btc`}</div>

      {/* MCP */}
      <h2 style={css.h2} id="mcp-server">MCP Server</h2>
      <p style={css.p}>Hosted MCP server with 25 tools, nothing to install. btcfi_health and btcfi_api_index are free, the others need a BTCFi API key.</p>
      <p style={css.p}><strong>Claude Code</strong>, one line in the terminal:</p>
      <div style={css.code}>{`claude mcp add --transport http btcfi https://btcfi.aiindigo.com/api/mcp \\
  --header "X-API-Key: btcfi_your_key"`}</div>
      <p style={css.p}><strong>Claude Code for a project</strong> (.mcp.json), and most other programs with an mcpServers list:</p>
      <div style={css.code}>{`{
  "mcpServers": {
    "btcfi": {
      "type": "http",
      "url": "https://btcfi.aiindigo.com/api/mcp",
      "headers": { "X-API-Key": "btcfi_your_key" }
    }
  }
}`}</div>
      <p style={css.p}><strong>Cursor</strong> (~/.cursor/mcp.json, or .cursor/mcp.json in a project):</p>
      <div style={css.code}>{`{
  "mcpServers": {
    "btcfi": {
      "url": "https://btcfi.aiindigo.com/api/mcp",
      "headers": { "X-API-Key": "btcfi_your_key" }
    }
  }
}`}</div>
      <p style={css.p}><strong>VS Code</strong> (.vscode/mcp.json, it asks for the key once):</p>
      <div style={css.code}>{`{
  "inputs": [
    { "type": "promptString", "id": "btcfi-key", "description": "BTCFi API key", "password": true }
  ],
  "servers": {
    "btcfi": {
      "type": "http",
      "url": "https://btcfi.aiindigo.com/api/mcp",
      "headers": { "X-API-Key": "\${input:btcfi-key}" }
    }
  }
}`}</div>
      <p style={css.p}><strong>Claude on the web and in the desktop app:</strong> Customize, Connectors, Add custom connector, with the address above. Without a key the two free tools work. For the others the key goes into &quot;Request headers&quot; as x-api-key; at Anthropic this is a beta that not every account has yet.</p>
      <p style={css.p}>Your key is a secret: do not put it into a file that you publish.</p>

      {/* Rate Limits */}
      <h2 style={css.h2} id="rate-limits">Rate Limits</h2>
      <table style={css.table}>
        <thead><tr><th style={css.th}>Tier</th><th style={css.th}>Limit</th><th style={css.th}>Headers</th></tr></thead>
        <tbody>
          <tr><td style={css.td}>Without a key</td><td style={css.td}>100 a minute for each visitor, and the hourly limits above</td><td style={css.td}>X-RateLimit-Limit, -Remaining, -Reset</td></tr>
          <tr><td style={css.td}>With a key</td><td style={css.td}>100 a minute for each key, and its daily limit</td><td style={css.td}>X-API-Key-Tier, -Remaining, -Daily-Limit</td></tr>
        </tbody>
      </table>

      {/* Error Codes */}
      <h2 style={css.h2} id="error-codes">Error Codes</h2>
      <table style={css.table}>
        <thead><tr><th style={css.th}>Code</th><th style={css.th}>Meaning</th></tr></thead>
        <tbody>
          <tr><td style={css.td}>200</td><td style={css.td}>Success</td></tr>
          <tr><td style={css.td}>400</td><td style={css.td}>Bad request — invalid address, txid, or parameters</td></tr>
          <tr><td style={css.td}>401</td><td style={css.td}>API key needed or not accepted. The answer says how to get one</td></tr>
          <tr><td style={css.td}>404</td><td style={css.td}>Not found — address/tx/block doesn&apos;t exist</td></tr>
          <tr><td style={css.td}>410</td><td style={css.td}>Not offered</td></tr>
          <tr><td style={css.td}>429</td><td style={css.td}>Too many calls. Retry-After says how long to wait</td></tr>
          <tr><td style={css.td}>500</td><td style={css.td}>Server error, or the source did not answer</td></tr>
          <tr><td style={css.td}>503</td><td style={css.td}>The source did not answer. It says nothing about the thing you asked for</td></tr>
        </tbody>
      </table>

      {/* Links */}
      <div style={{ marginTop: '48px', borderTop: '1px solid #222', paddingTop: '24px', textAlign: 'center' as const }}>
        <div style={{ display: 'flex', gap: '24px', justifyContent: 'center', flexWrap: 'wrap' as const }}>
          <Link href="/" style={css.link}>Home</Link>
          <Link href="/api/docs" style={css.link}>Interactive Docs</Link>
          <Link href="/dashboard" style={css.link}>Dashboard</Link>
          <a href="#mcp-server" style={css.link}>MCP</a>
        </div>
        <p style={{ color: '#444', fontSize: '12px', marginTop: '16px' }}>
          Built by <a href="https://aiindigo.com" style={css.link}>AI Indigo</a> · v5.0.0
        </p>
      </div>
    </div>
  );
}
