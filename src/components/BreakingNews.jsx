import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { recordObservation } from '../data/diagnosticsStore.js';
import { newId } from '../data/observability/contracts.js';
import { breakingBannerEvidence } from '../data/observability/breakingEvidence.js';
import './BreakingNews.css';
import StoryCritique from './StoryCritique.jsx';

function BreakingHeadline({ item, onReview }) {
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
            {onReview && <button type="button" className="breaking-news-banner__toggle breaking-news-banner__critique" aria-label="Critique & sources" onClick={() => onReview(item)}>Review</button>}
        </div>
    );
}

function BreakingBanner({ items }) {
    const [expanded, setExpanded] = useState(false);
    const listId = useId();
    const [reviewKey, setReviewKey] = useState(null);
    const reviewKeyFor = item => item.id || item.url || item.link || item.title;
    const reviewStory = reviewKey == null ? null : items.find(item => reviewKeyFor(item) === reviewKey);
    const dialogRef = useRef(null);
    useEffect(() => {
        const dialog = dialogRef.current;
        if (reviewStory && dialog && !dialog.open) dialog.showModal();
    }, [reviewStory]);
    const extraCount = items.length - 1;

    return (
        <section className="breaking-news-banner" aria-label="Breaking news" data-expanded={expanded}>
            <span className="breaking-news-banner__badge">Breaking</span>
            <div id={listId} className="breaking-news-banner__lead"><BreakingHeadline item={items[0]} /></div>
            <div className="breaking-news-banner__controls">
                <button type="button" className="breaking-news-banner__toggle" aria-label="Critique & sources" onClick={() => setReviewKey(reviewKeyFor(items[0]))}>Review</button>
                <button
                    type="button"
                    className={`breaking-news-banner__toggle${extraCount ? '' : ' breaking-news-banner__toggle--details'}`}
                    aria-expanded={expanded}
                    aria-controls={extraCount ? `${listId} ${listId}-updates` : listId}
                    onClick={() => setExpanded(value => !value)}
                >
                    {expanded ? 'Show less' : (extraCount ? `+${extraCount} more` : 'Details')}
                    <span aria-hidden="true" className="breaking-news-banner__chevron" />
                </button>
            </div>
            {extraCount > 0 && (
                <ul id={`${listId}-updates`} className="breaking-news-banner__list" hidden={!expanded}>
                    {items.slice(1).map(item => (
                        <li key={item.id || item.link || item.url || item.title}><BreakingHeadline item={item} onReview={row => setReviewKey(reviewKeyFor(row))} /></li>
                    ))}
                </ul>
            )}
            {reviewStory && (
                <dialog ref={dialogRef} className="story-critique-dialog" aria-label="Critique & sources" onClose={() => setReviewKey(null)}>
                    <form method="dialog"><button className="story-critique-dialog__close">Close review</button></form>
                    <StoryCritique story={reviewStory} />
                </dialog>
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

    return count ? <div className="breaking-news-frame"><BreakingBanner items={items} /></div> : null;
}