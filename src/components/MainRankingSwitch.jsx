import React from 'react';
import './MainRankingSwitch.css';

const CHOICES = [['new', 'New ranking'], ['today', 'Today\'s ranking']];
const NOTES = { working: 'Working out the new ranking. Until then you see today\'s.', failed: 'The new ranking can\'t read this edition, so you see today\'s.' };

/** Only on Main, and only after "Try the new story ranking" was turned on in Settings. */
export default function MainRankingSwitch({ view, setView, state }) {
  return (
    <div className="ranking-switch">
      <div className="ranking-switch__choices" role="group" aria-label="Story ranking">
        {CHOICES.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>
        ))}
      </div>
      <p role="status">{view === 'new' ? NOTES[state] || '' : ''}</p>
    </div>
  );
}
