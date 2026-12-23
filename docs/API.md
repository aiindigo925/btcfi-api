# API

Base address: `https://btcfi.aiindigo.com`. Every open address is listed here; a test compares this list with the code.
The most used addresses for programs: [openapi.json](https://btcfi.aiindigo.com/openapi.json). A page to try them: [/api/docs](https://btcfi.aiindigo.com/api/docs).

## Access

- **free, N an hour**: works without a key, N calls an hour for each visitor. With a key there is no hourly limit, and the call counts on the key.
- **API key**: ask for one at https://aiindigo.com/contact and send it in the header `X-API-Key`, or as `Authorization: Bearer`.
- **free**: no key needed.

Each key has a daily limit: free 100 calls, Pro 1,000, Enterprise without one. The day ends at 00:00 UTC. On top, every key and every visitor without a key has 100 calls a minute.

## Bitcoin

| Method | Address | Access | What you get |
|---|---|---|---|
| GET | `/api/v1/fees` | free, 180 an hour | Fee rates now, with the cost of a 250 vB payment in dollars |
| GET | `/api/v1/mempool` | free, 180 an hour | Waiting transactions: count, size, fee histogram, a few recent ones |
| GET | `/api/v1/price` | API key | Bitcoin price in USD and EUR. `source=coingecko` for more currencies, `currency=` for one |
| GET | `/api/v1/block/latest` | API key | The latest blocks. `limit` 1 to 15, default 5 |
| GET | `/api/v1/block/{id}` | API key | One block by height or hash |
| GET | `/api/v1/address/{addr}` | free, 30 an hour | Balance, number of transactions, received and spent outputs |
| GET | `/api/v1/address/{addr}/utxos` | API key | Unspent outputs |
| GET | `/api/v1/address/{addr}/txs` | API key | Recent transactions. `limit` 1 to 50, default 10 |
| GET | `/api/v1/tx/{txid}` | API key | One transaction |
| GET | `/api/v1/tx/{txid}/status` | API key | Is it confirmed, and in which block |
| POST | `/api/v1/tx/broadcast` | API key | Send a transaction that is already signed. This cannot be undone |
| POST | `/api/v1/batch` | API key | Many addresses in one call: `addresses` for balances, `activity` for counts. At most 50 of each; every address counts as one call |

## Analysis by plain rules

| Method | Address | Access | What you get |
|---|---|---|---|
| GET | `/api/v1/safe` | free, 20 an hour | What 8 plain rules see in the last transactions of an address (`?addr=`). No verdict |
| GET | `/api/v1/intelligence/fees` | free, 60 an hour | Fee rates in the queue of this moment for the next 6, 12, 24 and 36 blocks. No forecast |
| GET | `/api/v1/intelligence/whales` | free, 180 an hour | Large transactions in our sample. `min` in BTC, default 10 |
| GET | `/api/v1/intelligence/network` | free, 180 an hour | Waiting transactions, block times, fees, next difficulty change |
| GET | `/api/v1/intelligence/mempool-intel` | API key | Waiting transactions by fee step, large ones among the last |
| GET | `/api/v1/intelligence/mining` | API key | Hashrate, difficulty, and the pools of the last 24 hours |
| GET | `/api/v1/intelligence/lightning` | API key | Size of the Lightning network, largest nodes |
| GET | `/api/v1/intelligence/l2` | API key | Value on Bitcoin and chains around it |
| GET | `/api/v1/intelligence/activity/{addr}` | free, 20 an hour | Counts of an address: transactions, unspent outputs, balance. No score |
| GET | `/api/v1/intelligence/patterns/{addr}` | API key | The same 8 rules as `/api/v1/safe` |
| GET | `/api/v1/intelligence/cluster/{addr}` | API key | Addresses that paid together with this one, with the transactions |
| GET | `/api/v1/intelligence/graph/{addr}` | API key | The same links as nodes and edges. `depth` 1 to 5, default 2 |
| GET | `/api/v1/intelligence/graph/{addr}/svg` | API key | The same as a picture. `depth` 1 to 3, default 2 |
| GET | `/api/v1/intelligence/consolidate/{addr}` | API key | What joining the unspent outputs of an address costs now |
| GET | `/api/v1/intelligence/portfolio/{addr}` | API key | Balance and age of the coins of one address |

## Lightning

| Method | Address | Access | What you get |
|---|---|---|---|
| GET | `/api/v1/lightning/node/{pubkey}` | API key | One Lightning node |
| GET | `/api/v1/lightning/channels/{chanId}` | API key | One Lightning channel |

## Ethereum and Solana

| Method | Address | Access | What you get |
|---|---|---|---|
| GET | `/api/v1/eth/gas` | API key | Gas price, base fee, priority fee |
| GET | `/api/v1/eth/address/{addr}` | API key | ETH balance, number of sent transactions |
| GET | `/api/v1/eth/tx/{hash}` | API key | One Ethereum transaction |
| GET | `/api/v1/sol/fees` | API key | Priority fees of recent slots |
| GET | `/api/v1/sol/address/{addr}` | API key | SOL balance, token accounts |

## Live streams

| Method | Address | Access | What you get |
|---|---|---|---|
| GET | `/api/v1/stream` | API key | Server-sent events: blocks, fees, mempool. A look every 15 seconds, at most 5 minutes for one connection |
| GET | `/api/v1/stream/whales` | API key | Server-sent events: large transactions. A look every 20 seconds, `min` in BTC, default 100, at most 5 minutes |

## Your own data

These need an API key. What you save belongs to your key; no other key can read it. The marketplace is the exception: its entries are public.

**Alert rules and webhooks can be saved, but nothing checks or sends them by itself yet.** Only the test call sends a message.

| Method | Address | Access | What you get |
|---|---|---|---|
| POST | `/api/v1/portfolio` | API key | Save a portfolio: `userId` (a name of your choice) and `addresses`, at most 100 |
| GET | `/api/v1/portfolio/{userId}` | API key | A portfolio that you saved |
| GET | `/api/v1/portfolio/{userId}/analytics` | API key | Balance and age of the coins over its addresses; names the ones without an answer |
| GET | `/api/v1/alerts/rules` | API key | Your alert rules |
| POST | `/api/v1/alerts/rules` | API key | Save a rule. At most 5 (free), 25 (Pro) or 100 (Enterprise) |
| DELETE | `/api/v1/alerts/rules/{id}` | API key | Delete a rule |
| POST | `/api/v1/alerts/rules/{id}` | API key | Also deletes the rule, for clients that cannot send DELETE |
| GET | `/api/v1/alerts/history` | API key | When your rules were met |
| GET | `/api/v1/alerts` | API key | Simple alerts, older form. They are kept for 24 hours |
| POST | `/api/v1/alerts` | API key | Save a simple alert |
| DELETE | `/api/v1/alerts` | API key | Delete a simple alert, `?id=` |
| GET | `/api/v1/webhooks` | API key | Your webhooks |
| POST | `/api/v1/webhooks` | API key | Save a webhook: `url` (https), `triggers`, `secret`. At most 10 |
| DELETE | `/api/v1/webhooks` | API key | Delete a webhook, `?id=` |
| POST | `/api/v1/webhooks/test` | API key | Send a test message to your webhooks |
| GET | `/api/v1/api-keys/me` | API key | Your key: limit, use, history |
| POST | `/api/v1/marketplace` | API key | Add an entry to the public list, at most 10 a day |

## General

| Method | Address | Access | What you get |
|---|---|---|---|
| GET | `/api/v1` | free | Index of the API |
| GET | `/api/health` | free | Does the API work, do its sources answer |
| GET | `/api/docs` | free | Page to try the API |
| GET | `/api/v1/agent-skills` | free | List of what an agent can ask. `category`, `tag`, `search`, `format` |
| GET | `/api/v1/marketplace` | free | The public list |
| GET | `/api/mcp` | free | Facts about the MCP server |
| POST | `/api/mcp` | free | The MCP server (Streamable HTTP), 25 tools, two of them free |

The free tools of the MCP server have limits of their own: 10 calls a minute and 200 a day for each visitor. See [mcp/README.md](../mcp/README.md).

## Answers without data

| Code | Meaning |
|---|---|
| 400 | Something in the request is wrong; the text says what |
| 401 | An API key is needed, or yours was not accepted |
| 404 | No such address, or the source does not know it |
| 405 | Not with this method |
| 410 | Closed, see below |
| 429 | A limit is used up. `Retry-After` or `resetAt` says when it goes on |
| 500, 503 | We or the source could not answer. It says nothing about the thing you asked for |

A value that the source does not give is `null`, never 0.

## Closed (410)

We could not stand behind these answers: they were estimates, fixed texts or not backed by a real source. They stay closed until that changes.

- `/api/v1/intelligence/mvrv`
- `/api/v1/intelligence/sopr`
- `/api/v1/intelligence/nupl`
- `/api/v1/intelligence/signal`
- `/api/v1/intelligence/history`
- `/api/v1/intelligence/hodl-waves`
- `/api/v1/intelligence/entity`
- `/api/v1/intelligence/risk`
- `/api/v1/staking`
- `/api/v1/zk`
- `/api/v1/runes`
- `/api/v1/ordinals`
- `/api/v1/solv`
- `/api/v1/security`
- `/api/v1/taproot`
- `/api/v1/lightning/routing-fee`
