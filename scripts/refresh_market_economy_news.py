"""Collect attributed Indian government release headlines from official PIB sources."""
import argparse
import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree

SOURCE_URL = "https://www.pib.gov.in/AllRelease.aspx?lang=1&reg=20"
# These are delivery views of the same PIB index, not separate publishers.
ALTERNATE_INDEX_URLS = (
    "https://www.pib.gov.in/AllRelease.aspx?lang=1&reg=6",
    "https://www.pib.gov.in/AllRelease.aspx?lang=1&reg=3",
)
RSS_URL = "https://www.pib.gov.in/RssMain.aspx?ModId=6&lang=1&reg=20"
RELEASE_URL = "https://www.pib.gov.in/PressReleaseDetail.aspx?PRID="
RELEASE_DETAIL_URL = "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID="
RELEASE_LOCALE = "&lang=1&reg=20"
PIB_HOSTS = ("www.pib.gov.in", "pib.gov.in")
SCHEMA = "market-economy-news-v1"
MINISTRIES = {
    "ministry of finance": "Ministry of Finance",
    "ministry of statistics and programme implementation": (
        "Ministry of Statistics and Programme Implementation"
    ),
}
MAX_SOURCE_BYTES = 2 * 1024 * 1024
MAX_RELEASES = 20
RETENTION_DAYS = 30
# The Finance Ministry also announces drug and smuggling cases. They are not market news.
OFF_TOPIC = re.compile(
    r"\b(?:seiz(?:es?|ed|ures?)|smuggl\w*|narcotics?|heroin|cocaine|ganja|mephedrone|methamphetamine"
    r"|contraband|hydroponic weed|drug (?:bust|haul|trafficking|syndicate))\b", re.IGNORECASE)
INDIA_TIME = timezone(timedelta(hours=5, minutes=30))
MONTHS = {name: index for index, name in enumerate(
    "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1
)}


def release_id(href, paths=("/PressReleseDetail.aspx", "/PressReleaseDetail.aspx")):
    link = urlsplit(href)
    if link.scheme not in ("", "https") or link.netloc not in ("", *PIB_HOSTS) or link.path not in paths:
        return None
    match = re.fullmatch(r"PRID=(\d{6,10})", link.query, flags=re.ASCII)
    return match[1] if match else None


def published_day(text):
    match = re.search(r"Posted on:\s*(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\b", text, flags=re.IGNORECASE)
    if not match or match[2].title() not in MONTHS:
        return None
    try:
        return date(int(match[3]), MONTHS[match[2].title()], int(match[1]))
    except ValueError:
        return None


def headline_text(value):
    headline = " ".join(value.split())
    if 0 < len(headline) <= 500 and not re.search(r"[<>\x00-\x1f\x7f-\x9f]", headline):
        return headline
    return None


def ministry_name(value):
    return MINISTRIES.get(" ".join(value.lower().replace("&", "and").split()))


def release_row(key, headline, ministry, published):
    return {
        "id": key, "headline": headline, "ministry": ministry,
        "publishedOn": published.isoformat(), "url": RELEASE_URL + key + RELEASE_LOCALE,
    }


