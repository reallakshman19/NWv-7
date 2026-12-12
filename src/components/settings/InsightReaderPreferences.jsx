import React from 'react';
import {useSettings} from '../../context/SettingsContext.jsx';
import {insightReaderSettings,INSIGHT_HISTORY_OPTIONS} from '../../services/insightHistoryPolicy.js';
export default function InsightReaderPreferences(){
 const {settings,updateSettings}=useSettings();
 const value=insightReaderSettings(settings.insight);
 const change=(key,next)=>updateSettings({...settings,insight:{...value,[key]:next}});
 return <section className="display-preferences-panel" aria-label="Insight reading preferences">
  <div className="display-preferences-panel__copy"><h3>Insight reading</h3></div>
  <label>History window <select aria-label="Insight history window" className="settings-select" value={value.historyHours} onChange={e=>change('historyHours',Number(e.target.value))}>{INSIGHT_HISTORY_OPTIONS.map(h=><option key={h} value={h}>{h/24} days</option>)}</select></label>
  <label>Text size <select aria-label="Insight text size" className="settings-select" value={value.readingSize} onChange={e=>change('readingSize',e.target.value)}>{['compact','standard','large'].map(s=><option key={s}>{s}</option>)}</select></label>
  <label><input type="checkbox" checked={value.showImages} onChange={e=>change('showImages',e.target.checked)}/> Show publisher images</label>
  <label>Summary <select aria-label="Insight summary density" className="settings-select" value={value.summaryLimit} onChange={e=>change('summaryLimit',Number(e.target.value))}><option value={2}>Brief</option><option value={4}>Expanded</option></select></label>
  <label>Timeline entries <select aria-label="Insight timeline density" className="settings-select" value={value.timelineLimit} onChange={e=>change('timelineLimit',Number(e.target.value))}>{[1,3,5].map(n=><option key={n}>{n}</option>)}</select></label>
 </section>;
}
