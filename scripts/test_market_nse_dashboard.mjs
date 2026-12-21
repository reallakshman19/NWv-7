import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {test} from 'node:test';
import {createNseDashboardHandler,lookupNseDashboard} from './market-nse-dashboard.mjs';
import {parseLocalIndexSnapshot} from '../src/market/features/indices/localIndexSnapshot.js';
import {mayPerformSourceAction,NSE_DASHBOARD_SOURCE_ID} from '../src/market/registry/sourceRegistry.js';
import {nseDashboardTransport,NSE_DASHBOARD_PATH,NSE_PAGES_ORIGIN} from '../src/market/services/nseDashboardClient.js';

const now = Date.parse('2026-12-21T08:00:00+05:30');

test('the public site requires an explicit opt-in before using the desktop NSE client', () => {
  const pages=new URL(NSE_PAGES_ORIGIN);
  assert.equal(nseDashboardTransport(pages),null);
  assert.equal(nseDashboardTransport(pages,{companionEnabled:true}),'local-client');
  assert.equal(nseDashboardTransport(new URL('http://localhost:4173')),'same-origin');
  assert.equal(nseDashboardTransport(new URL('http://192.0.2.4'),{companionEnabled:true}),null);
});

function simulateNse(results) {
  return async (_endpoint, request) => {
    const message = JSON.parse(request.body);
    if (message.method === 'notifications/initialized') return new Response(null, {status:202});
    const payload = message.method === 'initialize'
      ? {protocolVersion:'2025-03-26'}
      : {content:[{type:'text',text:JSON.stringify(await results(message.params))}]};
    const event = 'event: message\r\ndata: ' + JSON.stringify({jsonrpc:'2.0',id:message.id,result:payload}) + '\r\n\r\n';
    return new Response(event, {headers:{'Content-Type':'text/event-stream'}});
  };
}

test('keeps the actual exchange timestamp across market closure and falls back only for the missing index', async () => {
  const fallbackFilters = [];
  const fetcher = simulateNse(({name,arguments:args}) => {
    if (name === 'cm_get_live_indices') return {
      nseTimestamp:'18-Dec-2026 15:40:00',updatedAt:'2026-12-21T02:00:00Z',indices:{[args.group]:args.group==='derivatives'?[
        {indexName:'NIFTY 50',last:123.45,timeVal:'18-Dec-2026 15:50'},
        {indexName:'NIFTY BANK EXAMPLE',last:990},
        {indexName:'NIFTY NEXT 50',last:400},
      ]:[
        {indexName:'NIFTY MIDCAP 150',last:234},
        {indexName:'NIFTY SMLCAP 250',last:345},
        {indexName:'INDIA VIX',last:10},
      ]},
    };
    assert.equal(name, 'get_index_snapshot');
    fallbackFilters.push(args.filter);
    assert.deepEqual(args, {date:'today',filter:'NIFTY BANK'});
    return {date:'2026-12-18',requested_date:'2026-12-21',indices:[{indexName:'Nifty Bank',date:'2026-12-18',close:234.56}]};
  });
  const {rows} = await lookupNseDashboard({kind:'indices'}, {fetcher,now});
  assert.deepEqual(fallbackFilters, ['NIFTY BANK']);
  assert.deepEqual(rows.map(({id,value,asOf,date,kind}) => [id,value,asOf,date,kind]), [
    ['INDEX:NSE:NIFTY50',123.45,'2026-12-18T10:10:00.000Z','2026-12-18','delayed'],
    ['INDEX:NSE:BANKNIFTY',234.56,null,'2026-12-18','close'],
    ['INDEX:NSE:NIFTYMIDCAP150',234,'2026-12-18T10:10:00.000Z','2026-12-18','delayed'],
    ['INDEX:NSE:NIFTYSMALLCAP250',345,'2026-12-18T10:10:00.000Z','2026-12-18','delayed'],
    ['INDEX:NSE:NIFTYNEXT50',400,'2026-12-18T10:10:00.000Z','2026-12-18','delayed'],
    ['INDEX:NSE:INDIAVIX',10,'2026-12-18T10:10:00.000Z','2026-12-18','delayed'],
  ]);
});

test('qualifies only the exact cash equity and rejects a future source timestamp', async () => {
  for (const stock of [
    {symbol:'DIFFERENT',series:'EQ',latestTimestamp:'2026-12-18 15:30:00'},
    {symbol:'EXAMPLE',series:'BE',latestTimestamp:'2026-12-18 15:30:00'},
    {symbol:'EXAMPLE',series:'EQ',latestTimestamp:'2026-12-21 09:20:00'},
    {symbol:'EXAMPLE',series:'EQ',latestTimestamp:'2026-02-30 09:20:00'},
  ]) {
    const fetcher=simulateNse(() => ({stock:{...stock,type:'CM',lastTradedPrice:10}}));
    assert.deepEqual(await lookupNseDashboard({kind:'stock',symbol:'EXAMPLE'}, {fetcher,now}), {rows:[]});
  }
});

