"""Aggregate genuine acquisition receipts, excluding raw source records from evidence."""
import collections, json, pathlib, sys
p=pathlib.Path(sys.argv[1]); raw=p/'raw'; receipts=[json.loads(line) for line in (p/'source-requests.jsonl').read_text().splitlines()]
official={}
for line in (raw/'amfi-official.body').read_text().splitlines():
    row=line.split(';')
    if len(row)>=8 and row[0].isdigit():
        try:official[row[0]]=(row[-1],float(row[-2]))
        except ValueError:pass
families=collections.defaultdict(collections.Counter); nav_dates=collections.Counter(); active_matches=[]; active_missing=0; max_delta=0
from datetime import datetime
def date(value,fmt):
    try:return datetime.strptime(value,fmt).date().isoformat()
    except:return None
for r in receipts:
    url=r['url']
    family='fund directory' if '/mf?limit=' in url else 'fund latest NAV' if '/latest' in url and 'mfapi' in url else 'fund bounded history' if 'mfapi' in url else 'ECB-derived FX' if 'frankfurter' in url else 'official catalogue/report'
    families[family]['attempts']+=1;families[family]['http200']+=r['status']=='200'
    if family=='fund latest NAV' and r['status']=='200':
        try:
            payload=json.loads((raw/(r['name']+'.body')).read_text());code=str(payload['meta']['scheme_code'])
            row=payload['data'][0];valid=payload['status']=='SUCCESS' and url.endswith('/'+code+'/latest') and float(row['nav'])>0 and date(row['date'],'%d-%m-%Y')
            if not valid:continue
            nav_dates[date(row['date'],'%d-%m-%Y')]+=1
            families[family]['qualified_identity_date_value']+=1
            if code in official and r['name'].startswith(('active-nav','matched-nav')):
                d,v=official[code]; same=date(d,'%d-%b-%Y')==date(row['date'],'%d-%m-%Y')
                if same:
                    delta=abs(float(row['nav'])-v);max_delta=max(max_delta,delta)
                    active_matches.append(delta<=.0001)
                else:active_missing+=1
        except (ValueError,KeyError,IndexError):pass
    elif family=='ECB-derived FX' and r['status']=='200':
        try:
            payload=json.loads((raw/(r['name']+'.body')).read_text())
            base,quote=url.split('/rate/')[1].split('?')[0].upper().split('/')
            if payload['base']==base and payload['quote']==quote and payload['rate']>0 and date(payload['date'],'%Y-%m-%d'):
                families[family]['qualified_identity_date_value']+=1
        except (ValueError,KeyError):pass
    elif family=='fund bounded history' and r['status']=='200':
        try:
            payload=json.loads((raw/(r['name']+'.body')).read_text());code=str(payload['meta']['scheme_code'])
            rows=payload['data']
            if payload['status']=='SUCCESS' and ('/mf/'+code+'?') in url and rows and all(float(x['nav'])>0 and '2026-12-07'<=date(x['date'],'%d-%m-%Y')<='2026-12-20' for x in rows):
                families[family]['qualified_identity_date_value']+=1
        except (ValueError,KeyError,TypeError):pass
times=sorted(r['seconds'] for r in receipts)
print(json.dumps({'requests':len(receipts),'http_status':dict(collections.Counter(r['status'] for r in receipts)),
 'routes':families,'transport_p95_seconds':times[int(.95*len(times))],
 'fund_latest_provider_dates':dict(sorted(nav_dates.items())),
 'official_same_date_nav_comparisons':len(active_matches),'within_0_0001':sum(active_matches),
 'official_date_mismatch':active_missing,'max_absolute_nav_difference':max_delta,
 'note':'HTTP success does not establish active status, recency or trading suitability; actual NAV and FX dates preserved. Repeated matched controls count as requests, not unique instruments.'},indent=2))
