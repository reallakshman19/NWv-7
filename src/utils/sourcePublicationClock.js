import {isCalendarDateKey,toUtcCalendarDateKey} from './dateKey.js';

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

const days=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];

// Calendar arithmetic only. The caller still has to prove that the text
// describes the occurrence; a checked clock must not assign an incident ID.
export function recomputePastWeekdayDate(clock,phrase){
 if(!clock||!isCalendarDateKey(clock.localDate)||typeof phrase!=='string')return null;
 const match=phrase.match(/^(on\s+(?:last\s+)?|last\s+)(sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/iu);
 if(!match)return null;
 const base=Date.parse(clock.localDate+'T00:00:00Z');
 const delta=(new Date(base).getUTCDay()-days.indexOf(match[2].toLowerCase())+7)%7;
 if(delta===0&&!/\blast\b/iu.test(match[1]))return null;
 return toUtcCalendarDateKey(base-(delta||7)*86400000);
}
