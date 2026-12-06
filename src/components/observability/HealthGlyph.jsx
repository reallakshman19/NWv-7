import React from 'react';
export default function HealthGlyph({severity='unknown',activity=false,overdue=false,diagnosticsWarning=false}){
 return <svg className={'obs-glyph obs-glyph--'+severity} viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
 <circle cx="12" cy="12" r="9.5" strokeDasharray={severity==='inactive'?'3 2':undefined}/>
 {severity==='critical'?<path d="m8 8 8 8m0-8-8 8"/>:severity==='major'?<path d="M12 6v7m0 3v1"/>:severity==='degraded'?(overdue?<path d="M12 6v6l4 2"/>:<path d="M4 12h4l2-4 4 8 2-4h4"/>):severity==='healthy'?<path d="m7 12 3 3 7-7"/>:severity==='updating'?<path d="M16 8a5 5 0 1 0 1 7m0-10v4h-4"/>:severity==='inactive'?<path d="M10 8v8m4-8v8"/>:<path d="M9 9a3 3 0 1 1 4 3c-1 1-1 2-1 2m0 3h.01"/>}
 {diagnosticsWarning&&<path className="obs-diagnostics-warning" d="M20 1.2 23 7h-6z" strokeWidth="1.1"/>}
 {activity&&severity!=='updating'&&<circle className="obs-activity-dot" cx="20" cy="20" r="3" strokeWidth="1.2"/>}
 </svg>;
}
