import re, urllib.request, urllib.error, collections
UA = {'User-Agent': 'NewsWeather-RetailOffers/1.0 (public offer preview)', 'Accept': 'text/html'}
def get(url, extra=None):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, **(extra or {})}), timeout=20) as r:
            b = r.read(3000000); print('\n##', url, r.status, r.headers.get('content-type'), r.headers.get('server'), len(b)); return b.decode('utf8', 'replace')
    except Exception as e:
        print('\n##', url, repr(e)); return ''
h = get('https://gcc.luluhypermarket.com/en-om/pages/instore-promotions/')
hits = [m.start() for m in re.finditer('calameo', h)]
print('calameo', len(hits), hits)
for i in hits[:3] + hits[11:13] + hits[22:23]:
    print('>>', h[max(0, i-900):i+900].replace('\n', ' '))
print(collections.Counter(re.findall(r'https?://([a-z0-9.-]+)/', h)).most_common(30))
for u in sorted(set(re.findall(r'https?://[^"\'\s\\)]+\.(?:png|jpe?g|webp)[^"\'\s\\)]*', h)))[:60]: print('img', u)
c = get('https://www.citycentremalls.com/en-om/city-centre-muscat/offers')
print('Offer Until', len(re.findall('Offer Until', c)), 'offers/', len(set(re.findall(r'/city-centre-muscat/offers/[a-z0-9-]+', c))))
for i in [m.start() for m in re.finditer('Load More|loadMore|nextPage|pageSize|totalCount|apiUrl|endpoint', c)][:14]: print('>>', c[max(0, i-250):i+350].replace('\n', ' '))
print(re.findall(r'<script[^>]+src="([^"]+)"', c)[:40])
get('https://www.citycentremalls.com/robots.txt') and print(get('https://www.citycentremalls.com/robots.txt')[:1500])
