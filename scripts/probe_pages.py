import re, urllib.request
from concurrent.futures import ThreadPoolExecutor
UA = {'User-Agent': 'NewsWeather-RetailOffers/1.0 (public offer preview)', 'Accept': 'text/html'}
U = '''https://mallofmuscat.com/offers/
https://www.omanavenuesmall.om/offers
https://www.vrchennai.com/Home/Offers
https://www.nexusselecttrust.com/nexus-vijaya
https://www.kochi.lulumall.in/
https://www.hyderabad.lulumall.in/
https://www.inorbit.in/inorbit-mall-cyberabad
https://www.yasmall.ae/en/offers
https://alwahda-mall.com/offers
https://prozonemalls.com/offers
https://sarathcitycapitalmall.com/
https://www.extra.com/en-om'''.split()
def look(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=20) as r: h = r.read(4000000).decode('utf8', 'replace'); f = r.url
    except Exception as e: return f'\n#### {u} {e!r}'
    t = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', re.sub(r'(?s)<(script|style|svg).*?</\1>', ' ', h)))
    links = sorted(set(l for l in re.findall(r'href="([^"]+)"', h) if re.search('offer|promo|flyer|leaflet|deal|sale', l, re.I)))[:25]
    keys = {k: len(re.findall(k, h, re.I)) for k in ('validTill', 'valid_till', 'validUntil', 'endDate', 'end_date', 'expiry', 'offerTitle', 'offer_title')}
    at = [m.start() for m in re.finditer(r'(?i)valid.?(?:till|until|to)|end.?date|expir', h)][:4]
    return f'\n#### {u} -> {f} {len(h)}\nTEXT {t[:1500]}\nLINKS {links}\nKEYS {keys}\n' + '\n'.join('RAW ' + re.sub(r'\s+', ' ', h[max(0, i-300):i+300]) for i in at)
with ThreadPoolExecutor(6) as ex:
    for r in ex.map(look, U): print(r)
