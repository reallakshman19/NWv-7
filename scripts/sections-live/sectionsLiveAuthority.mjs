import {createHash} from 'node:crypto';
import {digestCanonicalJson} from '../top-stories-shadow/canonicalJson.mjs';
import {SECTIONS_LIVE_EVIDENCE_SCHEMA,LIVE_STORY_RETAIN_HOURS,LIVE_MAX_ITEMS_PER_FEED,LIVE_MAX_STORIES_PER_SECTION,LIVE_MAX_FEED_BYTES,LIVE_MAX_LANE_PAYLOAD_BYTES,LIVE_MAX_TITLE_CHARS,LIVE_MAX_SUMMARY_CHARS,LIVE_MAX_URL_CHARS,LIVE_MAX_PUBLISHED_AT_CHARS,buildBoundedBrowserFeedXml,parseLiveFeedSteps,readResponseTextWithLimit,assembleLiveSectionsData} from '../../src/services/liveFeedCore.js';
export {SECTIONS_LIVE_EVIDENCE_SCHEMA,LIVE_STORY_RETAIN_HOURS,LIVE_MAX_ITEMS_PER_FEED,LIVE_MAX_STORIES_PER_SECTION,LIVE_MAX_FEED_BYTES,LIVE_MAX_LANE_PAYLOAD_BYTES,LIVE_MAX_TITLE_CHARS,LIVE_MAX_SUMMARY_CHARS,LIVE_MAX_URL_CHARS,LIVE_MAX_PUBLISHED_AT_CHARS,buildBoundedBrowserFeedXml,parseLiveFeedSteps,readResponseTextWithLimit,assembleLiveSectionsData};
function sha(value,algorithm='sha256'){return createHash(algorithm).update(String(value)).digest('hex');}
export function parseLiveFeedText(xmlText,lane,nowMs,options={}){
 const steps=parseLiveFeedSteps(xmlText,lane,nowMs,options);
 let step=steps.next();while(!step.done)step=steps.next(sha(step.value,'sha1'));return step.value;
}
export function assembleLiveSections(laneResults,nowMs){
 const value=assembleLiveSectionsData(laneResults,nowMs);
 const {nowMs:ignored,...input}=value;
 return {...value,inputEvidenceDigest:digestCanonicalJson(input)};
}
export function buildLiveLaneDefinitions(registryAuthority) {
  const definitions = [];
  for (const [sectionKey, feeds] of Object.entries(registryAuthority.canonicalRegistry.sections)) {
    feeds.forEach((feed, index) => {
      const feedUrlDigest = sha(feed.url);
      definitions.push({
        laneId: `${sectionKey}:${String(index + 1).padStart(2, '0')}:${feedUrlDigest.slice(0, 12)}`,
        sectionKey,
        sourceGroup: feed.sourceGroup,
        sourceName: feed.source,
        feedUrl: feed.url,
        feedUrlDigest,
        tier: feed.tier,
        topic: feed.topic,
      });
    });
  }
  return definitions;
}

export async function acquireLiveLane(lane, options = {}) {
  const nowMs = Number(options.nowMs ?? Date.now());
  const timeoutMs = Math.max(1_000, Number(options.timeoutMs || 12_000));
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const startedAt = Date.now();
  if (!lane?.feedUrl || !String(lane.feedUrl).startsWith('https://')) {
    return {
      lane,
      disposition: 'POLICY_BLOCKED',
      items: [],
      httpStatus: null,
      durationMs: Date.now() - startedAt,
      errorCode: 'HTTPS_REQUIRED',
      diagnostics: {},
      observedAtMs: nowMs,
    };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort('feed timeout'), timeoutMs);
  try {
    const response = await fetchImpl(lane.feedUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9',
        'Accept-Language': 'en-IN,en;q=0.9',
        'User-Agent': 'Mozilla/5.0 (compatible; NewsWeatherSectionsShadow/1.0)',
      },
    });
    if (!response.ok) {
      return {
        lane,
        disposition: 'HTTP_ERROR',
        items: [],
        httpStatus: response.status,
        durationMs: Date.now() - startedAt,
        errorCode: `HTTP_${response.status}`,
        diagnostics: {},
        observedAtMs: nowMs,
      };
    }
    let xmlText;
    try {
      xmlText = await readResponseTextWithLimit(response, Number(options.maxBytes || LIVE_MAX_FEED_BYTES));
    } catch (error) {
      return {
        lane,
        disposition: error?.code === 'FEED_BODY_TOO_LARGE' ? 'POLICY_BLOCKED' : 'HTTP_ERROR',
        items: [],
        httpStatus: response.status,
        durationMs: Date.now() - startedAt,
        errorCode: error?.code || 'FEED_READ_FAILED',
        diagnostics: {},
        observedAtMs: nowMs,
      };
    }
    try {
      const parsed = parseLiveFeedText(xmlText, lane, nowMs, options);
      return {
        lane,
        disposition: parsed.items.length > 0 ? 'OK' : 'EMPTY',
        items: parsed.items,
        httpStatus: response.status,
        durationMs: Date.now() - startedAt,
        errorCode: null,
        diagnostics: parsed.diagnostics,
        observedAtMs: nowMs,
      };
    } catch (error) {
      return {
        lane,
        disposition: 'PARSE_ERROR',
        items: [],
        httpStatus: response.status,
        durationMs: Date.now() - startedAt,
        errorCode: error?.code || 'FEED_PARSE_ERROR',
        diagnostics: {},
        observedAtMs: nowMs,
      };
    }
  } catch (error) {
    const timedOut = controller.signal.aborted || error?.name === 'AbortError';
    return {
      lane,
      disposition: timedOut ? 'TIMEOUT' : 'HTTP_ERROR',
      items: [],
      httpStatus: null,
      durationMs: Date.now() - startedAt,
      errorCode: timedOut ? 'FETCH_TIMEOUT' : 'FETCH_FAILED',
      diagnostics: {},
      observedAtMs: nowMs,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function buildLiveAcquisitionEvidence(laneResults) {
  return [...laneResults]
    .sort((a, b) => a.lane.laneId.localeCompare(b.lane.laneId))
    .map(result => ({
      laneId: result.lane.laneId,
      sectionKey: result.lane.sectionKey,
      sourceGroup: result.lane.sourceGroup,
      feedUrlDigest: result.lane.feedUrlDigest,
      disposition: result.disposition,
      itemCount: result.items.length,
      normalizedItemsDigest: digestCanonicalJson(result.items),
      httpStatus: result.httpStatus,
      errorCode: result.errorCode,
      diagnostics: result.diagnostics,
    }));
}
