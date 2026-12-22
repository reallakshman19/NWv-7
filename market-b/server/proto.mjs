/**
 * Upstox sends live prices in protocol-buffer form. This reads (and, for the tests, writes) the
 * few message shapes in its MarketDataFeed v3 file, so no library is needed.
 * https://assets.upstox.com/feed/market-data-feed/v3/MarketDataFeed.proto
 */
const LTPC = { 1: ['ltp', 'double'], 2: ['ltt', 'int'], 3: ['ltq', 'int'], 4: ['cp', 'double'], 5: ['iep', 'wrapped'], 6: ['ctsVwap', 'wrapped'] };
const QUOTE = { 1: ['bidQ', 'int'], 2: ['bidP', 'double'], 3: ['askQ', 'int'], 4: ['askP', 'double'] };
const GREEKS = { 1: ['delta', 'double'], 2: ['theta', 'double'], 3: ['gamma', 'double'], 4: ['vega', 'double'], 5: ['rho', 'double'] };
const BAR = { 1: ['interval', 'string'], 2: ['open', 'double'], 3: ['high', 'double'], 4: ['low', 'double'], 5: ['close', 'double'], 6: ['vol', 'int'], 7: ['ts', 'int'] };
const BARS = { 1: ['ohlc', [BAR]] };
const MARKET = {
  1: ['ltpc', LTPC], 2: ['marketLevel', { 1: ['bidAskQuote', [QUOTE]] }], 3: ['optionGreeks', GREEKS], 4: ['marketOHLC', BARS],
  5: ['atp', 'double'], 6: ['vtt', 'int'], 7: ['oi', 'double'], 8: ['iv', 'double'], 9: ['tbq', 'double'], 10: ['tsq', 'double'],
  11: ['iep', 'double'], 12: ['rp', 'double'], 13: ['ieq', 'int'], 14: ['iiqTotal', 'int'], 15: ['iiqM', 'int'], 16: ['casEligible', 'bool'],
};
const FEED = {
  1: ['ltpc', LTPC],
  2: ['fullFeed', { 1: ['marketFF', MARKET], 2: ['indexFF', { 1: ['ltpc', LTPC], 2: ['marketOHLC', BARS] }] }],
  3: ['firstLevelWithGreeks', { 1: ['ltpc', LTPC], 2: ['firstDepth', QUOTE], 3: ['optionGreeks', GREEKS], 4: ['vtt', 'int'], 5: ['oi', 'double'], 6: ['iv', 'double'] }],
  4: ['requestMode', 'int'],
};
const STATUS = { 1: ['status', 'string'], 2: ['updatedTime', 'int'] };
const map = value => ({ map: value });
export const FEED_RESPONSE = {
  1: ['type', 'int'], 2: ['feeds', map(FEED)], 3: ['currentTs', 'int'],
  4: ['marketInfo', { 1: ['segmentStatus', map('int')], 2: ['casMarketStatus', map(STATUS)], 3: ['preOpenSessionStatus', map(STATUS)], 4: ['expiringIndexStatus', map(STATUS)] }],
};
export const FEED_TYPES = ['initial_feed', 'live_feed', 'market_info'];
export const SEGMENT_STATUS = ['PRE_OPEN_START', 'PRE_OPEN_END', 'NORMAL_OPEN', 'NORMAL_CLOSE', 'CLOSING_START', 'CLOSING_END'];
const WRAPPED = { 1: ['value', 'double'] };

function varint(buffer, at) {
  let value = 0n; let shift = 0n;
  for (let index = at; ; index += 1) {
    if (index >= buffer.length || shift > 63n) throw new Error('Broken message');
    const byte = buffer[index];
    value |= BigInt(byte & 127) << shift;
    if (byte < 128) return [Number(BigInt.asIntN(64, value)), index + 1];
    shift += 7n;
  }
}

export function decode(shape, buffer) {
  const result = {};
  let at = 0;
  while (at < buffer.length) {
    let tag; [tag, at] = varint(buffer, at);
    const wire = tag & 7; let raw;
    if (wire === 0) [raw, at] = varint(buffer, at);
    else if (wire === 1) { if (at + 8 > buffer.length) throw new Error('Broken message'); raw = buffer.readDoubleLE(at); at += 8; }
    else if (wire === 5) at += 4;
    else if (wire === 2) {
      let length; [length, at] = varint(buffer, at);
      if (length < 0 || at + length > buffer.length) throw new Error('Broken message');
      raw = buffer.subarray(at, at + length); at += length;
    } else throw new Error('Broken message');
    const field = shape[tag >>> 3];
    if (!field) continue;
    const [name, type] = field;
    if (type === 'double' || type === 'int') result[name] = raw;
    else if (type === 'bool') result[name] = raw === 1;
    else if (type === 'string') result[name] = raw.toString('utf8');
    else if (type === 'wrapped') result[name] = decode(WRAPPED, raw).value ?? 0;
    else if (Array.isArray(type)) (result[name] ??= []).push(decode(type[0], raw));
    else if (type.map) {
      const entry = decode({ 1: ['key', 'string'], 2: ['value', type.map] }, raw);
      (result[name] ??= {})[entry.key ?? ''] = entry.value ?? (typeof type.map === 'string' ? 0 : {});
    } else result[name] = decode(type, raw);
  }
  return result;
}

const bytesOf = value => { let left = BigInt.asUintN(64, BigInt(value)); const out = []; do { const byte = Number(left & 127n); left >>= 7n; out.push(left ? byte | 128 : byte); } while (left); return Buffer.from(out); };
const block = bytes => Buffer.concat([bytesOf(bytes.length), bytes]);
export function encode(shape, value) {
  const parts = [];
  for (const [number, [name, type]] of Object.entries(shape)) {
    if (value?.[name] === undefined) continue;
    const put = (wire, bytes) => parts.push(bytesOf(Number(number) * 8 + wire), bytes);
    const item = value[name];
    if (type === 'double') { const bytes = Buffer.alloc(8); bytes.writeDoubleLE(item); put(1, bytes); }
    else if (type === 'int') put(0, bytesOf(item));
    else if (type === 'bool') put(0, bytesOf(item ? 1 : 0));
    else if (type === 'string') put(2, block(Buffer.from(item)));
    else if (type === 'wrapped') put(2, block(encode(WRAPPED, { value: item })));
    else if (Array.isArray(type)) for (const row of item) put(2, block(encode(type[0], row)));
    else if (type.map) for (const [key, entry] of Object.entries(item)) put(2, block(encode({ 1: ['key', 'string'], 2: ['value', type.map] }, { key, value: entry })));
    else put(2, block(encode(type, item)));
  }
  return Buffer.concat(parts);
}
