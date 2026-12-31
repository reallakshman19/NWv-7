/** @vitest-environment jsdom */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import RetailOffersPanel from './RetailOffersPanel.jsx';
import { useRetailOffers } from '../../hooks/useRetailOffers.js';
import { normalizeRetailOffer } from '../../../scripts/retail-offers/parseRetailOffers.mjs';
import policy from '../../config/retailOfferSources.json';
import { parseRetailFlyer } from '../../../scripts/retail-offers/collectRetailFlyers.mjs';

// Fixed here, so that a new hand check cannot change these tests.
const checked=vi.hoisted(()=>({showDays:31,lists:[],covers:{}}));
vi.mock('../../services/checkedStoreOffers.js',async original=>{
 const real=await original();
 return{...real,coverPrices:url=>real.coverPrices(url,checked),checkedStoreOffers:now=>real.checkedStoreOffers(now,checked)};
});
const version=vi.hoisted(()=>({load:vi.fn()}));
vi.mock('../../runtime/routeChunkRecovery.js',()=>({loadNewAppVersion:version.load}));
vi.mock('../../hooks/useRetailOffers.js',()=>({useRetailOffers:vi.fn()}));
let now;
const row=id=>{
 const source=policy.sources.find(source=>source.id===id);
 return normalizeRetailOffer({title:`Current ${source.name} product deal`,url:source.url+'?sku=42',price:1.69,previousPrice:2.13,discountPercent:21},source,now);
};
beforeEach(()=>{
 vi.clearAllMocks();
 checked.lists=[];checked.covers={};
 now=Date.now();
 useRetailOffers.mockReturnValue({now,snapshot:{schemaVersion:1,fetchedAt:now,items:[row('lulu-oman'),row('flipkart-in')],retailers:{'lulu-oman':{status:'ok'}}},loading:false,error:null,fromCache:false,refresh:vi.fn()});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();});

