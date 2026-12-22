import React from 'react';
import {sanitizeHtmlText} from '../../utils/htmlText.js';
import {formatUpAheadItemDate} from '../../services/upAheadProjection.js';
import {safeUpAheadListingHref} from '../../services/upAheadRelatedListings.js';
import {upAheadTimeMs} from '../../services/upAheadLifecycle.js';

const reported=listing=>{
 const ms=upAheadTimeMs(listing.publishedAt);
 return ms?`reported ${new Date(ms).toLocaleDateString('en-GB',{day:'numeric',month:'short'})}`:'';
};

export default function UpAheadRelatedListings({item,matches,onAddToPlan}){
 const reviewOnly=item.reviewGroupStatus==='POSSIBLE_DUPLICATE_UNCONFIRMED';
 const grouped=!reviewOnly&&item.groupedListings?.length>1;
 const own=reviewOnly?item.reviewAlternateListings:grouped?item.groupedListings:null;
 const listings=own?(Array.isArray(own)?own:[]).map(listing=>({
  listing,href:safeUpAheadListingHref(listing.link||listing.url),
 })):reviewOnly?[]:matches??[];
 if(listings.length<1)return null;
 // Copies often repeat the card's own headline, so name the source instead.
 if(grouped)return <details className="ua-source-context ua-related-listings" data-upahead-related-listings>
  <summary>{`${item.listingCount} listings${item.listingSourceCount>1?` from ${item.listingSourceCount} sources`:''}`}</summary>
  <p>These describe the same date and subject, so they share one card. Open any of them to check the details.</p>
  <ul>
   {listings.map(({listing,href},i)=>{
    const name=sanitizeHtmlText(listing.source||'Listing');
    return <li key={`${listing.id}-${i}`}>
     {href?<a href={href} target="_blank" rel="noopener noreferrer">{name} ↗</a>:<span>{name}</span>}
     <span className="ua-related-listing-meta">{[listing.title!==item.title&&sanitizeHtmlText(listing.title),
      sanitizeHtmlText(listing.venue||listing.venueName||''),reported(listing)].filter(Boolean).join(' · ')}</span>
    </li>;
   })}
  </ul>
 </details>;
 return <details className="ua-source-context ua-related-listings"
  data-source-review-group={reviewOnly?'unconfirmed-workshop':undefined} data-upahead-related-listings>
  <summary>{reviewOnly?`${item.reviewGroupCount} similar listings · not confirmed duplicates`
   :`Related listings (${listings.length})`}</summary>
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
