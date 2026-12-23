'use client';

import { useEffect, useState } from 'react';

const BTC_REGEX = /^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62}$/;

interface Report { address: string; transactionsLookedAt: number; unspentOutputs: number; rules: number; seen: { id: string; text: string; tip?: string }[]; message: string }

const card = { background: '#111', border: '1px solid #1a1a1a', borderRadius: '8px', padding: '24px' };
const link = { color: '#f7931a', textDecoration: 'none' };

/** What the chain shows about an address. No score, no "safe" and no "danger": that cannot be told from the chain (2026-12-24). */
export default function SafePage() {
  const [address, setAddress] = useState('');
  const [result, setResult] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isValid = BTC_REGEX.test(address.trim());

  async function check(addr: string) {
    setError('');
    setResult(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/safe?addr=${encodeURIComponent(addr)}`);
      const json = await res.json();
      if (!res.ok || !json.success) setError(json.message || json.error || 'The check failed');
      else setResult(json.data);
    } catch {
      setError('Network error. Please try again');
    } finally {
      setLoading(false);
    }
  }

  // The dashboard and the extension open this page with ?addr=
  useEffect(() => {
    const given = new URLSearchParams(window.location.search).get('addr')?.trim();
    if (given && BTC_REGEX.test(given)) { setAddress(given); check(given); }
  }, []);

  return (
    <div style={{ maxWidth: '640px', margin: '0 auto', padding: '60px 24px 40px' }}>
      <div style={{ textAlign: 'center', marginBottom: '40px' }}>
        <a href="/" style={{ ...link, fontSize: '14px' }}>← BTCFi</a>
        <h1 style={{ fontSize: '36px', fontWeight: 700, color: '#fff', margin: '24px 0 8px' }}>What does the chain show?</h1>
        <p style={{ color: '#888', fontSize: '16px', margin: 0 }}>Everybody can read the transactions of a Bitcoin address. See what 8 plain rules find in them.</p>
      </div>

      <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
        <input
          type="text"
          value={address}
          onChange={e => { setAddress(e.target.value); setError(''); }}
          onKeyDown={e => { if (e.key === 'Enter' && isValid) check(address.trim()); }}
          placeholder="Paste a Bitcoin address"
          style={{ flex: 1, minWidth: 0, background: '#111', border: '1px solid #222', color: '#fff', borderRadius: '6px', padding: '12px 14px', fontSize: '15px', fontFamily: 'inherit', outline: 'none' }}
        />
        <button
          onClick={() => check(address.trim())}
          disabled={loading || !isValid}
          style={{ background: loading || !isValid ? '#333' : '#f7931a', color: loading || !isValid ? '#666' : '#000', border: 'none', borderRadius: '6px', padding: '12px 24px', fontSize: '15px', fontWeight: 600, cursor: loading || !isValid ? 'not-allowed' : 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}
        >
          {loading ? 'Looking...' : 'Look'}
        </button>
      </div>

      {error && <p style={{ color: '#ef4444', fontSize: '13px', margin: '0 0 16px' }}>{error}</p>}
      <p style={{ color: '#555', fontSize: '12px', margin: '0 0 32px', textAlign: 'center' }}>Free, 20 an hour, no signup. It cannot tell whether an address is safe or who owns it.</p>

      {result && (
        <div style={card}>
          <div style={{ color: '#666', fontSize: '12px', marginBottom: '12px', wordBreak: 'break-all' }}>{result.address}</div>
          <p style={{ color: '#ccc', fontSize: '15px', margin: '0 0 16px', lineHeight: 1.5 }}>{result.message}</p>
          {result.seen.length > 0 && (
            <ul style={{ color: '#fff', fontSize: '14px', lineHeight: 1.5, margin: '0 0 16px', paddingLeft: '18px' }}>
              {result.seen.map(p => (
                <li key={p.id} style={{ marginBottom: '8px' }}>{p.text}{p.tip && <span style={{ color: '#888' }}> {p.tip}</span>}</li>
              ))}
            </ul>
          )}
          <div style={{ color: '#666', fontSize: '12px' }}>Looked at: the last {result.transactionsLookedAt} transactions and {result.unspentOutputs} unspent outputs. Source: mempool.space</div>
        </div>
      )}

      <div style={{ textAlign: 'center', marginTop: '40px', color: '#444', fontSize: '13px' }}>
        <a href="https://t.me/BTC_Fi_Bot" target="_blank" rel="noopener noreferrer" style={link}>@BTC_Fi_Bot</a>
        {' · '}
        <a href="https://t.me/BTCFi_Whales" target="_blank" rel="noopener noreferrer" style={link}>@BTCFi_Whales</a>
        {' · '}
        <a href="/dashboard" style={link}>Dashboard</a>
        {' · '}
        <a href="/api/docs" style={link}>API Docs</a>
      </div>
    </div>
  );
}
