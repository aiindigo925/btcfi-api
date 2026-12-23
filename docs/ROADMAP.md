# Roadmap

No dates and no promises. What works today is in [API.md](API.md), what changed in [CHANGELOG.md](CHANGELOG.md).

## Rules we keep

- **Only real data.** A closed part comes back only when its numbers have a real source, or its proof is a real proof. Until then it answers 410.
- **Plain rules are called plain rules.** No verdicts about people or addresses.
- **A few reads stay free.** Keys are given out on request.
- **No token.**

## Known gaps

- Alert rules and webhooks can be saved, but nothing checks or sends them by itself.
- The npm packages `@aiindigo/btcfi` and `@aiindigo/btcfi-mcp` are out of date. Use plain HTTP or the hosted MCP server.
- The types in `sdk/` do not fit all answers.

## Ideas, not decided

- Start the sending of alerts and webhooks.
- A new SDK, made from the OpenAPI file.
- The browser extension in the Chrome Web Store.
- Our own Bitcoin node as a source.
- Payments per call (x402), which are built but switched off.

An idea of yours? Open an issue.
