// Compatibility entrypoint: use the production session rather than maintaining a
// second worker lifecycle used only by older callers/tests.
import {createProcessingSession} from './processingSession.js';
export async function processHomeArticles({makeWorker,steps,input,signal,timeoutMs=12000,onFallback=()=>{}}){
 const session=createProcessingSession(makeWorker,steps);
 try{return (await session.run(input,{signal,timeoutMs,onFallback})).value;}
 finally{session.dispose();}
}
