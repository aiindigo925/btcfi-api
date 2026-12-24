# BTCFi MCP server

Bitcoin data for AI agents: fees, blocks, addresses, transactions, simple reads of addresses and Lightning. 25 tools.

## Use it (hosted, nothing to install)

Address: `https://btcfi.aiindigo.com/api/mcp` (Streamable HTTP)

**Claude Code**, one line in the terminal:

```bash
claude mcp add --transport http btcfi https://btcfi.aiindigo.com/api/mcp --header "X-API-Key: btcfi_your_key"
```

**Claude Code for a project** (`.mcp.json`), and most other programs with an `mcpServers` list:

```json
{
  "mcpServers": {
    "btcfi": {
      "type": "http",
      "url": "https://btcfi.aiindigo.com/api/mcp",
      "headers": { "X-API-Key": "btcfi_your_key" }
    }
  }
}
```

**Cursor** (`~/.cursor/mcp.json`, or `.cursor/mcp.json` in a project):

```json
{
  "mcpServers": {
    "btcfi": {
      "url": "https://btcfi.aiindigo.com/api/mcp",
      "headers": { "X-API-Key": "btcfi_your_key" }
    }
  }
}
```

**VS Code** (`.vscode/mcp.json`; it asks for the key once):

```json
{
  "inputs": [
    { "type": "promptString", "id": "btcfi-key", "description": "BTCFi API key", "password": true }
  ],
  "servers": {
    "btcfi": {
      "type": "http",
      "url": "https://btcfi.aiindigo.com/api/mcp",
      "headers": { "X-API-Key": "${input:btcfi-key}" }
    }
  }
}
```

**Claude on the web and in the desktop app:** Customize, Connectors, Add custom connector, with the address above. Without a key the two free tools work. For the others the key goes into "Request headers" as `x-api-key`; at Anthropic this is a beta that not every account has yet.

Your key is a secret: do not put it into a file that you publish.

- Two tools are free and need no key: `btcfi_health` and `btcfi_api_index`. Limit per visitor: 10 calls a minute and 200 a day.
- All other tools need a BTCFi API key, in the header `X-API-Key` or as `Authorization: Bearer`. The daily limit of the plan of that key counts.
- A key: ask at https://aiindigo.com/contact

The server signs nothing and never asks for a private key of a wallet. Do not give it one.

## Tools

| Tool | What it does | Access |
|------|--------------|--------|
| `btcfi_get_fees` | Current Bitcoin fee rates with USD estimates. | BTCFi API key |
| `btcfi_get_mempool` | Bitcoin mempool summary: transaction count, size, fee histogram. | BTCFi API key |
| `btcfi_get_address` | Bitcoin address: balance, transaction count, received and spent. | BTCFi API key |
| `btcfi_get_utxos` | Unspent outputs (UTXOs) of a Bitcoin address. | BTCFi API key |
| `btcfi_get_address_txs` | Recent transactions of a Bitcoin address. | BTCFi API key |
| `btcfi_get_tx` | Details of a Bitcoin transaction. | BTCFi API key |
| `btcfi_get_tx_status` | Is a Bitcoin transaction confirmed, and in which block. | BTCFi API key |
| `btcfi_broadcast_tx` | Send a transaction that its owner has already signed to the Bitcoin network. This cannot be undone. Nothing is signed here and no keys are held. | BTCFi API key |
| `btcfi_get_block` | A Bitcoin block by height or hash. | BTCFi API key |
| `btcfi_get_latest_blocks` | The most recent Bitcoin blocks. | BTCFi API key |
| `btcfi_consolidation_advice` | What it costs now to join the unspent outputs of an address, against the size they would add to a later payment. | BTCFi API key |
| `btcfi_fee_queue` | Where fee rates stand in the queue of waiting transactions at this moment, for the next 6, 12, 24 and 36 blocks. No forecast. | BTCFi API key |
| `btcfi_whale_alert` | Large Bitcoin transactions seen recently. | BTCFi API key |
| `btcfi_address_activity` | Counts of a Bitcoin address: balance, transactions, unspent outputs, average inputs and outputs. No score and no verdict. | BTCFi API key |
| `btcfi_network_health` | Bitcoin network now: waiting transactions, block times, fees, blocks until the next difficulty change. | BTCFi API key |
| `btcfi_cluster_analysis` | Addresses that paid together with a Bitcoin address (inputs of the same transaction), with those transactions. They may have the same owner; joint payments break the rule. | BTCFi API key |
| `btcfi_address_graph` | The same links as nodes and edges, up to 5 steps and 60 addresses. | BTCFi API key |
| `btcfi_batch_query` | Balances and counts for many Bitcoin addresses in one call, at most 50 of each. Each address counts as one call. | BTCFi API key |
| `btcfi_address_patterns` | What 8 plain rules see in the last transactions of a Bitcoin address, such as change sent back to the same address. Says nothing about the owner. | BTCFi API key |
| `btcfi_lightning_node` | Lightning node: name, capacity, channels, peers (source: 1ML). | BTCFi API key |
| `btcfi_lightning_channel` | Lightning channel: both ends, capacity, fee settings (source: 1ML). | BTCFi API key |
| `btcfi_portfolio_get` | A portfolio that you saved with your own API key. | BTCFi API key |
| `btcfi_portfolio_analytics` | Balance and age of the coins over all addresses of a portfolio that you saved with your own API key. | BTCFi API key |
| `btcfi_health` | Does the BTCFi API work, and do its sources answer. | free, no key |
| `btcfi_api_index` | All addresses of the BTCFi API and what each one needs. | free, no key |

No tool gives a score or a verdict on an address or its owner. The link and pattern tools say what stands in the transactions.

## The npm package

`@aiindigo/btcfi-mcp` 3.0.1 is the older version that runs on your own computer, with its own list of 27 tools. Its automatic payment
does not work: it sends a payment without a signature, which is refused. Do not put the private key of a wallet in its settings. Use
the hosted server above.

## Links

- API: https://btcfi.aiindigo.com
- OpenAPI: https://btcfi.aiindigo.com/openapi.json
- Made by [AI Indigo](https://aiindigo.com)
