import { getJson, positive } from './http.js';

export const COINS = Object.freeze({
  BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', XRP: 'XRP', BNB: 'BNB', ADA: 'Cardano',
  DOGE: 'Dogecoin', TRX: 'TRON', LINK: 'Chainlink', AVAX: 'Avalanche',
});
export const DEFAULT_COINS = Object.freeze(['BTC', 'ETH', 'SOL']);
const CODES = Object.keys(COINS);
export const BINANCE_URL = 'https://data-api.binance.vision/api/v3/ticker/24hr?symbols=' +
  encodeURIComponent(JSON.stringify(CODES.map(code => code + 'USDT')));
export const COINBASE_URL = 'https://api.coinbase.com/v2/exchange-rates?currency=USD';

export function parseBinance(rows) {
  if (!Array.isArray(rows)) throw new Error('sent an unexpected reply');
  const coins = {};
  let at = 0;
  for (const row of rows) {
    const code = String(row?.symbol).replace(/USDT$/, '');
    const usd = Number(row?.lastPrice), change = Number(row?.priceChangePercent);
    if (!COINS[code] || !positive(usd) || !Number.isFinite(change)) continue;
    coins[code] = { usd, change: change / 100 };
    at = Math.max(at, Number(row.closeTime) || 0);
  }
  if (!coins.BTC || !at) throw new Error('sent no Bitcoin price');
  return { coins, at };
}

/** Coinbase gives no day change and no time, so the time is when we asked. */
export function parseCoinbase(payload, now) {
  const rates = payload?.data?.currency === 'USD' ? payload.data.rates : null;
  const coins = {};
  for (const code of CODES) {
    const rate = Number(rates?.[code]);
    if (positive(rate)) coins[code] = { usd: 1 / rate, change: null };
  }
  if (!coins.BTC) throw new Error('sent no Bitcoin price');
  return { coins, at: now };
}

export const CRYPTO_SOURCES = [
  { id: 'binance-data', label: 'Binance public data', load: async ({ signal }) => parseBinance(await getJson('binance-data', BINANCE_URL, signal)) },
  { id: 'coinbase', label: 'Coinbase', load: async ({ signal, now }) => parseCoinbase(await getJson('coinbase', COINBASE_URL, signal), now) },
];
