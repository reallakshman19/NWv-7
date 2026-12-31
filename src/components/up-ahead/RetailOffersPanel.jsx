import React, { useMemo, useState } from 'react';
import policy from '../../config/retailOfferSources.json';
import { loadNewAppVersion } from '../../runtime/routeChunkRecovery.js';
import { useRetailOffers } from '../../hooks/useRetailOffers.js';
import { formatRetailPrice, retailOfferPlannerItem, selectRetailOffers } from '../../services/retailOffers.js';
import { servesPlaces } from '../../services/upAheadLocation.js';
import { CHECKED_LISTS, coverPrices } from '../../services/checkedStoreOffers.js';
import { offerMalls } from '../../services/offerPlaces.js';
import { offerBenefit } from '../../utils/offerText.js';
import { matchesOfferFilters } from '../../services/offerFilters.js';
import { mixShops } from '../../services/upAheadListOrder.js';
import { useShowMore } from './ShowMore.jsx';
import PlanButton from '../planner/PlanButton.jsx';
import PlannableCard,{PlanMenuButton} from '../planner/PlannableCard.jsx';
import './RetailOffersPanel.css';

export function RetailOfferCards({items=[],onAddToPlan}){
  const [saveError,setSaveError]=useState(null);
  return <>
    {saveError&&<p role="alert">{saveError}</p>}
    <div className="ua-retail-grid">{items.map(row=>{const planItem=retailOfferPlannerItem(row);return <PlannableCard key={row.id} item={planItem} onAddToPlan={onAddToPlan} footer={false}><article className="modern-card ua-retail-card">
      <div className="ua-retail-meta"><strong>{row.retailer}</strong><span>{row.market==='oman'?'Oman':'India'} · {row.channel==='offline'?'In store':'Online'}</span></div>
      {row.imageUrl&&<img className="ua-retail-image" src={row.imageUrl} alt={row.title} loading="lazy" referrerPolicy="no-referrer"
        onError={event=>{event.currentTarget.style.display='none';}} onLoad={event=>{event.currentTarget.style.display='';}}/>}
      <h3>{row.title}</h3>
      <div className="ua-retail-prices"><strong>{formatRetailPrice(row.price,row.currency)}</strong>
        {row.previousPrice&&<del>{formatRetailPrice(row.previousPrice,row.currency)}</del>}
        {row.discountPercent&&<span>{row.discountPercent}% off</span>}
      </div>
      <p className="ua-retail-validity">{row.validUntil?`Offer ends ${new Date(row.validUntil).toLocaleString()}`:'End date not advertised'}</p>
      <small>Price checked <time dateTime={new Date(row.checkedAt).toISOString()}>{new Date(row.checkedAt).toLocaleString()}</time></small>
      <div className="ua-retail-actions"><a href={row.url} target="_blank" rel="noopener noreferrer">View offer ↗</a>
        {onAddToPlan&&<PlanButton item={planItem} onAddToPlan={onAddToPlan} label="+ Plan today" anyDay onError={setSaveError}
          guard={()=>row.expiresAt<=Date.now()?'This price has expired. Refresh offers before saving.':null}/>}
        {onAddToPlan&&<PlanMenuButton item={planItem}/>}
      </div>
    </article></PlannableCard>;})}</div>
  </>;
}

export function RetailFlyerCards({items=[],onAddToPlan}){
  const [saveError,setSaveError]=useState(null);
  const [pageById,setPageById]=useState({});
  return <>
    {saveError&&<p role="alert">{saveError}</p>}
    <div className="ua-retail-grid">{items.map(row=>{
      const page=pageById[row.id]||0;
      const planItem=retailOfferPlannerItem(row);
      return <PlannableCard key={row.id} item={planItem} onAddToPlan={onAddToPlan} footer={false}><article className="modern-card ua-retail-card ua-retail-flyer">
        <div className="ua-retail-meta"><strong>{row.retailer}</strong><span>{row.city} · In store</span></div>
        <h3>{row.title}</h3>
        <img className="ua-flyer-image" src={row.pages[Math.min(page,row.pages.length-1)]} alt={`${row.retailer} flyer, page ${page+1}`} loading="lazy" referrerPolicy="no-referrer"/>
        {row.pages.length>1&&<div className="ua-flyer-paging" role="group" aria-label={`${row.retailer} flyer pages`}>
          <button type="button" disabled={page===0} onClick={()=>setPageById(previous=>({...previous,[row.id]:page-1}))}>Previous page</button>
          <span>{page+1} / {row.pages.length}</span>
          <button type="button" disabled={page>=row.pages.length-1} onClick={()=>setPageById(previous=>({...previous,[row.id]:page+1}))}>Next page</button>
        </div>}
        {row.description&&<p className="ua-flyer-description">{row.description}</p>}
        <p className="ua-retail-validity">Valid through <time dateTime={row.endDateKey}>{row.endDateKey}</time> (Muscat)</p>
        <p className="ua-retail-note">Listed stores: {row.storeScope}. Check the flyer for branch and stock terms.</p>
        <small>Flyer via ClicOffer · Published <time dateTime={row.publishedDateKey}>{row.publishedDateKey}</time><br/>Checked {new Date(row.checkedAt).toLocaleString()}</small>
        <div className="ua-retail-actions"><a href={row.url} target="_blank" rel="noopener noreferrer">View full flyer ↗</a>
          {onAddToPlan&&<PlanButton item={planItem} onAddToPlan={onAddToPlan} label="+ Plan today" anyDay onError={setSaveError}
            guard={()=>row.expiresAt<=Date.now()?'This flyer update has expired. Refresh offers before saving.':null}/>}
          {onAddToPlan&&<PlanMenuButton item={planItem}/>}
        </div>
      </article></PlannableCard>;
    })}</div>
  </>;
}

