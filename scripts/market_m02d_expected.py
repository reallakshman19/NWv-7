import csv,glob,json,sys,decimal,datetime,collections,pathlib,hashlib
from decimal import Decimal as D
root=pathlib.Path(sys.argv[1]); decimal.getcontext().prec=36
def source(p):
 with open(p,encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def parsed(p,venue):
 rows={}; counters=collections.Counter()
 for r in source(p):
  counters['received']+=1
  if r['FinInstrmTp']!='STK' or venue=='NSE' and r['SctySrs']!='EQ':counters['excluded']+=1;continue
  try:
   key=venue+':'+(r['TckrSymb'] if venue=='NSE' else r['FinInstrmId'])
   import re
   if not re.fullmatch(r'[A-Za-z0-9&._-]+',key.split(':')[1]) or not re.fullmatch(r'[A-Z]{2}[A-Z0-9]{9}[0-9]',r['ISIN']) or not r['SctySrs'] or not r['FinInstrmNm'] or not r['FinInstrmId'].isdigit():raise ValueError()
   price={k:D(r[h]) for k,h in [('open','OpnPric'),('high','HghPric'),('low','LwPric'),('close','ClsPric')]}
   prev=D(r['PrvsClsgPric']) if r['PrvsClsgPric'] else None; vol=D(r['TtlTradgVol']) if r['TtlTradgVol'] else None
   if min(price.values())<=0 or price['low']>min(price['open'],price['close']) or price['high']<max(price['open'],price['close']) or (prev is not None and prev<=0) or (vol is not None and vol<0):raise ValueError()
   ident='|'.join([key,r['SctySrs'],r['FinInstrmId'],r['ISIN']])
   rows[ident]=dict(id=ident,key=key,date=r['TradDt'],isin=r['ISIN'],series=r['SctySrs'],securityId=r['FinInstrmId'],**price,previousClose=prev,volume=vol)
  except (ValueError,decimal.InvalidOperation):counters['invalid']+=1
 counters['accepted']=len(rows);return rows,dict(counters)
def mean(xs):return sum(xs,D(0))/len(xs)
def ema(xs,n):
 value=mean(xs[:n]);out=[value];alpha=D(2)/(n+1)
 for x in xs[n:]:value=alpha*x+(1-alpha)*value;out.append(value)
 return out
def wild(xs,n):
 v=mean(xs[:n])
 for x in xs[n:]:v=(v*(n-1)+x)/n
 return v
def metrics(b):
 x=[r['close'] for r in b];d=[v-u for u,v in zip(x,x[1:])];g=wild([max(i,0) for i in d],14);l=wild([max(-i,0) for i in d],14)
 fast,slow=ema(x,12),ema(x,26);mac=[a-b for a,b in zip(fast[14:],slow)];signal=ema(mac,9)[-1]
 tr=[max(r['high']-r['low'],abs(r['high']-p),abs(r['low']-p)) for r,p in zip(b[1:],x)]
 return dict(sma=mean(x[-14:]),ema=ema(x,14)[-1],rsi=50 if g==l==0 else 100 if l==0 else 100-100/(1+g/l),macd=mac[-1],macdSignal=signal,macdHistogram=mac[-1]-signal,atr=wild(tr,14),observedReturn=100*(x[-1]/x[0]-1),maximumDrawdown=min(100*(v/max(x[:i+1])-1) for i,v in enumerate(x)))
sessions=[];series=collections.defaultdict(list); data={}
for p in sorted(root.glob('BhavCopy_NSE*.csv'))+sorted((root/'raw').glob('bse-bhav-*.body')):
 venue='BSE' if p.name.startswith('bse') else 'NSE';rows,counts=parsed(p,venue);date=next(iter(rows.values()))['date']
 sessions.append(dict(file=str(p.relative_to(root)),venue=venue,date=date,**counts,sha256=hashlib.sha256(p.read_bytes()).hexdigest()));data[(venue,date)]=rows
 for k,r in rows.items():series[k].append(r)
candidates=[(k,sorted(v,key=lambda r:r['date'])) for k,v in sorted(series.items()) if k.startswith('NSE:') and sum(datetime.date.fromisoformat(r['date']).weekday()<5 for r in v)>=60]
wanted=['NSE:INFY','NSE:TECHM','NSE:VGL','NSE:RELIANCE','NSE:NIFTYBEES']
selected=[(k,v) for k,v in candidates if k.split('|')[0] in wanted]; selected+=( [(k,v) for k,v in candidates if k.split('|')[0] not in wanted][::max(1,len(candidates)//28)] )[:30-len(selected)]
while len(selected)<30:
 selected.append(next(x for x in candidates if x not in selected))
benchmarks=[dict(id=k,key=v[0]['key'],bars=v,metrics=metrics(v),discontinuities=[r['date'] for p,r in zip(v,v[1:]) if r['previousClose'] is not None and p['close']!=r['previousClose']]) for k,v in selected]
bse1=data['BSE','2026-12-17'];bse2=data['BSE','2026-12-18'];nse=data['NSE','2026-12-18'];shared=sorted(set(bse1)&set(bse2))
bse_checks=[bse2[k] for k in shared[::max(1,len(shared)//500)][:500]]
etf=source(root/'raw/nse-etf-archive.body');etfs=[dict(key='NSE:'+x['Symbol'],isin=x['ISINNumber']) for x in etf[::max(1,len(etf)//100)][:100]]
amfi_path=pathlib.Path(sys.argv[2])/'raw/amfi-official.body'
with amfi_path.open(encoding='utf-8-sig') as f:
 amfi=[r for r in csv.DictReader(f,delimiter=';') if r.get('Scheme Code','').isdigit() and r.get('Scheme Name')]
funds=[dict(code=r['Scheme Code'],name=r['Scheme Name'],isins=[x for x in (r['ISIN Div Payout/ ISIN Growth'],r['ISIN Div Reinvestment']) if x and len(x)==12]) for r in amfi[::max(1,len(amfi)//100)][:100]]
tech=next(b for b in benchmarks if b['key']=='NSE:TECHM')
adjusted=[{**b,**{field:b[field]/2 for field in ['open','high','low','close']},'volume':b['volume']*2 if b['volume'] is not None else None} if b['date']<'2026-11-30' else b for b in tech['bars']]
fifo=[]
for b in benchmarks[:20]:
 first,second,third=b['bars'][0],b['bars'][1],b['bars'][2]
 fifo.append(dict(key=b['key'],dates=[first['date'],second['date'],third['date']],prices=[first['close'],second['close'],third['close']],quantity=4,cost=4*second['close'],realized=11*third['close']-10*first['close']-second['close']))
acts=[]
# Independent mathematical account scenarios use actual closing prices, not executed holdings.
for b in benchmarks[:20]:
 first,last=b['bars'][0],b['bars'][-1];q=D(10);buy=q*first['close'];fund=buy*D(2);div=D(0);cash=fund-buy;value=cash+q*last['close']
 days=(datetime.date.fromisoformat(last['date'])-datetime.date.fromisoformat(first['date'])).days
 acts.append(dict(key=b['key'],buyDate=first['date'],endDate=last['date'],quantity=q,buyPrice=first['close'],mark=last['close'],deposit=fund,cash=cash,basis=buy,total=value,rate=float(value/fund)**(365.25/days)-1))
bulk=source(root/'raw/nse-bulk.body')
# Aggregate only; no disclosed client names or transaction rows in evidence.
bulk_summary=dict(rows=len(bulk),date=bulk[0]['Date'],quantity=sum(int(r['Quantity Traded']) for r in bulk),notional=sum(D(r['Quantity Traded'])*D(r['Trade Price / Wght. Avg. Price']) for r in bulk))
print('sessions',len(sessions),'observations',sum(x['accepted'] for x in sessions),'series',len(benchmarks),'BSE shared listing IDs',len(shared),'cross-exchange ISINs',len({r['isin'] for r in bse2.values()}&{r['isin'] for r in nse.values()}),'public trades',len(bulk))
out=dict(sessions=sessions,benchmarks=benchmarks,bseChecks=bse_checks,sharedBse=len(shared),crossIsin=len({r['isin'] for r in bse2.values()}&{r['isin'] for r in nse.values()}),etfChecks=etfs,accounts=acts,bulk=bulk_summary,funds=funds,fifo=fifo,adjustedMetrics=metrics(adjusted),adjustedBars=adjusted)
(root/'expected.json').write_text(json.dumps(out,default=lambda x:float(x),indent=2))
