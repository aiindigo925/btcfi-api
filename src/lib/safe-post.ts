/**
 * POST to an address that a stranger gave us (webhooks) without reaching inside addresses (2026-12-24).
 * Lock 1, when it is saved and again when it is sent: only https on port 443, a real host name, no user or password.
 * Lock 2, at the moment of the connection: every address the name resolves to must be public, and the connection goes to exactly
 * the address that was checked, so a name that changes its answer in between does not help. A redirect is not followed.
 */
import dns from 'node:dns';
import https from 'node:https';
import net from 'node:net';

const inside = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) inside.addSubnet(a, n, 'ipv4');
const global6 = new net.BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
// ranges inside 2000::/3 that carry another address or are not for the internet (Teredo, 6to4, documentation, ORCHID)
for (const [a, n] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) inside.addSubnet(a, n, 'ipv6');

export function isPublicAddress(ip: string): boolean {
  if (net.isIPv4(ip)) return !inside.check(ip, 'ipv4');
  return net.isIPv6(ip) && global6.check(ip, 'ipv6') && !inside.check(ip, 'ipv6');
}

export function checkOutsideUrl(url: unknown): { valid: boolean; error?: string } {
  let u: URL;
  try { u = new URL(String(url)); } catch { return { valid: false, error: 'Invalid URL' }; }
  if (typeof url !== 'string' || url.length > 2000) return { valid: false, error: 'Invalid URL' };
  if (u.protocol !== 'https:') return { valid: false, error: 'Only HTTPS URLs allowed' };
  if (u.port) return { valid: false, error: 'Only the normal HTTPS port is allowed' };
  if (u.username || u.password) return { valid: false, error: 'No user name or password in the URL' };
  const host = u.hostname.toLowerCase();
  if (host.startsWith('[') || net.isIP(host)) return { valid: false, error: 'Use a host name, not an IP address' };
  if (!/^(?:[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host)) return { valid: false, error: 'Use a public host name' };
  if (/\.(?:local|localhost|internal|intranet|lan|home|corp|private|arpa|test|invalid|onion)$/.test(host)) return { valid: false, error: 'Internal URLs not allowed' };
  return { valid: true };
}

const publicLookup: net.LookupFunction = (host, options, callback) => {
  dns.lookup(host, { ...options, all: true }, (err, list) => {
    if (err) return callback(err, '', 0);
    const found = list as dns.LookupAddress[];
    if (!found.length || found.some((a) => !isPublicAddress(a.address))) return callback(Object.assign(new Error('Internal URLs not allowed'), { code: 'EINSIDE' }), '', 0);
    if (options.all) return (callback as unknown as (e: null, l: dns.LookupAddress[]) => void)(null, found);
    callback(null, found[0].address, found[0].family);
  });
};

/** The status of the answer. The answer itself is not read. Throws when nothing could be sent. */
export function postOutside(url: string, body: string, headers: Record<string, string>, timeoutMs = 10_000): Promise<number> {
  const ok = checkOutsideUrl(url);
  if (!ok.valid) return Promise.reject(new Error(ok.error));
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method: 'POST', agent: false, lookup: publicLookup, headers: { ...headers, 'Content-Length': Buffer.byteLength(body) } }, (res) => {
      clearTimeout(timer); resolve(res.statusCode ?? 0); res.destroy();
    });
    const timer = setTimeout(() => req.destroy(new Error('Timeout')), timeoutMs);
    req.on('error', (e) => { clearTimeout(timer); reject(e); });
    req.end(body);
  });
}
