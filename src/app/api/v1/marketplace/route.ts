/**
 * Agent Marketplace API
 * POST /api/v1/marketplace — register analysis as endpoint
 * GET /api/v1/marketplace — list available analyses
 */

import { NextResponse } from 'next/server';
import { getRedis } from '@/lib/redis';

import { hit } from '@/lib/limits';
import { requireKey } from '@/lib/require-key';

export const dynamic = 'force-dynamic';

interface MarketplaceListing { name: string; description: string; price: number; endpoint: string; }

export async function GET() {
  try {
    const redis = getRedis();
    const raw = await redis.lrange('marketplace:listings', 0, -1);
    const listings = raw.map((item: unknown): MarketplaceListing => ((typeof item === 'string' ? JSON.parse(item) : item) as MarketplaceListing));
    return NextResponse.json({ success: true, data: listings, count: listings.length });
  } catch {
    return NextResponse.json({ success: true, data: [], count: 0, note: 'Marketplace initializing' });
  }
}

export async function POST(request: Request) {
  // 2026-12-24: anybody could write here without a key, and 1,000 entries push out everybody else's
  const auth = await requireKey(request);
  if (auth.no) return auth.no;
  try {
    const body = await request.json();
    const { name, description, price, endpoint } = body;

    if (!name || !price) {
      return NextResponse.json({ success: false, error: 'name and price required' }, { status: 400 });
    }

    const text = (v: unknown, max: number) => v === undefined || (typeof v === 'string' && v.length <= max);
    if (typeof name !== 'string' || !text(name, 100) || !text(description, 1000) || !text(endpoint, 500) || (endpoint && !/^https:\/\//.test(endpoint))) {
      return NextResponse.json({ success: false, error: 'name (100), description (1000) and endpoint (https, 500) must be texts of that length' }, { status: 400 });
    }
    const priceNum = Number(price);
    if (isNaN(priceNum) || priceNum < 0 || priceNum > 1000000) {
      return NextResponse.json({ error: 'Invalid price' }, { status: 400 });
    }

    const listing = {
      id: `agent_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name,
      description: description || '',
      price: priceNum,
      endpoint: endpoint || '',
      created: new Date().toISOString(),
      reputation: 0,
      calls: 0,
    };

    const redis = getRedis();

    if (!(await hit(`marketplace:${auth.owner}`, 10, 86400)).ok) return NextResponse.json({ success: false, error: 'At most 10 listings a day' }, { status: 429 });

    // Atomic append using LPUSH (no read-modify-write race condition)
    await redis.lpush('marketplace:listings', JSON.stringify(listing));

    // Refresh TTL on list key — expires after 30 days of inactivity
    await redis.expire('marketplace:listings', 2592000);

    // Trim to max 1000 entries (LPUSH prepends, so newest are at index 0)
    const count = await redis.llen('marketplace:listings');
    if (count > 1000) {
      await redis.ltrim('marketplace:listings', 0, 999);
    }

    return NextResponse.json({ success: true, data: listing });
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to create listing' }, { status: 500 });
  }
}
