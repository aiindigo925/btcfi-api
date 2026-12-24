/** Lets plain node run the TypeScript of the bot as tsx does: '@/x' and paths without an ending. */
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src');
/** Telegram and X answered by the test: TEST_TELEGRAM is a server of the test, tweets are collected in globalThis.tweets. */
const js = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true });
registerHooks({ resolve(s, ctx, next) {
  if (process.env.TEST_TELEGRAM && s === 'grammy' && !ctx.parentURL?.startsWith('data:')) return js(`import g from ${JSON.stringify(next('grammy', ctx).url)}; export const InlineKeyboard = g.InlineKeyboard; export class Bot extends g.Bot { constructor(t) { super(t, { client: { apiRoot: ${JSON.stringify(process.env.TEST_TELEGRAM)} } }); } }`);
  if (process.env.TEST_TELEGRAM && s === 'twitter-api-v2') return js('export class TwitterApi { v2 = { tweet: async (t) => { (globalThis.tweets ??= []).push(t); } }; }');
  if (s === 'next/server') return next('next/server.js', ctx);
  const from = s.startsWith('@/') ? path.join(SRC, s.slice(2)) : s.startsWith('.') && ctx.parentURL?.startsWith('file:') ? path.resolve(path.dirname(fileURLToPath(ctx.parentURL)), s) : null;
  return next(from && !path.extname(from) && existsSync(`${from}.ts`) ? pathToFileURL(`${from}.ts`).href : s, ctx);
} });
