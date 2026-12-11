import React,{useId,useState} from 'react';
// Symbols are the resting presentation. Full original qualifications remain
// accessible by pointer, keyboard and assistive technology without navigation.
const symbols={info:'ⓘ',warning:'⚠',related:'↗',clock:'◷',repeat:'≋',unknown:'?'};
export default function InsightQualification({kind='info',children,passive=false}){
 const [open,setOpen]=useState(false),id=useId();
 if(!children)return null;
 const symbol=symbols[kind]||symbols.info;
 if(passive)return <span className="ib-qualification-mark" title={children} aria-label={children}>{symbol}</span>;
 return <span className="ib-qualification">
  <button type="button" className="ib-qualification-mark" title={typeof children==='string'?children:undefined} aria-label={typeof children==='string'?children:'Reporting qualification'} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)} onKeyDown={event=>{if(event.key==='Escape'){setOpen(false);event.stopPropagation();}}}>{symbol}</button>
  <span id={id} className="ib-qualification-detail" hidden={!open}>{children}</span>
 </span>;
}
export function claimQualification(claim){
 if(!claim)return '';
 return [claim.modality!=='publisher assertion'?claim.modality:null,claim.polarity&&claim.polarity!=='affirmative'?claim.polarity:null,claim.basis==='role-action'?'Candidate contribution':null].filter(Boolean).join(' · ');
}
