/**
 * BTCFi Agent Skills Package — Agent Discovery Layer
 *
 * Defines machine-readable "skills" that AI agents can discover and invoke.
 * Each skill maps to one or more API endpoints, with metadata about
 * parameters, pricing, and capabilities.
 *
 * This file is served at /api/v1/agent-skills and can be consumed
 * by MCP servers, agent frameworks, and LLM tool routers.
 */

import { FREE_READS } from '@/lib/free-tier-middleware';
import { closedText, CONTACT, paymentsOn } from '@/lib/offer';
import { NextResponse } from 'next/server';

interface AgentSkill {
  /** Unique skill identifier (kebab-case) */
  id: string;
  /** Human-readable name */
  name: string;
  /** What this skill does — 1-2 sentences */
  description: string;
  /** Skill category for grouping */
  category: 'core' | 'intelligence' | 'security' | 'btcfi' | 'zk' | 'stream' | 'cross-chain';
  /** Required parameters */
  params: Array<{
    name: string;
    type: 'string' | 'number' | 'boolean';
    required: boolean;
    description: string;
    /** For enum params */
    enum?: string[];
  }>;
  /** API endpoint(s) this skill maps to */
  endpoints: Array<{
    method: 'GET' | 'POST';
    path: string;
  }>;
  /** Cost in USDC per invocation */
  price: number;
  /** Example usage prompt for LLMs */
  examplePrompt: string;
  /** Tags for semantic search */
  tags: string[];
}

/**
 * Complete skill registry for BTCFi API.
 * Agents can discover available capabilities via GET /api/v1/agent-skills.
 */
