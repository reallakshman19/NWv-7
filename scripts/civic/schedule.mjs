// Normalize local scripts without replacing the source text shown to users.
const months=[
 ['january','jan','يناير','كانون الثاني','ஜனவரி'],
 ['february','feb','فبراير','شباط','பிப்ரவரி'],
 ['march','mar','مارس','آذار','மார்ச்'],
 ['april','apr','ابريل','نيسان','ஏப்ரல்'],
 ['may','مايو','ايار','மே'],
 ['june','jun','يونيو','حزيران','ஜூன்'],
 ['july','jul','يوليو','تموز','ஜூலை'],
 ['august','aug','اغسطس','آب','ஆகஸ்ட்'],
 ['september','sep','sept','سبتمبر','ايلول','செப்டம்பர்'],
 ['october','oct','اكتوبر','تشرين الاول','அக்டோபர்'],
 ['november','nov','نوفمبر','تشرين الثاني','நவம்பர்'],
 ['december','dec','ديسمبر','كانون الاول','டிசம்பர்']
];
export function scheduleText(input){
 let s=String(input||'').normalize('NFKC').toLowerCase()
 .replace(/[\u064b-\u065f\u0670]/gu,'').replace(/[أإآ]/gu,'ا')
 .replace(/[٠-٩۰-۹]/gu,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x6f0?0x6f0:0x660)));
 for(const row of months)for(const token of row.slice(2))s=s.split(token.replace(/[أإآ]/gu,'ا')).join(row[0]);
 return s.replace(/(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})/g,(_,d,m,y)=>y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0'))
 .replace(/(\d{1,2})(?:-ம்|ஆம்)\s*(?:தேதி)?/gu,'$1')
 .replace(/(\d{1,2}(?:[:.]\d{2})?)\s*(?:a\.m\.|صباحا|صباحًا|ص\b)/gu,'$1 am')
 .replace(/(\d{1,2}(?:[:.]\d{2})?)\s*(?:p\.m\.|مساء|مساءً|م\b)/gu,'$1 pm')
 .replace(/(?:காலை)\s*(\d{1,2}(?:[:.]\d{2})?)\s*மணி/gu,'$1 am')
 .replace(/(?:பிற்பகல்|மதியம்|மாலை|இரவு)\s*(\d{1,2}(?:[:.]\d{2})?)\s*மணி/gu,'$1 pm')
 .replace(/(?:முதல்|வரை|الى|حتى)/gu,' to ');
}
export function clockRanges(input){
 const text=scheduleText(input),rows=[];
 const rx=/(?<![\d:])(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:to|until|[-–—])\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?(?![\d:])/gu;
 for(const m of text.matchAll(rx)){
  if(!m[3]&&!m[6]&&(!m[2]||!m[5]))continue;
  if(Boolean(m[3])!==Boolean(m[6]))continue; // do not guess missing AM/PM
  const mins=(h,min,period)=>{h=+h;min=+(min||0);if(min>59||h>(period?12:23)||h<(period?1:0))return null;return (period?h%12+(period==='pm'?12:0):h)*60+min;};
  const start=mins(m[1],m[2],m[3]),end=mins(m[4],m[5],m[6]);
  if(start==null||end==null||start===end)continue;
  rows.push({start,end:end<start?end+1440:end,label:m[0],index:m.index});
 }
 return rows;
}
