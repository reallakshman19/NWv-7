import React,{useId,useState} from 'react';
import {FiExternalLink,FiRefreshCw} from 'react-icons/fi';
import {useAppThemeMode} from '../../services/liveFeedsPreference.js';
import {useEmbedFrameLifecycle} from '../../services/useEmbedFrameLifecycle.js';
import {getPlenitudeWidgetUrl} from '../indices/headlineIndexResolution.js';
import {TRADINGVIEW_FRAME_SANDBOX} from '../providers/tradingViewFrame.js';

const VIEWS=[
  {
    widget:'market',count:5,label:'Breadth & movers',displayName:'Breadth and movers',
    instrumentId:'INDEX:NSE:MARKETPULSE',href:'https://www.plenitude.co.in/pages/stock-market-today',
  },
  {
    widget:'sectors',count:12,label:'Sectors',displayName:'Sector performance',
    instrumentId:'INDEX:NSE:SECTORS',href:'https://www.plenitude.co.in/pages/indices',
  },
];

function MarketActivityFrame({view,theme}){
  const embedSrc=getPlenitudeWidgetUrl(view.widget,{count:view.count},{theme,density:'compact'},{
    instrumentId:view.instrumentId,type:'INDEX',currency:'INR',displayName:view.displayName,
  });
  const {frameRef,frameLoaded,effectiveFailed,isOffline,onFrameLoad,onFrameError}=useEmbedFrameLifecycle({
    active:true,embedSrc,frameInstanceKey:view.widget,
  });

  if(!embedSrc||effectiveFailed){
    return <div className="market-board-empty" role="status">
      {isOffline?'Plenitude Connect is unavailable offline.':'Plenitude Connect could not load. Use the source link.'}
    </div>;
  }

  return <>
    {!frameLoaded&&<small role="status">Loading {view.label.toLowerCase()} from Plenitude Connect…</small>}
    <iframe ref={frameRef} className="market-activity-frame" data-view={view.widget}
      data-loaded={frameLoaded?'true':'false'}
      title={`${view.displayName} from Plenitude Connect`} src={embedSrc}
      sandbox={TRADINGVIEW_FRAME_SANDBOX} referrerPolicy="no-referrer"
      onLoad={onFrameLoad} onError={onFrameError}/>
  </>;
}

export function HostedMarketActivity({active,onEnable,hostedRefreshKey=0,showReload=true}){
  const headingId=useId();
  const theme=useAppThemeMode();
  const [view,setView]=useState(VIEWS[0]);
  const [attempt,setAttempt]=useState(0);

  return <section className="market-board market-activity-board" aria-labelledby={headingId}>
    <header className="market-board-heading">
      <h2 id={headingId}>Market activity</h2>
      <a className="market-activity-source" href={view.href} target="_blank" rel="noreferrer">
        Plenitude Connect <FiExternalLink aria-hidden="true"/>
      </a>
    </header>
    <div className="market-board-actions market-activity-controls" role="group" aria-label="Market activity view">
      {VIEWS.map(option=><button key={option.widget} type="button" className="market-board-button"
        aria-pressed={view===option} onClick={()=>setView(option)}>{option.label}</button>)}
      {active&&showReload&&<button type="button" className="market-board-button" aria-label="Reload market activity"
        onClick={()=>setAttempt(count=>count+1)}><FiRefreshCw aria-hidden="true"/> Reload</button>}
      {!active&&onEnable&&<button type="button" className="market-board-button" onClick={onEnable}>Load market data</button>}
    </div>
    {active&&<MarketActivityFrame key={`${view.widget}-${theme}-${attempt}-${hostedRefreshKey}`} view={view} theme={theme}/>}
  </section>;
}