class ReleaseIndex(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.items = []
        self.heading = None
        self.ministry = None
        self.row = None

    def handle_starttag(self, tag, attributes):
        if tag == "h3":
            self.heading = []
            self.ministry = None
            self.row = None
        elif tag == "li" and self.ministry:
            self.row = {"title": "", "id": None, "anchor": False, "headline": [], "text": []}
        elif tag == "a" and self.row is not None and self.row["id"] is None:
            attrs = dict(attributes)
            if key := release_id(attrs.get("href") or ""):
                self.row.update(id=key, title=attrs.get("title") or "", anchor=True)

    def handle_data(self, data):
        if self.heading is not None:
            self.heading.append(data)
        if self.row is not None:
            self.row["text"].append(data)
            if self.row["anchor"]:
                self.row["headline"].append(data)

    def handle_endtag(self, tag):
        if tag == "h3" and self.heading is not None:
            self.ministry = ministry_name("".join(self.heading))
            self.heading = None
        elif tag == "a" and self.row is not None:
            self.row["anchor"] = False
        elif tag == "li" and self.row is not None:
            row = self.row
            self.row = None
            headline = headline_text(row["title"] or "".join(row["headline"]))
            published = published_day("".join(row["text"]))
            if row["id"] and published and headline:
                self.items.append(release_row(row["id"], headline, self.ministry, published))


class ReleaseDetail(HTMLParser):
    """Read identity, ministry, headline and date from the release's own page."""

    FIELDS = {"MinistryName": "div", "Titleh2": "h1", "PrDateTime": "div"}

    def __init__(self):
        super().__init__()
        self.release_id = None
        self.active = None
        self.fields = {name: [] for name in self.FIELDS}

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        name = attrs.get("id")
        if tag == "input" and name == "hydpermid":
            self.release_id = attrs.get("value")
        elif self.FIELDS.get(name) == tag:
            self.active = name

    def handle_data(self, data):
        if self.active:
            self.fields[self.active].append(data)

    def handle_endtag(self, tag):
        if self.FIELDS.get(self.active) == tag:
            self.active = None

    def verified_row(self, key, rss_headline):
        ministry = ministry_name("".join(self.fields["MinistryName"]))
        headline = headline_text("".join(self.fields["Titleh2"]))
        published = published_day("".join(self.fields["PrDateTime"]))
        if self.release_id == key and ministry and headline == rss_headline and published:
            return release_row(key, headline, ministry, published)


def build_feed(html, prior, now):
    index = ReleaseIndex()
    index.feed(html)
    index.close()
    return merge_observations(index.items, prior, now, "The PIB index")


def merge_observations(rows, prior, now, source):
    today = now.astimezone(INDIA_TIME).date()
    oldest = (today - timedelta(days=RETENTION_DAYS)).isoformat()
    newest = today.isoformat()
    observed = {row["id"]: row for row in rows if oldest <= row["publishedOn"] <= newest}
    if not observed:
        raise ValueError(f"{source} yielded no recent verified Finance or Statistics releases")
    newest_observed = max(row["publishedOn"] for row in observed.values())
    if any(newest_observed < row["publishedOn"] <= newest for row in prior.get("items", [])):
        raise ValueError(f"{source} is older than the retained edition")
    for row in prior.get("items", []):
        if oldest <= row["publishedOn"] <= newest:
            observed.setdefault(row["id"], {**row, "url": RELEASE_URL + row["id"] + RELEASE_LOCALE})
    # Dropped after the checks above, so a day with only such releases still counts as read.
    kept = [row for row in observed.values() if not OFF_TOPIC.search(row["headline"])]
    if not kept:
        raise ValueError(f"{source} yielded no market-related releases")
    return {
        "schemaVersion": SCHEMA,
        "checkedAt": now.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "items": sorted(
            kept, key=lambda row: (row["publishedOn"], int(row["id"])), reverse=True
        )[:MAX_RELEASES],
    }


def read_pib_source(url, types):
    with urlopen(Request(url, headers={"User-Agent": "News & Weather Market Economy Headlines"}),
                 timeout=12) as response:
        redirect = urlsplit(response.geturl())
        if redirect.scheme != "https" or redirect.netloc not in PIB_HOSTS or redirect.path != urlsplit(url).path:
            raise ValueError("Unexpected PIB source location")
        if response.headers.get_content_type() not in types:
            raise ValueError("Unexpected PIB response type")
        original = response.read(MAX_SOURCE_BYTES + 1)
    if len(original) > MAX_SOURCE_BYTES:
        raise ValueError("The PIB response exceeded the source size limit")
    return original.decode("utf-8-sig")


def build_rss_feed(xml, prior, now, read_source):
    if "<!DOCTYPE" in xml or "<!ENTITY" in xml:
        raise ValueError("Unexpected PIB RSS document declarations")
    root = ElementTree.fromstring(xml)
    if root.tag != "rss" or root.findtext("./channel/title", "").strip() != "Press Information Bureau":
        raise ValueError("Unexpected PIB RSS channel")

    candidates = {}
    for item in root.findall("./channel/item")[:MAX_RELEASES]:
        try:
            key = release_id(item.findtext("link", ""), paths=("/PressReleaseIframePage.aspx",))
        except ValueError:
            continue
        headline = headline_text(item.findtext("title", ""))
        if key and headline:
            candidates.setdefault(key, headline)

    # RSS supplies IDs and titles only. Read the exact official release for ministry and date.
    def verify(candidate):
        key, headline = candidate
        try:
            html = read_source(RELEASE_DETAIL_URL + key + RELEASE_LOCALE, ("text/html",))
        except (OSError, ValueError):
            return None
        detail = ReleaseDetail()
        detail.feed(html)
        detail.close()
        return detail.verified_row(key, headline)

    with ThreadPoolExecutor(max_workers=4) as executor:
        rows = [row for row in executor.map(verify, candidates.items()) if row]
    return merge_observations(rows, prior, now, "PIB RSS")


def collect_feed(prior, now, read_source=read_pib_source):
    routes = (
        (SOURCE_URL, "PIB release index"),
        *((url, f"PIB alternate release index (reg={url.rsplit('=', 1)[1]})")
          for url in ALTERNATE_INDEX_URLS),
    )
    for url, label in routes:
        try:
            return build_feed(read_source(url, ("text/html",)), prior, now), label
        except (OSError, ValueError) as error:
            print(f"{label} unavailable: {error}. Trying the next official PIB route.")

    try:
        xml = read_source(RSS_URL, ("application/rss+xml", "application/xml", "text/xml"))
        return build_rss_feed(xml, prior, now, read_source), "PIB RSS and release details"
    except (OSError, ValueError, ElementTree.ParseError) as fallback_error:
        raise ValueError("No official PIB route yielded a validated update") from fallback_error


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("public/data/market_economy_news.json"))
    args = parser.parse_args()
    prior = json.loads(args.output.read_text(encoding="utf-8")) if args.output.exists() else {}
    feed, source = collect_feed(prior, datetime.now(timezone.utc))
    staging = args.output.with_suffix(".tmp")
    staging.write_text(json.dumps(feed, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    staging.replace(args.output)
    print(f"Verified {len(feed['items'])} PIB releases at {feed['checkedAt']} via {source}")


if __name__ == "__main__":
    main()
