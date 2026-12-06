import React, {useState} from 'react';
import DataHealthPanel from '../components/DataHealthPanel.jsx';
import HealthInspector from '../components/observability/HealthInspector.jsx';

export default function DataHealthPage() {
  const [legacyOpen,setLegacyOpen]=useState(false);
  return (
    <div className="page-container">
      <main className="main-content">
        <h1>Data Health</h1>
        <HealthInspector page="data-health" embedded />
        <details onToggle={e=>setLegacyOpen(e.currentTarget.open)}><summary>Existing dataset provenance and quality diagnostics</summary>{legacyOpen&&<DataHealthPanel />}</details>
      </main>
    </div>
  );
}
