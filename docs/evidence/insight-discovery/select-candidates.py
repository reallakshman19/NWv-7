import json,sys,urllib.parse as u
from pathlib import Path

data=json.loads(Path(sys.argv[1]).read_text())
roles={'official':[],'reporter':[],'followup':[],'derivative':[]}
for hit in data['results']:
    v=u.urlsplit(hit['url'])
    if v.scheme!='https' or v.port is not None or v.username or v.password:
        continue
    host=v.hostname
    if host in {'www.pib.gov.in','pib.gov.in'}:
        ids=u.parse_qs(v.query).get('PRID',[])
        if len(ids)!=1 or not ids[0].isdigit() or not ('release' in v.path.lower() or 'relese' in v.path.lower()):
            continue
        url=f'https://www.pib.gov.in/PressReleasePage.aspx?PRID={ids[0]}&lang=1&reg=3'
        role='official'
    elif host=='indianexpress.com' and v.path.startswith('/article/'):
        url='https://indianexpress.com'+v.path.removesuffix('/lite/').removesuffix('/lite').rstrip('/')+'/'
        role='reporter'
    elif host=='apnews.com' and v.path.startswith('/article/'):
        url='https://apnews.com'+v.path.rstrip('/')
        role='followup'
    elif host=='publicfeed.in' and v.path.startswith('/orders/'):
        url='https://publicfeed.in'+v.path.rstrip('/')
        role='derivative'
    else:
        continue
    if any(h['url']==url for h in roles[role]):
        continue
    roles[role].append({'url':url,'resultRank':hit['rank']})
for role, maximum in [('official',3),('reporter',9),('followup',3),('derivative',2)]:
    roles[role]=roles[role][:maximum]
print(json.dumps(roles,indent=2))
