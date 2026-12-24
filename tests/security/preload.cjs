/** Loaded into the app under test (NODE_OPTIONS=--require): no request leaves this machine. See standins.mjs. */
const local = (h) => h === '127.0.0.1' || h === 'localhost';
const real = globalThis.fetch;
const LOG = process.env.TEST_OUTSIDE_URL;
const note = (x) => (LOG ? real(LOG, { method: 'POST', body: JSON.stringify(x) }).catch(() => {}) : undefined);
const ADDR = { funded_txo_count: 1, funded_txo_sum: 5000, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 1 };
const vins = (n) => Array(n).fill({ prevout: { value: 1e8 } }), vouts = (n, btc) => Array(n).fill({ value: (btc * 1e8) / n });
const WHALES = { // only with TEST_WHALES
  '/v1/blocks': [{ id: 'h1', height: 900000, timestamp: 1_800_000_500 }, { id: 'h0', height: 899999, timestamp: 1_800_000_000 }],
  '/mempool/recent': [{ txid: '1'.repeat(64), fee: 1000, vsize: 200, value: 60e8 }],
  '/block/h1/txs/0': [['2', 12, 1, 300], ['3', 1, 1, 200], ['4', 1, 9, 100], ['5', 1, 2, 80]].map(([c, i, o, btc]) => ({ txid: c.repeat(64), fee: 1000, weight: 800, vin: vins(i), vout: vouts(o, btc) })),
  '/mempool': { count: 5000, vsize: 30e6, total_fee: 2e7, fee_histogram: [[50, 5e6], [20, 3e6], [8, 10e6], [2, 12e6]] },
  '/difficulty-adjustment': { difficultyChange: 1.5 },
  '/v1/mining/hashrate/3d': { currentHashrate: 9.5e20, currentDifficulty: 1.4e14 },
  '/v1/mining/pools/24h': { blockCount: 144, pools: [{ name: 'Pool One', blockCount: 36 }] },
  '/v1/lightning/statistics/latest': { latest: { total_capacity: 4e11, channel_count: 40000, node_count: 12000, added: 'x' } },
  '/v1/lightning/nodes/rankings': { topByCapacity: [{ alias: 'Node One', capacity: 5e10 }] },
  '/v2/chains': [{ name: 'Bitcoin', tvl: 6e9 }, { name: 'Merlin', tvl: 1e9 }],
  [`/tx/${'a'.repeat(64)}`]: { txid: 'a'.repeat(64), version: 2, locktime: 0, size: 200, weight: 800, fee: 1000, vin: [], vout: [{ value: 5000 }], status: { confirmed: true, block_height: 899999 } },
  '/block-height/5': 'h5', '/block/h5': { id: 'h5', height: 5, timestamp: 1_300_000_000, mediantime: 1_300_000_000, tx_count: 1 },
  [`/node/02${'a'.repeat(64)}`]: { pub_key: `02${'a'.repeat(64)}`, alias: 'Node One', capacity: 5e8, channelcount: 3 }, '/channel/123456': { channelID: '123456', capacity: 1e6, node1Alias: 'Node One' },
};
function canned(u) {
  const p = u.pathname;
  if (process.env.TEST_AWAY && u.hostname !== 'api.telegram.org') return null; // every source is away
  const whale = process.env.TEST_WHALES && Object.keys(WHALES).find((k) => p.endsWith(k));
  if (whale) return WHALES[whale];
  if (process.env.TEST_WHALES === 'noprice' && p.endsWith('/v1/prices')) return 'broken';
  if (p.endsWith('/tip/height')) return 900000;
  if (p.endsWith('/v1/prices')) return { USD: 100000, EUR: 90000, time: 1 };
  if (p.endsWith('/fees/recommended')) return { fastestFee: 5, halfHourFee: 4, hourFee: 3, economyFee: 2, minimumFee: 1 };
  if (p.endsWith('/fees/mempool-blocks')) return [];
  if (/\/address\/[^/]+\/(utxo|txs)$/.test(p)) return [];
  if (/\/address\/[^/]+$/.test(p)) return { address: p.split('/').pop(), chain_stats: ADDR, mempool_stats: { ...ADDR, funded_txo_sum: 0 } };
  if (p.endsWith('/mempool')) return { count: 1, vsize: 1000000, total_fee: 1, fee_histogram: [] };
  if (p.endsWith('/mempool/recent')) return [];
  if (p.endsWith('/v1/blocks')) return [];
  if (p.endsWith('/api/tx')) return 'f'.repeat(64);
  if (u.hostname === 'api.telegram.org') return { ok: true, result: { message_id: 1, chat: { id: 1 }, id: 1, is_bot: true, first_name: 'b', username: 'b' } };
  return {};
}
// the app must never call itself over the network, neither on its own port nor by its public name
const ownPort = process.env.TEST_OWN_PORT;
const isSelf = (host, port) => /(^|\.)btcfi\.aiindigo\.com$/.test(host) || (local(host) && !!ownPort && String(port) === ownPort);
globalThis.fetch = async (input, init) => {
  const u = new URL(typeof input === 'string' ? input : input.url ?? String(input));
  if (isSelf(u.hostname, u.port)) { await note({ self: u.href }); throw new TypeError('no call to ourselves in the test'); }
  if (local(u.hostname)) return real(input, init);
  await note({ url: u.href, method: init?.method ?? 'GET', headers: Object.fromEntries(new Headers(init?.headers)), body: typeof init?.body === 'string' ? init.body : null });
  if (u.hostname.startsWith('redirect.')) return new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/' } });
  const b = canned(u);
  if (b === null) return new Response('away', { status: 503 });
  return new Response(typeof b === 'string' ? b : JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
};
// names of outside hosts resolve to what the test says; everything else to a public test address
const dns = require('node:dns');
const HOSTS = JSON.parse(process.env.TEST_HOSTS || '{}');
const look = dns.lookup;
dns.lookup = function (host, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {}; }
  if (local(host)) return look.call(dns, host, opts, cb);
  const list = [].concat(HOSTS[host] ?? '93.184.216.34').map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  setImmediate(() => (opts?.all ? cb(null, list) : cb(null, list[0].address, list[0].family)));
};
// no socket to anything but this machine
const net = require('node:net');
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) {
  const o = Array.isArray(a[0]) ? a[0][0] : a[0];
  if (o && typeof o === 'object' && !o.path && isSelf(o.host ?? 'localhost', o.port)) { note({ self: `${o.host}:${o.port}` }); this.destroy(Object.assign(new Error('no call to ourselves in the test'), { code: 'ETEST' })); return this; }
  if (o && typeof o === 'object' && !o.path && o.host && !local(o.host)) {
    const done = (address) => { note({ socket: address, host: o.host }); this.destroy(Object.assign(new Error('no outside connections in the test'), { code: 'ETEST' })); };
    if (o.lookup && !net.isIP(o.host)) o.lookup(o.host, { all: false, hints: 0 }, (err, address) => (err ? this.destroy(err) : done(Array.isArray(address) ? address[0].address : address)));
    else done(o.host);
    return this;
  }
  return connect.apply(this, a);
};
