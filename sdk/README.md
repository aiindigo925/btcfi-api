# @aiindigo/btcfi

This is the source of a TypeScript client for the [BTCFi API](https://btcfi.aiindigo.com). **It is not published in this form.** The npm version 3.0.0 is older and out of date.

Use plain HTTP, it needs no package:

```js
const get = (path) => fetch(`https://btcfi.aiindigo.com${path}`, { headers: { 'X-API-Key': 'btcfi_your_key' } }).then((r) => r.json());

const { fees } = await get('/api/v1/fees');            // fees.recommended.fastestFee, in sat/vB
const { blocks } = await get('/api/v1/block/latest');  // blocks[0].height
const info = await get('/api/v1/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'); // info.balance.confirmed.btc
```

- A few reads are free without a key, everything else needs an API key: ask at https://aiindigo.com/contact
- All addresses: https://btcfi.aiindigo.com/docs, for programs https://btcfi.aiindigo.com/openapi.json
- AI agents: the hosted MCP server, https://btcfi.aiindigo.com/api/mcp

Before this source is published again: the types in `src/types.ts` must be brought in line with the answers of the API, and the parts marked `@deprecated` (closed with 410) taken out.

MIT, [AI Indigo](https://aiindigo.com)
