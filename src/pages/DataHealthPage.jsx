import { ApplicationHealthSummary, PageHealthIcon } from '../components/PageHealth.jsx';
import React from 'react';
import DataHealthPanel from '../components/DataHealthPanel.jsx';

export default function DataHealthPage() {
  return (
    <div className="page-container">
      <main className="main-content">
        <div><PageHealthIcon /></div>
        <ApplicationHealthSummary />
        <DataHealthPanel />
      </main>
    </div>
  );
}
