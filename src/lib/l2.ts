/**
 * Value locked on Bitcoin and on chains around it, from DefiLlama. The source does not give a daily change or bridge volumes here; they
 * were always 0 (2026-12-24). No answer is an error, not a zero.
 */
const NAMES = ['Bitcoin', 'Merlin', 'Bitlayer', 'BOB', 'Citrea', 'BSquared'];

export async function getL2Data() {
  const res = await fetch('https://api.llama.fi/v2/chains', { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error('DefiLlama did not answer');
  const all = await res.json() as { name: string; tvl: number }[];
  const chains = (Array.isArray(all) ? all : []).filter((c) => NAMES.includes(c.name) && Number.isFinite(c.tvl)).map((c) => ({ name: c.name, tvl: c.tvl })).sort((a, b) => b.tvl - a.tvl);
  if (!chains.length) throw new Error('DefiLlama names none of the chains');
  return { chains, totalTVL: chains.reduce((s, c) => s + c.tvl, 0), missing: NAMES.filter((n) => !chains.some((c) => c.name === n)) };
}
