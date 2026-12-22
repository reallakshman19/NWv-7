import React,{useState} from 'react';
import {FiExternalLink,FiRefreshCw} from 'react-icons/fi';
import {OPEN_SOURCE_REFERENCE_LINKS} from '../../../services/marketFreeOpenPolicy.js';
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
const BY_ID=new Map(EXTENDED_INDIA_INDICES.map(index=>[index.instrumentId,index]));

export function HostedIndexListQuotes({instrumentIds,preferredProvider,enabled,...options}){
  const [showPlenitude,setShowPlenitude]=useState(null);
  if(!enabled)return null;
  const plenitude=[],tradingview=[];
  for(const id of instrumentIds){
    const index=BY_ID.get(id);
    if(!index)continue;
    if(canAttemptHeadlineEmbed(index.providerSymbol)){
      tradingview.push(id);
    }else if(index.plenitudeSlug){
      plenitude.push(id);
    }
  }
  const show=showPlenitude??(preferredProvider==='plenitude'||tradingview.length===0);
  return <>
    {tradingview.length>0&&<HostedIndexQuotes {...options} enabled instrumentIds={tradingview} onlyProvider="tradingview"/>}
    {plenitude.length>0&&<div className="market-board-actions">
      <button type="button" className="market-board-button" aria-expanded={show} onClick={()=>setShowPlenitude(!show)}>
        {show?'Hide Plenitude quotes':'Show Plenitude quotes'}
      </button>
      <a href={PLENITUDE_INDEX_PAGE} target="_blank" rel="noreferrer">Open Plenitude indices ↗</a>
      {plenitude.some(id=>id.startsWith('INDEX:NSE:'))&&
        <a href={OPEN_SOURCE_REFERENCE_LINKS.nseIndices} target="_blank" rel="noreferrer">Official NSE indices ↗</a>}
    </div>}
    {show&&plenitude.length>0&&<HostedIndexQuotes {...options} enabled instrumentIds={plenitude} onlyProvider="plenitude"/>}
  </>;
}

export function HostedIndexQuotes({instrumentId,instrumentIds,onlyProvider,enabled,hostedRefreshKey,hostedAutoActive,
  reloadKey=0,preferredProvider,onProviderChange,showReload=true}){
  const [selection,setSelection]=useState(null);
  const [attempt,setAttempt]=useState(0);
  const {liveFeedsEnabled}=useLiveFeedsPreference();
  const theme=useAppThemeMode();
  const selectedIds=instrumentId?[instrumentId]:instrumentIds;
  const selected=selectedIds?.map(id=>BY_ID.get(id)).filter(Boolean);
  const headline=selected?selected.filter(index=>index.plenitudeSlug):HEADLINE_STRIP;
  const bse=selected?selected.filter(index=>canAttemptHeadlineEmbed(index.providerSymbol)):[SENSEX];
  const providers=[
    ...(headline.length?[{id:'plenitude',label:'Plenitude Connect',indices:headline,href:PLENITUDE_INDEX_RESEARCH[instrumentId]??PLENITUDE_INDEX_PAGE}]:[]),
    ...(bse.length?[{id:'tradingview',label:`TradingView · ${bse.length===1?bse[0].displayName:'BSE indices'} EOD`,
      indices:bse,href:getBseTradingViewUrl(bse[0].providerSymbol)}]:[]),
  ].filter(item=>!onlyProvider||item.id===onlyProvider);
  const provider=providers.find(item=>item.id===(selection??preferredProvider))??providers[0];
  const active=Boolean(provider&&(enabled??(selection||liveFeedsEnabled)));
  const instrumentNames=provider?.indices.map(item=>item.displayName).join(', ');
  let embedSrc=null;
  if(active&&provider.id==='plenitude'){
    embedSrc=getPlenitudeWidgetUrl('indices',{list:headline.map(item=>item.plenitudeSlug)},{theme,density:'compact'},headline[0]);
  }
  if(active&&provider.id==='tradingview'){
    embedSrc=createTradingViewFrameUrl(HEADLINE_INDEX_WIDGET_URL,{
      width:'100%',height:selected?220:142,locale:'en',colorTheme:theme,showSymbolLogo:false,
      symbolsGroups:[{name:'BSE indices',symbols:bse.map(index=>({name:index.providerSymbol,displayName:index.displayName}))}],
    },{reportScriptError:true});
  }
  // Reload only the provider's display widget. The app never reads its contents.
  const autoRefresh=provider?.id==='plenitude'&&hostedAutoActive;
  const revision=provider?.id==='plenitude'?(hostedRefreshKey??0):0;
  const frameInstanceKey=`${provider?.id}-${provider?.indices.map(index=>index.instrumentId).join(',')}-${theme}-${attempt}-${revision}-${reloadKey}`;
  const {frameRef,frameLoaded,effectiveFailed,isOffline,onFrameLoad,onFrameError}=useEmbedFrameLifecycle({
    active,embedSrc,frameInstanceKey,
  });
  if(!provider)return null;

  return <div className="market-hosted-quotes" role="region" aria-label={onlyProvider?`${provider.label} index quotes`:'Provider index quotes'}>
    <div className="market-board-actions market-hosted-quote-controls" role="group" aria-label="Quote provider">
      {!onlyProvider&&providers.map(item=><button type="button" key={item.id} className="market-board-button"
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
      <a href={provider.href} target="_blank" rel="noreferrer">{onlyProvider?provider.label:instrumentId&&provider.id==='plenitude'&&PLENITUDE_INDEX_RESEARCH[instrumentId]?'Index research':'Source page'} <FiExternalLink aria-hidden="true"/></a>
      {active&&autoRefresh&&<small>Auto-refresh · 5 min</small>}
    </div>
    {!active&&enabled===undefined&&<small>Choose a provider to load quotes.</small>}
    {active&&(!embedSrc||effectiveFailed)&&
      <div role="status" className="market-board-empty">{isOffline?'Provider quotes offline':`${provider.label} could not load`}</div>}
    {active&&embedSrc&&<>
      {!frameLoaded&&!effectiveFailed&&<small role="status">Loading {provider.label}…</small>}
      <iframe key={frameInstanceKey} ref={frameRef} className="market-hosted-quote-frame"
        data-provider={provider.id} data-loaded={frameLoaded?'true':'false'} hidden={effectiveFailed}
        style={provider.id==='plenitude'&&provider.indices.length>3?{height:54+52*provider.indices.length}:undefined}
        title={`${instrumentNames} from ${provider.label}`} src={embedSrc} sandbox={TRADINGVIEW_FRAME_SANDBOX}
        referrerPolicy="no-referrer" onLoad={onFrameLoad} onError={onFrameError}/>
    </>}
  </div>;
}
