/**
 * Hosted MCP server, Streamable HTTP, without sessions: POST /api/mcp (JSON-RPC 2.0).
 *
 * Who may do what:
 *   without a key   the free tools only, limited for each visitor and for all visitors together;
 *   with a key      the caller sends his own BTCFi API key, X-API-Key or Authorization: Bearer. The key is checked here, and again by
 *                   the middleware of the REST API, where the call counts on his daily limit. No network call to ourselves (lib/mcp-call.ts).
 *
 * { "mcpServers": { "btcfi": { "url": "https://btcfi.aiindigo.com/api/mcp", "headers": { "X-API-Key": "btcfi_..." } } } }
 */
import { NextRequest, NextResponse } from 'next/server';
import { validateApiKey } from '@/lib/api-keys';
import { clientIp } from '@/lib/client-ip';
import { hit } from '@/lib/limits';
import { callTool } from '@/lib/mcp-call';
import { TOOLS, inputSchema, isFreeTool, priceText, wrongArguments } from '@/lib/mcp-tools';
import { getPriceForPath, x402Enabled } from '@/lib/x402';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // seconds; an answer can wait for several outside sources

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_BODY = 256 * 1024;
/** Calls without a key. They also count on the 100 a minute that the REST API gives each visitor. */
const FREE = { visitorMinute: 10, visitorDay: 200, allMinute: 60, allDay: 10_000 };
const KEYED_VISITOR_MINUTE = 60;
const GET_KEY = 'Ask for a key at https://aiindigo.com/contact and send it in the header X-API-Key.';

type Id = string | number | null;
const headers = { 'Cache-Control': 'no-store' };
const answer = (id: Id, result: unknown) => NextResponse.json({ jsonrpc: '2.0', id, result }, { headers });
const failure = (id: Id, code: number, message: string, status: number) => NextResponse.json({ jsonrpc: '2.0', id, error: { code, message } }, { status, headers });
const said = (id: Id, text: string, isError: boolean) => answer(id, { content: [{ type: 'text', text }], isError });

const callerKey = (h: Headers) => h.get('x-api-key')?.trim() || h.get('authorization')?.match(/^Bearer\s+(btcfi_\S+)$/i)?.[1] || null;

/** Null = go on, else the text of the refusal. Throws when Redis does not answer. */
async function overLimit(ip: string, free: boolean): Promise<string | null> {
  if (!free) return (await hit(`mcp:keyed:${ip}`, KEYED_VISITOR_MINUTE, 60)).ok ? null : 'Too many calls. Wait a minute.';
  if (!(await hit(`mcp:free:m:${ip}`, FREE.visitorMinute, 60)).ok) return `Without a key you have ${FREE.visitorMinute} calls a minute. Wait a minute. ${GET_KEY}`;
  if (!(await hit(`mcp:free:d:${ip}`, FREE.visitorDay, 86_400)).ok) return `Without a key you have ${FREE.visitorDay} calls a day. ${GET_KEY}`;
  if (!(await hit('mcp:free:m', FREE.allMinute, 60)).ok || !(await hit('mcp:free:d', FREE.allDay, 86_400)).ok) return `The free part is busy. Try again later. ${GET_KEY}`;
  return null;
}

export async function POST(request: NextRequest) {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return failure(null, -32600, 'Request too large', 413);
  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return failure(null, -32600, 'Request too large', 413);
    body = JSON.parse(raw);
  } catch {
    return failure(null, -32700, 'Parse error', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return failure(null, -32600, 'Invalid Request: one JSON-RPC message, no list', 400);
  const { jsonrpc, method, params: p, id: rawId } = body as Record<string, unknown>;
  const id: Id = typeof rawId === 'string' || typeof rawId === 'number' ? rawId : null;
  if (jsonrpc !== '2.0' || typeof method !== 'string') return failure(id, -32600, 'Invalid Request', 400);
  const params = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;

  if (rawId === undefined) return new NextResponse(null, { status: 202, headers }); // a notification gets no answer
  if (method === 'initialize') {
    return answer(id, {
      protocolVersion: VERSIONS.includes(params.protocolVersion as string) ? params.protocolVersion : VERSIONS[0],
      capabilities: { tools: {} },
      serverInfo: { name: 'btcfi', title: 'BTCFi', version: '3.1.0' },
      instructions: `Bitcoin data. ${TOOLS.filter(isFreeTool).map((t) => t.name).join(' and ')} are free. All other tools need a BTCFi API key. ${GET_KEY}`,
    });
  }
  if (method === 'ping') return answer(id, {});
  if (method === 'tools/list') {
    return answer(id, {
      tools: TOOLS.map((t) => ({
        name: t.name, description: `${t.description} ${priceText(t)}`, inputSchema: inputSchema(t),
        annotations: t.name === 'btcfi_broadcast_tx' ? { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true } : { readOnlyHint: true, openWorldHint: true },
      })),
    });
  }
  if (method !== 'tools/call') return failure(id, -32601, 'Method not found', 404);

  const tool = TOOLS.find((t) => t.name === params.name);
  if (!tool) return failure(id, -32602, 'Unknown tool. Ask for the list with tools/list.', 200);
  const args = (params.arguments ?? {}) as Record<string, unknown>;
  const free = isFreeTool(tool);
  const key = callerKey(request.headers);

  try {
    const stop = await overLimit(clientIp(request.headers), free);
    if (stop) return said(id, stop, true);
    if (!free) {
      if (!key) {
        const pay = x402Enabled() ? ` Or pay for each call with x402 at the REST API, from $${getPriceForPath(tool.endpoint)}: https://btcfi.aiindigo.com${tool.endpoint}.` : '';
        return said(id, `${tool.name} needs a BTCFi API key. ${GET_KEY}${pay}`, true);
      }
      const v = await validateApiKey(key);
      if (!v.valid) return said(id, `Your BTCFi API key was not accepted: ${v.error}. ${GET_KEY}`, true);
    }
  } catch (err) {
    console.error('[mcp] limits or key check:', (err as Error)?.message);
    return said(id, 'The server cannot check your limits right now. Try again in a moment.', true);
  }
  const wrong = wrongArguments(tool, args);
  if (wrong) return said(id, wrong, true);
  const r = await callTool(tool, args, key, clientIp(request.headers));
  return said(id, r.text, !r.ok);
}

/** We never open a stream from the server; a client that asks for one gets 405, as the MCP rules say. */
export async function GET(request: NextRequest) {
  if (request.headers.get('accept')?.includes('text/event-stream')) return new NextResponse(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
  return NextResponse.json({
    name: 'btcfi', version: '3.1.0', protocol: 'mcp', transport: 'streamable-http', endpoint: 'https://btcfi.aiindigo.com/api/mcp',
    tools: TOOLS.length, freeTools: TOOLS.filter(isFreeTool).map((t) => t.name), key: GET_KEY, documentation: 'https://btcfi.aiindigo.com/docs',
  }, { headers });
}