describe('populated retailer offers',()=>{
 it('honours the shopping category setting without acquiring an unwanted offer feed',()=>{
  render(<RetailOffersPanel enabled={false}/>);
  expect(screen.getByText('Shopping offers are disabled in Up Ahead settings.')).toBeTruthy();
  expect(useRetailOffers).not.toHaveBeenCalled();
 });
 it('shows product prices, discounts and true unknown expiry instead of a source directory',()=>{
  render(<RetailOffersPanel/>);
  expect(screen.getAllByRole('article')).toHaveLength(2);
  expect(screen.getByRole('heading',{name:'Current LuLu Oman product deal'})).toBeTruthy();
  expect(screen.getByText(/1\.690/)).toBeTruthy();
  expect(screen.getAllByText('21% off')).toHaveLength(2);
  expect(screen.getAllByText('End date not advertised')).toHaveLength(2);
  expect(screen.queryByText('Online retailer sources')).toBeNull();
  expect(screen.getAllByRole('link',{name:'View offer ↗'})).toHaveLength(2);
 });
 it('filters by retailer and resets an inapplicable selection when cities or channels change',()=>{
  const {rerender}=render(<RetailOffersPanel/>);
  fireEvent.click(screen.getByRole('button',{name:'LuLu Oman (1)'}));
  expect(screen.getAllByRole('article')).toHaveLength(1);
  rerender(<RetailOffersPanel locations={['Chennai']}/>);
  expect(screen.getByRole('heading',{name:'Current Flipkart India product deal'})).toBeTruthy();
  expect(screen.queryByRole('button',{name:/LuLu Oman/})).toBeNull();
  rerender(<RetailOffersPanel channel="offline"/>);
  expect(screen.queryByRole('article')).toBeNull();
  expect(screen.getByText(/No current in-store offers could be verified/)).toBeTruthy();
  expect(screen.getByRole('complementary',{name:'Retailer source directory'})).toBeTruthy();
  // Retailer filter remains set to LuLu across the channel switch.
  expect(screen.getByRole('link',{name:'LuLu Oman · Store offers'}).getAttribute('href'))
    .toBe('https://gcc.luluhypermarket.com/en-om/grocery-household-laundry-essentials/');
  expect(screen.queryByRole('link',{name:'HyperMax Oman · Store offers'})).toBeNull();
  expect(screen.queryByRole('link',{name:/Amazon India.*Store offers/})).toBeNull();
 });
 it('clearly separates verified offers from browse-only retailer links when the snapshot is stale',()=>{
  useRetailOffers.mockReturnValue({now,snapshot:null,loading:false,error:'stale retailer data',
    fromCache:false,refresh:vi.fn()});
  render(<RetailOffersPanel locations={['Chennai']} channel="online"/>);
  expect(screen.getByText(/No current priced offers could be verified/)).toBeTruthy();
  expect(screen.getByText(/not verified current offers/)).toBeTruthy();
  expect(screen.getByRole('link',{name:'Amazon India · Online offers'}).getAttribute('href'))
    .toBe('https://www.amazon.in/gp/goldbox');
  expect(screen.getByRole('link',{name:'Flipkart India · Online offers'}).getAttribute('href'))
    .toMatch(/^https:\/\/www.flipkart.com/);
  expect(screen.queryByRole('heading',{name:/Current .* product deal/})).toBeNull();
  expect(screen.queryByRole('button',{name:'+ Plan today'})).toBeNull();
 });

 it.each(['online','offline'])('reports an expired snapshot separately from a current empty %s update',channel=>{
  const state=useRetailOffers();
  const fetchedAt=now-(policy.freshHours+1)*3600000;
  const snapshot={...state.snapshot,fetchedAt,items:[],flyers:[]};
  useRetailOffers.mockReturnValue({...state,snapshot});
  const {rerender}=render(<RetailOffersPanel channel={channel}/>);
  const status=screen.getByRole('status');
  expect(status.textContent).toContain('The last verified retailer update has expired');
  expect(status.querySelector('time').dateTime).toBe(new Date(fetchedAt).toISOString());
  expect(screen.queryByText(/No current .* offers could be verified/)).toBeNull();
  useRetailOffers.mockReturnValue({...state,snapshot:{...snapshot,fetchedAt:now}});
  rerender(<RetailOffersPanel channel={channel}/>);
  expect(screen.queryByText(/last verified retailer update has expired/)).toBeNull();
  expect(screen.getByText(/No current .* offers could be verified/)).toBeTruthy();
 });

 it('passes a manual shopping intent to Planner without inventing an event date',async()=>{
  const save=vi.fn().mockReturnValue({ok:true});render(<RetailOffersPanel locations={['Muscat']} onAddToPlan={save}/>);
  fireEvent.click(screen.getByRole('button',{name:'+ Plan today'}));
  await waitFor(()=>expect(screen.getByRole('button',{name:'✓ Saved'}).disabled).toBe(true));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({eventDateKey:null,datePrecision:'unknown',expiryAt:null,price:1.69,currency:'OMR'}));
  expect(save.mock.calls[0][0]).not.toHaveProperty('expiresAt');
 });
 it('reports a failed save and refuses an expired price at the action boundary',async()=>{
  const save=vi.fn().mockReturnValue({ok:false});render(<RetailOffersPanel locations={['Muscat']} onAddToPlan={save}/>);
  fireEvent.click(screen.getByRole('button',{name:'+ Plan today'}));
  await waitFor(()=>expect(screen.getByRole('alert').textContent).toContain('could not be saved'));
  vi.spyOn(Date,'now').mockReturnValue(now+25*3600000);
  fireEvent.click(screen.getByRole('button',{name:'+ Plan today'}));
  expect(screen.getByRole('alert').textContent).toContain('price has expired');
  expect(save).toHaveBeenCalledTimes(1);
 });
 it('labels a failed update with unexpired cached data and requests a bounded refresh',()=>{
  const refresh=vi.fn();useRetailOffers.mockReturnValue({...useRetailOffers(),error:'offline',fromCache:true,refresh});
  render(<RetailOffersPanel/>);
  expect(screen.getByRole('status').textContent).toContain('unexpired cached prices');
  fireEvent.click(screen.getByRole('button',{name:'Refresh offers'}));
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(version.load,'a page left open since an older version catches up').toHaveBeenCalledTimes(1);
 });
 it('populates dated offline flyers, pages and Planner actions without relabelling online prices',async()=>{
  const source=policy.sources.find(value=>value.id==='hypermax-oman');
  const endKey=new Date(now+4*86400000).toISOString().slice(0,10);
  const publishedKey=new Date(now-86400000).toISOString().slice(0,10);
  const pretty=key=>new Date(key+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  const flyer=parseRetailFlyer(`<main><div><article><div><h1>HyperMax current in-store promotion</h1><p>Dated offers across household products.</p></div><p>Published • ${pretty(publishedKey)}</p></article><section><div>Valid until ${pretty(endKey)}</div><p>In-store offer</p><div><p>Available Stores</p><div><p>Muscat, Seeb</p></div></div></section></div><img src="https://app.clicoffer.com/uploads/flyers/123/page1.webp"><img src="https://app.clicoffer.com/uploads/flyers/123/page2.webp"></main>`,
    'https://www.clicoffer.com/en/oman/muscat/offers/123/hypermax/current-promo',source,now);
  const state=useRetailOffers();
  useRetailOffers.mockReturnValue({...state,snapshot:{...state.snapshot,flyers:[flyer],retailers:{'hypermax-oman':{status:'unavailable',channels:{offline:{status:'ok',checkedAt:now}}}}}});
  const save=vi.fn().mockReturnValue({ok:true});
  const {rerender}=render(<RetailOffersPanel channel="offline" onAddToPlan={save}/>);
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByRole('heading',{name:'HyperMax current in-store promotion'})).toBeTruthy();
  expect(screen.queryByText('Current LuLu Oman product deal')).toBeNull();
  expect(screen.getByText(/Flyer via ClicOffer/)).toBeTruthy();
  expect(screen.getByText(/HyperMax Oman: 1 current offer/)).toBeTruthy();
  expect(screen.queryByText(/Amazon India:/)).toBeNull();
  expect(screen.queryByText(/Flipkart India:/)).toBeNull();
  expect(screen.getByRole('button',{name:'LuLu Oman (0)'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Next page'}));
  expect(screen.getByRole('img').getAttribute('src')).toContain('page2.webp');
  fireEvent.click(screen.getByRole('button',{name:'+ Plan today'}));
  await waitFor(()=>expect(screen.getByRole('button',{name:'✓ Saved'}).disabled).toBe(true));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({sourceMode:'snapshot',expiryAt:flyer.validUntil,eventEndPrecision:'day',priceFreshUntil:flyer.expiresAt}));
  useRetailOffers.mockReturnValue({...useRetailOffers(),error:'offline',fromCache:true});
  rerender(<RetailOffersPanel channel="offline" onAddToPlan={save}/>);
  expect(screen.getByRole('status').textContent).toContain('unexpired cached offers');
 });
 it('shows dated store offers with the shop’s words and last day, how each was read, and no invented price',()=>{
  const lulu=policy.storeLists[0];
  const at=Date.parse('2026-12-31T08:00:00Z');
  const offer={id:'store-'+'a'.repeat(20),kind:'store',retailerId:lulu.id,shop:'LuLu Oman',title:'50% Off Chocolates',note:'Selected Outlets only',url:lulu.linkPrefix+'0025',checkedAt:at,
   endDateKey:'2027-01-02',validUntil:Date.parse('2027-01-02T20:00:00Z'),expiresAt:at+86400000};
  checked.lists=[{id:'city-centre-muscat',name:'City Centre Muscat',market:'oman',city:'Muscat',offsetMinutes:240,checkedOn:'2026-12-31',
   offers:[{shop:'ACO',title:'20% to 50% off on selected items',lastDay:'2027-01-15',url:'https://www.citycentremalls.com/en-om/city-centre-muscat/offers/aco'}]}];
  const state={now:at,snapshot:{schemaVersion:1,fetchedAt:at,items:[],flyers:[],storeOffers:[offer],retailers:{'lulu-oman':{channels:{offline:{status:'ok',checkedAt:at,offers:1}}}}},loading:false,error:null,fromCache:false,refresh:vi.fn()};
  render(<RetailOffersPanel state={state} locations={['Muscat']} channel="offline" filters={{type:'all',store:'all',category:'all',area:'Al Hail'}}/>);
  const [flyer,mall]=screen.getAllByRole('article');
  expect(flyer.querySelector('h3').textContent).toBe('50% Off Chocolates');
  expect(flyer.textContent).toMatch(/In store · Selected Outlets only/);
  expect(flyer.querySelector('time').getAttribute('datetime')).toBe('2027-01-02');
  expect(mall.querySelector('h3').textContent).toBe('ACO');
  expect(mall.textContent).toMatch(/City Centre Muscat.*In this area.*20% to 50% off/);
  expect([...mall.querySelectorAll('time')].map(node=>node.getAttribute('datetime'))).toEqual(['2027-01-15','2026-12-31']);
  for(const card of [flyer,mall]){
   expect(card.querySelector('img')).toBeNull();
   expect(card.textContent).not.toMatch(/OMR|₹/);
  }
  expect(screen.getByText(/LuLu Oman: 1 current offer/)).toBeTruthy();
  expect(screen.getByText(/City Centre Muscat: 1 current offer\(s\), read on the official page/)).toBeTruthy();
 });

 const byHand=()=>{
  const at=Date.parse('2026-12-31T08:00:00Z');
  const offer=(shop,title,lastDay)=>({shop,title,lastDay,url:`https://www.citycentremalls.com/en-om/city-centre-muscat/offers/${shop.toLowerCase()}`});
  checked.lists=[{id:'city-centre-muscat',name:'City Centre Muscat',market:'oman',city:'Muscat',offsetMinutes:240,checkedOn:'2026-12-31',
   offers:[offer('ACO','20% to 50% off on selected items','2026-12-31'),offer('Next','50% to 70% off on selected items','2027-01-01'),offer('Eyewa','New collection','2027-01-05')]}];
  return at;
 };
 const none={type:'all',store:'all',category:'all',area:''};
 it('makes each store offer a card of its own: shop, benefit, time left and an action',()=>{
  const at=byHand();
  render(<RetailOffersPanel state={{now:at,snapshot:{schemaVersion:1,fetchedAt:at,items:[]},loading:false,refresh:vi.fn()}} channel="offline" filters={none} onAddToPlan={vi.fn()}/>);
  const cards=screen.getAllByRole('article');
  expect(cards.map(card=>card.querySelector('.ua-store-ends > time').textContent)).toEqual(['Ends today','Ends tomorrow','Ends Tuesday']);
  expect(cards.map(card=>card.querySelector('.ua-store-benefit')?.textContent)).toEqual(['20% to 50% off','50% to 70% off',undefined]);
  // The discount stands once, with what it is on below it.
  expect(cards[0].textContent.match(/20% to 50% off/g)).toHaveLength(1);
  expect(cards[0].textContent).toMatch(/On selected items/);
  // The cards come before the small print, so a phone shows them without a long scroll.
  const note=screen.getByText(/Check the terms in the shop/);
  expect(cards[2].compareDocumentPosition(note)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 });
 it('shows the offers read by hand when the offers file cannot be loaded',()=>{
  const at=byHand();
  for(const snapshot of [null,{schemaVersion:9}]){
   render(<RetailOffersPanel state={{now:at,snapshot,loading:false,error:'offline',refresh:vi.fn()}} channel="offline" filters={none}/>);
   expect(screen.getAllByRole('article')).toHaveLength(3);
   cleanup();
  }
 });
 it('says how many offers the filters hide, and shows them with one tap',()=>{
  const at=byHand(),clear=vi.fn();
  render(<RetailOffersPanel state={{now:at,snapshot:{schemaVersion:1,fetchedAt:at,items:[]},loading:false,refresh:vi.fn()}} channel="offline" filters={{...none,store:'croma'}} onClearFilters={clear}/>);
  expect(screen.queryByRole('article')).toBeNull();
  expect(screen.getByRole('status').textContent).toContain('Your filters hide 3 in-store offers.');
  fireEvent.click(screen.getByRole('button',{name:'Show all offers'}));
  expect(clear).toHaveBeenCalledTimes(1);
 });
 it('shows a flyer with its cover, and its prices or at least its products',()=>{
  const lulu=policy.storeLists[0],at=Date.parse('2026-12-31T08:00:00Z');
  const flyer=(n,title,extra)=>({id:'store-'+String(n).repeat(20),kind:'store',retailerId:lulu.id,shop:'LuLu Oman',title,note:null,url:lulu.linkPrefix+'00'+n,checkedAt:at,
   endDateKey:'2027-01-06',validUntil:Date.parse('2027-01-06T20:00:00Z'),expiresAt:at+86400000,...extra});
  checked.covers={[lulu.linkPrefix+'002']:{items:[{name:'Matta Rice 5 kg',price:1.79,was:2.65,save:32.453},{name:'Tide 4 kg',price:2.89,was:4,member:true},{name:'Water',price:0.42},{name:'Cream',price:1.09}]}};
  const storeOffers=[flyer(1,'Tech Deals',{image:`https://${lulu.pictureHost}/a.jpg`,products:['HP Smart Tank','Samsung LED']}),flyer(2,'Big Value Days',{image:`https://${lulu.pictureHost}/b.jpg`}),flyer(3,'Voucher',{image:'https://evil.test/c.jpg'})];
  render(<RetailOffersPanel state={{now:at,snapshot:{schemaVersion:1,fetchedAt:at,items:[],storeOffers},loading:false,refresh:vi.fn()}} channel="offline" locations={['Muscat']} filters={none}/>);
  const [prices,names,plain]=screen.getAllByRole('article');
  expect(prices.querySelector('h3').textContent).toBe('Big Value Days');
  expect(prices.textContent).toMatch(/Matta Rice 5 kgOMR\s1\.790OMR\s2\.65032% off/);
  expect(prices.textContent).toMatch(/Tide 4 kg · Happiness members/);
  expect(prices.textContent).toMatch(/WaterOMR\s0\.420$|WaterOMR\s0\.420Show/);
  expect(prices.textContent).not.toMatch(/Cream/);
  fireEvent.click(screen.getByRole('button',{name:'Show all 4 prices'}));
  expect(prices.textContent).toMatch(/Cream/);
  expect(names.textContent).toMatch(/On the front page: HP Smart Tank, Samsung LED\./);
  expect(plain.querySelector('img'),'a picture from another server is not shown').toBeNull();
  const cover=screen.getByRole('button',{name:'Enlarge the front page of Tech Deals'});
  expect(cover.querySelector('img').getAttribute('src')).toBe(`https://${lulu.pictureHost}/a.jpg`);
  fireEvent.click(cover);
  expect(cover.getAttribute('aria-expanded')).toBe('true');
  fireEvent.error(cover.querySelector('img'));
  expect(names.querySelector('img')).toBeNull();
 });
});
