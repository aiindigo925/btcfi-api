# BTCFi API — Changelog

Older entries describe their version as it was then. Much of what they name is closed today; see [API.md](API.md).

## v5.0.0 (2026-12-24)

From this version on the changelog, `package.json`, `/api/health`, `/api/v1` and `openapi.json` name the same number. In the first hours after the release some of them still said 3.0.0. The MCP server (3.1.0) and the older npm packages count for themselves.

**Only real data, access by API key, and a second lock on every route that needs a key. Several answers have changed: please read the first part if you use the API.**

### What changes for you

**Access**
- Everything except the free reads needs an API key. Ask at https://aiindigo.com/contact and send it in the header `X-API-Key`.
- Free without a key, for each visitor and hour: fees, mempool, network and whales 180 each, fee queue 60, one address 30, counts of an address 20, `/safe` 20.
- Keys work now; before, a mistake made the API refuse them. Daily limits: free 100, Pro 1,000, Enterprise none. Every key has 100 calls a minute.
- Payments per call (x402) are switched off.
- Portfolios, alerts and webhooks belong to the key that saved them.

**Closed, answer 410**
- Staking, zero-knowledge proofs, Runes, Ordinals, Solv, Taproot assets.
- Market signals: `mvrv`, `sopr`, `nupl`, `signal`, `history`, `hodl-waves`.
- Names of address owners (`entity`), risk scores (`risk`), threat levels (`security/threat`), Lightning fee estimates (`lightning/routing-fee`).
- The reason is the same for all: the numbers were estimates, fixed texts or not backed by a real source.

**New**
- `/api/v1/intelligence/activity/{addr}`: counts of an address, in place of the risk score.
- `/api/v1/intelligence/patterns/{addr}`: what 8 plain rules see, in place of the threat level.
- `/api/v1/safe` works for everybody and uses the same rules.

**Changed answers**

| Address | Gone | New or changed |
|---|---|---|
| `intelligence/fees` | `mempoolPressure`, `congestionLevel`; in `predictions`: `predictedFeeRate`, `confidence` | `blocksWaiting`, `rule`; in `predictions`: `blocks`, `feeRate`. It shows the queue now, no forecast |
| `intelligence/whales` | `signal`, `signalReason` | `pattern`, `patternText`: what the transaction looks like, no "buy" or "sell" |
| `intelligence/network` | `congestion`, `hashrateTrend`, `estimatedChange` | `mempool.blocksWaiting`, `expectedChangePercent` |
| `intelligence/mempool-intel` | `congestionScore`, `congestionLevel`, `confirmationPredictions`, `rbf`, `largeTxAlerts` | `mempool.blocksWaiting`, `largeAmongLast` |
| `intelligence/mining` | `difficulty.adjusted`, `difficulty.nextAdjustment` | `difficulty.expectedChangePercent`, `hashrate.hashesPerSecond` |
| `intelligence/lightning` | `capacityTrend` | `nodeCount`, `asOf` |
| `intelligence/l2` | `bridgeVolume`, `totalBridgeVolume` | `missing`: chains without an answer |
| `intelligence/consolidate` | `feeWindows`, `recommendation`, `savings` | `feeRates`, `joinNow`, `spendAllLaterUnjoined`, `spendOneLaterJoined`, `difference`, `note` |
| `intelligence/cluster`, `graph` | `confidence`, `entity`, `risk_score`; links by change, name or time | `rule` and the transactions. Only addresses that paid together are linked |
| `intelligence/portfolio` | cost basis and profit | `waitingUtxoCount` |
| `portfolio/{userId}/analytics` | `aggregateRisk`, `entityBreakdown` | `noAnswer`, `answeredAddresses` |
| `lightning/node`, `channels` | `uptimeEstimate`, amounts in dollars | |
| `tx/{txid}/status` | `confirmationLevel` | |
| `batch` | `risk` and `entity` are refused with 400 | `activity`; `kind` in each result |
| `health` | `uptime`, `endpoints` | |

- **No answer is no longer a zero.** If a source is away you get an error (often 503), and a single missing value is `null`.
- `block/latest` gives at most 15 blocks. Unknown currencies of `price` answer 404.
- Webhooks for a price need a `threshold`.

**MCP server:** 25 tools, each doing what it says. Tools for closed parts are gone. Renamed or replaced: `btcfi_fee_prediction` is `btcfi_fee_queue`, `btcfi_address_risk` is `btcfi_address_activity`, `btcfi_threat_analysis` is `btcfi_address_patterns`. Two tools are free, the others need your key.

