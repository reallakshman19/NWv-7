// Calculations operate on observed bars only, never forward-filled data.
const avg=arr=>arr.reduce((s,v)=>s+v,0)/arr.length;
const periodOK=p=>Number.isInteger(p)&&p>=2&&p<=1000;
function ema(values,p) {
  if(!periodOK(p)||values.length<p)return [];
  let current=avg(values.slice(0,p)), result=[current];
  const weight=2/(p+1);
  for(const v of values.slice(p)){current+=weight*(v-current);result.push(current);}
  return result;
}
function wilder(values,p) {
  if(!periodOK(p)||values.length<p)return null;
  let current=avg(values.slice(0,p));
  for(const v of values.slice(p))current=(current*(p-1)+v)/p;
  return current;
}
export function computeResearchIndicators(bars,{period,fast,slow,signal,interval}){
  if(![period,fast,slow,signal].every(periodOK)||fast>=slow)throw new Error('Periods must be integers 2–1000, with fast below slow');
  const closes=bars.map(b=>b.close);
  if(!closes.every(v=>Number.isFinite(v)&&v>0))throw new Error('Invalid close/NAV');
  const n=closes.length, last=closes.at(-1), first=closes[0];
  const deltas=closes.slice(1).map((v,i)=>v-closes[i]);
  const gain=wilder(deltas.map(v=>Math.max(v,0)),period), loss=wilder(deltas.map(v=>Math.max(-v,0)),period);
  const rsi=gain===null||loss===null?null:gain===0&&loss===0?50:loss===0?100:100-100/(1+gain/loss);
  const short=ema(closes,fast), long=ema(closes,slow);
  const macd=long.map((v,i)=>short[i+slow-fast]-v), macdSignal=ema(macd,signal).at(-1)??null;
  let peak=first, worst=0;
  for(const v of closes){peak=Math.max(peak,v);worst=Math.min(worst,100*(v/peak-1));}
  const ohlc=bars.every(b=>[b.open,b.high,b.low].every(Number.isFinite));
  const tr=ohlc?bars.slice(1).map((b,i)=>Math.max(b.high-b.low,Math.abs(b.high-closes[i]),Math.abs(b.low-closes[i]))):[];
  // Session VWAP approximation from supplied bar typical prices, not tick VWAP.
  const session=interval==='1d'?[]:bars.filter(b=>b.date.slice(0,10)===bars.at(-1)?.date.slice(0,10));
  const hasVolume=ohlc&&session.length>0&&session.every(b=>Number.isFinite(b.volume)&&b.volume>=0);
  const totalVolume=hasVolume?session.reduce((sum,b)=>sum+b.volume,0):0;
  const trailing=bars.slice(-period-1,-1);
  const volumeAverage=trailing.length===period&&trailing.every(b=>Number.isFinite(b.volume)&&b.volume>=0)?avg(trailing.map(b=>b.volume)):null;
  return {sma:n>=period?avg(closes.slice(-period)):null,ema:ema(closes,period).at(-1)??null,rsi,
    macd:macd.at(-1)??null,macdSignal,macdHistogram:macd.length&&macdSignal!==null?macd.at(-1)-macdSignal:null,
    atr:wilder(tr,period),vwapApprox:totalVolume>0?session.reduce((sum,b)=>sum+(b.high+b.low+b.close)/3*b.volume,0)/totalVolume:null,
    relativeVolume:volumeAverage>0&&Number.isFinite(bars.at(-1)?.volume)?bars.at(-1).volume/volumeAverage:null,
    observedReturn:n>1?100*(last/first-1):null,maximumDrawdown:n>1?worst:null};
}
