import React from 'react';
import './storyFrame.css';

// Only the reading geometry is shared; each mode owns its metadata, article
// actions, excerpt policy, and editorial selection.
export default function StoryFrame({meta, headline, photo, children, lead = false, className = ''}) {
  return <div className={'story-frame ' + className} data-story-frame={lead ? 'lead' : 'compact'}>
    <div className="story-frame__flow">
      {photo && <div className="story-frame__media">{photo}</div>}
      {meta && <div className="story-frame__meta">{meta}</div>}
      <div className="story-frame__headline">{headline}</div>
      {children && <div className="story-frame__excerpt">{children}</div>}
    </div>
  </div>;
}
