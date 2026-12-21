"""Independent Decimal calculation using source-captured raw bytes; no fabricated price observations.
Ledger scenarios are analytical transactions (not real trades), priced from the actual historical NAV series.
"""
import json, pathlib, datetime, decimal, csv, sys, statistics, collections
D=decimal.Decimal
decimal.getcontext().prec=32
p=pathlib.Path(sys.argv[1]); raw=p/'raw'; out=p/'expected.json'
def day(s):
    for fmt in ('%d-%m-%Y','%d-%b-%Y','%Y-%m-%d'):
        try:return datetime.datetime.strptime(s,fmt).date().isoformat()
        except ValueError:pass
    raise ValueError(s)
q=lambda v:D(str(v)).quantize(D('.0001'),rounding=decimal.ROUND_HALF_UP)
amfi={}
for f in sorted(raw.glob('amfi-*.body')):
    for row in csv.reader(f.read_text().splitlines(),delimiter=';'):
        if len(row)>=8 and row[0].isdigit():
            try:
                k=(row[0],day(row[7]));v=D(row[6])
                amfi.setdefault(k,set()).add(v)
            except (ValueError,decimal.InvalidOperation):pass
def ew(x,n):
    if len(x)<n:return []
    y=[sum(x[:n])/D(n)]
    for v in x[n:]:y.append(y[-1]*(D(n-1)/D(n+1))+v*D(2)/D(n+1))
    return y
def wild(x,n):
    if len(x)<n:return None
    a=sum(x[:n])/D(n)
    for v in x[n:]:a=(a*(n-1)+v)/D(n)
    return a
def metrics(v,n=14):
    gains=[max(D(0),b-a) for a,b in zip(v,v[1:])];losses=[max(D(0),a-b) for a,b in zip(v,v[1:])]
    a,b=wild(gains,n),wild(losses,n)
    rsi=None if a is None else D(50) if a==b==0 else D(100) if b==0 else D(100)-D(100)/(1+a/b)
    fast,slow=ew(v,12),ew(v,26);macd=[f-s for f,s in zip(fast[14:],slow)];signal=ew(macd,9)
    return dict(sma=sum(v[-n:])/D(n) if len(v)>=n else None,ema=ew(v,n)[-1] if len(v)>=n else None,rsi=rsi,
        macd=macd[-1] if macd else None,macdSignal=signal[-1] if signal else None,macdHistogram=macd[-1]-signal[-1] if signal else None,
        observedReturn=(v[-1]/v[0]-1)*100 if len(v)>1 else None,
        maximumDrawdown=min((x/max(v[:i+1])-1)*100 for i,x in enumerate(v)) if len(v)>1 else None)
series=[];compare=[];ledger=[];rejected=[]
for f in sorted(raw.glob('history-*.body')):
    j=json.loads(f.read_text());code=str(j['meta']['scheme_code'])
    if code!=f.stem.split('-')[1] or j['status']!='SUCCESS':raise ValueError(str(f))
    pairs=sorted((day(x['date']),D(x['nav'])) for x in j['data'])
    for date,value in pairs:
        ref=amfi.get((code,date))
        if ref:compare.append({'code':code,'date':date,'status':'MATCH_INVALID_ZERO' if len(ref)==1 and value in ref and value<=0 else 'MATCH' if len(ref)==1 and value in ref else 'CONFLICT' if len(ref)>1 else 'DIFFERENT','difference':str(value-next(iter(ref))) if len(ref)==1 else None})
    if not pairs or any(x<=0 for _,x in pairs):
        rejected.append(dict(code=code,count=len(pairs),invalid=sum(x<=0 for _,x in pairs)));continue
    v=[q(x) for _,x in pairs]
    series.append({'code':code,'count':len(v),'first':pairs[0][0],'last':pairs[-1][0],'expected':metrics(v)})
    if len(v)<4:continue
    # FIFO benchmark with two acquisition lots and two partial redemptions.
    dates=[pairs[i][0] for i in (0,len(v)//3,2*len(v)//3,len(v)-1)]
    prices=[v[i] for i in (0,len(v)//3,2*len(v)//3,len(v)-1)]
    quantities=list(map(D,['12.3456','8.7654','13.4567','2.1234']));fees=list(map(D,['1.25','2.5','.75','1.15']))
    a=prices[0]+fees[0]/quantities[0];b=prices[1]+fees[1]/quantities[1]
    soldtwo=quantities[2]-quantities[0]+quantities[3]
    cost=(quantities[1]-soldtwo)*b
    realized=quantities[2]*prices[2]+quantities[3]*prices[3]-fees[2]-fees[3]-quantities[0]*a-soldtwo*b
    tx=[dict(id=f'{code}-{i}',instrumentKey='FUND:'+code,type='BUY' if i<2 else 'SELL',date=dates[i],price=str(prices[i]),quantity=str(quantities[i]),fee=str(fees[i]),sequenceIndex=0) for i in range(4)]
    ledger.append(dict(code=code,transactions=tx,quantity=str(quantities[1]-soldtwo),cost=str(cost),realized=str(realized)))
out.write_text(json.dumps({'series':series,'comparisons':compare,'ledger':ledger,'rejected':rejected},default=str,indent=2))
print(json.dumps({'series':len(series),'rejected':rejected,'observations':sum(s['count'] for s in series),'range_counts':collections.Counter(s['count'] for s in series),'comparisons':collections.Counter(x['status'] for x in compare),'analyticalTransactions':len(ledger)*4,'independentLedgers':len(ledger)},default=dict))
