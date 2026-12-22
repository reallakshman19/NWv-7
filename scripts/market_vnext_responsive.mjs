/** MP14 built-app responsive proof; synthetic browser context, no third-party data. */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';

const previewPort=process.env.MARKET_PREVIEW_PORT||'4173';
const base=new URL('/',`http://127.0.0.1:${previewPort}`).href;
const widths=[320,360,390,430,768,1280];
const ids=['overview','indices','equity','portfolio','funds','ipo-events','currency-macro','lab','health'];
const labels=['Overview','Indices & sectors','Equity','Portfolio','Mutual funds','IPO & events','Currency & macro','Investment lab','Data health'];
const webRefreshOnly=process.argv.includes('--web-refresh-only');
const directory=webRefreshOnly?'reports/market-vnext-responsive/web-refresh':'reports/market-vnext-responsive';
const results=[];
let preview,browser;
let controls = null;
function requireProof(condition,reason){if(!condition)throw new Error(reason);}
const corsHeaders = { 'access-control-allow-origin': '*' };

async function checkStaticMarketRefresh(browser){
  const origin='https://reallakshman19.github.io';
  const prefix='/NWv-7/';
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  let quotes=0,activity=0,bseQuotes=0,companion=0;
  try{
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin&&url.pathname.startsWith(prefix)){
        const asset=await fetch(new URL(url.pathname.slice(prefix.length)+url.search,base));
        return route.fulfill({status:asset.status,contentType:asset.headers.get('content-type')||'application/octet-stream',
          body:Buffer.from(await asset.arrayBuffer())});
      }
      if(url.hostname==='127.0.0.1'||url.hostname==='localhost'){
        companion++;
        return route.abort();
      }
      if(url.hostname==='s3.tradingview.com'&&url.pathname==='/external-embedding/embed-widget-market-quotes.js'){
        return route.fulfill({contentType:'application/javascript',
          body:`document.querySelector('.tradingview-widget-container__widget').textContent='BSE fixture ${++bseQuotes}';`});
      }
      if(url.origin==='https://alphatradeai.in'&&/^\/embed\/heatmap\/(nifty-50|bank-nifty|sectors)\/(dark|light)$/.test(url.pathname)){
        return route.fulfill({contentType:'text/html',body:`<p>Heatmap fixture ${++activity}</p>`});
      }
      if(url.hostname==='www.plenitude.co.in'){
        if(url.pathname==='/embed/market') return route.fulfill({contentType:'text/html',body:`<p>Activity fixture ${++activity}</p>`});
        if(url.pathname==='/embed/indices') return route.fulfill({contentType:'text/html',body:`<p>Benchmarks fixture ${++quotes}</p>`});
      }
      return route.abort();
    });

    const page=await context.newPage();
    await page.addInitScript(()=>localStorage.setItem('newsapp.market-watchlist.v2',JSON.stringify({schemaVersion:2,keys:['NSE:M&M']})));
    await page.clock.setFixedTime(new Date('2026-12-21T18:00:00+05:30'));
    const benchmark=page.frameLocator('.market-hosted-quote-frame');
    const marketActivity=page.frameLocator('.market-activity-frame');
    const refresh=page.getByRole('button',{name:'Reload widgets',exact:true});
    const refreshNse=page.getByRole('button',{name:'Refresh NSE',exact:true});
    await page.goto(origin+prefix+'#/market-old?view=overview',{waitUntil:'domcontentloaded'});
    await benchmark.getByText('BSE fixture 1',{exact:true}).waitFor();
    await marketActivity.getByText('Heatmap fixture 1',{exact:true}).waitFor();
    requireProof(await refreshNse.count()===0,'PUBLIC_REFRESH_EXPOSED_COMPANION_BY_DEFAULT');
    requireProof(await page.getByRole('link',{name:'Download official CSV',exact:true}).isVisible(),'OFFICIAL_CLOSING_LINK_MISSING');

    await refresh.click();
    await benchmark.getByText('BSE fixture 2',{exact:true}).waitFor();
    await marketActivity.getByText('Heatmap fixture 2',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Show Plenitude Connect quotes',exact:true}).click();
    await benchmark.getByText('Benchmarks fixture 1',{exact:true}).waitFor();

    await page.getByText('Tools',{exact:true}).click();
    await page.getByRole('button',{name:'Enable desktop NSE',exact:true}).click();
    await refreshNse.waitFor();
    await page.reload({waitUntil:'domcontentloaded'});
    await benchmark.getByText('Benchmarks fixture 2',{exact:true}).waitFor();
    await marketActivity.getByText('Heatmap fixture 3',{exact:true}).waitFor();
    requireProof(await refreshNse.count()===0,'RELOAD_KEPT_COMPANION_ENABLED');
    await page.getByRole('button',{name:'Breadth & movers'}).click();
    await marketActivity.getByText('Activity fixture 4',{exact:true}).waitFor();
    requireProof(companion===0,'PUBLIC_REFRESH_REQUESTED_LOOPBACK');

    await page.getByRole('link',{name:'Indices',exact:true}).click();
    const nseWidget='.market-hosted-quote-frame[data-provider="plenitude"]';
    const bseWidget='.market-hosted-quote-frame[data-provider="tradingview"]';
    await page.frameLocator(nseWidget).getByText('Benchmarks fixture 3',{exact:true}).waitFor();
    await page.frameLocator(bseWidget).getByText('BSE fixture 3',{exact:true}).waitFor();
    requireProof(await page.locator(nseWidget).evaluate(frame=>{
      const card=document.querySelector('.market-index-card');
      return Boolean(card&&(frame.compareDocumentPosition(card)&Node.DOCUMENT_POSITION_FOLLOWING));
    }),'INDEX_QUOTES_HIDDEN_BELOW_THE_DIRECTORY');
    const sourceConfig=decodeURIComponent(await page.locator(bseWidget).getAttribute('src'));
    requireProof(sourceConfig.includes('"name":"BSE:BSE500"')&&sourceConfig.includes('"name":"BSE:SENSEX"'),
      'INDEX_LIST_MISSING_BSE_SYMBOLS');
    requireProof(await page.getByRole('link',{name:'Official NSE indices ↗',exact:true}).isVisible(),'OFFICIAL_NSE_FALLBACK_MISSING');
    const closeDetails=page.locator('.market-index-closing-details');
    requireProof(await closeDetails.evaluate(details=>!details.open),'CLOSING_REPORT_HIDES_FIRST_SCREEN_QUOTES');
    await closeDetails.locator('summary').click();
    requireProof(await closeDetails.getByRole('link',{name:'Download official CSV',exact:true}).isVisible(),'INDEX_CLOSING_LINK_MISSING');
    await closeDetails.locator('summary').click();
    await refresh.click();
    await page.frameLocator(nseWidget).getByText('Benchmarks fixture 4',{exact:true}).waitFor();
    await page.frameLocator(bseWidget).getByText('BSE fixture 4',{exact:true}).waitFor();
    await page.getByRole('combobox',{name:'Market',exact:true}).selectOption('NSE');
    requireProof(await page.locator(bseWidget).count()===0,'INDEX_FILTER_IGNORED_BY_BSE_WIDGET');
    await page.getByRole('searchbox',{name:'Search indices'}).fill('NIFTY BANK');
    await page.waitForFunction(selector=>new URL(document.querySelector(selector).src).searchParams.get('list')==='nifty-bank',nseWidget);

    await page.getByRole('link',{name:'Dashboard',exact:true}).click();
    await benchmark.getByText(/^Benchmarks fixture \d+$/).waitFor();
    await marketActivity.getByText('Heatmap fixture 5',{exact:true}).waitFor();
    for(const [label,number] of [['Bank NIFTY',6],['Sectors',7]]){
      await page.getByRole('button',{name:label,exact:true}).click();
      await marketActivity.getByText('Heatmap fixture '+number,{exact:true}).waitFor();
    }
    await page.getByRole('button',{name:'Hide provider widgets',exact:true}).click();
    const nseLink=page.getByRole('link',{name:'View M&M on NSE'});
    requireProof(await nseLink.getAttribute('href')==='https://www.nseindia.com/get-quotes/equity?symbol=M%26M','WATCHLIST_NSE_FALLBACK');
    const csv='Index Name,Index Date,Open Index Value,High Index Value,Low Index Value,Closing Index Value,Points Change,Change(%),Volume,Turnover (Rs. Cr.),P/E,P/B,Div Yield\nNIFTY 50,21-12-2026,100,110,90,101.50,1.5,1.5,1,1,1,1,1\nNIFTY BANK,21-12-2026,200,220,180,199.00,-1,-0.5,1,1,1,1,1';
    await page.locator('section').filter({has:page.getByRole('heading',{name:'Official NSE closing CSV'})}).locator('input[type=file]').last().setInputFiles({
      name:'ind_close_all_21122026.csv',mimeType:'text/csv',buffer:Buffer.from(csv),
    });
    const summary=page.getByRole('region',{name:'NSE closing summary',exact:true});
    await summary.getByText('101.50',{exact:true}).waitFor();
    await summary.getByText('-0.50%',{exact:true}).waitFor();
    await summary.getByText('2026-12-21',{exact:true}).waitFor();
    requireProof(await summary.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('.market-activity-board'))&Node.DOCUMENT_POSITION_FOLLOWING)),'CLOSE_SUMMARY_ORDER');
    const countsBeforeReload=[quotes,activity,bseQuotes];
    await page.reload({waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'Show provider widgets',exact:true}).waitFor();
    requireProof(await refresh.isDisabled(),'SAVED_WIDGET_OPT_OUT_IGNORED');
    requireProof([quotes,activity,bseQuotes].every((count,index)=>count===countsBeforeReload[index])&&companion===0,'OPT_OUT_REQUESTED_A_FEED');
    return {status:'PASS',companionRequests:companion,persistedProvider:true,indexListRefresh:true};
  }finally{await context.close();}
}

