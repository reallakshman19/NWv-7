import React, { useState, useEffect } from 'react';
import { recordOperation } from '../data/diagnosticsStore.js';
import { newId } from '../data/observability/contracts.js';
import './BreakingNews.css';

const BreakingNews = ({ items }) => {
    const [currentIndex, setCurrentIndex] = useState(0);

    // Rotate messages if multiple breaking stories
    useEffect(() => {
        if (!items || items.length < 2) return;

        const interval = setInterval(() => {
            setCurrentIndex(prev => (prev + 1) % items.length);
        }, 5000); // 5 seconds per story

        return () => clearInterval(interval);
    }, [items]);

    const count = items?.length || 0;
    useEffect(() => {
        const id = newId('breaking-render');
        recordOperation({moduleId:'breaking',operation:'banner-render',stage:'render',scopeId:'main',runId:id,traceId:id,spanId:id,outcome:count?'success':'empty',usable:true,coverage:'full',delivery:'primary',metrics:{visibleCount:count}});
    }, [count]);
    if (!count) return null;

    const activeIndex = currentIndex % items.length;
    const currentItem = items[activeIndex];

    return (
        <div className="breaking-news-banner">
            <div className="breaking-label">
                <span className="pulse-icon">🔴</span> BREAKING
            </div>
            <div className="breaking-content">
                <a href={currentItem.link} target="_blank" rel="noopener noreferrer" className="breaking-link">
                    {currentItem.title}
                </a>
                <span className="breaking-time">
                    {currentItem.time} • {currentItem.source}
                </span>
            </div>
            {items.length > 1 && (
                <div className="breaking-controls">
                    {items.map((_, idx) => (
                        <button
                            key={idx}
                            type="button"
                            aria-label={`Show breaking story ${idx + 1}`}
                            aria-pressed={idx === activeIndex}
                            className={`control-dot ${idx === activeIndex ? 'active' : ''}`}
                            onClick={() => setCurrentIndex(idx)}
                        />
                    ))}
                </div>
            )}
        </div>
    );
};

export default BreakingNews;
