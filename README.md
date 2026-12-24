# BTCFi API

**Bitcoin Intelligence API for AI Agents**

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-5.0.0-blue.svg)](https://github.com/aiindigo925/btcfi-api)

Live at [btcfi.aiindigo.com](https://btcfi.aiindigo.com) · Built by [AI Indigo](https://aiindigo.com) · [GitHub](https://github.com/aiindigo925/btcfi-api)

---

Bitcoin data and analysis for people, developers and AI agents: fees, mempool, addresses, transactions, blocks, Lightning, and simple reads for Ethereum and Solana. A few reads are free; everything else needs an API key. AI agents use the hosted MCP server or plain HTTP, and find the list at `/llms.txt`.

## Access

**Free, no key**, for each visitor and hour: fees, mempool, network and whales 180 each, fee queue 60, one address 30, counts of an address 20, `/api/v1/safe` 20.

**Everything else needs an API key.** Ask for one at https://aiindigo.com/contact and send it in the header `X-API-Key`. Each call counts on the daily limit of your key (a batch counts one for each item): free 100, Pro 1,000, Enterprise without a daily limit. Every key has 100 calls a minute.

```bash
curl https://btcfi.aiindigo.com/api/v1/fees
```

The answer (numbers only as an example, shortened):

```json
{
  "success": true,
  "fees": { "recommended": { "fastestFee": 12, "halfHourFee": 8, "hourFee": 5, "economyFee": 3, "minimumFee": 1 }, "unit": "sat/vB" },
  "estimate": { "typicalTxSize": 250, "fastest": { "satPerByte": 12, "totalSats": 3000, "usd": "..." } },
  "price": { "btcUsd": "...", "btcEur": "..." }
}
```

## Quick Start

**AI Agents (MCP), hosted, nothing to install:** `https://btcfi.aiindigo.com/api/mcp` (Streamable HTTP). Two tools are free, the others need a BTCFi API key in the header `X-API-Key`. In Claude Code:

```bash
claude mcp add --transport http btcfi https://btcfi.aiindigo.com/api/mcp --header "X-API-Key: btcfi_your_key"
```

Cursor, VS Code, Claude on the web and others: [mcp/README.md](mcp/README.md).

**From code** (plain HTTP, no package needed):
```js
const get = (path) => fetch(`https://btcfi.aiindigo.com${path}`, { headers: { 'X-API-Key': 'btcfi_your_key' } }).then((r) => r.json());

const { fees } = await get('/api/v1/fees');            // fees.recommended.fastestFee, in sat/vB
const { blocks } = await get('/api/v1/block/latest');  // blocks[0].height
const info = await get('/api/v1/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'); // info.balance.confirmed.btc
```

**Raw HTTP:**
```bash
# Free, limited
curl https://btcfi.aiindigo.com/api/v1/mempool

# With your key
curl -H "X-API-Key: btcfi_your_key" https://btcfi.aiindigo.com/api/v1/block/latest
```

**OpenAPI Spec:**
```
https://btcfi.aiindigo.com/openapi.json
```

## API Reference

The full list with every method and limit is in [docs/API.md](docs/API.md).

### Core Bitcoin Endpoints

| Endpoint | Description | Access |
|----------|-------------|-------|
| `GET /api/v1/fees` | Fee estimates (fastest, 30min, 1hr, economy) with USD values | free, 180 an hour |
| `GET /api/v1/mempool` | Mempool summary, tx count, size, fee histogram | free, 180 an hour |
| `GET /api/v1/address/{addr}` | Address balance, tx count, funded/spent stats | free, 30 an hour |
| `GET /api/v1/address/{addr}/utxos` | Unspent transaction outputs | API key |
| `GET /api/v1/address/{addr}/txs` | Transaction history | API key |
| `GET /api/v1/tx/{txid}` | Full transaction details | API key |
| `GET /api/v1/tx/{txid}/status` | Confirmation status | API key |
| `POST /api/v1/tx/broadcast` | Broadcast signed transaction | API key |
| `GET /api/v1/block/latest` | Latest blocks with details | API key |
| `GET /api/v1/block/{id}` | Block by height or hash | API key |
| `POST /api/v1/batch` | Balances and counts for up to 50 addresses each | API key |

### Intelligence Endpoints

| Endpoint | Description | Access |
|----------|-------------|-------|
| `GET /api/v1/intelligence/fees` | Fee rates in the queue of this moment, no forecast | free, 60 an hour |
| `GET /api/v1/intelligence/whales` | Large transactions in our sample | free, 180 an hour |
| `GET /api/v1/intelligence/activity/{addr}` | Counts of an address, no score | free, 20 an hour |
| `GET /api/v1/safe?addr=` | What 8 plain rules see in the last transactions | free, 20 an hour |
| `GET /api/v1/intelligence/patterns/{addr}` | The same: what 8 plain rules see in the last transactions | API key |
| `GET /api/v1/intelligence/network` | Waiting transactions, block times, fees, next difficulty change | free, 180 an hour |
| `GET /api/v1/intelligence/mempool-intel` | Waiting transactions by fee step | API key |
| `GET /api/v1/intelligence/mining` | Hashrate, difficulty, pools of 24 hours | API key |
| `GET /api/v1/intelligence/l2` | Value on Bitcoin and chains around it (DefiLlama) | API key |
| `GET /api/v1/intelligence/cluster/{addr}` | Addresses that paid together with this one | API key |
| `GET /api/v1/intelligence/graph/{addr}` | The same as nodes and edges; /svg for a picture | API key |
| `GET /api/v1/intelligence/consolidate/{addr}` | What joining the outputs of an address costs | API key |

### Cross-Chain Endpoints

**Ethereum (API key):**
| Endpoint | Description |
|----------|-------------|
| `GET /api/v1/eth/gas` | ETH gas prices |
| `GET /api/v1/eth/address/{addr}` | ETH address balance |
| `GET /api/v1/eth/tx/{hash}` | ETH transaction details |

**Solana (API key):**
| Endpoint | Description |
|----------|-------------|
| `GET /api/v1/sol/fees` | SOL priority fees |
| `GET /api/v1/sol/address/{addr}` | SOL address balance |

### Lightning Network Endpoints

| Endpoint | Description | Access |
|----------|-------------|-------|
| `GET /api/v1/lightning/node/{pubkey}` | Lightning node info | API key |
| `GET /api/v1/lightning/channels/{chanId}` | Channel details | API key |
| `GET /api/v1/intelligence/lightning` | Size of the Lightning network | API key |

### Portfolio Endpoints

| Endpoint | Description | Access |
|----------|-------------|-------|
| `POST /api/v1/portfolio` | Save a portfolio | API key |
| `GET /api/v1/portfolio/{userId}` | Get your own portfolio | API key |
| `GET /api/v1/portfolio/{userId}/analytics` | Analytics of your own portfolio | API key |
| `GET /api/v1/intelligence/portfolio/{addr}` | Balance and age of the coins of one address | API key |

### Alerts Endpoints

Rules can be saved, but nothing checks them by itself yet: no alert is sent.

| Endpoint | Description | Access |
|----------|-------------|-------|
| `GET /api/v1/alerts/rules` | List alert rules | API key |
| `POST /api/v1/alerts/rules` | Save an alert rule | API key |
| `DELETE /api/v1/alerts/rules/{id}` | Delete alert rule | API key |
| `GET /api/v1/alerts/history` | Alert trigger history | API key |

### Price Endpoints

| Endpoint | Description | Access |
|----------|-------------|-------|
| `GET /api/v1/price` | BTC price (USD and EUR; more currencies with `source=coingecko`) | API key |

### Live streams (a look every 15 to 20 seconds)

| Endpoint | Description | Access |
|----------|-------------|-------|
| `GET /api/v1/stream` | SSE: new blocks, fee changes, mempool surges | API key |
| `GET /api/v1/stream/whales` | SSE: whale transaction alerts (`?min=100` BTC) | API key |

### Agent Integration

| Endpoint | Description | Access |
|----------|-------------|-------|
| `GET /api/mcp` | MCP server info | free |
| `POST /api/mcp` | The MCP server, 25 tools | two tools free, others API key |
| `GET /llms.txt` | AI agent discovery file | free |
| `GET /api/v1/agent-skills` | Agent skill registry | free |

### System Endpoints

| Endpoint | Description | Access |
|----------|-------------|-------|
| `GET /api/health` | System health check | free |

## Free for Humans

**Free, no signup:**
- **[@BTC_Fi_Bot](https://t.me/BTC_Fi_Bot)** — commands and inline mode:
  `/address` `/alerts` `/block` `/digest` `/eth_addr` `/eth_gas` `/fees` `/help` `/l2` `/lightning` `/mempool` `/mining` `/network` `/portfolio` `/premium` `/price` `/risk` `/sol_addr` `/sol_fees` `/start` `/threat` `/tx` `/unwatch` `/watch` `/watchlist` `/whale`
- **[@BTCFi_Whales](https://t.me/BTCFi_Whales)** — Large transactions, a look every 15 minutes
- **[Web Dashboard](https://btcfi.aiindigo.com/dashboard)** — BTC price, fees, mempool, address lookup, large transactions

## Security

- API keys with a daily limit; a new key is stored only as a hash
- Two locks: middleware and route
- Limits for each visitor
- Portfolios, alerts and webhooks belong to one key
- Webhooks go only to outside addresses, over https
- Npm packages at least 7 days old, lock file checked

Report vulnerabilities: **security@aiindigo.com**. More: [docs/SECURITY.md](docs/SECURITY.md)

## Self-Hosted

Run the API locally for development or private deployment:

```bash
git clone https://github.com/aiindigo925/btcfi-api.git
cd btcfi-api
npm ci
cp .env.example .env.local   # then fill in your values
npm run dev              # Start on port 3001
```

Required environment variables:
- `UPSTASH_REDIS_REST_URL` — Redis connection for keys, limits and caching
- `UPSTASH_REDIS_REST_TOKEN` — Redis auth token
- `INTERNAL_API_KEY` — for the bot; also signs the pass between middleware and routes
- `ADMIN_API_KEY` — to give out API keys

Not required: `ETH_RPC_URL` — your own Ethereum server, asked before the public ones

## Documentation

| Doc | Description |
|-----|-------------|
| [docs/API.md](docs/API.md) | Every open address with method, access and limit |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How it is built |
| [docs/SECURITY.md](docs/SECURITY.md) | How it is protected, how to report a hole |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Rules, known gaps, ideas |
| [docs/old](docs/old) | Older texts, no longer true in every point |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | Version history |
| [NPM-SUPPLY-CHAIN-POLICY.md](NPM-SUPPLY-CHAIN-POLICY.md) | Supply chain security policy |

## Packages & Distribution

| Package | Description |
|---------|-------------|
| npm `@aiindigo/btcfi`, `@aiindigo/btcfi-mcp` | Older packages, out of date. Use plain HTTP or the hosted MCP server |
| [btcfi.aiindigo.com/api/mcp](mcp/README.md) | Hosted MCP server, 25 tools. The npm package `@aiindigo/btcfi-mcp` is an older local version |
| [MCP Registry](https://registry.modelcontextprotocol.io) | `io.github.aiindigo925/btcfi` |
| [Glama](https://glama.ai/mcp/servers) | MCP directory |
| [@BTC_Fi_Bot](https://t.me/BTC_Fi_Bot) | Telegram bot |
| [chrome-extension](chrome-extension/README.md) | Browser extension, not in a store |

## Contributing

We welcome contributions! See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## License

[MIT](LICENSE) — Copyright © 2026 [AI Indigo](https://aiindigo.com)

---

*No token. Just Bitcoin data. Ship > talk.* 🚀
