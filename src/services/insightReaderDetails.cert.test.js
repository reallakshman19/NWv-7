import {describe,it,expect} from 'vitest';
import archive from '../../audit/evidence/insight-reader-detail-replay-20261211.json';
import selection from '../../audit/evidence/insight-reader-selection-controls-20261211.json';
import premerge from '../../audit/evidence/insight-premerge-detail-controls-20261211.json';
import {readerDetailEvidence} from './insightReaderDetails.js';
import {readerSourceSentences,incompleteReaderPassage} from './insightReaderPassages.js';
const row=id=>{const source=archive.cases.find(c=>c.id===id);if(!source)throw Error('Missing archived source '+id);return {...source,excerpt:source.summary};};
const details=id=>{const source=row(id);return readerSourceSentences(source).map(text=>({text,evidence:readerDetailEvidence(source,text,[source.title])})).filter(item=>item.evidence);};
describe('Source details omitted by angle-only selection',()=>{
 it('C1 retains complete vote and investment quantities',()=>{expect(details('ec95262d10023745').some(x=>/6\.70 lakh crore/.test(x.text))).toBe(true);expect(details('77957745439295d6').some(x=>/58 lawmakers/.test(x.text)&&/50 against/.test(x.text)&&/12 lawmakers/.test(x.text))).toBe(true);});
 it('C2 reconstructs quoted treaty provisions and speaker attribution',()=>{const result=details('ae1ad6df180ee9a2');expect(result.some(x=>/guarantee clause/.test(x.text)&&/environmental flow/.test(x.text)&&/Manjur A\. Chowdhury/.test(x.text)&&x.evidence.qualified)).toBe(true);});
 it('C3 keeps proposed implementation and attributed positions qualified',()=>{expect(details('5801b34e0af433ec').some(x=>x.evidence.qualified)).toBe(true);expect(details('4d541a03107547a0').some(x=>/80%/.test(x.text)&&x.evidence.qualified)).toBe(true);});
 it('C4 retains signed agreements and welfare provisions',()=>{expect(details('c099b21f99af0aae').some(x=>/seven agreements/.test(x.text))).toBe(true);expect(details('97455d8b09b19099').length).toBeGreaterThan(0);});
 it('C5 does not duplicate visible source passages',()=>{for(const c of archive.cases)for(const item of details(c.id))expect(readerDetailEvidence(row(c.id),item.text,[item.text])).toBeNull();});
 it('G1 keeps complete source sentences',()=>{for(const c of archive.cases)for(const item of details(c.id)){expect(readerSourceSentences(row(c.id))).toContain(item.text);expect(incompleteReaderPassage(item.text)).toBe(false);}});
 it('G2 rejects foreign source passages',()=>{let tested=0;for(const c of archive.cases)for(const item of details(c.id))for(const other of archive.cases){if(c.id===other.id||readerSourceSentences(row(other.id)).includes(item.text))continue;expect(readerDetailEvidence(row(other.id),item.text,[])).toBeNull();tested++;}expect(tested).toBeGreaterThan(0);});
});

describe('Actual reader selection contrasts',()=>{
 it('rejects caption-only background without dropping a source-reported court appearance date',()=>{
  const rows=selection.cases.map(source=>({...source,excerpt:source.summary}));
  const caption=rows.find(source=>source.id==='10bffdd15ce195eb'),court=rows.find(source=>source.id==='43b24367cb984c29');
  expect(readerSourceSentences(caption).length).toBeGreaterThan(0);
  expect(readerSourceSentences(caption).every(text=>!readerDetailEvidence(caption,text,[caption.title]))).toBe(true);
  const selected=readerSourceSentences(court).map(text=>({text,evidence:readerDetailEvidence(court,text,[court.title])})).find(item=>item.evidence);
  expect(selected?.text).toContain('appear again on December 17');
  expect(selected?.evidence.label).toBe('Reported decision and next steps');
  expect(readerDetailEvidence(caption,selected.text,[])).toBeNull();
 });
});

describe('Final pre-merge original publication omission controls',()=>{
 const rows=premerge.cases.map(source=>({...source,excerpt:source.summary}));
 const by=id=>rows.find(source=>source.id===id);
 const extract=source=>readerSourceSentences(source).map(text=>({text,evidence:readerDetailEvidence(source,text,[source.title])})).filter(x=>x.evidence);
 it('C1 retains revised economic projections',()=>expect(extract(by('9c7c2c5611ecb588')).some(x=>/raised its projections/.test(x.text))).toBe(true));
 it('C2 retains prospective testimony without asserting it happened',()=>expect(extract(by('fc08c942db4162ee')).some(x=>x.evidence.qualified&&/expected to testify/.test(x.text))).toBe(true));
 it('C3 retains explicitly scheduled itinerary dates',()=>expect(extract(by('afe0d04aa9b6eb9e')).some(x=>x.evidence.qualified&&/December 10 and 11/.test(x.text))).toBe(true));
 it('C4 retains attributed allegations, not an independent finding',()=>expect(extract(by('dd5334c7294ced45')).some(x=>x.evidence.qualified&&/alleged that/.test(x.text)&&/accusing/.test(x.text))).toBe(true));
 it('C5 retains complete original vote and investment details',()=>{
  expect(extract(by('77957745439295d6')).some(x=>/58 lawmakers/.test(x.text)&&/50 against/.test(x.text)&&/12 lawmakers/.test(x.text))).toBe(true);
  expect(extract(by('ec95262d10023745')).some(x=>/6\.70 lakh crore/.test(x.text))).toBe(true);
 });
 it('G1 rejects unrelated passages and retains original sentence custody',()=>{
  let checked=0;
  for(const source of rows)for(const item of extract(source)){
   expect(readerSourceSentences(source)).toContain(item.text);
   for(const other of rows){if(other.id===source.id||readerSourceSentences(other).includes(item.text))continue;expect(readerDetailEvidence(other,item.text,[])).toBeNull();checked++;}
  }
  expect(checked).toBeGreaterThan(0);
 });
 it('G2 rejects exact duplicates and background-only file captions',()=>{
  for(const source of rows)for(const item of extract(source))expect(readerDetailEvidence(source,item.text,[item.text])).toBeNull();
  expect(extract(by('10bffdd15ce195eb'))).toHaveLength(0);
 });
});
