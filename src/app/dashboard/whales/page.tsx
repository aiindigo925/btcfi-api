'use client';

import { useState, useEffect } from 'react';

const API = 'https://btcfi.aiindigo.com';

interface WhaleEvent {
  id: string;
  amount: string;
  txid: string;
  seen: string;
  /** when this page saw it first, not when it was sent */
  time: string;
}

export default function WhalesPage() {
  const [whales, setWhales] = useState<WhaleEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<string>('');
  const [asked, setAsked] = useState(false);

  // Asked once a minute. The stream needs an API key in a header, which a browser cannot send with EventSource (2026-12-24)
  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const r = await fetch(`${API}/api/v1/intelligence/whales`);
        if (!r.ok) throw new Error(String(r.status));
        const d = await r.json();
        if (!mounted) return;
        const found = (d.data?.transactions || []) as { txid?: string; totalValueBtc?: string; patternText?: string }[];
        setWhales((old) => {
          const known = new Set(old.map((w) => w.txid));
          const fresh = found.filter((w) => w.txid && !known.has(w.txid)).map((w) => ({
            id: w.txid!, amount: w.totalValueBtc || '?', txid: w.txid!, seen: w.patternText || '', time: new Date().toLocaleTimeString(),
          }));
          return [...fresh, ...old].slice(0, 50);
        });
        setLastUpdate(new Date().toLocaleTimeString());
        setConnected(true);
      } catch {
        if (mounted) setConnected(false);
      }
      if (mounted) setAsked(true);
    }
    load();
    const interval = setInterval(() => { if (!document.hidden) load(); }, 60_000);
    return () => { mounted = false; clearInterval(interval); };
  }, []);

  const card = { background: '#111', border: '1px solid #1a1a1a', borderRadius: '8px', padding: '16px' };
  const allWhales = whales;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <h1 style={{ color: '#f7931a', fontSize: '24px' }}>🐋 Whale Watch</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: connected ? '#4ade80' : '#ef4444' }} />
            <span style={{ color: '#666', fontSize: '12px' }}>{connected ? 'Updated every minute' : 'No data right now'}</span>
          </div>
          {lastUpdate && (
            <span style={{ color: '#555', fontSize: '11px' }}>Last update: {lastUpdate}</span>
          )}
        </div>
      </div>

      <div style={card}>
        {allWhales.length === 0 ? (
          <div style={{ color: '#666', textAlign: 'center' as const, padding: '20px' }}>
            {connected ? 'No large transaction in our sample right now' : asked ? 'The source did not answer' : 'Asking...'}
          </div>
        ) : (
          allWhales.map(w => (
            <div key={w.id} style={{ padding: '10px 0', borderBottom: '1px solid #1a1a1a', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <span style={{ color: '#f7931a', fontWeight: 600, fontSize: '16px' }}>🐋 {w.amount} BTC</span>
                <div style={{ color: '#666', fontSize: '11px', marginTop: '2px', fontFamily: 'monospace' }}>
                  {w.txid ? `${w.txid.slice(0, 24)}...` : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right' as const }}>
                <div style={{ color: '#888', fontSize: '11px' }}>{w.seen}</div>
                <div style={{ color: '#666', fontSize: '11px' }}>seen here at {w.time}</div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
