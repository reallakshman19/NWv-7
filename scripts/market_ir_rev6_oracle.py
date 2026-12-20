"""Independent Decimal oracle on an actual permitted MFapi directory and history.
Only private replay output; source records and scenarios are not owner transactions."""
import sys,json,hashlib,datetime,decimal,re
from pathlib import Path
D=decimal.Decimal
directory,history,output=map(Path,sys.argv[1:4])
raw=directory.read_bytes(); h=history.read_bytes()
catalogue=json.loads(raw); payload=json.loads(h)
assert payload['status']=='SUCCESS'
meta=payload['meta'];code=str(meta['scheme_code'])
def isins(a,b):return sorted(set(x for x in [a,b] if isinstance(x,str) and re.fullmatch('[A-Z]{2}[A-Z0-9]{9}[0-9]',x)))
claims=[{'code':str(r['schemeCode']),'name':r['schemeName'].strip(),'isins':isins(r.get('isinGrowth'),r.get('isinDivReinvestment'))} for r in catalogue]
assert len({r['code'] for r in claims})==len(claims)
rows=[{'date':datetime.datetime.strptime(r['date'],'%d-%m-%Y').date().isoformat(),'nav':r['nav'],'row':i+1} for i,r in enumerate(payload['data'])]
assert len({r['date'] for r in rows})==len(rows) and all(D(r['nav'])>0 for r in rows)
ordered=sorted(rows,key=lambda r:r['date'])
selected=ordered[-60:]; early=ordered[-85:-5]; cases=[]
for i in range(20):
    p,q,s,m=early[4*i:4*i+4]
    a,b=D(10)+D(i)/D(100),D(8)+D(i)/D(1000)
    sell=a+D(2); fee1,fee2,fee3=D(2),D(3),D(4)
    cash0=D(25000)
    basis1=a*D(p['nav'])+fee1;basis2=b*D(q['nav'])+fee2
    relief=basis1+D(2)*basis2/b
    proceeds=sell*D(s['nav'])-fee3
    units=b-D(2); cost=basis2-D(2)*basis2/b
    cash=cash0-basis1-basis2+proceeds;value=units*D(m['nav'])
    cases.append({'id':f'ACT-{i+1:02}','records':[p,q,s,m],'quantities':[str(x) for x in [a,b,sell]],'fees':['2','3','4'],'deposit':str(cash0),
        'expected':{k:str(v) for k,v in {'cash':cash,'units':units,'basis':cost,'realized':proceeds-relief,'value':value,'unrealized':value-cost,'total':cash+value}.items()}})
oracle={'source':'MFapi actual responses; constructed quantities/fees, not actual owner trades or AMFI originals',
        'receipts':[{'file':directory.name,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'rows':len(claims)},{'file':history.name,'bytes':len(h),'sha256':hashlib.sha256(h).hexdigest(),'rows':len(rows)}],
        'claims':claims,'scheme':{'code':code,'name':meta['scheme_name'].strip(),'isins':isins(meta.get('isin_growth'),meta.get('isin_div_reinvestment'))},
        'rows':rows,'historyQueries':selected,'marks':selected[-30:],'cases':cases}
output.write_text(json.dumps(oracle,indent=2))
print(json.dumps({'receipts':oracle['receipts'],'catalogue':len(claims),'observations':len(rows),'markCases':30,'accountCases':20,'scope':oracle['source']},indent=2))
