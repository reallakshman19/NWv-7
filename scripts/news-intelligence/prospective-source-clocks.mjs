import {isCalendarDateKey} from '../../src/utils/dateKey.js';
import {parseSourcePublicationClock} from '../../src/utils/sourcePublicationClock.js';
import {versionEvidenceKey} from '../../src/services/newsIntelligence/articleWitnesses.mjs';

const hash=/^[a-f0-9]{64}$/u;
const instant=s=>typeof s==='string'&&isCalendarDateKey(s.slice(0,10))
 ? (parseSourcePublicationClock(s)?.epochMs??(/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?Z$/u.test(s)?Date.parse(s):NaN)):NaN;
const clock=n=>Number.isSafeInteger(n)&&n>0;
const second=n=>Math.floor(n/1000);

// Metadata binding only. Neither an equal clock nor a canonical URL proves
// equality of historical full article bytes.
export function classifySourceClocks({report,firstPublished,lastModified,capturedAt}){
 const firstPublishedAt=instant(firstPublished),lastModifiedAt=instant(lastModified);
 const archiveFeedAt=report?.publishedAt,archiveFirstObservedAt=report?.firstObservedAt;
 const fields={firstPublished,firstPublishedAt:Number.isFinite(firstPublishedAt)?firstPublishedAt:null,
  lastModified,lastModifiedAt:Number.isFinite(lastModifiedAt)?lastModifiedAt:null,
  archiveFeedAt,archiveFirstObservedAt,capturedAt};
 const result=(reason,bound=false)=>({...fields,reason,bound});
 if(!clock(capturedAt)||!clock(archiveFeedAt)||!clock(archiveFirstObservedAt)||
  archiveFeedAt>archiveFirstObservedAt||archiveFirstObservedAt>capturedAt)return result('invalid-observation-order');
 if(!clock(firstPublishedAt)||!clock(lastModifiedAt))return result('missing-publisher-version-clock');
 if(firstPublishedAt>lastModifiedAt||lastModifiedAt>capturedAt)return result('conflicting-publisher-clocks');
 if(lastModifiedAt>archiveFirstObservedAt)return result('publisher-revision-after-first-archived-observation');
 if(second(archiveFeedAt)===second(lastModifiedAt)&&second(firstPublishedAt)!==second(lastModifiedAt))
  return result('archive-clock-matches-publisher-revision',true);
 if(second(archiveFeedAt)===second(firstPublishedAt))
  return result('archive-clock-matches-publication-with-bounded-revision',true);
 return result('archive-clock-matches-neither');
}

export function readBoundArticleClock(witness,report,asOf){
 const r=witness?.versionClock;
 const expected=report&&versionEvidenceKey(report);
 if(!r||!report||!['facility-only','dated-unit'].includes(witness.precision)||!Array.isArray(witness.spans)||
  !witness.spans.length||witness.spans.length>4||witness.spans.some(s=>typeof s!=='string'||!s||s.length>280||/[<>\r\n]/u.test(s))||
  r.provenance!=='canonical-structured-article-clocks'||!hash.test(witness.pageSha256??'')||
  r.url!==report.url||witness.url!==report.url||r.reportKey!==expected||witness.reportKey!==expected||
  r.pageSha256!==witness.pageSha256||r.capturedAt!==witness.observedAt||
  !clock(asOf)||r.capturedAt>asOf)
  return null;
 const result=classifySourceClocks({report,firstPublished:r.firstPublished,lastModified:r.lastModified,capturedAt:r.capturedAt});
 return result.firstPublishedAt===witness.articlePublishedAt?result:null;
}

export function readProspectiveClockReceipt(witness,report,cutoff,asOf){
 if(!clock(cutoff)||!(witness?.observedAt>cutoff)||!(report?.firstObservedAt<=cutoff))return null;
 return readBoundArticleClock(witness,report,asOf);
}
