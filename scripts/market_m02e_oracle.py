import csv,glob,json,sys,decimal,datetime,collections,pathlib,hashlib
from decimal import Decimal as D
root=pathlib.Path(sys.argv[1]); outdir=pathlib.Path(sys.argv[3]); decimal.getcontext().prec=36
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

# Distributed exact listing samples, both venues; every observed bar is retained.
bykey=collections.defaultdict(list)
for ident,bars in series.items():
 bykey[bars[0]['key']].append(dict(id=ident,bars=sorted(bars,key=lambda r:r['date'])))
nse=[k for k in sorted(bykey) if k.startswith('NSE:') and max(len(s['bars']) for s in bykey[k])>=60]
bse=[k for k in sorted(bykey) if k.startswith('BSE:')]
def pick(rows,n):return [rows[(i*len(rows))//n] for i in range(n)]
chosen=['NSE:INFY','NSE:TECHM','NSE:RELIANCE','NSE:NIFTYBEES']+pick([k for k in nse if k not in ['NSE:INFY','NSE:TECHM','NSE:RELIANCE','NSE:NIFTYBEES']],51)+pick(bse,5)
histories=[dict(key=k,series=bykey[k]) for k in chosen]
archive=pathlib.Path(sys.argv[2])
equity=source(archive/'raw/nse-archive.body');etf=source(root/'raw/nse-etf-archive.body')
amfi=[]
with (archive/'raw/amfi-official.body').open(encoding='utf-8-sig') as f:
 for r in csv.DictReader(f,delimiter=';'):
  if r.get('Scheme Code','').isdigit() and r.get('Scheme Name','').strip():amfi.append(r)
bseLatest=data['BSE','2026-12-18'];nseLatest=data['NSE','2026-12-18']
def valid_isin(s):
 import re
 return bool(re.fullmatch(r'[A-Z]{2}[A-Z0-9]{9}[0-9]',s.strip()))
def claim(key,series,securityId,isins):
 return dict(key=key,series=series,securityId=securityId,isins=sorted(set(s.strip() for s in isins if valid_isin(s))))
def equityClaims():
 for r in equity:
  # header uses leading spaces on several fields
  r={k.strip():v.strip() for k,v in r.items()}
  if r['SYMBOL'] and r['NAME OF COMPANY'] and valid_isin(r['ISIN NUMBER']):
   yield claim('NSE:'+r['SYMBOL'],r['SERIES'] or None,None,[r['ISIN NUMBER']])
def etfClaims():
 for r in etf:
  if r['Symbol'] and r['SecurityName'] and valid_isin(r['ISINNumber']):
   yield claim('NSE:'+r['Symbol'],None,None,[r['ISINNumber']])
def mfClaims():
 for r in amfi:yield claim('FUND:'+r['Scheme Code'],None,None,[r['ISIN Div Payout/ ISIN Growth'] or '',r['ISIN Div Reinvestment'] or ''])
def observed(rows):
 for r in rows.values():yield claim(r['key'],r['series'],r['securityId'],[r['isin']])
def uniq(rows):return list({json.dumps(r,sort_keys=True):r for r in rows}.values())
profiles={'NSE_EQUITY':uniq(equityClaims()),'NSE_ETF':uniq(etfClaims()),'AMFI_NAVALL':uniq(mfClaims()),'BSE_OBSERVED':uniq(observed(bseLatest)),'NSE_OBSERVED':uniq(observed(nseLatest))}
samples=[dict(profile=profile,**r) for profile in ['NSE_EQUITY','NSE_ETF','AMFI_NAVALL','BSE_OBSERVED'] for r in pick(profiles[profile],250)]
# Select independent current-name corroboration from actual NSE symbol-change and company-name change files.
# Normalize names only for comparison, not symbol substitution.
import re
namekey=lambda s:re.sub(r'[^A-Z0-9]','',s.upper())
eqnames=collections.defaultdict(set)
for r in equity:
 r={k.strip():v.strip() for k,v in r.items()}
 eqnames[r['SYMBOL']].add(namekey(r['NAME OF COMPANY']))
changes=[]
for filename,kind in [('nse-symbolchange-archive.body','SYMBOL'),('nse-namechange-archive.body','NAME')]:
 for r in source(root/'raw'/filename):
  r={k.strip().upper():v.strip() for k,v in r.items()}
  try:
   day=datetime.datetime.strptime(r['EFFECTIVE DATE'],'%d-%b-%Y').date().isoformat()
   old,new=(r['OLD SYMBOL'],r['NEW SYMBOL']) if kind=='SYMBOL' else (r['SYMBOL'],r['SYMBOL'])
   oldname,newname=(r['NAME OF THE COMPANY'],r['NAME OF THE COMPANY']) if kind=='SYMBOL' else (r['OLD NAME OF THE COMPANY'],r['NEW NAME OF THE COMPANY'])
   if day<='2026-12-20' and namekey(newname) in eqnames.get(new,set()):changes.append(dict(id='|'.join([kind,old,new,oldname,newname,day]),key='NSE:'+new,expected='corroborated-current-name'))
  except (KeyError,ValueError):pass
rename=pick(changes,50) if len(changes)>=50 else changes
out=dict(sessions=sessions,histories=histories,profiles={p:dict(eligible=len(v),uniqueKeys=len({r['key'] for r in v}),claims=v) for p,v in profiles.items()},samples=samples,rename=rename)
(outdir/'oracle-private.json').write_text(json.dumps(out,default=lambda v:float(v)))
print('actual sessions',len(sessions),'observations',sum(r['accepted'] for r in sessions),'histories',len(histories),'identity samples',len(samples),'rename',len(rename),'profiles',[(k,len(v)) for k,v in profiles.items()])
