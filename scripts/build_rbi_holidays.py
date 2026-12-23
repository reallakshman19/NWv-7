"""Rebuild src/data/holidays/rbiHolidays.json from the RBI bank holiday lists.

Run by hand when RBI publishes a new year (usually late in the year before):
    python scripts/build_rbi_holidays.py 2026 2027
RBI allows accurate reproduction with acknowledgement, so names stay verbatim.
"""
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html import unescape
from pathlib import Path

import requests

URL = 'https://www.rbi.org.in/Scripts/HolidayMatrixDisplay.aspx'
OUTPUT = Path(__file__).resolve().parents[1] / 'src/data/holidays/rbiHolidays.json'
HEADERS = {'User-Agent': 'NewsWeather-UpAhead/1.0 (public notices reader)'}
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
# Navi Mumbai's own office (Belapur) follows the Maharashtra list.
SKIPPED = {'Select All', 'Belapur'}
_ROW = re.compile(r'class="dop_header">\s*(\w+)\s*</span>|<tr[^>]*>\s*<td[^>]*>\s*(\d{1,2})\s*</td>\s*<td[^>]*>(.*?)</td>', re.S)


def parse_holidays(html):
    """[['01-26', 'Republic Day'], ...] in date order."""
    rows, month = [], None
    for header, day, name in _ROW.findall(html):
        if header:
            month = MONTHS.index(header) + 1
        elif month:
            rows.append([f'{month:02d}-{int(day):02d}', re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]+>', ' ', name))).strip()])
    return sorted(rows)


def main(years):
    page = requests.get(URL, headers=HEADERS, timeout=25).text
    hidden = {name: unescape(value) for name, value in re.findall(r'<input type="hidden" name="([^"]+)"[^>]*value="([^"]*)"', page)}
    select = re.search(r'<select name="drRegionalOffice".*?</select>', page, re.S)[0]
    offices = {name.strip(): value for value, name in re.findall(r'value="([^"]*)"[^>]*>([^<]*)', select) if name.strip() not in SKIPPED}

    def read(job):
        office, year = job
        response = requests.post(URL, headers=HEADERS, timeout=25, data={
            **hidden, 'drRegionalOffice': offices[office], 'drMonth': '0', 'drYear': year, 'btnGo': 'Go', 'UsrFontCntr$txtSearch': ''})
        response.raise_for_status()
        rows = parse_holidays(response.text)
        if not rows and 'no holidays' not in response.text:
            raise ValueError(f'{office} {year}: unreadable list')
        return job, rows

    with ThreadPoolExecutor(max_workers=4) as pool:
        found = dict(pool.map(read, [(office, year) for office in offices for year in years]))
    names = sorted({name for rows in found.values() for _, name in rows})
    lists = {}
    for (office, year), rows in found.items():
        if rows:  # An unpublished year is left out, never shown as "no holidays".
            lists.setdefault(office, {})[year] = [[day, names.index(name)] for day, name in rows]
    if len(lists) < 30:
        raise SystemExit(f'Only {len(lists)} offices were readable; nothing written')
    data = dict(source='Reserve Bank of India', url=URL, checkedAt=datetime.now(timezone.utc).date().isoformat(), names=names, offices=lists)
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    for year in years:
        print(year, 'not published for:', ', '.join(office for office in offices if year not in lists.get(office, {})) or 'none')


if __name__ == '__main__':
    main(sys.argv[1:] or [str(datetime.now().year), str(datetime.now().year + 1)])
