import {describe,it,expect} from 'vitest';
import archive from '../../audit/evidence/insight-story-context-20261211.json';
import {reportedContextRole,reportedSequence,ownSourceText} from './insightStoryContext.js';
const rows=new Map(archive.sourceRows.map(row=>[row.id,row]));
const context=(id,label)=>archive.contexts.find(item=>item.reportId===id&&item.label===label);
const check=(id,label)=>{const item=context(id,label);expect(item).toBeTruthy();return reportedContextRole(rows.get(id),item.text);};
describe('Actual publisher context and stated sequence',()=>{
 it('C1 retains stated policy purpose',()=>expect(check('b13c84abb2432636','Reported purpose')?.label).toBe('Reported purpose'));
 it('C2 distinguishes planned milestones and quantified scope',()=>{expect(check('bf3cd5d0aef6e027','Reported milestone')).toMatchObject({qualified:true});expect(check('ec95262d10023745','Reported scope')?.id).toBe('scope');});
 it('C3 separates follow-on response from retrospective memoir',()=>{expect(check('42f6ce1b98e3b3f4','Reported response')?.id).toBe('response');const row=rows.get('e0015695bc269400');expect(reportedContextRole(row,row.summary)).toBeNull();});
 it('C4 source-described sequence is distinct from a topical noun',()=>{for(const item of archive.sequences)expect(reportedSequence(rows.get(item.reportId),item.text)?.scope).toBe(item.scope);for(const id of ['04c5bba804fc12d8','69b694231e506eb4','f5d718c8eb806de1']){const row=rows.get(id);expect(reportedSequence(row,row.title)).toBeNull();}});
 it('C5 rejects 60 actual question and prospective controls',()=>{expect(archive.semantic).toHaveLength(60);for(const item of archive.semantic)expect(reportedSequence(rows.get(item.reportId),item.text)).toBeNull();});
 it('G1 preserves the exact source association',()=>{for(const item of [...archive.contexts,...archive.sequences])expect(ownSourceText(rows.get(item.reportId),item.text)).toBe(true);});
 it('G2 rejects 60 foreign-source passages',()=>{for(const item of archive.contexts.slice(0,60)){const wrong=archive.sourceRows.find(row=>row.id!==item.reportId&&!ownSourceText(row,item.text));expect(wrong).toBeTruthy();expect(reportedContextRole(wrong,item.text)).toBeNull();expect(reportedSequence(wrong,item.text)).toBeNull();}});
});
