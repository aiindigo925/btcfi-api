/**
 * What we offer, in one place (Ai, 2026-12-24). No imports, so that every file can use it.
 *
 * OFFERED: closed because the answers were not real: no staking contract, no zero-knowledge proofs, invented Runes numbers, fixed Solv
 * texts; market: MVRV, SOPR, NUPL, buy/sell signal, coin age of the supply and the profit of a portfolio, all guessed from about 25 coins
 * and a fixed table; owners: names for addresses, the table was invented and is out of the code; verdicts: risk scores and threat levels, our own
 * points without a reason; routing: a Lightning fee over nodes that do not exist; taproot: we cannot show where its index comes from. The code stays. To open one again: make its numbers real, set it to true, and put it back into the texts and the MCP list.
 */
export const OFFERED = { staking: false, zk: false, runes: false, solv: false, market: false, owners: false, verdicts: false, routing: false, taproot: false };

const PLACES: [string, keyof typeof OFFERED, string][] = [
  ['/api/v1/staking', 'staking', 'Staking'],
  ['/api/v1/zk', 'zk', 'Zero-knowledge proofs'],
  ['/api/v1/runes', 'runes', 'Runes data'],
  ['/api/v1/ordinals', 'runes', 'Ordinals and Runes data'],
  ['/api/v1/solv', 'solv', 'Solv data'],
  ...['mvrv', 'sopr', 'nupl', 'signal', 'history', 'hodl-waves'].map((x): [string, 'market', string] => [`/api/v1/intelligence/${x}`, 'market', 'Market signals']),
  ['/api/v1/intelligence/entity', 'owners', 'Names of address owners'],
  ['/api/v1/intelligence/risk', 'verdicts', 'Risk scores'],
  ['/api/v1/security', 'verdicts', 'Threat levels'],
  ['/api/v1/lightning/routing-fee', 'routing', 'Lightning fee estimates'],
  ['/api/v1/taproot', 'taproot', 'Taproot asset data'],
];

/** One clear sentence when this address is closed, else null. */
export function closedText(path: string): string | null {
  const p = PLACES.find(([prefix, name]) => !OFFERED[name] && (path === prefix || path.startsWith(`${prefix}/`)));
  return p ? `${p[2]} ${/(proofs|signals|owners|scores|levels|estimates)$/.test(p[2]) ? 'are' : 'is'} not offered.` : null;
}
export const goneAnswer = (text: string) => Response.json({ success: false, error: text, code: 410 }, { status: 410, headers: { 'Cache-Control': 'no-store' } });

/** Crypto payments (x402). Off unless the setting is exactly "true". While they are off, no answer names a price or asks for a payment. */
export const paymentsOn = () => process.env.X402_ENABLED === 'true';
/** The price in an answer, or what is needed instead while payments are off. */
export const priced = (price: string) => (paymentsOn() ? price : 'API key');

export const CONTACT = 'https://aiindigo.com/contact';
export const GET_KEY = `Ask for a key at ${CONTACT} and send it in the header X-API-Key.`;

/** MVRV, SOPR and NUPL here are not the known on-chain figures, and an answer must say so (2026-12-24). */
export const MODEL_NOTE = 'A rough model, not the true on-chain figure: about 25 coins spent in the last 3 blocks, and a fixed table that guesses their old price from their age. Do not trade on it.';