const ALL_SKILLS: AgentSkill[] = [
  // ── Core Bitcoin ──
  {
    id: 'btc-fees',
    name: 'Bitcoin Fee Estimation',
    description: 'Get current Bitcoin fee rates with USD cost estimates for fast, medium, and economy transactions.',
    category: 'core',
    params: [],
    endpoints: [{ method: 'GET', path: '/api/v1/fees' }],
    price: 0.01,
    examplePrompt: 'What are the current Bitcoin transaction fees?',
    tags: ['fees', 'cost', 'transaction', 'bitcoin', 'mempool'],
  },
  {
    id: 'btc-mempool',
    name: 'Mempool Analysis',
    description: 'Get mempool summary including transaction count, total size, fee histogram, and recent transactions.',
    category: 'core',
    params: [],
    endpoints: [{ method: 'GET', path: '/api/v1/mempool' }],
    price: 0.01,
    examplePrompt: 'Show me the current Bitcoin mempool state.',
    tags: ['mempool', 'pending', 'transactions', 'congestion', 'bitcoin'],
  },
  {
    id: 'btc-address-info',
    name: 'Address Lookup',
    description: 'Get Bitcoin address balance, transaction count, funded/spent stats from both chain and mempool.',
    category: 'core',
    params: [
      { name: 'addr', type: 'string', required: true, description: 'Bitcoin address (legacy, segwit, or taproot)' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/address/{addr}' }],
    price: 0.01,
    examplePrompt: 'What is the balance of this address?',
    tags: ['address', 'balance', 'bitcoin', 'wallet', 'lookup'],
  },
  {
    id: 'btc-address-utxos',
    name: 'UTXO Enumeration',
    description: 'List all unspent transaction outputs for a Bitcoin address, essential for transaction construction.',
    category: 'core',
    params: [
      { name: 'addr', type: 'string', required: true, description: 'Bitcoin address' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/address/{addr}/utxos' }],
    price: 0.01,
    examplePrompt: 'List the UTXOs for address bc1q...',
    tags: ['utxo', 'unspent', 'transaction-construction', 'bitcoin'],
  },
  {
    id: 'btc-address-txs',
    name: 'Address Transaction History',
    description: 'Get the transaction history for a Bitcoin address.',
    category: 'core',
    params: [
      { name: 'addr', type: 'string', required: true, description: 'Bitcoin address' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/address/{addr}/txs' }],
    price: 0.01,
    examplePrompt: 'Show recent transactions for this Bitcoin address.',
    tags: ['transactions', 'history', 'address', 'bitcoin'],
  },
  {
    id: 'btc-transaction',
    name: 'Transaction Details',
    description: 'Get full details for a Bitcoin transaction including inputs, outputs, fees, and confirmation status.',
    category: 'core',
    params: [
      { name: 'txid', type: 'string', required: true, description: 'Transaction ID (txid)' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/tx/{txid}' }],
    price: 0.01,
    examplePrompt: 'Show details for transaction abc123...',
    tags: ['transaction', 'details', 'bitcoin', 'txid'],
  },
  {
    id: 'btc-transaction-status',
    name: 'Transaction Confirmation Status',
    description: 'Check if a Bitcoin transaction is confirmed and how many confirmations it has.',
    category: 'core',
    params: [
      { name: 'txid', type: 'string', required: true, description: 'Transaction ID' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/tx/{txid}/status' }],
    price: 0.01,
    examplePrompt: 'Is this transaction confirmed?',
    tags: ['transaction', 'confirmation', 'status', 'bitcoin'],
  },
  {
    id: 'btc-broadcast',
    name: 'Broadcast Transaction',
    description: 'Broadcast a signed Bitcoin transaction to the network. This is a write operation.',
    category: 'core',
    params: [
      { name: 'txHex', type: 'string', required: true, description: 'Signed transaction hex' },
    ],
    endpoints: [{ method: 'POST', path: '/api/v1/tx/broadcast' }],
    price: 0.05,
    examplePrompt: 'Broadcast this signed transaction.',
    tags: ['broadcast', 'send', 'transaction', 'bitcoin', 'write'],
  },
  {
    id: 'btc-latest-blocks',
    name: 'Latest Blocks',
    description: 'Get the most recent Bitcoin blocks with height, hash, timestamp, and tx count.',
    category: 'core',
    params: [
      { name: 'limit', type: 'number', required: false, description: 'Number of blocks (default 10)' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/block/latest' }],
    price: 0.01,
    examplePrompt: 'Show me the latest Bitcoin blocks.',
    tags: ['blocks', 'latest', 'blockchain', 'bitcoin'],
  },
  {
    id: 'btc-block',
    name: 'Block Lookup',
    description: 'Get details for a specific Bitcoin block by height or hash.',
    category: 'core',
    params: [
      { name: 'id', type: 'string', required: true, description: 'Block height or hash' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/block/{id}' }],
    price: 0.01,
    examplePrompt: 'Get block 850000.',
    tags: ['block', 'height', 'hash', 'bitcoin'],
  },

  // ── Intelligence ──
  {
    id: 'intel-whales',
    name: 'Whale Transaction Detection',
    description: 'Large Bitcoin transactions in the mempool and the last block, with what is seen in them: inputs merged, spread over many outputs, or moved to one.',
    category: 'intelligence',
    params: [],
    endpoints: [{ method: 'GET', path: '/api/v1/intelligence/whales' }],
    price: 0.02,
    examplePrompt: 'Are there any large Bitcoin transactions happening right now?',
    tags: ['whales', 'large-transactions', 'intelligence', 'mempool'],
  },
  // ── Streams ──
  {
    id: 'stream-events',
    name: 'Block & Mempool Stream',
    description: 'SSE stream of new blocks, fee changes, and mempool surge events.',
    category: 'stream',
    params: [],
    endpoints: [{ method: 'GET', path: '/api/v1/stream' }],
    price: 0.01,
    examplePrompt: 'Subscribe to Bitcoin events.',
    tags: ['stream', 'sse', 'blocks', 'mempool'],
  },
  {
    id: 'stream-whales',
    name: 'Whale Alert Stream',
    description: 'SSE stream of whale transaction alerts with configurable minimum BTC threshold.',
    category: 'stream',
    params: [
      { name: 'min', type: 'number', required: false, description: 'Minimum BTC amount (default 100)' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/stream/whales' }],
    price: 0.01,
    examplePrompt: 'Stream whale transactions over 100 BTC.',
    tags: ['stream', 'whales', 'sse', 'alerts'],
  },

  // ── Cross-Chain ──
  {
    id: 'batch-query',
    name: 'Batch Query',
    description: 'Balances and counts for several Bitcoin addresses in one request. Max 50 items.',
    category: 'core',
    params: [
      { name: 'addresses', type: 'string', required: false, description: 'JSON array of Bitcoin addresses: balances' },
      { name: 'activity', type: 'string', required: false, description: 'JSON array of Bitcoin addresses: counts (transactions, unspent outputs)' },
    ],
    endpoints: [{ method: 'POST', path: '/api/v1/batch' }],
    price: 0.01,
    examplePrompt: 'Look up the balances of these Bitcoin addresses at once.',
    tags: ['batch', 'bulk', 'multi-address'],
  },
  {
    id: 'eth-gas',
    name: 'Ethereum Gas Prices',
    description: 'Get current Ethereum gas prices (gwei) now: gas price, base fee, max fee, priority fee.',
    category: 'cross-chain',
    params: [],
    endpoints: [{ method: 'GET', path: '/api/v1/eth/gas' }],
    price: 0.01,
    examplePrompt: 'What are the current ETH gas prices?',
    tags: ['ethereum', 'gas', 'gwei', 'fees', 'cross-chain'],
  },
  {
    id: 'eth-address',
    name: 'Ethereum Address Balance',
    description: 'Get ETH balance and number of sent transactions of an Ethereum address.',
    category: 'cross-chain',
    params: [
      { name: 'addr', type: 'string', required: true, description: 'Ethereum address' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/eth/address/{addr}' }],
    price: 0.01,
    examplePrompt: 'What is the ETH balance of this address?',
    tags: ['ethereum', 'address', 'balance', 'cross-chain'],
  },
  {
    id: 'eth-transaction',
    name: 'Ethereum Transaction Details',
    description: 'Get details for an Ethereum transaction by hash.',
    category: 'cross-chain',
    params: [
      { name: 'hash', type: 'string', required: true, description: 'Transaction hash' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/eth/tx/{hash}' }],
    price: 0.01,
    examplePrompt: 'Show details for this ETH transaction.',
    tags: ['ethereum', 'transaction', 'details', 'cross-chain'],
  },
  {
    id: 'sol-fees',
    name: 'Solana Priority Fees',
    description: 'Get the priority fees paid in recent Solana slots (median and upper quarter).',
    category: 'cross-chain',
    params: [],
    endpoints: [{ method: 'GET', path: '/api/v1/sol/fees' }],
    price: 0.01,
    examplePrompt: 'What are the Solana priority fees right now?',
    tags: ['solana', 'fees', 'priority', 'cross-chain'],
  },
  {
    id: 'sol-address',
    name: 'Solana Address Balance',
    description: 'Get SOL balance for a Solana address.',
    category: 'cross-chain',
    params: [
      { name: 'addr', type: 'string', required: true, description: 'Solana address' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/sol/address/{addr}' }],
    price: 0.01,
    examplePrompt: 'What is the SOL balance of this address?',
    tags: ['solana', 'address', 'balance', 'cross-chain'],
  },
  // ── What can be read from the chain, by plain rules ──
  {
    id: 'intel-fee-queue',
    name: 'Fee queue',
    description: 'Fee rates in the queue of this moment for the next 6, 12, 24 and 36 blocks. No forecast.',
    category: 'intelligence',
    params: [],
    endpoints: [{ method: 'GET', path: '/api/v1/intelligence/fees' }],
    price: 0.02,
    examplePrompt: 'Which fee puts me into the next 6 blocks?',
    tags: ['fees', 'queue', 'mempool'],
  },
  {
    id: 'intel-address-activity',
    name: 'Address counts',
    description: 'Transactions, unspent outputs and balance of a Bitcoin address. No score.',
    category: 'intelligence',
    params: [
      { name: 'addr', type: 'string', required: true, description: 'Bitcoin address' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/intelligence/activity/{addr}' }],
    price: 0.02,
    examplePrompt: 'How active is this address?',
    tags: ['address', 'counts'],
  },
  {
    id: 'intel-address-patterns',
    name: 'Address patterns',
    description: 'What 8 plain rules see in the last transactions of an address. Says nothing about the owner.',
    category: 'intelligence',
    params: [
      { name: 'addr', type: 'string', required: true, description: 'Bitcoin address' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/intelligence/patterns/{addr}' }],
    price: 0.02,
    examplePrompt: 'What stands out in the transactions of this address?',
    tags: ['address', 'patterns', 'privacy'],
  },
  {
    id: 'intel-network',
    name: 'Network now',
    description: 'Waiting transactions, block times, fees, blocks until the next difficulty change.',
    category: 'intelligence',
    params: [],
    endpoints: [{ method: 'GET', path: '/api/v1/intelligence/network' }],
    price: 0.02,
    examplePrompt: 'How busy is the Bitcoin network?',
    tags: ['network', 'mempool', 'blocks'],
  },
  {
    id: 'intel-consolidation',
    name: 'Cost of joining outputs',
    description: 'What it costs now to join the unspent outputs of an address, against the size they would add to a later payment.',
    category: 'intelligence',
    params: [
      { name: 'addr', type: 'string', required: true, description: 'Bitcoin address' },
    ],
    endpoints: [{ method: 'GET', path: '/api/v1/intelligence/consolidate/{addr}' }],
    price: 0.02,
    examplePrompt: 'What does it cost to join the outputs of this address?',
    tags: ['utxo', 'fees'],
  },
  {
    id: 'intel-mining',
    name: 'Mining',
    description: 'Hashrate, difficulty and the pools of the last 24 hours.',
    category: 'intelligence',
    params: [],
    endpoints: [{ method: 'GET', path: '/api/v1/intelligence/mining' }],
    price: 0.02,
    examplePrompt: 'Which pools found most blocks today?',
    tags: ['mining', 'hashrate', 'pools'],
  },
];

const FREE = new Map(FREE_READS.map((r) => [r.route.replace(/\[(\w+)\]/g, '{$1}'), r.perHour]));
/** Without what is closed (lib/offer.ts), and with what a call needs instead of a price while payments are off. */
const AGENT_SKILLS = ALL_SKILLS.filter((s) => !closedText(s.endpoints[0].path)).map(({ price, ...s }) => ({
  ...s,
  access: FREE.has(s.endpoints[0].path) ? `free ${FREE.get(s.endpoints[0].path)} times an hour, more with an API key in X-API-Key` : 'API key in X-API-Key',
  ...(paymentsOn() ? { price } : {}),
}));

/**
 * API route handler: GET /api/v1/agent-skills
 *
 * Returns the full skill registry with optional filtering.
 * Query params:
 *   - category: filter by category
 *   - tag: filter by tag
 *   - search: full-text search across name, description, tags
 *   - format: 'full' (default) | 'summary' (compact)
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const category = url.searchParams.get('category');
  const tag = url.searchParams.get('tag');
  const search = url.searchParams.get('search');
  const format = url.searchParams.get('format') || 'full';

  let skills = [...AGENT_SKILLS];

  // Filter by category
  if (category) {
    skills = skills.filter(s => s.category === category);
  }

  // Filter by tag
  if (tag) {
    const tagLower = tag.toLowerCase();
    skills = skills.filter(s => s.tags.some(t => t.includes(tagLower)));
  }

  // Full-text search
  if (search) {
    const q = search.toLowerCase();
    skills = skills.filter(s =>
      s.name.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q) ||
      s.tags.some(t => t.includes(q))
    );
  }

  // Format response
  if (format === 'summary') {
    const summary = skills.map(s => ({
      id: s.id,
      name: s.name,
      category: s.category,
      access: s.access,
      endpoint: s.endpoints[0].path,
    }));

    return NextResponse.json({
      version: '1.0',
      provider: 'BTCFi API',
      url: 'https://btcfi.aiindigo.com',
      totalSkills: AGENT_SKILLS.length,
      filtered: summary.length,
      categories: [...new Set(AGENT_SKILLS.map(s => s.category))],
      skills: summary,
    }, {
      headers: {
        'Cache-Control': 'public, s-maxage=3600',
        'Content-Type': 'application/json',
      },
    });
  }

  return NextResponse.json({
    version: '1.0',
    provider: 'BTCFi API',
    url: 'https://btcfi.aiindigo.com',
    mcp: 'https://btcfi.aiindigo.com/api/mcp',
    answers: 'https://btcfi.aiindigo.com/openapi.json',
    getKey: CONTACT,
    totalSkills: AGENT_SKILLS.length,
    filtered: skills.length,
    categories: [...new Set(AGENT_SKILLS.map(s => s.category))],
    skills,
  }, {
    headers: {
      'Cache-Control': 'public, s-maxage=3600',
      'Content-Type': 'application/json',
    },
  });
}
