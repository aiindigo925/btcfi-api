'use client';

import { useState, useEffect, useCallback } from 'react';

const API = 'https://btcfi.aiindigo.com';
const card = { background: '#111', border: '1px solid #1a1a1a', borderRadius: '8px', padding: '16px' };
const label = { color: '#666', fontSize: '11px', textTransform: 'uppercase' as const, letterSpacing: '0.5px', marginBottom: '4px' };
const value = { color: '#fff', fontSize: '20px', fontWeight: 600 };
const subValue = { color: '#888', fontSize: '12px', marginTop: '4px' };

interface FeesData { price?: { btcUsd?: number; btcEur?: number }; fees?: { recommended?: any }; estimate?: any; }
interface MempoolData { mempool?: { count?: number; vsizeMB?: string }; feeHistogram?: [number, number][]; }
interface NetworkData { mempool?: { blocksWaiting?: number }; blockProduction?: { height?: number; avgIntervalSec?: number | null } }

export default function DashboardPage() {
  const [feesData, setFeesData] = useState<FeesData | null>(null);
  const [mempoolData, setMempoolData] = useState<MempoolData | null>(null);
  const [networkData, setNetworkData] = useState<NetworkData | null>(null);
  const [lastRefresh, setLastRefresh] = useState('');

  const fetchData = useCallback(async () => {
    try {
      const [fRes, mRes, nRes] = await Promise.all([
        fetch(`${API}/api/v1/fees`).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(`${API}/api/v1/mempool`).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(`${API}/api/v1/intelligence/network`).then(r => r.ok ? r.json() : null).catch(() => null),
      ]);
      if (fRes) setFeesData(fRes);
      if (mRes) setMempoolData(mRes);
      if (nRes) setNetworkData(nRes?.data || nRes);
      if (fRes || mRes || nRes) setLastRefresh(new Date().toLocaleTimeString());
    } catch { /* keep existing data */ }
  }, []);

  useEffect(() => {
    fetchData();
    // Once a minute, and not in a tab that nobody sees: the free part gives 180 calls an hour for each of these
    const interval = setInterval(() => { if (!document.hidden) fetchData(); }, 60000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const price = feesData?.price?.btcUsd || 0;
  const fees = feesData?.fees?.recommended || {};
  const mempool = mempoolData?.mempool || {};
  const network = networkData || {};

  return (
    <div>
      <h1 style={{ color: '#f7931a', fontSize: '24px', marginBottom: '24px' }}>Overview</h1>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '24px' }}>
        <div style={card}>
          <div style={label}>BTC Price</div>
          <div style={{ ...value, color: '#f7931a' }}>{price ? `$${price.toLocaleString()}` : '—'}</div>
          <div style={subValue}>{feesData?.price?.btcEur ? `€${feesData.price.btcEur.toLocaleString()}` : ''}</div>
        </div>
        <div style={card}>
          <div style={label}>Fastest Fee</div>
          <div style={value}>{fees.fastestFee || '—'} sat/vB</div>
          <div style={subValue}>{feesData?.estimate?.fastest?.usd ? `$${feesData.estimate.fastest.usd} for 250 vB` : ''}</div>
        </div>
        <div style={card}>
          <div style={label}>Mempool</div>
          <div style={value}>{mempool.count?.toLocaleString() ?? '—'}</div>
          <div style={subValue}>{mempool.vsizeMB || '—'} MB</div>
        </div>
        <div style={card}>
          <div style={label}>Waiting</div>
          <div style={value}>{network.mempool?.blocksWaiting ?? '—'} blocks</div>
          <div style={subValue}>at 1 million vbytes a block · last one #{network.blockProduction?.height?.toLocaleString() ?? '—'}</div>
        </div>
      </div>

      <div style={{ ...card, marginBottom: '24px' }}>
        <div style={{ ...label, marginBottom: '12px' }}>Fee Tiers</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px' }}>
          {[
            { name: 'Fastest', rate: fees.fastestFee, usd: feesData?.estimate?.fastest?.usd },
            { name: '30 min', rate: fees.halfHourFee, usd: feesData?.estimate?.medium?.usd },
            { name: '1 hour', rate: fees.hourFee, usd: feesData?.estimate?.slow?.usd },
            { name: 'Economy', rate: fees.economyFee, usd: null },
          ].map(f => (
            <div key={f.name} style={{ textAlign: 'center' as const }}>
              <div style={{ color: '#888', fontSize: '12px' }}>{f.name}</div>
              <div style={{ color: '#4ade80', fontSize: '18px', fontWeight: 600 }}>{f.rate || '—'}</div>
              <div style={{ color: '#666', fontSize: '11px' }}>{f.usd ? `$${f.usd}` : 'sat/vB'}</div>
            </div>
          ))}
        </div>
      </div>

      {mempoolData?.feeHistogram && (
        <div style={card}>
          <div style={{ ...label, marginBottom: '12px' }}>Fee Histogram</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '2px', height: '80px' }}>
            {(mempoolData.feeHistogram as [number, number][]).slice(0, 20).map(([rate, vsize]: [number, number], i: number) => {
              const maxVsize = Math.max(...mempoolData.feeHistogram!.slice(0, 20).map(([, v]: [number, number]) => v));
              const height = maxVsize > 0 ? (vsize / maxVsize) * 100 : 0;
              return (
                <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column' as const, alignItems: 'center' }}>
                  <div style={{ width: '100%', height: `${height}%`, background: '#f7931a33', borderTop: '2px solid #f7931a', borderRadius: '2px 2px 0 0', minHeight: '2px' }} />
                  <div style={{ fontSize: '9px', color: '#666', marginTop: '2px' }}>{Math.round(rate)}</div>
                </div>
              );
            })}
          </div>
          <div style={{ textAlign: 'center' as const, fontSize: '10px', color: '#666', marginTop: '4px' }}>sat/vB</div>
        </div>
      )}

      <div style={{ marginTop: '16px', color: '#444', fontSize: '11px' }}>
        Refreshes every minute · Last update: {lastRefresh || 'no answer yet'} · Data from btcfi.aiindigo.com
      </div>
    </div>
  );
}
