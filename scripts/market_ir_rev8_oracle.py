"""Independent expected values from retained actual MFapi response.
Designed transactions/events on published NAV dates, not owner transactions.
Private output contains source-derived values: do not commit or redistribute.
"""
import sys,json,hashlib,datetime
from decimal import Decimal as D
from pathlib import Path
directory,history,out=map(Path,sys.argv[1:])
raw=history.read_bytes()
payload=json.loads(raw); meta=payload['meta']
code=str(meta['scheme_code'])
isins=sorted({i for i in (meta.get('isin_growth'),meta.get('isin_div_reinvestment')) if i})
rows=sorted([{'date':datetime.datetime.strptime(r['date'],'%d-%m-%Y').date().isoformat(),'nav':r['nav'],'row':i+1} for i,r in enumerate(payload['data'])],key=lambda r:r['date'])
rows=[r for r in rows if D(r['nav'])>0 and D(r['nav'])==D(r['nav']).quantize(D('0.0001'))][-75:]
assert len(rows)==75
base='FUND:'+code
identity={'key':base,'id':base,'series':None,'securityId':None,'isins':isins}
trades=[]
for i,(index,typ,qty,fee) in enumerate([(0,'BUY','7.1250','2.15'),(8,'BUY','3.1250','1.25'),(18,'SELL','8.2500','1.75')]):
    r=rows[index];trades.append({'id':f'rev8-designed-trade-{i}','type':typ,'instrumentKey':base,'listingIdentity':identity,'date':r['date'],'sequenceIndex':1,'quantity':float(D(qty)),'price':float(D(r['nav'])),'fee':float(D(fee))})
events=[{'id':f'rev8-designed-event-{i}','type':typ,'date':rows[index]['date'],'sequenceIndex':0,'amount':float(D(amount))} for i,(index,typ,amount) in enumerate([(0,'DEPOSIT','10000'),(15,'WITHDRAWAL','125.50'),(20,'FEE','5.25')])]
samples=[]
# 30 exact dates, spanning all three holdings quantities, funding and withdrawals.
for i in range(30):
    r=rows[i*2]; day=r['date']; cash=D(0); realized=D(0); lots=[]
    records=sorted([t for t in trades+events if t['date']<=day],key=lambda t:(t['date'],t['sequenceIndex']))
    for t in records:
        kind=t['type']
        if kind=='DEPOSIT':cash+=D(str(t['amount']))
        elif kind in ('WITHDRAWAL','FEE'):cash-=D(str(t['amount']))
        else:
            q=D(str(t['quantity']));price=D(str(t['price']));fee=D(str(t['fee']))
            if kind=='BUY':
                basis=q*price+fee;cash-=basis;lots.append([q,basis])
            else:
                left=q;relief=D(0)
                while left:
                    n,b=lots[0];take=min(left,n);basis=b*take/n;relief+=basis
                    left-=take
                    if take==n:lots.pop(0)
                    else:lots[0]=[n-take,b-basis]
                net=q*price-fee;cash+=net;realized+=net-relief
    units=sum((q for q,b in lots),D(0));basis=sum((b for q,b in lots),D(0));value=units*D(r['nav'])
    expected={k:str(v) for k,v in {'cash':cash,'realized':realized,'units':units,'basis':basis,'value':value,'unrealized':value-basis,'total':cash+value}.items()}
    samples.append({**r,'expected':expected})
assert len(samples)==30 and all(D(x['expected']['units'])>0 for x in samples)
data={'scope':'Actual retained MFapi source; independent Decimal, designed ledger. Not official AMFI / exchange / independent holdout.','directorySha256':hashlib.sha256(directory.read_bytes()).hexdigest(),'historySha256':hashlib.sha256(raw).hexdigest(),'scheme':{'code':code,'isins':isins},'backup':{'format':'nw-market-portfolio-account-v1','portfolio':{'name':'Designed dated actual NAV account','transactions':trades,'manualPriceMarks':{}},'events':events},'samples':samples}
out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(data,indent=2))
print(f"30 exact dated marks and Decimal accounts on actual source {data['historySha256']}; 3 trades, 3 explicit cash events, 3 lot states")
