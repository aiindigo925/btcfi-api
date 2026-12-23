/**
 * The visitor behind a request, only for limits, never as proof of who somebody is (2026-12-24).
 * Vercel writes x-forwarded-for itself. When the name runs through Cloudflare, that is an address of Cloudflare, shared by many visitors,
 * and Cloudflare names the visitor in cf-connecting-ip. That header is used only when the request really came from Cloudflare: somebody who
 * calls the Vercel address directly can write it himself. No setting is needed (TRUST_CLOUDFLARE_IP has no effect any more).
 * The ranges are the published ones of Cloudflare. If one is missing here, its visitors share a limit; nothing opens.
 */
const V4 = ['173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20',
  '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22'];
const V6 = /^(?:2400:cb00|2606:4700|2803:f800|2405:b500|2405:8100|2a06:98c[0-7]|2c0f:f248):/i;

const number = (ip: string) => (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip) ? ip.split('.').reduce((n, p) => n * 256 + Number(p), 0) : null);
const NETS = V4.map((net) => { const [ip, bits] = net.split('/'), size = 2 ** (32 - Number(bits)); return [number(ip)!, size]; });
export const isCloudflare = (ip: string) => { const n = number(ip.replace(/^::ffff:/i, '')); return n === null ? V6.test(ip) : NETS.some(([from, size]) => n >= from && n < from + size); };

export function clientIp(headers: Headers): string {
  const direct = headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip')?.trim() || '0.0.0.0';
  const visitor = isCloudflare(direct) ? headers.get('cf-connecting-ip')?.trim() : '';
  return (visitor || direct).slice(0, 64);
}
