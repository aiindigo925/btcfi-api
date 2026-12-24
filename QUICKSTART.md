# BTCFi API — Quickstart

Bitcoin data for agents. No tokens. Just ship.

## For Humans (Free)

No signup needed.

- **Telegram Bot:** [@BTC_Fi_Bot](https://t.me/BTC_Fi_Bot) — `/price`, `/fees`, `/mempool`, `/address`, `/tx`, `/whale`, `/risk`, `/network`, `/help` and more, also inline
- **Whale Alerts:** [@BTCFi_Whales](https://t.me/BTCFi_Whales) — Large transactions, a look every 15 minutes
- **Dashboard:** [btcfi.aiindigo.com/dashboard](https://btcfi.aiindigo.com/dashboard) — Live overview, address lookup, fee calculator

## MCP (hosted, nothing to install)

Two tools are free, the others need a BTCFi API key (ask at https://aiindigo.com/contact):

```bash
# Claude Code
claude mcp add --transport http btcfi https://btcfi.aiindigo.com/api/mcp --header "X-API-Key: btcfi_your_key"
```

Cursor, VS Code, Claude on the web and others: [mcp/README.md](mcp/README.md).

With a key, ask Claude: *"What are current Bitcoin fees?"*

## From code

```js
const get = (path) => fetch(`https://btcfi.aiindigo.com${path}`, { headers: { 'X-API-Key': 'btcfi_your_key' } }).then((r) => r.json());

const { fees } = await get('/api/v1/fees');            // fees.recommended.fastestFee, in sat/vB
const { blocks } = await get('/api/v1/block/latest');  // blocks[0].height
const info = await get('/api/v1/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'); // info.balance.confirmed.btc
```

## curl

```bash
# Free, limited for each visitor
curl https://btcfi.aiindigo.com/api/health
curl https://btcfi.aiindigo.com/api/v1/fees

# Everything else needs an API key, ask at https://aiindigo.com/contact
curl -H "X-API-Key: btcfi_your_key" https://btcfi.aiindigo.com/api/v1/block/latest
```

What is free and what needs a key: [docs/API.md](docs/API.md).

## Links

- All addresses: [docs/API.md](docs/API.md)
- API index: https://btcfi.aiindigo.com/api/v1
- OpenAPI Spec: https://btcfi.aiindigo.com/openapi.json
- MCP: `https://btcfi.aiindigo.com/api/mcp`
- Security: [docs/SECURITY.md](docs/SECURITY.md)

---

*Built by AI Indigo. No rugs. Just ships.*
