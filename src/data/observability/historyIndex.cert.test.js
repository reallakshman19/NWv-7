import {describe,it,expect} from 'vitest';
import {makeHistoryIndex,normalizeHistoryQuery,matchingEventIds} from './historyIndex.js';
const segment={id:'s:1',sessionId:'s',createdAt:100,events:[{eventId:'e1',moduleId:'main',traceId:'t',providerId:'rss',reasonCodes:['FEED-09'],observedAt:99},{eventId:'e2',moduleId:'main',traceId:'t2',observedAt:99}]};
describe('history index',()=>{
 it('indexes distinct selectors with stable commit order',()=>{const row=makeHistoryIndex(segment,['inc-1']);expect(row.keys).toContainEqual(['module','main',100,'s:1']);expect(row.keys).toContainEqual(['incident','inc-1',100,'s:1']);expect(row.keys.filter(k=>k[0]==='module')).toHaveLength(1);});
 it('returns actual matching events without excluding segment context',()=>expect(matchingEventIds(segment,normalizeHistoryQuery({dimension:'trace',value:'t'}))).toEqual(['e1']));
 it('rejects arbitrary query expressions and bounds limits',()=>{expect(()=>normalizeHistoryQuery({dimension:'body',value:'secret'})).toThrow();expect(normalizeHistoryQuery({limit:10000}).limit).toBe(20);});
});