test('source permissions permit local display only and reject arbitrary remote operation', async () => {
  assert.equal(mayPerformSourceAction(NSE_DASHBOARD_SOURCE_ID,'LOCAL_DISPLAY'), true);
  assert.equal(mayPerformSourceAction(NSE_DASHBOARD_SOURCE_ID,'BROWSER_FETCH'), false);
  assert.equal(mayPerformSourceAction(NSE_DASHBOARD_SOURCE_ID,'LOCAL_CALCULATE'), false);
  assert.equal(mayPerformSourceAction(NSE_DASHBOARD_SOURCE_ID,'PUBLIC_SNAPSHOT'), false);
  await assert.rejects(lookupNseDashboard({kind:'stock',symbol:'EXAMPLE/OTHER'},{fetcher:() => assert.fail('Unexpected request')}), /Unsupported NSE lookup/);
});

test('display-only NSE MCP observations cannot be admitted to the exportable snapshot', () => {
  const snapshot = {
    version:1, ownerVerified:true, localUseAndCsvPermission:'test permission reference',
    quotes:[{indexId:'INDEX:NSE:NIFTY50',value:'100',quoteAt:'2026-12-18T10:10:00Z',
      provider:'Licensed test provider',sourceReference:'test source reference'}],
  };
  assert.equal(parseLocalIndexSnapshot(snapshot,now).length,1);
  for (const provider of [NSE_DASHBOARD_SOURCE_ID,'NSE MCP']) {
    const quotes=snapshot.quotes.map(quote=>({...quote,provider}));
    assert.throws(()=>parseLocalIndexSnapshot({...snapshot,quotes},now),/display-only source/);
  }
});

test('one market refresh keeps the watchlist exact and uses the exchange time for breadth and movers', async () => {
  const symbols = [];
  const fetcher = simulateNse(({name,arguments:args}) => {
    if (name === 'cm_get_live_indices') return {
      nseTimestamp:'18-Dec-2026 15:40:00', indices:{[args.group]:args.group==='derivatives'
        ? ['NIFTY 50','NIFTY BANK','NIFTY NEXT 50'].map(indexName => ({indexName,last:100}))
        : ['NIFTY MIDCAP 150','NIFTY SMLCAP 250','INDIA VIX'].map(indexName => ({indexName,last:100}))},
    };
    if (name === 'cm_get_stock_quote') {
      symbols.push(args.symbol);
      return {stock:{type:'CM',symbol:args.symbol,series:args.symbol==='EXCLUDED'?'BE':'EQ',lastTradedPrice:12,
        latestTimestamp:'2026-12-18 15:41:00'}};
    }
    assert.equal(name,'cm_get_market_wrap');
    return {nseTimestamp:'18-Dec-2026 15:40:00',updatedAt:'2026-12-21T02:00:00Z',
      stocks:{segment:'mainboard',series:['EQ'],count:10,advanced:5,declined:3,unchanged:2,updatedAt:'2026-12-21T02:00:00Z'},
      niftyMovers:{index:'Nifty 50',gainers:[{symbol:'EXAMPLE',lastPrice:12,percChange:2}],losers:[]}};
  });
  const result = await lookupNseDashboard({kind:'market',symbols:['EXAMPLE','EXAMPLE','EXCLUDED']}, {fetcher,now});
  assert.equal(result.rows.length,6);
  assert.deepEqual(symbols.sort(),['EXAMPLE','EXCLUDED'].sort());
  assert.deepEqual(result.stocks.map(({id,asOf})=>[id,asOf]),[['NSE:EXAMPLE','2026-12-18T10:11:00.000Z']]);
  assert.deepEqual(result.breadth,{asOf:'2026-12-18T10:10:00.000Z',date:'2026-12-18',count:10,advanced:5,declined:3,unchanged:2});
  assert.deepEqual(result.movers,{asOf:'2026-12-18T10:10:00.000Z',date:'2026-12-18',gainers:[{symbol:'EXAMPLE',value:12,changePercent:2}],losers:[]});
});

test('the local web client allows only its configured browser origin and never caches results', async t => {
  let calls = 0;
  const listener = createServer(createNseDashboardHandler({browserOrigin:NSE_PAGES_ORIGIN,lookup:async (query)=>{
    calls++;
    assert.deepEqual(query,{kind:'market',symbols:[]});
    return {rows:[]};
  }})).listen(0,'127.0.0.1');
  await once(listener,'listening');
  t.after(()=>new Promise(resolve=>listener.close(resolve)));
  const url = `http://127.0.0.1:${listener.address().port}${NSE_DASHBOARD_PATH}`;
  const foreign = await fetch(url,{method:'OPTIONS',headers:{Origin:'https://example.com','Access-Control-Request-Method':'POST'}});
  assert.equal(foreign.status,403);
  assert.equal(foreign.headers.has('Access-Control-Allow-Origin'),false);
  const preflight = await fetch(url,{method:'OPTIONS',headers:{Origin:NSE_PAGES_ORIGIN,'Access-Control-Request-Method':'POST'}});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),NSE_PAGES_ORIGIN);
  assert.equal(calls,0);
  const reply = await fetch(url,{method:'POST',headers:{Origin:NSE_PAGES_ORIGIN,'Content-Type':'application/json'},
    body:JSON.stringify({kind:'market',symbols:[]})});
  assert.equal(reply.status,200);
  assert.equal(reply.headers.get('Cache-Control'),'no-store');
  assert.equal(reply.headers.has('Access-Control-Allow-Credentials'),false);
  assert.deepEqual(await reply.json(),{rows:[]});
  assert.equal(calls,1);
});
