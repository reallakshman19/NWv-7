import React, { useMemo, useState } from 'react';
import policy from '../../config/retailOfferSources.json';
import { useRetailOffers } from '../../hooks/useRetailOffers.js';
import { formatRetailPrice, retailOfferPlannerItem, selectRetailOffers } from '../../services/retailOffers.js';
import { servesPlaces } from '../../services/upAheadLocation.js';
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

export default function RetailOffersPanel(props){
  if(props.enabled===false)return <p className="ua-retail-empty">Shopping offers are disabled in Up Ahead settings.</p>;
  return props.state?<ActiveRetailOffersPanel {...props}/>:<LoadedRetailOffersPanel {...props}/>;
}

function LoadedRetailOffersPanel(props){
  const state=useRetailOffers(props.refreshKey||0);
  return <ActiveRetailOffersPanel {...props} state={state}/>;
}

function ActiveRetailOffersPanel({locations=['Chennai','Muscat'],channel='online',state,onAddToPlan,filters=null,pageSize}){
  const {snapshot,loading,error,fromCache,refresh,now}=state;
  const [retailerId,setRetailerId]=useState('all');
  const sources=policy.sources.filter(source=>servesPlaces(source.cities,locations));
  const allRows=useMemo(()=>{
    if(!snapshot)return [];
    try{return selectRetailOffers(snapshot,{locations,channel,now});}catch{return [];}
  },[snapshot,locations,channel,now]);
  const rows=filters?allRows.filter(row=>matchesOfferFilters(row,filters,policy.sources.find(source=>source.id===row.retailerId))):allRows;
  const lastUpdateExpired=snapshot&&allRows.length===0&&now-snapshot.fetchedAt>=policy.freshHours*3600000;
  const channelSources=sources.filter(source=>source.channels.includes(channel)||rows.some(row=>row.retailerId===source.id));
  const activeRetailer=channelSources.some(source=>source.id===retailerId)?retailerId:'all';
  const items=mixShops(activeRetailer==='all'?rows:rows.filter(row=>row.retailerId===activeRetailer));
  const {list,shown,buttons}=useShowMore(items.length,pageSize,{cards:'.ua-retail-card'});
  const visible=items.slice(0,shown);
  const flyers=visible.filter(row=>row.kind==='flyer');
  const priced=visible.filter(row=>row.kind!=='flyer');
  return <section className="ua-retail-panel" aria-label="Retailer offers">
    <div className="ua-retail-heading"><h3>{channel==='offline'?'Current in-store offers':'Current online offers'}</h3>
      <button type="button" onClick={refresh} disabled={loading}>{loading?'Checking…':'Refresh offers'}</button></div>
    <p className="ua-retail-note">{channel==='online'?'Displayed prices come from retailer pages. Confirm delivery availability and checkout price for your address.':'When available, dated in-store flyers appear below. ClicOffer listings report store coverage; check branch terms in the flyer.'}</p>
    {channel==='offline'&&servesPlaces(['India'],locations)&&<p className="ua-retail-note">Indian cities: a current dated in-store feed is not available yet.</p>}
    {!filters&&<div className="ua-retail-tabs" role="group" aria-label="Filter offers by retailer">
      <button type="button" aria-pressed={activeRetailer==='all'} onClick={()=>setRetailerId('all')}>All ({rows.length})</button>
      {channelSources.map(source=><button type="button" key={source.id}
        aria-pressed={activeRetailer===source.id} onClick={()=>setRetailerId(source.id)}>{source.name} ({rows.filter(row=>row.retailerId===source.id).length})</button>)}
    </div>}
    {error&&!lastUpdateExpired&&<p className="ua-retail-note" role="status">{rows.length?`The latest update is unavailable. Showing unexpired cached ${channel==='offline'?'offers':'prices'}.`:'The retailer update is unavailable. Please refresh later.'}</p>}
    {loading&&!snapshot?<p role="status">Loading retailer offers…</p>:<>
      <p className="ua-retail-count">{items.length} current offer{items.length===1?'':'s'}{fromCache?' · Cached update':''}</p>
      {visible.length?<div ref={list}>{flyers.length>0&&<RetailFlyerCards items={flyers} onAddToPlan={onAddToPlan}/>} {priced.length>0&&<RetailOfferCards items={priced} onAddToPlan={onAddToPlan}/>}</div>:<>
        {lastUpdateExpired?
          <p className="ua-retail-empty" role="status">The last verified retailer update has expired. Last update: <time dateTime={new Date(snapshot.fetchedAt).toISOString()}>{new Date(snapshot.fetchedAt).toLocaleString()}</time>.</p>:
          <p className="ua-retail-empty">No current {channel==='offline'?'in-store':'priced'} offers could be verified{filters&&(filters.type!=='all'||filters.store!=='all'||filters.category!=='all')?' with these filters':''} for {activeRetailer==='all'?'the selected locations':sources.find(source=>source.id===activeRetailer)?.name||'this retailer'}.</p>}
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
    {snapshot&&<details className="ua-retail-status"><summary>Retailer updates</summary><ul>{channelSources.map(source=>{
      const parent=snapshot.retailers?.[source.id];
      const health=parent?.channels?.[channel]||(channel==='online'?parent:null);
      const count=allRows.filter(row=>row.retailerId===source.id).length;
      let status=health?.status==='ok'?`${count} current offer(s)`:health?.status==='empty'?'No active dated flyer found in the checked listing':health?.status==='partial'?`Partial update; ${count} current offer(s)`:`${source.onError==='link'?'Prices could not be read. Use the official page':'Update unavailable'}${count?`; ${count} unexpired cached offer(s)`:''}`;
      if(health?.status==='ok'&&!count)status='The last checked offers have expired';
      return <li key={source.id}>{source.name}: {status}{health?.checkedAt&&<small> · Checked {new Date(health.checkedAt).toLocaleString()}</small>}</li>;
    })}</ul></details>}
  </section>;
}
