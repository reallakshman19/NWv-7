import {timelineEventSteps} from './timelineEngine.js';
import {drainSteps} from '../cooperativeProcessing.js';
self.onmessage=({data})=>{
  try{self.postMessage({id:data.id,value:drainSteps(timelineEventSteps(data.rows,data.preferences,data.now))});}
  catch(error){self.postMessage({id:data.id,error:String(error?.message||error)});}
};
