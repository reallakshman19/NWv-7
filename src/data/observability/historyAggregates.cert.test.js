import {describe,it,expect} from 'vitest';
import {aggregateDelta} from './historyAggregates.js';
describe('incremental receipt aggregates',()=>{
it('counts terminal observations and explicit gaps, not ranking detail',()=>{const base={moduleId:'main',observedAt:3600001};const rows=aggregateDelta([{...base,outcome:'started'},{...base,outcome:'failed',durationMs:30},{...base,outcome:'success',operation:'audit-detail'},{...base,outcome:'partial',metrics:{droppedCount:4}}]);expect(rows).toHaveLength(2);expect(rows[0]).toMatchObject({count:2,failed:1,partial:1,dropped:4,timed:1,durationMs:30});});
});
