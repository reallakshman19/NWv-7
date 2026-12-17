import React from 'react';
import {sanitizeHtmlText} from '../../utils/htmlText.js';
import {formatUpAheadItemDate} from '../../services/upAheadProjection.js';
import {safeUpAheadListingHref} from '../../services/upAheadRelatedListings.js';

export default function UpAheadRelatedListings({item,matches,onAddToPlan}){
 const reviewOnly=item.reviewGroupStatus==='POSSIBLE_DUPLICATE_UNCONFIRMED';
 const listings=reviewOnly?(Array.isArray(item.reviewAlternateListings)?item.reviewAlternateListings:[]).map(listing=>({
  listing,href:safeUpAheadListingHref(listing.link||listing.url),
 })):matches??[];
 if(listings.length<1)return null;
 return <details className="ua-source-context ua-related-listings"
  data-source-review-group={reviewOnly?'unconfirmed-workshop':undefined} data-upahead-related-listings>
  <summary>{reviewOnly?`${item.reviewGroupCount} similar listings · not confirmed duplicates`:`Related listings (${listings.length})`}</summary>
  <p>{reviewOnly?'These may be separate sessions. Verify the organizer before booking or adding a listing to Planner.'
   :'Compare the original listings. No event has been merged or added to Planner here.'}</p>
  <ul>
   {listings.map(({listing,href,reason},i)=><li key={href??`${listing.id}-${i}`}>
    {href?<a href={href} target="_blank" rel="noopener noreferrer">{sanitizeHtmlText(listing.title)} ↗</a>
     :<span>{sanitizeHtmlText(listing.title)}</span>}
    <span className="ua-related-listing-meta">{[formatUpAheadItemDate(listing),sanitizeHtmlText(listing.venue||listing.venueName||''),
     sanitizeHtmlText(listing.source||''),reason].filter(Boolean).join(' · ')}</span>
    {reviewOnly&&onAddToPlan&&<button type="button" className="ua-cal-btn" onClick={()=>
     onAddToPlan(listing,listing.eventDateKey||listing.date||listing.releaseDate)}>+ Plan this listing</button>}
   </li>)}
  </ul>
 </details>;
}
