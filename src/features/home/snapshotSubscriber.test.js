import {it,expect} from 'vitest';
import {awaitSnapshotSubscriber} from '../../adapters/sectionsSnapshotLoader.js';
it('cancels only one snapshot consumer, retaining the actual shared delivery',async()=>{
 const controller=new AbortController();let publish;
 const physical=new Promise(resolve=>publish=resolve);
 const first=awaitSnapshotSubscriber(physical,controller.signal),second=awaitSnapshotSubscriber(physical);
 controller.abort();
 await expect(first).rejects.toMatchObject({name:'AbortError'});
 const report={sections:{world:[{title:'A report'}]}};
 publish(report);expect(await second).toBe(report);
});
