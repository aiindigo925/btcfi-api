# Security

## Report a hole

Write to **security@aiindigo.com**. Please do not open a public issue and do not publish details before a fix is out. Say what you did, what happened and what you expected; a short example helps. Test only with your own key and your own data, and do not overload the service.

## Which version

Only the newest version of `main` gets fixes. **If you run your own copy, use 5.0.0 (2026-12-24) or later:** older versions have known weaknesses in access checks, limits and webhook addresses. This is the number in the [changelog](CHANGELOG.md); the API and `package.json` still say 3.0.0.

## How it is protected

**Access.** Two locks: the middleware decides and signs a pass for one call, and the route opens only with it. Routes with your data check your key again. More in [ARCHITECTURE.md](ARCHITECTURE.md).

**API keys.** Since 5.0.0 a new key is stored only as a hash with a short preview, and it is shown once. We cannot tell you a lost key again. Send your key only in a header, never in an address. Secrets are compared in constant time.

**Limits.** By the minute for every key and visitor, by the day for each key, by the hour for free reads. The address of a visitor is used only for limits, never as proof of who somebody is.

**Your data.** Portfolios, alert rules and webhooks are stored under the hash of your key. Another key cannot read them, even if it knows the name.

**Webhooks.** Only https, and only to public addresses. The target is checked when you save it and again at the moment of sending, and redirects are not followed. Every message is signed with HMAC-SHA256 and your secret; check that signature.

**MCP server.** It never acts with a key of ours: a tool that needs a key uses yours. Arguments are checked before use. It never asks for a private key of a wallet, and neither does the API. Transactions are only passed on when you have signed them already.

**Telegram bot.** The self-hosted bot process takes messages only with the secret agreed with Telegram, is not open to the network directly, and does not start without that secret.

**Settings.** If a secret is missing, the part that needs it stays shut. Payments are off unless they are switched on.

**Packages.** Versions younger than 7 days are not installed, and the lock file is checked: [NPM-SUPPLY-CHAIN-POLICY.md](../NPM-SUPPLY-CHAIN-POLICY.md).

## Tests

```bash
npx tsc --noEmit
node --test --test-concurrency=1 tests/security/*.test.mjs
```

The tests build the app and attack it with stand-ins for all outside services. They need `redis-server`; nothing leaves your computer.