async function checkWarmUsdCache(browser) {
  // Fully synthetic response: this is a cache/mount integration control, not live FX evidence.
  const cases = [
    { name: 'fresh-ecb', referenceProvider: 'ecb', ageDays: 0, calls: 0 },
    { name: 'fresh-unqualified', ageDays: 0, calls: 1 },
    { name: 'expired-ecb', referenceProvider: 'ecb', ageDays: 4, calls: 1 }
  ];
  const results = [];
  for (const fixture of cases) {
    const context = await browser.newContext({ viewport: { width: 320, height: 900 }, serviceWorkers: 'block' });
    try {
      const now = new Date('2026-11-23T18:00:00Z');
      const today = now.toISOString().slice(0, 10);
      const date = new Date(now.getTime() - fixture.ageDays * 86400000).toISOString().slice(0, 10);
      await context.addInitScript(({ date, referenceProvider, checkedAt }) => {
        localStorage.setItem('newsapp.usd-inr.frankfurter.v1', JSON.stringify({
          payload: { base: 'USD', quote: 'INR', rate: 81, date,
            ...(referenceProvider ? { referenceProvider } : {}) }, checkedAt
        }));
      }, { date, referenceProvider: fixture.referenceProvider, checkedAt: now.getTime() });
      let requests = 0;
      const unexpected = [];
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname === '127.0.0.1') return route.continue();
        if (url.hostname === 'api.frankfurter.dev') {
          if (url.pathname + url.search === '/v2/rate/usd/inr?providers=ecb') {
            requests++;
            return route.fulfill({ json: { base: 'USD', quote: 'INR', rate: 83, date: today },
              headers: corsHeaders });
          }
          const ecbPair = /^\/v2\/rate\/(eur|gbp)\/inr\?providers=ecb$/.exec(url.pathname + url.search);
          if (ecbPair) {
            return route.fulfill({ headers: corsHeaders, json: {
              base: ecbPair[1].toUpperCase(), quote: 'INR', rate: 100, date: today
            } });
          }
          unexpected.push(url.pathname);
        }
        return route.abort();
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(now);
      await page.goto(base + '#/market-classic?view=currency-macro', { waitUntil: 'domcontentloaded' });
      const row = page.getByRole('list', { name: 'Dated currency references' })
        .getByRole('listitem').filter({ has: page.getByText('USD / INR', { exact: true }) });
      await row.getByText('ECB-derived cross via Frankfurter', { exact: true }).waitFor();
      await row.getByRole('button', { name: 'Refresh USD / INR', exact: true }).waitFor();
      requireProof(await row.locator('time').getAttribute('datetime') === today, 'USD_CACHE_WRONG_DATE');
      // Verify displayed result against the synthetic input, never publish the rate.
      const value = await row.locator('.md3-fx-value').textContent();
      requireProof(value.includes(fixture.calls ? '83' : '81'), 'USD_CACHE_WRONG_VALUE');
      requireProof(requests === fixture.calls && unexpected.length === 0, 'USD_CACHE_WRONG_REQUEST_COUNT');
      results.push({ case: fixture.name, expectedRequests: fixture.calls, requests, status: 'PASS' });
    } finally { await context.close(); }
  }
  return results;
}

