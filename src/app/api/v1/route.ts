import { NextRequest, NextResponse } from 'next/server';
import { getBlockHeight, getBtcPrice } from '@/lib/bitcoin';
import { getX402Status } from '@/lib/x402';
import { CONTACT, paymentsOn, priced } from '@/lib/offer';
import { TOOLS } from '@/lib/mcp-tools';

export async function GET(request: NextRequest) {
  let blockHeight: number | null = null; // null: the source did not answer
  let btcPrice: { USD: number; EUR: number } | null = null;

  [blockHeight, btcPrice] = await Promise.all([getBlockHeight().catch(() => null), getBtcPrice().catch(() => null)]);

  return NextResponse.json({
    success: true,
    api: {
      name: 'BTCFi API',
      version: '5.0.0',
      tagline: 'Bitcoin data for agents. No tokens. Just ship.',
      description: 'Bitcoin data and analysis for agents and developers',
      docs: '/api/docs',
      openapi: '/openapi.json',
      dashboard: '/dashboard',
    },
    live: {
      blockHeight,
      btcPrice,
    },
    endpoints: {
      // ── Phase 1: Core API ──
      fees: { url: '/api/v1/fees', method: 'GET', access: 'free 180 times an hour, more with an API key', status: 'live' },
      mempool: { url: '/api/v1/mempool', method: 'GET', access: 'free 180 times an hour, more with an API key', status: 'live' },
      address: {
        info: { url: '/api/v1/address/{addr}', method: 'GET', access: 'free 30 times an hour, more with an API key', status: 'live' },
        utxos: { url: '/api/v1/address/{addr}/utxos', method: 'GET', access: priced('$0.01'), status: 'live' },
        txs: { url: '/api/v1/address/{addr}/txs', method: 'GET', access: priced('$0.01'), status: 'live' },
      },
      tx: {
        get: { url: '/api/v1/tx/{txid}', method: 'GET', access: priced('$0.01'), status: 'live' },
        status: { url: '/api/v1/tx/{txid}/status', method: 'GET', access: priced('$0.01'), status: 'live' },
        broadcast: { url: '/api/v1/tx/broadcast', method: 'POST', access: priced('$0.05'), status: 'live' },
      },
      block: {
        latest: { url: '/api/v1/block/latest', method: 'GET', access: priced('$0.01'), status: 'live' },
        byId: { url: '/api/v1/block/{height_or_hash}', method: 'GET', access: priced('$0.01'), status: 'live' },
      },
      // ── Phase 2: Intelligence ──
      intelligence: {
        consolidate: { url: '/api/v1/intelligence/consolidate/{addr}', method: 'GET', access: priced('$0.02'), status: 'live' },
        feeQueue: { url: '/api/v1/intelligence/fees', method: 'GET', access: 'free 60 times an hour, more with an API key', status: 'live', description: 'Fee rates in the queue of this moment, no forecast' },
        whales: { url: '/api/v1/intelligence/whales', method: 'GET', access: 'free 180 times an hour, more with an API key', status: 'live' },
        activity: { url: '/api/v1/intelligence/activity/{addr}', method: 'GET', access: 'free 20 times an hour, more with an API key', status: 'live', description: 'Counts of an address, no score' },
        patterns: { url: '/api/v1/intelligence/patterns/{addr}', method: 'GET', access: priced('$0.02'), status: 'live', description: 'What 8 plain rules see in an address' },
        network: { url: '/api/v1/intelligence/network', method: 'GET', access: 'free 180 times an hour, more with an API key', status: 'live' },
        mining: { url: '/api/v1/intelligence/mining', method: 'GET', access: priced('$0.02'), status: 'live', description: 'Hashrate, difficulty, pools of 24 hours' },
        mempool: { url: '/api/v1/intelligence/mempool-intel', method: 'GET', access: priced('$0.02'), status: 'live', description: 'Fee steps of the waiting transactions' },
        lightning: { url: '/api/v1/intelligence/lightning', method: 'GET', access: priced('$0.02'), status: 'live', description: 'Size of the Lightning network' },
        l2: { url: '/api/v1/intelligence/l2', method: 'GET', access: priced('$0.02'), status: 'live', description: 'Value on Bitcoin and chains around it (DefiLlama)' },
        portfolio: { url: '/api/v1/intelligence/portfolio/{addr}', method: 'GET', access: priced('$0.03'), status: 'live', description: 'Balance and age of the coins of one address' },
        cluster: { url: '/api/v1/intelligence/cluster/{addr}', method: 'GET', access: priced('$0.02'), status: 'live', description: 'Addresses that paid together' },
        graph: { url: '/api/v1/intelligence/graph/{addr}', method: 'GET', access: priced('$0.03'), status: 'live' },
        graphSvg: { url: '/api/v1/intelligence/graph/{addr}/svg', method: 'GET', access: priced('$0.03'), status: 'live' },
      },
      price: { url: '/api/v1/price', method: 'GET', access: priced('$0.01'), status: 'live', description: 'BTC price; ?source=coingecko for more currencies' },
      eth: {
        gas: { url: '/api/v1/eth/gas', method: 'GET', access: priced('$0.01'), status: 'live' },
        address: { url: '/api/v1/eth/address/{addr}', method: 'GET', access: priced('$0.01'), status: 'live' },
        tx: { url: '/api/v1/eth/tx/{hash}', method: 'GET', access: priced('$0.01'), status: 'live' },
      },
      sol: {
        fees: { url: '/api/v1/sol/fees', method: 'GET', access: priced('$0.01'), status: 'live' },
        address: { url: '/api/v1/sol/address/{addr}', method: 'GET', access: priced('$0.01'), status: 'live' },
      },
      stream: {
        events: { url: '/api/v1/stream', method: 'GET', access: priced('$0.01'), status: 'live', description: 'SSE stream: new_block, fee_change, mempool_surge' },
        whales: { url: '/api/v1/stream/whales', method: 'GET', access: priced('$0.01'), status: 'live', description: 'SSE whale tx alerts. Query: ?min=100' },
      },
      safe: { url: '/api/v1/safe?addr={addr}', method: 'GET', access: 'free 20 times an hour, more with an API key', status: 'live', description: 'What 8 plain rules see, for the page /safe' },
      // ── Webhooks: can be registered and tested; nothing sends them by itself yet ──
      webhooks: {
        list: { url: '/api/v1/webhooks', method: 'GET', access: 'API key', status: 'live', description: 'List registered webhooks' },
        register: { url: '/api/v1/webhooks', method: 'POST', access: 'API key', status: 'live', description: 'Register a webhook. Not running yet: only the test call sends something' },
        delete: { url: '/api/v1/webhooks?id={id}', method: 'DELETE', access: 'API key', status: 'live', description: 'Remove a webhook' },
        test: { url: '/api/v1/webhooks/test', method: 'POST', access: 'API key', status: 'live', description: 'Fire test payload to webhook' },
      },
      // ── Batch Queries ──
      batch: {
        query: { url: '/api/v1/batch', method: 'POST', access: priced('$0.01 base'), status: 'live', description: 'Many addresses in one call: balances and counts. Each item counts as one call' },
      },
      // ── Lightning Insights ──
      lightning: {
        node: { url: '/api/v1/lightning/node/{pubkey}', method: 'GET', access: priced('$0.02'), status: 'live', description: 'Lightning node: name, capacity, channels, peers' },
        channel: { url: '/api/v1/lightning/channels/{chanId}', method: 'GET', access: priced('$0.02'), status: 'live', description: 'Channel: both ends, capacity, fee settings' },
      },
      // ── Portfolio V2 ──
      portfolioV2: {
        get: { url: '/api/v1/portfolio/{userId}', method: 'GET', access: 'API key', status: 'live', description: 'Get saved multi-address portfolio' },
        create: { url: '/api/v1/portfolio', method: 'POST', access: 'API key', status: 'live', description: 'Create or update portfolio (body: { userId, addresses[] })' },
        analytics: { url: '/api/v1/portfolio/{userId}/analytics', method: 'GET', access: priced('$0.03'), status: 'live', description: 'Balance and age of the coins over all addresses' },
      },
    },
    access: {
      header: 'X-API-Key',
      getKey: CONTACT,
      dailyCalls: { free: 100, pro: 1000, enterprise: 'unlimited' },
    },
    ...(paymentsOn() ? { x402: getX402Status() } : {}),
    mcp: {
      status: 'live',
      url: '/api/mcp',
      transport: 'streamable-http',
      tools: TOOLS.length,
    },
    _meta: {
      source: ['mempool.space', 'CoinGecko', '1ML', 'DefiLlama', 'public Ethereum and Solana nodes'],
      builder: 'AI Indigo',
      philosophy: 'No tokens. Product is the value. Ship > talk.',
      llmsTxt: '/llms.txt',
      agentSkills: '/api/v1/agent-skills',
    },
  });
}
