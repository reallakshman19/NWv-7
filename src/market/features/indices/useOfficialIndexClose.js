import {useRef,useState} from 'react';
import {saveMarketFile} from '../../components/marketFileSave.js';
import {validDay} from '../history/historyQuality.js';
import {sessionSchedule} from '../eod/eodCalendar.js';
import {MAX_OFFICIAL_INDEX_CLOSE_BYTES,parseLocalOfficialCloseFile} from './officialIndexClose.js';

function dateInIndia(now){
  return new Date(now+330*60_000);
}

function suggestedReportDay(now,sourceDay){
  const india=dateInIndia(now);
  const today=india.toISOString().slice(0,10);
  if(validDay(sourceDay)&&sourceDay<=today)return sourceDay;
  for(let offset=1;offset<=7;offset++){
    const candidate=new Date(india.getTime()-offset*86400_000).toISOString().slice(0,10);
    const schedule=sessionSchedule('NSE',candidate);
    if(schedule==='SCHEDULED'||schedule==='SPECIAL')return candidate;
  }
  return '';
}

export function useOfficialIndexClose(now,sourceDay){
  const [selectedDay,setSelectedDay]=useState('');
  const [report,setReport]=useState(null);
  const [activity,setActivity]=useState(null);
  const busy=useRef(false);
  const today=dateInIndia(now).toISOString().slice(0,10);
  const day=selectedDay||report?.day||suggestedReportDay(now,sourceDay);
  const filename=validDay(day)?`ind_close_all_${day.slice(8)}${day.slice(5,7)}${day.slice(0,4)}.csv`:null;
  const sourceUrl=filename&&day<=today?`https://www.niftyindices.com/Daily_Snapshot/${filename}`:null;

  async function open([file]){
    if(!file||busy.current)return;
    busy.current=true;
    setActivity({pending:'Opening CSV…'});
    try{
      if(file.size>MAX_OFFICIAL_INDEX_CLOSE_BYTES)throw new Error('The closing CSV exceeds 512 KiB.');
      const opened=parseLocalOfficialCloseFile(await file.arrayBuffer(),{fileName:file.name});
      if(opened.day>today)throw new Error('The trading date is in the future.');
      setReport(opened);
      setSelectedDay(opened.day);
      setActivity(null);
    }catch(error){setActivity({error:error.message});}
    finally{busy.current=false;}
  }

  async function save(){
    if(!report||busy.current)return;
    busy.current=true;
    setActivity({pending:'Saving CSV…'});
    try{
      await saveMarketFile(report.fileName,'text/csv',report.blob);
      setActivity(null);
    }catch(error){setActivity({error:error.message});}
    finally{busy.current=false;}
  }

  return {day,today,sourceUrl,filename,setSelectedDay,report,activity,open,save};
}
