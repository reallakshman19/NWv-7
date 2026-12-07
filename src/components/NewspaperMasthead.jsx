import React from 'react';
import { getCurrentSegment } from '../utils/timeSegment';
import './NewspaperMasthead.css';

export function NewspaperMasthead({ breakingNews, editionDate, editionLabel, headingLevel = 'h1' }) {
    const segment = getCurrentSegment();
    const today = editionDate == null ? new Date() : new Date(editionDate);
    const Heading = headingLevel;

    return (
        <div className="newspaper-masthead">
            <div className="masthead__header">
                <div className="masthead__title">
                    <Heading className="masthead__logo">Daily News AI</Heading>
                    <div className="masthead__tagline">Your Intelligent News Digest</div>
                </div>
                <div className="masthead__meta">
                    <div className="masthead__date">
                        {today.toLocaleDateString('en-US', {
                            weekday: 'long',
                            year: 'numeric',
                            month: 'long',
                            day: 'numeric'
                        })}
                    </div>
                    <div className="masthead__segment">{editionLabel || segment.name}</div>
                </div>
            </div>

            {/* Breaking News Banner */}
            {breakingNews?.length > 0 && (
                <div className="masthead__breaking">
                    <span className="breaking-badge">BREAKING</span>
                    <span className="breaking-text">{breakingNews[0].title}</span>
                </div>
            )}
        </div>
    );
}
