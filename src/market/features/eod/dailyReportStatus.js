import {sessionSchedule} from './eodCalendar.js';
import {FINAL_CASH_PROFILE} from './eodSession.js';

export function dailyExchangeStatus(venue,day,today,receipts){
  const reports=receipts.filter(r=>r.venue===venue&&r.date<=day);
  const report=reports.find(r=>r.date===day);
  const schedule=sessionSchedule(venue,day);
  const last=reports.filter(r=>r.canonicalSha256&&r.profile===FINAL_CASH_PROFILE&&!r.revisionPending&&!r.backupOnly)
    .map(r=>r.date).sort().at(-1)??null;
  let status;
  if(report?.revisionPending)status='Conflicting report revisions';
  else if(report?.backupOnly)status='Restored receipt needs its original';
  else if(report&&(!report.canonicalSha256||report.profile!==FINAL_CASH_PROFILE))status='Legacy receipt needs verification';
  else if(report&&schedule==='CLOSED')status='Local receipt on a scheduled closure · review source notice';
  else if(report)status='Eligible local final receipt';
  else if(schedule==='CLOSED')status='Scheduled non-trading day';
  else if(schedule==='UNKNOWN')status='No local report · calendar unverified';
  else if(day===today)status=schedule==='SPECIAL'?'Special session · awaiting local report':'Scheduled · awaiting local report';
  else status=schedule==='SPECIAL'?'Special session · no local report':'Scheduled session · no local report';
  return {status,last};
}

export function dailyNavStatus(source,day,receipts){
  const reports=receipts.filter(r=>r.source===source),dated=reports.filter(r=>r.dates.includes(day));
  const last=reports.filter(r=>!r.backupOnly).flatMap(r=>r.dates).filter(d=>d<=day).sort().at(-1)??null;
  const ready=dated.filter(r=>!r.backupOnly).length;
  const status=ready?`${ready} local ${ready===1?'receipt contains':'receipts contain'} this NAV date`:
    dated.length?'Restored NAV receipt needs its original':'No local observations for this NAV date';
  return {status,last};
}