**Bot**
- `/risk` shows counts and `/threat` shows patterns, both without a verdict.
- `/signal`, `/mvrv`, `/sopr`, `/nupl`, `/entity` and `/staking` say that this is not offered.
- `/network`, `/mining`, `/lightning`, `/l2`, `/eth_addr` and `/sol_addr` show the right fields. Messages about watched addresses work.
- `/digest` shows the present state; a daily message is not running, and neither are alerts for price, fees and large transactions.

**Channel and pages:** posts say what was seen and no longer compare amounts with cars or houses. `/safe` tells what the chain shows and gives no verdict.

**Fixed after the release:** tools of the MCP server that need a key answered with an error, also with a valid key. They work now.

**Ethereum:** the former source stopped answering, so `eth/gas`, `eth/address` and `eth/tx` gave errors. Three public sources are asked now, one after the other. If none answers you get 503, never a zero. `confirmations` counts the block of the transaction as the first. `/api/health` names the source that answered. One question takes 15 seconds at most.

**Prices:** the API names no prices for plans any more. `tierInfo.monthlyPrice` in `/api/v1/api-keys/me` stays and is `null` now, before it was a number. The dashboard shows no prices and no costs.

**Repository:** the built files of the older packages (`mcp/dist`, `sdk/dist`) are out. `npm ci` and then `npm run build` in `mcp` or `sdk` makes them.

### Security

- Every route that needs a key has a second lock and no longer relies on the middleware alone.
- New API keys are stored only as a hash.
- Limits count in one step, and saved data is separated by key.
- Webhook addresses are checked again at the moment of sending; redirects are not followed.
- The MCP server uses only the key of the caller.
- The bot does not start without its Telegram secret.
- **If you run your own copy, please update.** See [SECURITY.md](SECURITY.md).

### Packages

- Next.js 15.5.12 to 15.5.31, and newer versions of other packages with known weaknesses.
- `tsx` 4.21.0 is now a fixed dependency, for the bot process.
- All versions were at least 7 days old when they were taken.

### Docs

- All public texts were checked against the code, with instructions for the MCP server in Claude, Cursor and VS Code: [mcp/README.md](../mcp/README.md).
- New: [API.md](API.md), [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITY.md](SECURITY.md), [ROADMAP.md](ROADMAP.md). The earlier texts are in [old](old).

---

## v4.4.0 (2026-09-25)

### MarkdownV2 Escaping Overhaul (Telegram Bot)
- Global `replySafe(ctx, text, opts, cmdName)` wrapper on all 131 bot reply calls
- Automatic MarkdownV2→plain-text fallback: if Telegram rejects formatted text, retries without parse_mode
- `stripMdV2()` 3-step cleaner: strip unescaped `*_~` → unescape reserved chars → strip backticks
- `esc()` covers all 18 MarkdownV2-reserved characters
- Fixed 9 static templates with unescaped reserved chars (`-`, `=`, `>`, `|`, `!`, `(`, `)`, `.`)
- Escaped `c.score.toFixed(2)` in /signal with `esc()` (dynamic values contain `.`, `-`)
- Added `cmdName` parameter to all 35 MarkdownV2 reply calls (logs which command failed)
- Fixed 8 literal `\\n` strings in /portfolio help and /premium (now proper `\n`)
- Switched /alerts list from `PLAIN_FOOTER` to `FOOTER` (MarkdownV2-compatible)
- Fixed pre-existing 4-backslash templates (`\\\\` → `\\` in TS source)
- Process error handlers on webhook server (uncaughtException, unhandledRejection)
- PORT env override for webhook server

### Build Warnings Eliminated
- Upgraded Next.js 15.5.11 → 15.5.12 (aligned @next/swc-darwin-arm64)
- Replaced Node.js `crypto` module with Web Crypto API in `api-keys.ts` and `peac.ts` (Edge Runtime compatible)
- Switched `@upstash/redis` → `@upstash/redis/cloudflare` build (no `process.version` usage)
- `generatePEACReceipt()`, `generateApiKey()`, `hashKey()` now async (use `crypto.subtle`)
- Build compiles with zero user-facing warnings

### NPM Supply Chain Policy
- Added `NPM-SUPPLY-CHAIN-POLICY.md` — 7-day cooling period for all npm installs
- Lockfile validation: `package-lock=true`, `save-exact=true`

---

## v4.3.0 (2026-06-17)

### Telegram Bot — Local Webhook Server
- Bot now runs as a self-hosted bot process (`scripts/telegram-bot-webhook.ts`)

