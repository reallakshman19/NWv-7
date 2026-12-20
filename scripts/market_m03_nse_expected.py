import sys,pathlib,csv,zipfile,json,decimal,io,collections
D=decimal.Decimal;decimal.getcontext().prec=32
p=pathlib.Path(sys.argv[1]);master=pathlib.Path(sys.argv[2])
data={}; byfiles=[]
for f in sorted((p/'raw').glob('nse-bhav-*.body')):
 with zipfile.ZipFile(f) as z:
  name=z.namelist()[0];raw=z.read(name);(p/name).write_bytes(raw)
  byfiles.append(name)
  for r in csv.DictReader(io.StringIO(raw.decode())):
   if r['Src']=='NSE' and r['Sgmt']=='CM' and r['SctySrs']=='EQ' and r['FinInstrmTp']=='STK':
    try:
     vals=[D(r[c]) for c in ('OpnPric','HghPric','LwPric','ClsPric','TtlTradgVol','PrvsClsgPric')]
     if min(vals[:4])<=0 or vals[1]<max(vals[0],vals[3]) or vals[2]>min(vals[0],vals[3]) or vals[4]<0:continue
     data.setdefault(r['TckrSymb'],[]).append((r,vals))
    except decimal.InvalidOperation:continue
m={r['SYMBOL'].strip():r['ISIN NUMBER'].strip() for r in csv.DictReader(master.open(),skipinitialspace=True) if r['SERIES'].strip()=='EQ'}
linked=[];daily=[]
for sym,rows in sorted(data.items()):
 if sym in m:
  linked.append(dict(symbol=sym,masterIsin=m[sym],match=all(r['ISIN']==m[sym] for r,v in rows)))
 if len(rows)==len(byfiles):
  for (a,av),(b,bv) in zip(rows,rows[1:]):
   daily.append(dict(symbol=sym,date=b['TradDt'],match=av[3]==bv[5],difference=str(bv[5]-av[3])))
# exact benchmarks with 2-period calculations based on only five real daily bars
eligible=[(k,rows) for k,rows in sorted(data.items()) if len(rows)==5 and len({r['ISIN'] for r,v in rows})==1 and len({r['FinInstrmId'] for r,v in rows})==1]
selected=eligible[::max(1,len(eligible)//30)][:30]; benchmarks=[]
for key,rows in selected:
 v=[x[1][3] for x in rows]
 tr=[max(w[1]-w[2],abs(w[1]-v[i]),abs(w[2]-v[i])) for i,(r,w) in enumerate(rows[1:])]
 atr=sum(tr[:2])/2
 for x in tr[2:]:atr=(atr+x)/2
 vol=[x[1][4] for x in rows]
 benchmarks.append(dict(key='NSE:'+key,count=5,atr=str(atr),relativeVolume=str(vol[-1]/(sum(vol[-3:-1])/2)) if sum(vol[-3:-1]) else None,sma=str(sum(v[-2:])/2)))
out=dict(files=byfiles,identitySample=linked[:250],identityCount=len(linked),identityMatches=sum(r['match'] for r in linked),closeCount=len(daily),closeMatches=sum(r['match'] for r in daily),closeDiscrepancies=[r for r in daily if not r['match']],benchmarks=benchmarks)
(p/'nse-expected.json').write_text(json.dumps(out,indent=2))
print(json.dumps({k:v for k,v in out.items() if k not in ('benchmarks','closeDiscrepancies','identitySample')}|{'benchmarks':len(benchmarks),'closeDiscrepancies':len(out['closeDiscrepancies'])}))
