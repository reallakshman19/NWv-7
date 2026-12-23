/** A whole Market_B on a made-up market, without a web server. */
import assert from 'node:assert/strict';
import { createApi } from '../server/api.mjs';
import { createApp } from '../server/app.mjs';
import { createTokenBox } from '../server/auth.mjs';
import { tempFolder } from './helpers.mjs';
import { madeUpMarket, START } from './madeUpMarket.mjs';

const TOKEN = 'made-up-token-for-tests-0123456789';
export async function program(t, { token = TOKEN, pull = true } = {}) {
  const places = tempFolder(t); let time = START;
  const now = () => time, market = madeUpMarket({ token: TOKEN, now }), tokens = createTokenBox({ folder: places.secrets, now });
  if (token) tokens.save(token);
  // The clock jumps over every wait inside a rate limit.
  const app = createApp({ paths: places, tokens, now, fetchImpl: market.fetchImpl, WebSocketImpl: class { constructor() { this.readyState = 0; } close() {} send() {} }, makeWorld: market.makeWorld, wait: (work, ms) => { time += ms; setImmediate(work); }, log: () => {} });
  t.after(() => app.stop());
  await app.symbols.refresh(); app.world.start(); if (pull) await app.board.pull();
  const api = createApi(app), ask = (route, body, method = body === undefined ? 'GET' : 'POST') => { const url = new URL('http://x' + route); return api.answer(method, url.pathname, url.searchParams, body); };
  const until = async (check, what) => { for (let turn = 0; turn < 400; turn += 1) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 10)); } assert.fail('waited too long for ' + what); };
  return { app, ask, market, until, later: ms => { time += ms; }, calls: part => market.asked.filter(address => address.includes(part)).length };
}