const lastDay=key=>new Date(`${key}T00:00:00Z`).toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});

const DAY=86400000;
const dayOf=(key,options)=>new Date(`${key}T00:00:00Z`).toLocaleDateString(undefined,{timeZone:'UTC',...options});
/** "Ends today", "Ends Saturday" or "Ends 15 January". The last day counts in full, in the shop's own time zone. */
function endsText(row,now){
  const days=Math.ceil((row.validUntil-now)/DAY);
  if(now&&days<=2)return days<2?'Ends today':'Ends tomorrow';
  const year=!now||row.validUntil-now>300*DAY?{year:'numeric'}:{};
  return `Ends ${now&&days<=7?dayOf(row.endDateKey,{weekday:'long'}):dayOf(row.endDateKey,{day:'numeric',month:'long',...year})}`;
}
// The app's own picture for a shop without one that it may show.
const SELLS={beauty:['💄','Beauty'],shoes:['👟','Shoes and bags'],sport:['🏃','Sportswear'],eyewear:['👓','Eyewear'],fashion:['👗','Fashion'],kids:['🧸','Children’s wear'],electronics:['📺','Electronics']};
const upper=text=>text.charAt(0).toUpperCase()+text.slice(1);

const FIRST=3;
function CoverPrices({items}){
  const [all,setAll]=useState(false);
  return <><ul className="ua-cover-prices">{(all?items:items.slice(0,FIRST)).map(item=><li key={item.name}>
    <span>{item.name}{item.member&&<small> · Happiness members</small>}</span>
    <span className="ua-cover-price"><strong>{formatRetailPrice(item.price,'OMR')}</strong>{item.was&&<del>{formatRetailPrice(item.was,'OMR')}</del>}
      {item.was&&<em>{Math.round((1-item.price/item.was)*100)}% off</em>}</span></li>)}</ul>
    {items.length>FIRST&&<button type="button" className="nw-btn ua-cover-more" aria-expanded={all} onClick={()=>setAll(!all)}>{all?'Show fewer prices':`Show all ${items.length} prices`}</button>}</>;
}

