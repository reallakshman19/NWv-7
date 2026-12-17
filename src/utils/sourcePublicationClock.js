import {isCalendarDateKey} from './dateKey.js';

// Retain the author's declared numeric offset exactly, rather than formatting
// a UTC epoch in the host timezone. Z and RFC -00:00 are not local-day evidence.
const explicit=/^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?([+-])(\d{2}):?([0-5]\d)$/u;
export function parseSourcePublicationClock(value){
 if(typeof value!=='string')return null;
 const m=value.match(explicit);
 if(!m||!isCalendarDateKey(m[1])||m[3]>'14'||m[3]==='14'&&m[4]!=='00'||m[2]==='-'&&m[3]==='00'&&m[4]==='00')return null;
 const epochMs=Date.parse(value);
 if(!Number.isFinite(epochMs))return null;
 return {sourceTimestamp:value,localDate:m[1],offset:m[2]+m[3]+':'+m[4],epochMs};
}
