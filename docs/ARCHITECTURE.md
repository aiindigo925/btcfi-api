# Architecture

BTCFi is one [Next.js](https://nextjs.org) application in TypeScript: website, REST API and MCP server. It reads public sources, keeps small counters and saved data in Redis, and has no database and no Bitcoin node of its own. A Telegram bot runs next to it as a self-hosted bot process and uses the same API.

```
visitor, program, AI agent, bot
            |
      middleware           first lock: closed? known address? key? limit?
            |  signed pass, for this call only
      route handler        second lock: checks the pass, or the key itself
            |
      src/lib/*            reads the source, applies plain rules
            |
      public sources       mempool.space, CoinGecko, 1ML, ...
```

## The way of a request

1. **Closed or unknown?** `src/middleware.ts` answers 410 for closed addresses (`src/lib/offer.ts`), 404 for unknown ones and 405 for a wrong method (`src/lib/routes.ts`), before anything is counted.
2. **Who is it?** With an API key, the key is looked up by its hash. Without one, the visitor counts.
3. **Limits.** First the calls of this minute, then the daily limit of the key, or the hourly limit of the free read.
4. **Pass.** The middleware signs a pass for this method, this address and the next 60 seconds. A pass sent from outside is thrown away.
5. **Route.** It opens only with that pass, reads the source and answers. If the source does not answer, the caller gets an error, not a zero.

## Two locks

A framework can have holes, so no route relies on the middleware alone.

- **Data routes** are wrapped in `locked` (`src/lib/pass.ts`) and check the signed pass.
- **Routes with data of a key owner** (portfolios, alerts, webhooks) check the key again (`src/lib/require-key.ts`).
- **Scheduled jobs and the admin part** have secrets of their own and stay shut while a secret is not set.

A test keeps the list of addresses and the locked routes the same.

## API keys and limits

- A new key is shown once. We store its SHA-256 hash, a short preview, the tier and the counters.
- Counters live in Redis and count in one step, so many calls at once do not slip through.
- Limits: 100 calls a minute for a key or a visitor, a daily limit for each key, an hourly limit for each free read. Numbers: [API.md](API.md).
- If Redis does not answer, keys are not accepted and MCP tools do not run. Free reads go on, counted by each server for itself.

## Sources

| What | Source |
|---|---|
| Fees, mempool, blocks, transactions, addresses, mining, size of Lightning | [mempool.space](https://mempool.space) (blockstream.info as a second source for recent transactions) |
| Price | mempool.space; CoinGecko for more currencies |
| Lightning nodes and channels | [1ML](https://1ml.com) |
| Value on Bitcoin and chains around it | [DefiLlama](https://defillama.com) |
| Ethereum | public servers without a key, one after the other: PublicNode, dRPC, OnFinality (`src/lib/rpc.ts`; your own with `ETH_RPC_URL`) |
| Solana | the public server of Solana |

The analysis on top uses plain rules in `src/lib`, no AI model. The rule is described in the answer or in [API.md](API.md). For example, addresses are linked only when they paid together in one transaction, and the answer says that this can be wrong.

For Ethereum all values of one answer come from the same server. A refusal, a web page, a wrong chain or no answer within 4 seconds leads to the next one. All tries together take 15 seconds at most. Only read calls are made, and only with the address or transaction you asked for.

## MCP server

`POST /api/mcp`, Streamable HTTP, no sessions, 25 tools (`src/lib/mcp-tools.ts`). Every argument is checked before it goes into an address. A tool call runs inside the same process (`src/lib/mcp-call.ts`): first the middleware with the key of the caller, then the route with its second lock. So the same checks and limits count as for the REST API, and nothing is called over the network to reach ourselves. Two tools are free. The folder `mcp/` holds an older package that runs locally; it is out of date.

## Bot and channel

- [@BTC_Fi_Bot](https://t.me/BTC_Fi_Bot): a self-hosted bot process (`scripts/telegram-bot-webhook.ts`, commands in `src/lib/telegram-bot.ts`). It takes messages only with the secret that was agreed with Telegram and reads the public API.
- Scheduled jobs of the website look for large transactions every 15 minutes and post them to [@BTCFi_Whales](https://t.me/BTCFi_Whales), look at watched addresses every 10 minutes, and write a daily and a weekly post.

## Closed parts

Staking, zero-knowledge proofs, Runes, Ordinals, Solv, Taproot assets, market signals, names of address owners, risk and threat scores and Lightning fee estimates answer 410, because we could not stand behind the numbers. The switch is `OFFERED` in `src/lib/offer.ts`; some of the old code is still there.

Payments per call (x402) are built but switched off (`X402_ENABLED`).

## Folders

| Folder | What |
|---|---|
| `src/middleware.ts` | First lock |
| `src/app/api` | Routes |
| `src/app` | Pages: home, `/docs`, `/dashboard`, `/safe` |
| `src/lib` | Sources, rules, limits, keys, bot |
| `tests/security` | Tests with stand-ins; nothing leaves your computer |
| `public` | `openapi.json`, `llms.txt` |
| `examples` | `read-the-api.mjs`; older ones in `examples/closed` |
| `mcp`, `sdk` | Texts for the MCP lists; older local packages |
| `chrome-extension`, `hf-space` | Browser extension, small demo |
| `docs/old` | Older texts, no longer true in every point |
