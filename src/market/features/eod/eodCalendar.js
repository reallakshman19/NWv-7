// NSE CM published 2026 trading calendar; November 8 Muhurat circular.
// This is a scheduled-session audit, not an assertion that a report exists.
// Other venues/years are deliberately unknown until source-qualified.
import {validDay} from '../history/historyQuality.js';
export const calendarSource='https://nsearchives.nseindia.com/content/circulars/CMTR71775.pdf';
const holidays=new Set(['01-26','03-03','03-26','03-31','04-03','04-14','05-01','05-28','06-26','09-14','10-02','10-20','11-10','11-24','12-25']);
export function sessionSchedule(venue,day){
  if(!validDay(day)||venue!=='NSE'||!day.startsWith('2026-'))return 'UNKNOWN';
  if(day==='2026-11-08')return 'SPECIAL';
  if(holidays.has(day.slice(5))||[0,6].includes(new Date(day+'T00:00:00Z').getUTCDay()))return 'CLOSED';
  return 'SCHEDULED';
}
export function auditSessionRange(venue,from,to,receipts){
  if(!validDay(from)||!validDay(to)||from>to)throw new Error('Choose a valid chronological audit range');
  const span=(Date.parse(to)-Date.parse(from))/86400000;
  if(span>3660)throw new Error('Choose an audit range no longer than ten years');
  const present=new Set(receipts.filter(r=>r.venue===venue).map(r=>r.date)),out={expected:[],missing:[],present:[],closed:[],unexpected:[],unknown:[]};
  for(let i=0;i<=span;i++){
    const day=new Date(Date.parse(from)+i*86400000).toISOString().slice(0,10),state=sessionSchedule(venue,day),has=present.has(day);
    if(has)out.present.push(day);
    if(state==='UNKNOWN')out.unknown.push(day);
    else if(state==='CLOSED'){out.closed.push(day);if(has)out.unexpected.push(day);}
    else{out.expected.push(day);if(!has)out.missing.push(day);}
  }
  return out;
}
