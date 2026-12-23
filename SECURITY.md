# Security

Report a weakness: **security@aiindigo.com**. Please not in a public issue.

State of 2026-12-24.

- **Access.** The middleware (`src/middleware.ts`) checks the API key or the free limit and signs a pass for this one call. Every route behind the wall (`src/lib/routes.ts`) opens only with that pass (`src/lib/pass.ts`). A way around the middleware brings no pass.
- **API keys.** AI Indigo gives them out. Only the hash is stored. The daily limit is one counter in one step, so many calls at once do not get through.
- **Data of people.** Portfolios, alerts and webhooks are stored under the hash of the key and are checked again in the route.
- **Webhooks** go over https to outside addresses only. The address is checked when it is used, not only when it is saved, and no redirect is followed. They are signed (HMAC-SHA256). Nothing sends them by itself yet; only the test call does.
- **Limits** count in Redis. When Redis does not answer, each server counts for itself; API keys and the MCP server are closed then.
- **Secrets** are compared in constant time. Cron, admin and Telegram routes are closed while their secret is missing.
- **Telegram bot** on our own computer listens on 127.0.0.1 only and does not start without its secret.
- **Crypto payments** are switched off (`src/lib/offer.ts`).
- **Packages** at least 7 days old, see [NPM-SUPPLY-CHAIN-POLICY.md](NPM-SUPPLY-CHAIN-POLICY.md).

Tests: `node --test --test-concurrency=1 tests/security/*.test.mjs` (needs `redis-server`; nothing leaves the computer).