/** A flyer's front page: its products (or its top) at first, all of it after a tap, so that its small prices can be read. */
function FlyerCover({row,products}){
  const [open,setOpen]=useState(false);
  const [failed,setFailed]=useState(false);
  if(failed)return null;
  return <button type="button" className={`ua-cover${open?' is-open':products?' at-products':''}`} aria-expanded={open} aria-label={`${open?'Close':'Enlarge'} the front page of ${row.title}`} onClick={()=>setOpen(!open)}>
    <img src={row.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>
    <span aria-hidden="true">{open?'Close':'Tap to enlarge'}</span></button>;
}

export function StoreOfferCards({items=[],onAddToPlan,locations=[],area='',now=0}){
  const [saveError,setSaveError]=useState(null);
  const near=area?Object.fromEntries(offerMalls(locations,area).map(mall=>[mall.id,mall.near])):{};
  return <>
    {saveError&&<p role="alert">{saveError}</p>}
    <div className="ua-retail-grid">{items.map(row=>{
      const planItem=retailOfferPlannerItem(row);
      const benefit=offerBenefit(row.title);
      const own=row.shop===row.retailer;
      const prices=coverPrices(row.url);
      const [icon,sells]=SELLS[row.sells]||(row.image?[]:['🛍️','']);
      // The discount is shown once: what is left of the shop's words says what it is on.
      const rest=benefit?row.title.replace(benefit.text,'').replace(/^[\s,:-]+|[\s,:-]+$/g,''):own?'':row.title;
      return <PlannableCard key={row.id} item={planItem} onAddToPlan={onAddToPlan} footer={false}><article className="modern-card ua-retail-card ua-store-card">
        <div className="ua-retail-meta"><strong>{row.retailer}</strong><span>{row.city} · In store{row.note&&` · ${row.note}`}{near[row.retailerId]&&` · ${near[row.retailerId]}`}</span></div>
        {row.image&&<FlyerCover row={row} products={prices.length>0||row.products?.length>0}/>}
        <div className="ua-store-main">{icon&&<span className="ua-store-icon" aria-hidden="true">{icon}</span>}
          <div><h3>{own?row.title:row.shop}</h3>{!own&&sells&&<p className="ua-store-sells">{sells}</p>}
            {benefit&&!own&&<p className="ua-store-benefit">{upper(benefit.text)}</p>}
            {!own&&rest&&<p className="ua-flyer-description">{upper(rest)}</p>}</div></div>
        {prices.length>0?<CoverPrices items={prices}/>:row.products?.length>0&&<p className="ua-flyer-description">On the front page: {row.products.slice(0,4).join(', ')}{row.products.length>4&&` and ${row.products.length-4} more`}.</p>}
        <p className="ua-store-ends"><time dateTime={row.endDateKey}>{endsText(row,now)}</time>
          <small>Checked <time dateTime={row.byHand?row.checkedOn:new Date(row.checkedAt).toISOString()}>{row.byHand?dayOf(row.checkedOn,{day:'numeric',month:'short'}):new Date(row.checkedAt).toLocaleDateString(undefined,{day:'numeric',month:'short'})}</time></small></p>
        <div className="ua-retail-actions"><a className="nw-btn nw-btn--primary" href={row.url} target="_blank" rel="noopener noreferrer">{row.image?'Full flyer ↗':'View offer ↗'}</a>
          {onAddToPlan&&<PlanButton item={planItem} onAddToPlan={onAddToPlan} label="+ Plan" anyDay onError={setSaveError}
            guard={()=>row.expiresAt<=Date.now()?'This offer update has expired. Refresh offers before saving.':null}/>}
          {onAddToPlan&&<PlanMenuButton item={planItem}/>}
        </div>
      </article></PlannableCard>;
    })}</div>
  </>;
}

export default function RetailOffersPanel(props){
  if(props.enabled===false)return <p className="ua-retail-empty">Shopping offers are disabled in Up Ahead settings.</p>;
  return props.state?<ActiveRetailOffersPanel {...props}/>:<LoadedRetailOffersPanel {...props}/>;
}

function LoadedRetailOffersPanel(props){
  const state=useRetailOffers(props.refreshKey||0);
  return <ActiveRetailOffersPanel {...props} state={state}/>;
}

function ActiveRetailOffersPanel({locations=['Chennai','Muscat'],channel='online',state,onAddToPlan,filters=null,onClearFilters,pageSize}){
  const {snapshot,loading,error,fromCache,refresh,now}=state;
  const [retailerId,setRetailerId]=useState('all');
  const sources=[...policy.sources,...CHECKED_LISTS.filter(list=>!policy.sources.some(source=>source.id===list.id))].filter(source=>servesPlaces(source.cities,locations));
  const allRows=useMemo(()=>selectRetailOffers(snapshot,{locations,channel,now}),[snapshot,locations,channel,now]);
  const rows=filters?allRows.filter(row=>matchesOfferFilters(row,filters,policy.sources.find(source=>source.id===row.retailerId))):allRows;
  const lastUpdateExpired=snapshot&&allRows.length===0&&now-snapshot.fetchedAt>=policy.freshHours*3600000;
  const channelSources=sources.filter(source=>source.channels.includes(channel)||rows.some(row=>row.retailerId===source.id));
  const activeRetailer=channelSources.some(source=>source.id===retailerId)?retailerId:'all';
  const items=mixShops(activeRetailer==='all'?rows:rows.filter(row=>row.retailerId===activeRetailer));
  const {list,shown,buttons}=useShowMore(items.length,pageSize,{cards:'.ua-retail-card'});
  const visible=items.slice(0,shown);
  const flyers=visible.filter(row=>row.kind==='flyer');
  const storeOffers=visible.filter(row=>row.kind==='store');
  const priced=visible.filter(row=>!row.kind);
  return <section className="ua-retail-panel" aria-label="Retailer offers">
    <div className="ua-retail-heading"><h3>{channel==='offline'?'In-store offers':'Online offers'}</h3>
      {/* A page left open can be older than the offers it loads. */}
      <button type="button" aria-label={loading?undefined:'Refresh offers'} onClick={()=>{void loadNewAppVersion();refresh();}} disabled={loading}>{loading?'Checking…':'Refresh'}</button></div>
    {channel==='online'&&<p className="ua-retail-note">Displayed prices come from retailer pages. Confirm delivery availability and checkout price for your address.</p>}
    {!filters&&<div className="ua-retail-tabs" role="group" aria-label="Filter offers by retailer">
      <button type="button" aria-pressed={activeRetailer==='all'} onClick={()=>setRetailerId('all')}>All ({rows.length})</button>
      {channelSources.map(source=><button type="button" key={source.id}
        aria-pressed={activeRetailer===source.id} onClick={()=>setRetailerId(source.id)}>{source.name} ({rows.filter(row=>row.retailerId===source.id).length})</button>)}
    </div>}
    {error&&!lastUpdateExpired&&<p className="ua-retail-note" role="status">{rows.length?`The latest update is unavailable. Showing unexpired cached ${channel==='offline'?'offers':'prices'}.`:'The retailer update is unavailable. Please refresh later.'}</p>}
    {loading&&!snapshot&&!items.length?<p role="status">Loading retailer offers…</p>:<>
      <p className="ua-retail-count">{items.length} current offer{items.length===1?'':'s'}{fromCache?' · Cached update':''}</p>
      {visible.length?<div ref={list}>{flyers.length>0&&<RetailFlyerCards items={flyers} onAddToPlan={onAddToPlan}/>} {storeOffers.length>0&&<StoreOfferCards items={storeOffers} now={now} locations={locations} area={filters?.area} onAddToPlan={onAddToPlan}/>} {priced.length>0&&<RetailOfferCards items={priced} onAddToPlan={onAddToPlan}/>}</div>:<>
        {rows.length===0&&allRows.length>0?
          <div className="ua-retail-empty" role="status"><p>{channel==='offline'?`Your filters hide ${allRows.length} in-store offers.`:`Your filters hide ${allRows.length} online offers.`}</p>
            {onClearFilters&&<button type="button" className="nw-btn nw-btn--primary" onClick={onClearFilters}>Show all offers</button>}</div>:
        lastUpdateExpired?
          <p className="ua-retail-empty" role="status">The last verified retailer update has expired. Last update: <time dateTime={new Date(snapshot.fetchedAt).toISOString()}>{new Date(snapshot.fetchedAt).toLocaleString()}</time>.</p>:
          <p className="ua-retail-empty">No current {channel==='offline'?'in-store':'priced'} offers could be verified{filters&&['type','store','category'].some(key=>(filters[key]||'all')!=='all')?' with these filters':''} for {activeRetailer==='all'?'the selected locations':sources.find(source=>source.id===activeRetailer)?.name||'this retailer'}.</p>}
        {!filters&&channelSources.filter(source=>activeRetailer==='all'||source.id===activeRetailer).length>0&&
          <aside aria-label="Retailer source directory" className="ua-retail-status">
            <strong>Check retailer sources directly</strong>
            <p className="ua-retail-note">These are retailer links, not verified current offers. Check store location, prices, availability and advertised validity at the source.</p>
            <ul>{channelSources.filter(source=>activeRetailer==='all'||source.id===activeRetailer).map(source=>
              <li key={source.id}><a href={source.url} target="_blank" rel="noopener noreferrer">
                {source.name} · {channel==='offline'?'Store offers':'Online offers'}</a></li>)}</ul>
          </aside>}
      </>}
      {buttons}
    </>}
    {channel==='offline'&&<p className="ua-retail-note">Dated offers from the shops’ and the mall’s own pages, and in-store flyers listed by ClicOffer. Check the terms in the shop.</p>}
    {channel==='offline'&&servesPlaces(['India'],locations)&&<p className="ua-retail-note">Indian cities: no shop or mall publishes a dated in-store list that can be read. Reported store sales are below, with the official pages.</p>}
    {snapshot&&<details className="ua-retail-status"><summary>Retailer updates</summary><ul>{channelSources.map(source=>{
      const parent=snapshot.retailers?.[source.id];
      const health=parent?.channels?.[channel]||(channel==='online'?parent:null);
      const count=allRows.filter(row=>row.retailerId===source.id).length;
      let status=health?.status==='ok'?`${count} current offer(s)`:health?.status==='empty'?'No dated offer found in the checked listing':health?.status==='partial'?`Partial update; ${count} current offer(s)`:`${source.onError==='link'?'Prices could not be read. Use the official page':'Update unavailable'}${count?`; ${count} unexpired cached offer(s)`:''}`;
      const byHand=CHECKED_LISTS.find(list=>channel==='offline'&&list.id===source.id);
      if(byHand)status=count?`${count} current offer(s), read on the official page on ${lastDay(byHand.checkedOn)}`:'The offers from the last check have ended. Use the official page';
      else if(health?.status==='ok'&&!count)status='The last checked offers have expired';
      return <li key={source.id}>{source.name}: {status}{health?.checkedAt&&<small> · Checked {new Date(health.checkedAt).toLocaleString()}</small>}</li>;
    })}</ul></details>}
  </section>;
}
