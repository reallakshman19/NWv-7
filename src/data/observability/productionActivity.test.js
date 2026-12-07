import {expect,it} from 'vitest';
import {getWorkloadStatus,setCaptureMode} from './runtime.js';
import {beginOperation} from '../diagnosticsStore.js';
it('senses the same ranking work regardless of diagnostic capture mode',()=>{
 try{
  for(const mode of ['off','summary','detailed','full']){
   setCaptureMode(mode);
   const before=getWorkloadStatus().heavy;
   const finish=beginOperation({moduleId:'main',operation:'top-stories-ranking',stage:'ranking'});
   expect(getWorkloadStatus().heavy).toBe(before+1);
   finish({outcome:'success'});
   expect(getWorkloadStatus().heavy).toBe(before);
  }
 }finally{setCaptureMode('summary');}
});