### Bot Now Free for Everyone
- Removed pro/free tier gating — all features available to all users
- No subscription checks, no tier restrictions

### 15+ New Bot Commands
- Expanded command set with new tools for BTCFi data access

### Bug Fixes
- Fixed MarkdownV2 `esc()` regex — character class was closing prematurely, dots were never escaped
- Fixed dotenv loading — now explicitly requires `.env.local` path
- Fixed ESM import hoisting — wrapped entry point in `async main()` for CJS compatibility

---

## v4.2.0 (2026-06-17)

### Multi-Currency Price
- CoinGecko integration: 38 fiat currencies via `/api/v1/price?source=coingecko`
- Single currency lookup: `/api/v1/price?currency=eur`
- Landing page shows 7 currencies in hero

### Telegram Bot Upgrades
- `/price` shows 7 currencies with flag emojis + inline buttons
- 40+ currencies expanded view grouped by region
- `/price <currency>` shortcut (e.g., `/price eur`)
- `/whale` improved with time-ago and emoji indicators
- Better error messages for invalid addresses
- Whale channel: relatable value comparisons

### Whale Channel
- Daily summary cron (9am UTC)
- Weekly whale report cron (Monday 9am UTC)
- Whale context: Tesla/homes/property comparisons

---

## v4.1.0 (2026-06-17)

**Address Cluster / Graph Analysis — heuristic-based address clustering.**

### New Endpoints
- `GET /api/v1/intelligence/cluster/{addr}` — Full cluster analysis with linked addresses, entity, risk score
- `GET /api/v1/intelligence/graph/{addr}` — Connection graph (nodes + edges) up to N hops
- `GET /api/v1/intelligence/graph/{addr}/svg` — SVG visualization of address graph

### New Features
- 4 clustering heuristics: Common Input Ownership, Optimal Change Detection, Entity Label, Temporal Proximity
- Redis caching with 10-minute TTL for graph and cluster results
- SVG graph renderer with concentric circle layout and color-coded edges
- Entity cluster lookup by name

### New MCP Tools
- `btcfi_cluster_analysis` — Analyze address cluster using heuristic methods
- `btcfi_address_graph` — Build connection graph up to N hops

---

## v4.0.0 (2026-02-14)

**Major release: Growth expansion — free viral tools, multi-chain, hosted MCP, wallet connect.**

### New Endpoints
- `GET /api/v1/eth/gas` — ETH gas prices in gwei + USD
- `GET /api/v1/eth/address/{addr}` — ETH balance + token balances
- `GET /api/v1/eth/tx/{hash}` — ETH transaction details + gas used
- `GET /api/v1/sol/fees` — SOL priority fees + TPS
- `GET /api/v1/sol/address/{addr}` — SOL balance + token accounts
- `GET /api/v1/safe` — Free address threat analysis (internal proxy)
- `POST /api/mcp` — Hosted MCP server (Streamable HTTP, zero-install)

### New Features
- "Is My Bitcoin Safe?" free page at `/safe` with SEO, Twitter share, risk visualization
- X/Twitter whale alert auto-posting via twitter-api-v2
- Dashboard wallet connection: Phantom (Solana), Coinbase Wallet, MetaMask (EVM)
- Portfolio tracker: `/watch`, `/unwatch`, `/watchlist`, `/alerts` Telegram commands
- Balance change alerts via Vercel Cron (every 10 min)
- Hosted MCP at `/api/mcp` — 27 tools accessible via URL (no npx needed)
- Chrome extension scaffold: Manifest V3 with price badge, whale alerts, address detection
- FutureTools AI badge on landing page
- Telegram bot expanded to 15 commands (+6: eth_gas, sol_fees, watch, unwatch, watchlist, alerts)

### Improvements
- Landing page: "Free for Humans" section, /safe hero link, hosted MCP config shown
- All docs updated for 33 endpoint count (28 BTC + 3 ETH + 2 SOL)
- 2 npm dependencies added: twitter-api-v2, @modelcontextprotocol/sdk

---

## v3.0.1 (2026-02-11)

**Distribution: npm packages, MCP Registry, Glama, Telegram bot activation.**

### Published
- `@aiindigo/btcfi@3.0.0` on npm
- `@aiindigo/btcfi-mcp@3.0.1` on npm
- MCP Registry: `io.github.aiindigo925/btcfi` on registry.modelcontextprotocol.io
- Glama: indexed at glama.ai/mcp/servers

