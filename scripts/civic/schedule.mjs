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
 s=s.replace(/(?:சனிக்கிழமை|சனிக்கிழமைக்கு|السبت)/gu,' saturday ').replace(/(?:ஞாயிற்றுக்கிழமை|الاحد)/gu,' sunday ').replace(/(?:திங்கட்கிழமை|الاثنين)/gu,' monday ').replace(/(?:செவ்வாய்க்கிழமை|الثلاثاء)/gu,' tuesday ').replace(/(?:புதன்கிழமை|الاربعاء)/gu,' wednesday ').replace(/(?:வியாழக்கிழமை|الخميس)/gu,' thursday ').replace(/(?:வெள்ளிக்கிழமை|الجمعة)/gu,' friday ');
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
  // A single trailing period can scope both clocks when it yields an ordinary
  // same-period ascending interval (e.g. 7–10 am). Otherwise leave it partial.
  let left=m[3],right=m[6];
  if(!left&&right&&+m[1]<=+m[4])left=right;
  if(Boolean(left)!==Boolean(right))continue;
  const mins=(h,min,period)=>{h=+h;min=+(min||0);if(min>59||h>(period?12:23)||h<(period?1:0))return null;return (period?h%12+(period==='pm'?12:0):h)*60+min;};
  const start=mins(m[1],m[2],left),end=mins(m[4],m[5],right);
  if(start==null||end==null||start===end)continue;
  rows.push({start,end:end<start?end+1440:end,label:m[0],index:m.index});
 }
 return rows;
}

export function partialClocks(input){
 const t=scheduleText(input),ranges=clockRanges(input);
 return [...t.matchAll(/\b(?:from|starting(?:\s+at)?|begins?\s+at|until|reopens?\s+at)\s+(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm))\b/gu)]
 .filter(m=>!ranges.some(r=>m.index<=r.index&&r.index<m.index+m[0].length))
 .map(m=>m[0]).filter((v,i,a)=>a.indexOf(v)===i).slice(0,12);
}
