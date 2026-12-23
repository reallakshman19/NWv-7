import React, { useRef } from 'react';
import './planner.css';

// One row of tabs. Left and right arrows move between them, as in any tab list.
export default function PlannerTabs({ tabs, active, onSelect }) {
  const row = useRef(null);
  const onKeyDown = event => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (tabs.findIndex(tab => tab.id === active) + step + tabs.length) % tabs.length;
    onSelect(tabs[next].id);
    row.current.children[next].focus();
  };
  return (
    <div className="nw-tabs" role="tablist" aria-label="Planner views" ref={row} onKeyDown={onKeyDown}>
      {tabs.map(tab => (
        <button type="button" role="tab" key={tab.id} id={`planner-tab-${tab.id}`} aria-controls="planner-panel"
          aria-selected={tab.id === active} tabIndex={tab.id === active ? 0 : -1} onClick={() => onSelect(tab.id)}>
          {tab.label} <span className="nw-tabs__count">{tab.count}</span>
        </button>
      ))}
    </div>
  );
}
