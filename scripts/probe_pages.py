import re, json, subprocess, urllib.request
from concurrent.futures import ThreadPoolExecutor
UA = {'User-Agent': 'NewsWeather-RetailOffers/1.0 (public offer preview)', 'Accept': 'text/html,image/*'}
def raw(url, t=20):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=t) as r: return r.status, r.url, r.read(4000000)
for m in ('om', 'ae', 'in'):
    try:
        s, u, b = raw(f'https://gcc.luluhypermarket.com/en-{m}/pages/instore-promotions/'); h = b.decode('utf8', 'replace')
        found = re.findall(r'<a href="(https://www\.calameo\.com/[^"]+)"><div[^>]*><img[^>]*?srcSet="(\S+) 1x, (\S+) 2x', h)
        print('\n## lulu', m, s, u, len(found), re.findall(r'<h1[^>]*>([^<]*)', h)[:2])
        for i, (a, x1, x2) in enumerate(found[:14]):
            _, _, img = raw(x1); open('/tmp/i.jpg', 'wb').write(img)
            t = subprocess.run(['tesseract', '/tmp/i.jpg', 'stdout', '--psm', '11', 'tsv'], capture_output=True, text=True).stdout.split('\n')[1:]
            W = [r.split('\t') for r in t if r]; page = W[0]; H = int(page[9]); lines = {}
            for w in W:
                if w[0] == '5' and w[11].strip() and int(w[7]) > H * .68: lines.setdefault((w[2], w[3], w[4]), []).append(f'{w[11]}({float(w[10]):.0f})@{int(w[7])/H:.2f}')
            print(a, len(img), page[8], page[9], ' / '.join(' '.join(l) for l in lines.values())[:420])
    except Exception as e: print('\n## lulu', m, repr(e))
A = json.load(open('src/config/offerAreas.json')); D = json.load(open('src/config/offerDirectory.json'))
skip = {'jiomart', 'ixigo', 'easemytrip', 'vasanth', 'poorvika'}
urls = [(c['name'], m['name'], m['url']) for c in A['cities'] for m in c.get('malls', []) if m.get('url')] + [('store', l['name'], l.get('storeUrl') or l['url']) for l in D['links'] if l['id'] not in skip and l['type'] != 'food']
def look(row):
    try:
        s, u, b = raw(row[2], 15); h = b.decode('utf8', 'replace'); t = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', re.sub(r'(?s)<(script|style).*?</\1>', ' ', h)))
        d = re.findall(r'(?i)(?:valid|until|till|ends?|from|upto|up to)\W{0,3}[^.]{0,30}?\d{1,2}(?:st|nd|rd|th)?[ /.-](?:\d{1,2}|[A-Za-z]{3,9})[ ,/.-]*(?:20)?\d{2}', t)
        return (*row, s, len(b), len(t), len(d), d[:3])
    except Exception as e: return (*row, repr(e)[:80])
with ThreadPoolExecutor(8) as ex:
    for r in ex.map(look, urls): print('|'.join(map(str, r)))