async function checkUsdRecovery(browser) {
  const results = [];
  for (const scenario of ['attributed fallback', 'blocked currency widget', 'expired reference', 'all deliveries failed']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: 'block' });
    try {
      const widgetBlocked = scenario === 'blocked currency widget';
      const success = scenario === 'attributed fallback' || widgetBlocked;
      let widgetRequests = 0;
      const attempts = [];
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === new URL(base).origin) return route.continue();
        if (url.href === 'https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js') {
          if (route.request().frame().url().includes('Currency%20quotes')) widgetRequests++;
          return widgetBlocked ? route.abort() : route.fulfill({
            contentType: 'application/javascript',
            body: "document.querySelector('.tradingview-widget-container__widget').textContent = 'SYNTHETIC FX WIDGET';",
          });
        }
        if (url.hostname === 'api.frankfurter.dev') {
          if (url.pathname === '/v2/rate/usd/inr') {
            attempts.push('frankfurter');
            return scenario === 'all deliveries failed'
              ? route.fulfill({ headers: corsHeaders, status: 503 })
              : route.fulfill({ headers: corsHeaders, json: { base: 'USD', quote: 'INR', rate: 81, date: '2026-11-26' } });
          }
          const ecbPair = /^\/v2\/rate\/(eur|gbp)\/inr$/.exec(url.pathname);
          if (ecbPair) {
            return route.fulfill({ headers: corsHeaders, json: {
              base: ecbPair[1].toUpperCase(), quote: 'INR', rate: 100, date: '2026-11-30'
            } });
          }
        }
        if (url.hostname === 'data-api.ecb.europa.eu' && url.pathname.includes('D.USD+INR.')) {
          attempts.push('ecb');
          return route.fulfill({ headers: corsHeaders, contentType: 'text/csv', body: 'unexpected,data' });
        }
        if (url.hostname === 'allratestoday.com' && url.searchParams.get('to') === 'USD,INR') {
          attempts.push('allratestoday');
          return success ? route.fulfill({ headers: corsHeaders, json: {
            amount: 1, base: 'EUR', date: '2026-11-30', rates: { USD: 1.2, INR: 108 },
            source: 'European Central Bank reference rates, served by AllRatesToday'
          } }) : route.fulfill({ status: 429, headers: corsHeaders });
        }
        return route.abort();
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date('2026-11-30T17:00:00Z'));
      await page.goto(base + '#/market-classic?view=currency-macro', { waitUntil: 'domcontentloaded' });
      const row = page.getByRole('list', { name: 'Dated currency references' })
        .getByRole('listitem').filter({ has: page.getByText('USD / INR', { exact: true }) });
      if (success) {
        const credit = row.getByRole('link', { name: 'AllRatesToday', exact: true });
        await credit.waitFor();
        requireProof(await credit.getAttribute('href') === 'https://allratestoday.com/', 'USD_FALLBACK_CREDIT');
        requireProof(await row.locator('time').getAttribute('datetime') === '2026-11-30', 'USD_RECOVERY_DATE');
        requireProof((await row.locator('.md3-fx-value').textContent()).includes('90.00'), 'USD_RECOVERY_VALUE');
      } else {
        await row.getByText(scenario === 'expired reference' ? 'Historical only' : 'Rate unavailable.', { exact: true }).waitFor();
        requireProof(await row.locator('.md3-fx-value').count() === 0, 'USD_EXPIRED_PRESENTED_AS_CURRENT');
      }
      requireProof(attempts.join() === 'frankfurter,ecb,allratestoday', 'USD_RECOVERY_ORDER:' + attempts.join());
      results.push({ scenario, attempts: [...attempts], status: 'PASS' });
      if (success) {
        await row.getByRole('link', { name: 'USD/INR history' }).click();
        await page.getByRole('heading', { name: 'USD / INR Rate Trajectory', exact: true }).waitFor();
        const fxBoard = page.getByRole('region', { name: 'Provider currency quotes' });
        requireProof(await fxBoard.locator('iframe').count() === 0, 'CURRENCY_WIDGET_LOADED_BEFORE_CONSENT');
        await fxBoard.getByRole('button', { name: 'Enable Live Feeds', exact: true }).click();
        const frame = fxBoard.getByTitle('Currency quotes from TradingView');
        if (widgetBlocked) {
          await fxBoard.getByText('Currency quotes could not load.', { exact: false }).waitFor();
          requireProof(await frame.count() === 0, 'BLOCKED_CURRENCY_WIDGET_STILL_VISIBLE');
          requireProof(await fxBoard.getByRole('button', { name: 'Retry' }).isVisible(), 'CURRENCY_WIDGET_RETRY_MISSING');
        } else {
          await frame.waitFor();
          const src = decodeURIComponent((await frame.getAttribute('src')).split(',')[1]);
          for (const symbol of ['OMRINR','USDINR','EURINR','GBPINR']) {
            requireProof(src.includes('FX_IDC:' + symbol), 'CURRENCY_DESK_WIDGET_SYMBOL:' + symbol);
          }
          await fxBoard.frameLocator('iframe').getByText('SYNTHETIC FX WIDGET', { exact: true }).waitFor();
        }
        requireProof(widgetRequests > 0, 'CURRENCY_WIDGET_SCRIPT_NOT_REQUESTED');
        requireProof(await fxBoard.getByRole('link', { name: /Currency quotes on TradingView/ }).isVisible(), 'CURRENCY_WIDGET_SOURCE_MISSING');
      }
    } finally { await context.close(); }
  }
  return results;
}
async function checkProviderRecovery(browser) {
  // The opaque data URL wrapper loads in both cases. The provider script is either
  // intercepted with a harmless synthetic marker or blocked entirely.
  // No real third-party requests, prices, scraping or widget success claim.
  const results = [];
  for (const mode of ['synthetic-content', 'blocked-content']) {
    const context = await browser.newContext({ viewport: { width: 320, height: 900 }, serviceWorkers: 'block' });
    try {
      let attempts = 0;
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname === '127.0.0.1') return route.continue();
        if (url.hostname === 's3.tradingview.com' && url.pathname === '/external-embedding/embed-widget-market-quotes.js') {
          attempts++;
          if (mode === 'synthetic-content') {
            return route.fulfill({ contentType: 'application/javascript', body:
              "document.querySelector('.tradingview-widget-container__widget').textContent = 'SYNTHETIC PROVIDER CONTENT';" });
          }
        }
        return route.abort();
      });
      const page = await context.newPage();
      await page.goto(base + '#/market-classic?view=indices', { waitUntil: 'domcontentloaded' });
      const board = page.locator('.market-provider-board');
      await page.locator('#market-indices-content').waitFor({ state: 'visible' });
      await board.waitFor({ state: 'visible' });
      requireProof(await board.count() === 1, 'PROVIDER_CARD_IDENTITY');
      await board.getByRole('button', { name: 'Load BSE indices prices', exact: true }).waitFor({ state: 'visible' });
      requireProof(attempts === 0 && await board.locator('iframe').count() === 0, 'PROVIDER_BEFORE_CONSENT');
      await board.getByRole('button', { name: 'Load BSE indices prices', exact: true }).click();
      const reload = board.getByRole('button', { name: 'Reload provider display', exact: true });
      await reload.waitFor({ timeout: 15000 });
      const frame = board.locator('iframe');
      const wrapper = board.frameLocator('iframe');
      const content = wrapper.getByText('SYNTHETIC PROVIDER CONTENT', { exact: true });
      if (mode === 'synthetic-content') await content.waitFor();
      else requireProof(await content.count() === 0, 'BLOCKED_PROVIDER_HAS_CONTENT');
      const wrapperSrc = await frame.getAttribute('src');
      requireProof(wrapperSrc?.startsWith('data:text/html;charset=utf-8,') &&
        await frame.getAttribute('srcdoc') === null, 'PROVIDER_WRONG_WRAPPER');
      const wrapperHtml = decodeURIComponent(wrapperSrc.split(',')[1]);
      requireProof(wrapperHtml.includes('BSE:SENSEX') && wrapperHtml.includes('BSE:BSE500') && !wrapperHtml.includes('NSE:'), 'PROVIDER_WRONG_IDENTITY');
      requireProof(await frame.getAttribute('sandbox') === 'allow-scripts allow-same-origin allow-popups' &&
        await frame.getAttribute('referrerpolicy') === 'no-referrer', 'PROVIDER_ISOLATION');
      // Assert the enforced browser boundary as well as the iframe configuration.
      const parentAccessDenied = await wrapper.locator('body').evaluate(() => {
        if (window.origin !== 'null') return false;
        try {
          return window.parent.document === null;
        } catch (error) {
          return error.name === 'SecurityError';
        }
      });
      requireProof(parentAccessDenied, 'PROVIDER_WRAPPER_CAN_ACCESS_APP');
      requireProof(await board.getByText(/quote rendering is unverified/i).isVisible(), 'PROVIDER_FALSE_SUCCESS');
      requireProof(attempts === 1 && await frame.count() === 1, 'PROVIDER_ATTEMPT_COUNT');
      const firstFrame = await frame.elementHandle();
      await reload.click();
      // Wait for the original frame to detach before accepting the new loaded state.
      await firstFrame.waitForElementState('hidden', { timeout: 15000 });
      await reload.waitFor({ timeout: 15000 });
      requireProof(attempts === 2 && await frame.count() === 1, 'PROVIDER_RETRY_COUNT');
      requireProof(firstFrame && await firstFrame.evaluate(node => !node.isConnected), 'PROVIDER_RETRY_REUSED_FRAME');
      await firstFrame.dispose();
      if (mode === 'synthetic-content') await content.waitFor();
      else requireProof(await content.count() === 0, 'BLOCKED_PROVIDER_RETRY_HAS_CONTENT');
      requireProof(await board.getByText(/quote rendering is unverified/i).isVisible(), 'PROVIDER_RETRY_FALSE_SUCCESS');
      requireProof(await board.getByRole('link', { name: /S&P BSE SENSEX on TradingView/ }).isVisible(), 'PROVIDER_FALLBACK_MISSING');
      await board.getByRole('button', { name: 'Hide TradingView Board', exact: true }).click();
      await frame.waitFor({ state: 'detached' });
      results.push({ mode, status: 'PASS', attempts, actualProviderRendering: 'NOT_RUN' });
    } finally { await context.close(); }
  }
  return results;
}
async function ready(){
  for(let n=0;n<80;n++){
    try{if((await fetch(base,{signal:AbortSignal.timeout(1000)})).ok)return;}catch{/* local boot */}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  throw new Error('PREVIEW_NOT_READY');
}
try{
  await fs.mkdir(directory,{recursive:true});
  preview=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',previewPort,'--strictPort'],{stdio:'ignore'});
  await ready();
  browser=await chromium.launch({headless:true, ...(process.env.MARKET_BROWSER_EXECUTABLE ? { executablePath: process.env.MARKET_BROWSER_EXECUTABLE } : {})});
  for(const width of webRefreshOnly?[]:widths){
    const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
    try{
      await context.route('**/*',route=>{
        const url=new URL(route.request().url());
        return url.hostname==='127.0.0.1' ? route.continue() : route.abort();
      });
      const page=await context.newPage();
      await page.goto(base+'#/market-classic',{waitUntil:'domcontentloaded'});
      await page.locator('#market-overview-content').waitFor();
      // Phones (< 768px) use the 5-control compact nav; tablets/desktop (>= 768px) use the 9-tab rail.
      const mobile=width<768;
      const navigation=page.locator(mobile?'.market-nav__mobile':'.market-nav__desktop');
      requireProof(await navigation.isVisible(),'NAVIGATION_NOT_VISIBLE');
      requireProof(await navigation.locator('button').count()===(mobile?5:9),'NAVIGATION_COUNT');
      const navOverflow = await navigation.evaluate(node => node.scrollWidth > node.clientWidth + 1);
      requireProof(!navOverflow,'NAVIGATION_HORIZONTAL_OVERFLOW');
      const dashboard = page.locator('.market-today');
      requireProof(await dashboard.locator('.mt-panel').count() === 7, 'OVERVIEW_CARD_COUNT');
      const order = await dashboard.locator('.mt-panel h2:visible').allTextContents();
      requireProof(
        order.map(value => value.trim()).join(',') === 'Market pulse,USD/INR trend,Precious metals & commodities,Watchlist,Mutual funds,Portfolio,What’s ahead',
        'OVERVIEW_ORDER'
      );
      requireProof(await dashboard.locator('iframe[src*="tradingview"]').count()===0,'OVERVIEW_EAGER_TRADINGVIEW_FRAME');
      requireProof(await dashboard.locator('iframe').count() === 0, 'OVERVIEW_HOSTED_FRAME_BEFORE_CONSENT');
      await dashboard.getByRole('button', { name: 'Live Feeds: Off', exact: true }).click();
      const bootFrames = await dashboard.locator('iframe').all();
      requireProof(bootFrames.length===1,'OVERVIEW_PLENITUDE_INDEX_FRAME_COUNT');
      requireProof(await bootFrames[0].getAttribute('sandbox')==='allow-scripts allow-same-origin allow-popups','OVERVIEW_FRAME_SANDBOX');
      requireProof(await bootFrames[0].getAttribute('referrerpolicy')==='no-referrer','OVERVIEW_FRAME_REFERRER');
      requireProof(await dashboard.getByRole('button',{name:/Classic Market|Try Market Today/}).count()===0,'DUPLICATE_OVERVIEW');
      const geometry=await page.evaluate(()=>({
        documentWidth:document.documentElement.scrollWidth,viewport:window.innerWidth,
        marketWidth:document.querySelector('#market-workspace').scrollWidth,
        marketClient:document.querySelector('#market-workspace').clientWidth
      }));
      await page.screenshot({path:directory+'/overview-'+width+'.png',fullPage:true});
      requireProof(geometry.documentWidth<=width+1 && geometry.marketWidth<=geometry.marketClient+1,'HORIZONTAL_OVERFLOW:'+JSON.stringify(geometry));
      const layout = await page.locator('#market-overview-content').evaluate(grid => {
        const cards = [...grid.querySelectorAll('.mt-panel')];
        const controls = [...grid.querySelectorAll('button,input,select')];
        return {
          minimumCard:Math.min(...cards.map(card=>card.getBoundingClientRect().width)),
          requiredCard:Math.min(260,grid.clientWidth),
          clippedControls:controls.filter(node=>node.clientWidth>0 && node.scrollWidth>node.clientWidth+2).length
        };
      });
      requireProof(layout.minimumCard>=layout.requiredCard-2,'COMPRESSED_CARDS:'+JSON.stringify(layout));
      requireProof(layout.clippedControls===0,'CLIPPED_CONTROLS:'+JSON.stringify(layout));
      requireProof(await dashboard.getByTestId('india-indices-numeric-board').isVisible(), 'INDEX_BOARD_HIDDEN_BY_DEFAULT');
      requireProof(await dashboard.getByRole('heading', { name: 'Currencies', exact: true }).isVisible(), 'CURRENCIES_HIDDEN_BY_DEFAULT');
      if (mobile) {
        requireProof((await navigation.getByRole('tab').nth(1).getAttribute('id')) === 'market-mobile-tab-indices', 'INDICES_NOT_MOBILE_TAB_TWO');
        const topPositions = await navigation.locator('button').evaluateAll(buttons => buttons.map(button => button.offsetTop));
        requireProof(new Set(topPositions).size === 1, 'MOBILE_NAV_WRAPS_TO_SECOND_ROW');
      }
      // Verify toggling Live Feeds Off removes hosted iframes cleanly before exercising opt-in benchmark chart
      await dashboard.getByRole('button', { name: 'Live Feeds: On', exact: true }).click();
      requireProof(await dashboard.locator('iframe').count()===0,'LIVE_FEEDS_OPT_OUT_IFRAMES');
      await dashboard.getByRole('button', { name: /^BSE 500 / }).click();
      const benchmarkTrend = dashboard.getByRole('region', { name: 'BSE 500 trend', exact: true });
      requireProof(await benchmarkTrend.isVisible(),'BENCHMARK_TREND_IDENTITY');
      requireProof(await dashboard.locator('iframe').count()===0,'BENCHMARK_SELECTION_STARTED_EMBED');
      requireProof(await benchmarkTrend.locator('input[type=file], a[download]').count()===0,'CSV_CONTROLS_PRESENT');
      const primaryBseLink = benchmarkTrend.getByRole('link', { name: /Official BSE 500 chart/ });
      const showBseData = benchmarkTrend.getByRole('button', { name: 'Enable Live Feeds', exact: true });
      requireProof(await primaryBseLink.isVisible() && (await showBseData.boundingBox()).y < (await primaryBseLink.boundingBox()).y, 'BSE_DATA_NOT_PRIMARY');
      await showBseData.click();
      const providerFrame = benchmarkTrend.locator('iframe');
      requireProof((await providerFrame.getAttribute('title')).includes('BSE 500'),'WRONG_BENCHMARK_FRAME');
      requireProof(await primaryBseLink.isVisible(),'BSE_FALLBACK_MISSING');
      const fallbackLinks = benchmarkTrend.getByRole('region', { name: 'BSE 500 · Sources official references' }).getByRole('link');
      requireProof(await fallbackLinks.count()===3 && (await Promise.all((await fallbackLinks.all()).map(link => link.isVisible()))).every(Boolean),
        'BENCHMARK_FALLBACK_CHAIN_MISSING');
      // Toggle Live Feeds back Off so subsequent viewports boot clean with 0 iframes
      await dashboard.getByRole('button', { name: 'Live Feeds: On', exact: true }).click();
      const benchmarkFits = await benchmarkTrend.evaluate(node => node.scrollWidth <= node.clientWidth + 1 &&
        document.documentElement.scrollWidth <= window.innerWidth + 1);
      requireProof(benchmarkFits,'BENCHMARK_LAYOUT_OVERFLOW');
      await dashboard.getByRole('button', { name: 'Show USD/INR trend', exact: true }).click();
      requireProof(await dashboard.getByRole('heading', { name: 'USD/INR trend', exact: true }).isVisible(),'FX_TREND_RETURN');

      const checkRoutes=width===320||width===768||width===1280;
      if(checkRoutes){
        for(let i=0;i<ids.length;i++){
          const id=ids[i];
          if(mobile){
            if(['overview','indices','equity','funds'].includes(id)){
              await navigation.locator('#market-mobile-tab-'+id).click();
            }else{
              await navigation.locator('#market-mobile-more-btn').click();
              await page.getByRole('menuitem',{name:new RegExp('^'+labels[i].replace('&','&'),'i')}).click();
            }
          }else await navigation.locator('#market-tab-'+id).click();
          await page.locator('#market-'+id+'-content').waitFor();
        }
      }
      results.push({width,status:'PASS',geometry,allRoutesChecked:checkRoutes});
    }catch(error){results.push({width,status:'FAIL',reason:String(error.message||error)});}
    finally{await context.close();}
  }
  // Preserve completed cache evidence even if the provider control fails later.
  controls = { usdCache: null, usdRecovery: null, providerRecovery: null, webRefresh: null };
  if(!webRefreshOnly){
    controls.usdCache = await checkWarmUsdCache(browser);
    controls.usdRecovery = await checkUsdRecovery(browser);
    controls.providerRecovery = await checkProviderRecovery(browser);
  }
  controls.webRefresh = await checkStaticMarketRefresh(browser);
}catch(error){results.push({status:'FAIL',reason:String(error.message||error)});}
finally{
  await browser?.close().catch(()=>{});
  preview?.kill('SIGTERM');
  const expectedWidths=webRefreshOnly?0:widths.length;
  const otherChecksPassed=webRefreshOnly||(controls?.usdCache?.length===3&&controls?.usdRecovery?.length===4&&controls?.providerRecovery?.length===2);
  const status=otherChecksPassed&&controls?.webRefresh?.status==='PASS'&&results.length===expectedWidths&&results.every(row=>row.status==='PASS')?'PASS':'HOLD';
  await fs.mkdir(directory,{recursive:true});
  const report={status,checkedAt:new Date().toISOString(),verification:'built preview, external requests blocked or synthetic, fresh and seeded browser storage',results,controls};
  await fs.writeFile(directory+'/report.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
  if(status!=='PASS')process.exitCode=1;
}
