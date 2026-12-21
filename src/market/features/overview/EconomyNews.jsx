import {sharedPublicationUrl,newestPublication,recordPublicationDelivery} from '../../../utils/sharedPublication.js';
import {subscribeVisiblePublicationRefresh} from '../../../utils/visiblePublicationRefresh.js';
import {markPublicationValueApplied} from '../../../utils/publicationClocks.js';
import React, { useEffect, useId, useState } from 'react';
import { publicDataUrl } from '../../../data/fetchClient.js';
import { safeGetJson, safeSetJson } from '../../../data/safeStorage.js';
import { boundedMarketJson } from '../../../services/marketJsonRequest.js';
import {
  ECONOMY_NEWS_ASSET, ECONOMY_NEWS_MAX_BYTES, PIB_RELEASES_URL,
  recentEconomyNews, validateEconomyNews
} from '../../contracts/economyNews.js';

import { recordMarketSourceFailure, recordMarketSourceObservation } from '../health/marketSourceRecorder.js';

const PREVIEW_HEADLINES = 3;
const CACHE_KEY = 'newsapp.market.economy-news.v1';
const SOURCE_LINKS = [
  ['PIB releases', PIB_RELEASES_URL],
  ['RBI press releases', 'https://www.rbi.org.in/scripts/FS_PressRelease.aspx'],
  ['MoSPI release calendar', 'https://www.mospi.gov.in/advance-release-calendar']
];

function readCachedBriefing() {
  const cached = safeGetJson(CACHE_KEY, null);
  return validateEconomyNews(cached).length ? null : cached;
}

function useEconomyReleases() {
  const [briefing, setBriefing] = useState(readCachedBriefing);
  const [status, setStatus] = useState('loading');
  const [viewTime,setViewTime] = useState(Date.now);
  const [revision,setRevision] = useState(0);

  useEffect(()=>subscribeVisiblePublicationRefresh(['data/'+ECONOMY_NEWS_ASSET],()=>setRevision(value=>value+1)),[]);
  useEffect(()=>{if(briefing)markPublicationValueApplied(briefing);},[briefing]);
  useEffect(() => {
    const controller = new AbortController();
    const startedAt = Date.now();
    const url = publicDataUrl('data/' + ECONOMY_NEWS_ASSET);
    const remote=sharedPublicationUrl('data/'+ECONOMY_NEWS_ASSET);
    const read=endpoint=>boundedMarketJson(endpoint,{maxBytes:ECONOMY_NEWS_MAX_BYTES,signal:controller.signal});
    (remote?newestPublication([remote,url],async endpoint=>{
      const value=await read(endpoint);
      return validateEconomyNews(value).length?null:value;
    },value=>value.checkedAt,{signal:controller.signal}).then(result=>{
      if(!result)throw Error('Official releases publication unavailable');
      return result.value;
    }):read(url).then(value=>{
      if(!validateEconomyNews(value).length)recordPublicationDelivery('data/'+ECONOMY_NEWS_ASSET,value,url);
      return value;
    }))
      .then(payload => {
        if (controller.signal.aborted) return;
        if (validateEconomyNews(payload).length) throw new Error('Invalid official releases feed');

        const cached = readCachedBriefing();
        const latest = cached?.checkedAt > payload.checkedAt ? cached : payload;
        safeSetJson(CACHE_KEY, latest);
        if (latest === payload) {
          const newest = payload.items.reduce((latest, row) =>
            row.publishedOn > latest.publishedOn ? row : latest);
          recordMarketSourceObservation({
            sourceId: 'pib-economy-news', providerAsOf: newest.publishedOn,
            sourceUrl: newest.url, requestedAt: startedAt
          });
        }
        setBriefing(latest);
        setViewTime(Date.now());
        setStatus(latest !== payload ? 'retained' : 'ready');
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        recordMarketSourceFailure('pib-economy-news', error, startedAt);
        setViewTime(Date.now());
        setStatus('retained');
      });
    return () => controller.abort();
  }, [revision]);

  const releases = recentEconomyNews(briefing, viewTime);
  const checkedAt = briefing?.checkedAt;
  const delayed = checkedAt && viewTime - Date.parse(checkedAt) > 12 * 3600000;
  return {releases,checkedAt,delayed,status};
}

export function EconomyNews({render}={}) {
  const {releases,checkedAt,delayed,status}=useEconomyReleases();
  const [expanded,setExpanded]=useState(false);
  const listId=useId();
  const visibleReleases=expanded?releases:releases.slice(0,PREVIEW_HEADLINES);
  if(render)return render({releases,status,checkedAt});
  return (
    <div className="md3-economy">
      {(status === 'retained' || delayed) && releases.length > 0 && (
        <p role="status">Showing retained official releases.</p>
      )}
      {releases.length > 0 ? (
        <ul id={listId} className="md3-economy-list">
          {visibleReleases.map(({ id, headline, url, publishedOn, ministry }) => (
            <li key={id}>
              <a href={url} target="_blank" rel="noopener noreferrer">{headline}</a>
              <small><time dateTime={publishedOn}>{publishedOn}</time> · {ministry} via PIB</small>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status">{status === 'loading' ? 'Checking for official releases…' :
          'Recent releases are unavailable here. Open an official source below.'}</p>
      )}
      {releases.length > PREVIEW_HEADLINES && (
        <button type="button" className="md3-secondary" aria-expanded={expanded} aria-controls={listId}
          onClick={() => setExpanded(value => !value)}>
          {expanded ? 'Show fewer headlines' : `Show all ${releases.length} headlines`}
        </button>
      )}
      {checkedAt && <small>Feed checked <time dateTime={checkedAt}>{checkedAt.slice(0, 16).replace('T', ' ')} UTC</time></small>}
      <div className="md3-link-grid">
        {SOURCE_LINKS.map(([label, url]) => (
          <a key={label} href={url} target="_blank" rel="noopener noreferrer">{label}</a>
        ))}
      </div>
    </div>
  );
}
