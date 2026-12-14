import React,{useState} from 'react';
import {saveSharedPublicationBase,sharedPublicationBase,normalizeSharedPublicationBase} from '../../utils/sharedPublication.js';
import {readFreshnessPreference,saveFreshnessPreference,validateFreshnessPreference,notifyPublicationPreference} from '../../utils/freshnessPreferences.js';
import {clearEnvelopeCache} from '../../data/orchestrator/useDataset.js';
import {clearNewsCache} from '../../services/rssAggregator.js';
import {clearSectionsSnapshotLoadCache} from '../../adapters/sectionsSnapshotLoader.js';

export default function SharedPublicationPanel(){
 const [value,setValue]=useState(sharedPublicationBase),[message,setMessage]=useState('');
 const [policy,setPolicy]=useState(readFreshnessPreference);
 function update(key,value){setPolicy(p=>({...p,[key]:value}));setMessage('');}
 function apply(){
   try{
     const next=validateFreshnessPreference(policy);
     if(value.trim()&&!normalizeSharedPublicationBase(value))throw Error('Enter a public HTTPS publication root without credentials, query or fragment.');
     saveSharedPublicationBase(value);saveFreshnessPreference(next);
     clearSectionsSnapshotLoadCache();clearEnvelopeCache();clearNewsCache();notifyPublicationPreference();
     setMessage('Saved. New requests use these settings; existing content remains visible.');
   }catch(e){setMessage(e.message||'Publication setting could not be saved');}
 }
 return <section aria-label="Shared data publication">
   <p>Read public snapshots independently of the app bundle. Local published copies remain available as fallback.</p>
   <label htmlFor="shared-publication-root">Public HTTPS publication root</label>
   <input id="shared-publication-root" type="url" className="settings-input" value={value}
     onChange={e=>{setValue(e.target.value);setMessage('');}} placeholder="https://public-data.example/" />
   <label htmlFor="sections-freshness-mode">Sections freshness policy</label>
   <select id="sections-freshness-mode" value={policy.mode} onChange={e=>update('mode',e.target.value)}>
     <option value="existing">Existing runtime policy</option><option value="snapshot">Snapshot</option>
     <option value="hybrid">Hybrid — recover when overdue</option><option value="live">Live — check independent relay</option>
   </select>
   <label htmlFor="sections-freshness-minutes">Sections freshness interval (minutes)</label>
   <input id="sections-freshness-minutes" type="number" min="1" max="720" value={policy.minutes??''} onChange={e=>update('minutes',e.target.value)} />
   <label htmlFor="sections-live-relay">Stateless Sections live endpoint (HTTPS)</label>
   <input id="sections-live-relay" type="url" value={policy.relay} onChange={e=>update('relay',e.target.value)} />
   <label htmlFor="sections-live-computation">Live acquisition computation</label>
   <select id="sections-live-computation" value={policy.relayKind||'aggregate'} onChange={e=>update('relayKind',e.target.value)}>
     <option value="aggregate">Aggregate on relay</option><option value="stream">Stream feeds to browser worker</option>
   </select>
   <label htmlFor="sections-live-budget">Live acquisition budget (ms; blank uses existing deadline)</label>
   <input id="sections-live-budget" type="number" min="1000" max="60000" value={policy.liveBudgetMs??''} onChange={e=>update('liveBudgetMs',e.target.value)} />
   <label htmlFor="publication-manifest-minutes">Independent publication check interval (minutes; blank disables)</label>
   <input id="publication-manifest-minutes" type="number" min="1" max="720" value={policy.manifestMinutes??''} onChange={e=>update('manifestMinutes',e.target.value)} />
   <button type="button" onClick={apply}>Save publication settings</button>
   {message&&<p role="status">{message}</p>}
   <small>Only configure trusted public endpoints. The live endpoint must return compatible source-dated Sections JSON. No credentials are stored here.</small>
 </section>;
}
