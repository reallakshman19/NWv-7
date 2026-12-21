import React,{useState} from 'react';
import {FiExternalLink,FiRefreshCw} from 'react-icons/fi';
import {useAppThemeMode,useLiveFeedsPreference} from '../../services/liveFeedsPreference.js';
import {useEmbedFrameLifecycle} from '../../services/useEmbedFrameLifecycle.js';
import {createTradingViewFrameUrl,TRADINGVIEW_FRAME_SANDBOX} from '../providers/tradingViewFrame.js';
import {getBseTradingViewUrl} from '../providers/bseCoverage.js';
import {
  canAttemptHeadlineEmbed,EXTENDED_INDIA_INDICES,getPlenitudeWidgetUrl,HEADLINE_INDICES,HEADLINE_INDEX_WIDGET_URL,
} from './headlineIndexResolution.js';

const PLENITUDE_INDEX_PAGE='https://www.plenitude.co.in/pages/indices';
const PLENITUDE_INDEX_RESEARCH={
  'INDEX:NSE:NIFTY50':'https://www.plenitude.co.in/pages/nifty-50-index',
  'INDEX:BSE:SENSEX':'https://www.plenitude.co.in/pages/bse-sensex-index',
  'INDEX:NSE:BANKNIFTY':'https://www.plenitude.co.in/pages/nifty-bank-index',
};
const HEADLINE_STRIP=HEADLINE_INDICES.filter(index=>index.plenitudeSlug);
const SENSEX=HEADLINE_INDICES.find(index=>index.instrumentId==='INDEX:BSE:SENSEX');

export function HostedIndexQuotes({instrumentId,enabled,hostedRefreshKey,hostedAutoActive,
  reloadKey=0,preferredProvider,onProviderChange,showReload=true}){
  const [selection,setSelection]=useState(null);
  const [attempt,setAttempt]=useState(0);
  const {liveFeedsEnabled}=useLiveFeedsPreference();
  const theme=useAppThemeMode();
  const index=EXTENDED_INDIA_INDICES.find(item=>item.instrumentId===instrumentId);
  const headline=instrumentId?(index?.plenitudeSlug?[index]:[]):HEADLINE_STRIP;
  const bse=instrumentId?index:SENSEX;
  const hasTradingView=canAttemptHeadlineEmbed(bse?.providerSymbol);
  const providers=[
    ...(headline.length?[{id:'plenitude',label:'Plenitude Connect',href:PLENITUDE_INDEX_RESEARCH[instrumentId]??PLENITUDE_INDEX_PAGE}]:[]),
    ...(hasTradingView?[{id:'tradingview',label:`TradingView · ${bse.displayName} EOD`,href:getBseTradingViewUrl(bse.providerSymbol)}]:[]),
  ];
  const provider=providers.find(item=>item.id===(selection??preferredProvider))??providers[0];
  const active=Boolean(provider&&(enabled??(selection||liveFeedsEnabled)));
  const instrumentNames=provider?.id==='tradingview'?bse.displayName:headline.map(item=>item.displayName).join(', ');
  let embedSrc=null;
  if(active&&provider.id==='plenitude'){
    embedSrc=getPlenitudeWidgetUrl('indices',{list:headline.map(item=>item.plenitudeSlug)},{theme,density:'compact'},headline[0]);
  }
  if(active&&provider.id==='tradingview'){
    embedSrc=createTradingViewFrameUrl(HEADLINE_INDEX_WIDGET_URL,{
      width:'100%',height:220,locale:'en',colorTheme:theme,showSymbolLogo:false,
      symbolsGroups:[{name:'BSE indices',symbols:[{name:bse.providerSymbol,displayName:bse.displayName}]}],
    },{reportScriptError:true});
  }
  // Reload only the provider's display widget. The app never reads its contents.
  const autoRefresh=provider?.id==='plenitude'&&hostedAutoActive;
  const revision=provider?.id==='plenitude'?(hostedRefreshKey??0):0;
  const frameInstanceKey=`${provider?.id}-${instrumentId??'headlines'}-${theme}-${attempt}-${revision}-${reloadKey}`;
  const {frameRef,frameLoaded,effectiveFailed,isOffline,onFrameLoad,onFrameError}=useEmbedFrameLifecycle({
    active,embedSrc,frameInstanceKey,
  });
  if(!provider)return null;

  return <div className="market-hosted-quotes" role="region" aria-label="Provider index quotes">
    <div className="market-board-actions market-hosted-quote-controls" role="group" aria-label="Quote provider">
      {providers.map(item=><button type="button" key={item.id} className="market-board-button"
        aria-label={`Show ${item.label} quotes`} aria-pressed={active&&item.id===provider.id}
        disabled={enabled===false}
        onClick={()=>{
          if(active&&item.id===provider.id)return;
          setSelection(item.id);
          onProviderChange?.(item.id);
          setAttempt(count=>count+1);
        }}>{item.label}</button>)}
      {active&&showReload&&<button type="button" className="market-board-button" aria-label="Reload provider quotes" onClick={()=>setAttempt(count=>count+1)}>
        <FiRefreshCw aria-hidden="true"/> Reload
      </button>}
      <a href={provider.href} target="_blank" rel="noreferrer">{instrumentId&&provider.id==='plenitude'&&PLENITUDE_INDEX_RESEARCH[instrumentId]?'Index research':'Source page'} <FiExternalLink aria-hidden="true"/></a>
      {active&&autoRefresh&&<small>Auto-refresh · 5 min</small>}
    </div>
    {!active&&enabled===undefined&&<small>Choose a provider to load quotes.</small>}
    {active&&(!embedSrc||effectiveFailed)&&
      <div role="status" className="market-board-empty">{isOffline?'Provider quotes offline':`${provider.label} could not load`}</div>}
    {active&&embedSrc&&<>
      {!frameLoaded&&!effectiveFailed&&<small role="status">Loading {provider.label}…</small>}
      <iframe key={frameInstanceKey} ref={frameRef} className="market-hosted-quote-frame"
        data-provider={provider.id} data-loaded={frameLoaded?'true':'false'} hidden={effectiveFailed}
        title={`${instrumentNames} from ${provider.label}`} src={embedSrc} sandbox={TRADINGVIEW_FRAME_SANDBOX}
        referrerPolicy="no-referrer" onLoad={onFrameLoad} onError={onFrameError}/>
    </>}
  </div>;
}
