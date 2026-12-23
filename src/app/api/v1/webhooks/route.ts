/**
 * Webhooks API — CRUD for push notification webhooks.
 * GET    /api/v1/webhooks         — list user's webhooks
 * POST   /api/v1/webhooks         — register webhook (url, triggers, secret)
 * DELETE /api/v1/webhooks?id=xxx  — remove webhook
 *
 * Auth: X-API-Key header required.
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireKey } from '@/lib/require-key';
import { registerWebhook, listWebhooks, removeWebhook, validateWebhookUrl } from '@/lib/webhooks';

const VALID_TRIGGER_TYPES = ['whale', 'price_above', 'price_below', 'fee_spike', 'block_mined'];

export async function GET(request: NextRequest) {
  const auth = await requireKey(request);
  if (auth.no) return auth.no;
  const apiKey = auth.owner; // the hash, never the key

  try {
    const webhooks = await listWebhooks(apiKey);
    // Strip secrets from response
    const safeWebhooks = webhooks.map(({ secret, ...rest }) => rest);

    return NextResponse.json({
      success: true,
      data: safeWebhooks,
      meta: {
        endpoint: 'webhooks-list',
        count: safeWebhooks.length,
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to list webhooks', code: 'WEBHOOKS_LIST_FAILED' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireKey(request);
  if (auth.no) return auth.no;
  const apiKey = auth.owner; // the hash, never the key

  try {
    const body = await request.json();
    const { url, triggers, secret } = body;

    // Validate URL
    if (!url || typeof url !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Missing or invalid "url" field', code: 'INVALID_URL' },
        { status: 400 },
      );
    }

    // Validate URL format
    try {
      new URL(url);
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid URL format', code: 'INVALID_URL_FORMAT' },
        { status: 400 },
      );
    }

    // SSRF protection — reject private/internal/metadata URLs
    const ssrfCheck = validateWebhookUrl(url);
    if (!ssrfCheck.valid) {
      return NextResponse.json(
        { success: false, error: ssrfCheck.error, code: 'SSRF_BLOCKED' },
        { status: 400 },
      );
    }

    // Validate triggers
    if (!triggers || !Array.isArray(triggers) || triggers.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing or empty "triggers" array. Each trigger needs { type: string, threshold?: number }',
          code: 'INVALID_TRIGGERS',
        },
        { status: 400 },
      );
    }

    for (const trigger of triggers) {
      if (!trigger.type || !VALID_TRIGGER_TYPES.includes(trigger.type)) {
        return NextResponse.json(
          {
            success: false,
            error: `Invalid trigger type "${trigger.type}". Must be one of: ${VALID_TRIGGER_TYPES.join(', ')}`,
            code: 'INVALID_TRIGGER_TYPE',
          },
          { status: 400 },
        );
      }
    }

    // Check webhook limit per API key (max 10)
    const existing = await listWebhooks(apiKey);
    if (existing.length >= 10) {
      return NextResponse.json(
        {
          success: false,
          error: 'Maximum webhook limit reached (10 per API key). Remove existing webhooks first.',
          code: 'WEBHOOK_LIMIT_REACHED',
        },
        { status: 400 },
      );
    }

    if (triggers.some((x: { type: string; threshold?: unknown }) => x.type.startsWith('price_') && x.threshold === undefined)) {
      return NextResponse.json({ success: false, error: 'price_above and price_below need a threshold in dollars', code: 'INVALID_TRIGGERS' }, { status: 400 });
    }
    if (triggers.length > 10 || triggers.some((x: { threshold?: unknown }) => x.threshold !== undefined && !Number.isFinite(x.threshold))
      || (secret !== undefined && (typeof secret !== 'string' || secret.length < 8 || secret.length > 200))) {
      return NextResponse.json({ success: false, error: 'At most 10 triggers with number thresholds, and a secret of 8 to 200 letters', code: 'INVALID_TRIGGERS' }, { status: 400 });
    }
    const clean = triggers.map((x: { type: string; threshold?: number }) => ({ type: x.type, ...(x.threshold === undefined ? {} : { threshold: x.threshold }) }));
    const webhook = await registerWebhook(url, clean as Parameters<typeof registerWebhook>[1], apiKey, secret);

    return NextResponse.json({
      success: true,
      data: webhook,
      meta: {
        endpoint: 'webhooks-create',
        message: 'Webhook registered. Save the secret — it is used to verify incoming signatures.',
      },
    }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: 'Failed to register webhook', code: 'WEBHOOKS_CREATE_FAILED' },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireKey(request);
  if (auth.no) return auth.no;
  const apiKey = auth.owner; // the hash, never the key

  const url = new URL(request.url);
  const id = url.searchParams.get('id');

  if (!id) {
    return NextResponse.json(
      { success: false, error: 'Missing "id" query parameter', code: 'MISSING_WEBHOOK_ID' },
      { status: 400 },
    );
  }

  try {
    const deleted = await removeWebhook(apiKey, id);
    if (!deleted) {
      return NextResponse.json(
        { success: false, error: 'Webhook not found', code: 'WEBHOOK_NOT_FOUND' },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      data: { deleted: true, id },
      meta: { endpoint: 'webhooks-delete' },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to delete webhook', code: 'WEBHOOKS_DELETE_FAILED' },
      { status: 500 },
    );
  }
}
