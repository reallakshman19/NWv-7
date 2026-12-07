import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { recordObservation } from '../data/diagnosticsStore.js';
import { newId } from '../data/observability/contracts.js';
import { breakingBannerEvidence } from '../data/observability/breakingEvidence.js';
import './BreakingNews.css';

function BreakingHeadline({ item }) {
    const href = item.link || item.url;
    const metadata = [item.source, item.time].filter(Boolean).join(' · ');

    return (
        <div className="breaking-news-banner__story">
            {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="breaking-news-banner__headline">
                    {item.title}
                </a>
            ) : <span className="breaking-news-banner__headline">{item.title}</span>}
            {metadata && <span className="breaking-news-banner__meta">{metadata}</span>}
        </div>
    );
}

function BreakingBanner({ items }) {
    const [expanded, setExpanded] = useState(false);
    const listId = useId();
    const extraCount = items.length - 1;

    return (
        <section className="breaking-news-banner" aria-label="Breaking news" data-expanded={expanded}>
            <span className="breaking-news-banner__badge">Breaking</span>
            <div id={listId} className="breaking-news-banner__lead"><BreakingHeadline item={items[0]} /></div>
            <button
                type="button"
                className={`breaking-news-banner__toggle${extraCount ? '' : ' breaking-news-banner__toggle--mobile'}`}
                aria-expanded={expanded}
                aria-controls={extraCount ? `${listId} ${listId}-updates` : listId}
                onClick={() => setExpanded(value => !value)}
            >
                {expanded ? 'Show less' : (extraCount ? `+${extraCount} more` : 'Details')}
                <span aria-hidden="true" className="breaking-news-banner__chevron" />
            </button>
            {extraCount > 0 && (
                <ul id={`${listId}-updates`} className="breaking-news-banner__list" hidden={!expanded}>
                    {items.slice(1).map(item => (
                        <li key={item.id || item.link || item.url || item.title}><BreakingHeadline item={item} /></li>
                    ))}
                </ul>
            )}
        </section>
    );
}

export default function BreakingNews({ items }) {
    const count = items?.length || 0;
    const {identity,receipt}=useMemo(()=>breakingBannerEvidence(items),[items]);
    const lastRecorded=useRef(null);

    useEffect(() => {
        if(lastRecorded.current===identity)return;
        lastRecorded.current=identity;
        const id = newId('breaking-render');
        recordObservation({moduleId:'breaking',operation:'banner-render',stage:'render',scopeId:'main',runId:id,traceId:id,spanId:id,...receipt});
    }, [identity,receipt]);

    return count ? <BreakingBanner items={items} /> : null;
}