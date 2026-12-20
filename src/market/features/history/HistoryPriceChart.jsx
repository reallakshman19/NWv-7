import React,{useEffect,useMemo,useRef,useState} from 'react';
const format=n=>Number.isFinite(n)?n.toLocaleString('en-IN',{maximumFractionDigits:4}):'Unknown';
function paint(canvas,bars,kind,selected){
  const rect=canvas.getBoundingClientRect(),w=Math.max(240,rect.width),h=280,dpr=Math.min(3,globalThis.devicePixelRatio||1);
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  const ctx=canvas.getContext('2d');if(!ctx)return;ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);
  if(!bars.length)return;
  const left=58,right=w-12,top=16,bottom=220,bw=(right-left)/bars.length,x=i=>left+bw*(i+.5);
  const lows=bars.map(b=>kind==='candles'?b.low:b.close),highs=bars.map(b=>kind==='candles'?b.high:b.close);
  const min=Math.min(...lows),max=Math.max(...highs),pad=Math.max((max-min)*.07,Math.abs(max)*.001,.0001),lower=min-pad,upper=max+pad;
  const y=v=>bottom-(v-lower)/(upper-lower)*(bottom-top);
  const fg=getComputedStyle(canvas).color;
  ctx.font='11px system-ui';ctx.fillStyle=fg;ctx.strokeStyle='#8885';ctx.lineWidth=1;
  for(let i=0;i<5;i++){const p=lower+(upper-lower)*i/4,yp=y(p);ctx.beginPath();ctx.moveTo(left,yp);ctx.lineTo(right,yp);ctx.stroke();ctx.fillText(format(p),2,yp+4);}
  if(kind==='candles'){
    bars.forEach((b,i)=>{
      const c=b.close>=b.open?'#15966f':'#df6969',px=x(i);ctx.strokeStyle=c;ctx.fillStyle=c;
      ctx.beginPath();ctx.moveTo(px,y(b.high));ctx.lineTo(px,y(b.low));ctx.stroke();
      const width=Math.max(1,Math.min(10,bw*.65));ctx.fillRect(px-width/2,Math.min(y(b.open),y(b.close)),width,Math.max(1,Math.abs(y(b.open)-y(b.close))));
    });
  }else{
    ctx.strokeStyle='#25a3e2';ctx.lineWidth=2;ctx.beginPath();bars.forEach((b,i)=>i?ctx.lineTo(x(i),y(b.close)):ctx.moveTo(x(i),y(b.close)));ctx.stroke();
    if(bars.length===1){ctx.fillStyle='#25a3e2';ctx.fillRect(x(0)-2,y(bars[0].close)-2,4,4);}
  }
  const maxVol=Math.max(0,...bars.map(b=>Number.isFinite(b.volume)?b.volume:0));
  if(maxVol>0){ctx.fillStyle='#879cb299';bars.forEach((b,i)=>{if(Number.isFinite(b.volume)){const size=25*b.volume/maxVol;ctx.fillRect(x(i)-Math.max(1,bw*.28),251-size,Math.max(1,bw*.56),size);}});}
  if(selected>=0&&selected<bars.length){ctx.strokeStyle='#ebba4e';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x(selected),top);ctx.lineTo(x(selected),bottom);ctx.stroke();}
  ctx.fillStyle=fg;ctx.fillText(bars[0].date.slice(0,10),left,271);const last=bars.at(-1).date.slice(0,10);if(w>280)ctx.fillText(last,right-ctx.measureText(last).width,271);
}
export function HistoryPriceChart({bars,interval='1d',adjusted=false}){
  const canvas=useRef(null),[kind,setKind]=useState('candles'),[count,setCount]=useState('all'),[index,setIndex]=useState(null);
  const shown=useMemo(()=>count==='all'?bars.slice(-1000):bars.slice(-Math.max(1,Number(count))),[bars,count]);
  const actualKind=shown.every(b=>[b.open,b.high,b.low].every(Number.isFinite))?kind:'close';
  const selected=index===null?shown.length-1:Math.min(index,shown.length-1),bar=shown[selected];
  useEffect(()=>{
    const node=canvas.current;if(!node)return;
    const draw=()=>paint(node,shown,actualKind,selected);draw();
    if(typeof ResizeObserver!=='function')return;const resize=new ResizeObserver(draw);resize.observe(node);return()=>resize.disconnect();
  },[shown,actualKind,selected]);
  if(!bars.length)return null;
  return <section aria-label="Observed price chart">
    <h3>{adjusted?'Share-action adjusted price chart':'Observed price chart'}</h3>
    <div className="market-data-controls">
      <label>Chart style<select aria-label="Chart style" value={actualKind} onChange={e=>setKind(e.target.value)}><option value="candles" disabled={!shown.every(b=>Number.isFinite(b.open))}>Candles</option><option value="close">Closing price</option></select></label>
      <label>Visible observations<select aria-label="Visible observations" value={count} onChange={e=>{setCount(e.target.value);setIndex(null);}}>{['all','20','30','60','100','250'].map(v=><option key={v} value={v}>{v==='all'?'All (up to 1,000)':v}</option>)}</select></label>
    </div>
    <canvas ref={canvas} aria-label={`${actualKind==='candles'?'OHLC candles':'Closing price'} chart, ${shown.length} actual ${interval} observations`} role="img" style={{width:'100%',height:280,display:'block'}} onPointerDown={e=>{
      const bounds=e.currentTarget.getBoundingClientRect(),width=bounds.width-70;
      if(width>0)setIndex(Math.max(0,Math.min(shown.length-1,Math.floor((e.clientX-bounds.left-58)*shown.length/width))));
    }}/>
    <label>Inspect observation<input aria-label="Inspect observation" type="range" min={0} max={Math.max(0,shown.length-1)} value={Math.max(0,selected)} onChange={e=>setIndex(Number(e.target.value))}/></label>
    {bar&&<p aria-live="polite"><strong>{bar.date}</strong> · Open {format(bar.open)} · High {format(bar.high)} · Low {format(bar.low)} · Close {format(bar.close)} · {adjusted?'Share-equivalent volume':'Volume'} {format(bar.volume)}</p>}
    <small>{adjusted?'Derived from actual observations and explicit share ratios.':'Only supplied observations.'} Equal chart spacing denotes observed bars, not continuous time. No missing intervals synthesized.</small>
  </section>;
}