### Activated
- Telegram bot [@BTC_Fi_Bot](https://t.me/BTC_Fi_Bot) — 9 commands + inline mode
  - `/price`, `/fees`, `/mempool`, `/address`, `/tx`, `/whale`, `/risk`, `/network`
  - Webhook at `/api/telegram/webhook` via grammY

### Fixed
- grammY `bot.init()` required before `handleUpdate()` in serverless environment
- Removed leaked MCP publisher tokens from git history

---

## v3.0.0 (2026-02-11)

**Major release: Full platform with ZK proofs, real-time streams, and human interfaces.**

### New Endpoints
- `POST /api/v1/zk/balance-proof` — Zero-knowledge balance range proof
- `POST /api/v1/zk/age-proof` — Zero-knowledge UTXO age proof
- `POST /api/v1/zk/membership` — Zero-knowledge set membership proof
- `POST /api/v1/zk/verify` — Verify any BTCFi ZK proof
- `GET /api/v1/stream` — Server-Sent Events for blocks, fees, mempool
- `GET /api/v1/stream/whales` — Real-time whale transaction alerts
- `GET /api/health` — System health check
- `GET /api/admin/revenue` — Revenue analytics (admin-only)

### New Features
- PEAC Protocol: cryptographic payment receipts at `/.well-known/peac.txt`
- x402 V2: CAIP-2 chain identifiers, Discovery extension
- Web dashboard at `/dashboard` (overview, address lookup, whale watch, fee calculator)
- Telegram bot: 9 commands + inline mode
- Chrome extension: price badge, whale alerts, address inspector
- Swagger UI interactive docs at `/api/docs`
- Vercel Cron health monitoring

### Improvements
- OpenAPI spec updated to 29 paths with full response schemas
- 3 security audits with 35+ bugs fixed
- Rate limit tier spoofing prevention
- SSE streams with proper CORS headers
- Cache policies per endpoint type

---

## v2.0.0 (2026-02-10)

**Solv Protocol integration, MCP server, SDK, and production deployment.**

### New Endpoints
- `GET /api/v1/solv/reserves` — SolvBTC multi-chain supply and TVL
- `GET /api/v1/solv/yield` — xSolvBTC APY and yield strategies
- `GET /api/v1/solv/liquidity` — Cross-chain liquidity distribution
- `GET /api/v1/solv/risk` — 5-factor risk assessment
- `GET /api/v1/block/latest` — Recent blocks

### New Packages
- `@aiindigo/btcfi` — TypeScript SDK with 28 methods
- `@aiindigo/btcfi-mcp` — MCP server with 27 tools

### New Features
- Multi-chain RPC layer with auto-failover
- Production landing page
- OpenAPI 3.1 specification
- Revenue analytics
- 5 agent cookbook examples

---

## v1.1.0 (2026-02-10)

**Security hardening and advanced features.**

### New Endpoints
- `GET /api/v1/intelligence/fees` — Fee prediction engine
- `GET /api/v1/intelligence/whales` — Whale transaction monitor
- `GET /api/v1/intelligence/risk/{addr}` — Address risk scoring
- `GET /api/v1/intelligence/network` — Network health dashboard
- `GET /api/v1/intelligence/consolidate/{addr}` — UTXO consolidation advisor
- `GET /api/v1/security/threat/{addr}` — YARA-pattern threat analysis
- `GET /api/v1/staking/status` — Staking tier check

### New Features
- Dual-facilitator x402: Base (Coinbase) + Solana (NLx402/PCEF)
- Encrypted responses (Curve25519 + XSalsa20-Poly1305)
- Wallet-based request signing with replay protection
- 8 YARA-style threat detection patterns
- Staking tiers with drip credit mechanics
- Comprehensive input validation
- Security headers (CSP, HSTS, X-Frame-Options)

---

## v1.0.0 (2026-02-10)

**Initial release: Core Bitcoin data API.**

### Endpoints
- `GET /api/v1` — API index
- `GET /api/v1/fees` — Current fee rates
- `GET /api/v1/mempool` — Mempool summary
- `GET /api/v1/address/{addr}` — Address balance and stats
- `GET /api/v1/address/{addr}/utxos` — Address UTXOs
- `GET /api/v1/address/{addr}/txs` — Transaction history
- `GET /api/v1/tx/{txid}` — Transaction details
- `GET /api/v1/tx/{txid}/status` — Confirmation status
- `POST /api/v1/tx/broadcast` — Broadcast raw transaction
- `GET /api/v1/block/{id}` — Block by height or hash

### Features
- x402 micropayment gating ($0.01–$0.05 per query)
- CORS for cross-origin agent access
- Rate limiting (100 req/min free tier)
- Error sanitization
