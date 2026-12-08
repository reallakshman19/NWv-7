"""Bounded, free publisher RSS headline and excerpt publication; no scraping or AI calls."""
import argparse
import calendar
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse

import feedparser
import requests

MAX_AGE_SECONDS = 48 * 60 * 60
MAX_FEED_BYTES = 1000000
MAX_PREVIEW_CHARS = 240
SOURCES = {
    "THE_HINDU": {"domain": "thehindu.com", "feeds": [
        ("Front Page", "https://www.thehindu.com/news/national/feeder/default.rss"),
        ("Tamil Nadu", "https://www.thehindu.com/news/national/tamil-nadu/feeder/default.rss"),
        ("Business", "https://www.thehindu.com/business/feeder/default.rss"),
    ]},
    "INDIAN_EXPRESS": {"domain": "indianexpress.com", "fallbackFeeds": [
        ("Latest News", "https://news.google.com/rss/search?q=site:indianexpress.com+when:2d&hl=en-IN&gl=IN&ceid=IN:en"),
    ], "feeds": [
        ("Front Page", "https://indianexpress.com/section/india/feed/"),
        ("Chennai", "https://indianexpress.com/section/cities/chennai/feed/"),
        ("Business", "https://indianexpress.com/section/business/feed/"),
    ]},
    "DINAMANI": {"domain": "dinamani.com", "feeds": [
        ("Latest News", "https://news.google.com/rss/search?q=site:dinamani.com+when:2d&hl=ta&gl=IN&ceid=IN:ta"),
    ]},
    "DAILY_THANTHI": {"domain": "dailythanthi.com", "feeds": [
        # Publisher-hosted XML feed; Google discovery is headline-only recovery.
        ("Latest News", "https://www.dailythanthi.com/feed"),
    ], "fallbackFeeds": [
        ("Latest News", "https://news.google.com/rss/search?q=site:dailythanthi.com+when:2d&hl=ta&gl=IN&ceid=IN:ta"),
    ]},
}



class _FeedText(HTMLParser):
    """Extract only visible text from a publisher RSS description."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.ignored = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.ignored += 1
        elif not self.ignored and tag in ("p", "br", "li", "div"):
            self.parts.append(" ")

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.ignored = max(0, self.ignored - 1)
        elif not self.ignored and tag in ("p", "li", "div"):
            self.parts.append(" ")

    def handle_data(self, value):
        if not self.ignored:
            self.parts.append(value)


def publisher_preview(entry, title):
    """Use only visible text carried by a direct publisher RSS item.

    Some feeds put their synopsis in content:encoded rather than description.
    Never fall back to third-party discovery snippets or infer text from a title.
    """
    candidates = [entry.get("summary"), entry.get("description")]
    content = entry.get("content")
    if isinstance(content, list):
        candidates.extend(item.get("value") for item in content if isinstance(item, dict))
    for raw in candidates:
        if not isinstance(raw, str) or not raw:
            continue
        parser = _FeedText()
        parser.feed(raw)
        text = " ".join(unescape("".join(parser.parts)).split())
        if len(text) < 45 or text.casefold().strip(" .") == title.casefold().strip(" ."):
            continue
        if len(text) > MAX_PREVIEW_CHARS:
            text = text[:MAX_PREVIEW_CHARS + 1].rsplit(" ", 1)[0].rstrip(" ,;:") + "…"
        return text
    return ""


def domain_matches(url, domain):
    host = (urlparse(str(url)).hostname or "").lower()
    return host == domain or host.endswith("." + domain)


def qualify_entries(entries, domain, now_seconds):
    articles = []
    seen = set()
    for entry in entries[:100]:
        parsed = entry.get("published_parsed") or entry.get("updated_parsed")
        if not parsed:
            continue
        published = calendar.timegm(parsed)
        if not 0 <= now_seconds - published <= MAX_AGE_SECONDS:
            continue
        title, link = str(entry.get("title", "")).strip(), entry.get("link", "")
        publisher_url = entry.get("source", {}).get("href", "")
        direct = domain_matches(link, domain)
        discovery = (urlparse(link).hostname == "news.google.com"
                     and domain_matches(publisher_url, domain))
        if not title or not (direct or discovery) or link in seen:
            continue
        seen.add(link)
        article = {"title": title, "link": link,
                   "publishedAt": published * 1000,
                   "publisherUrl": publisher_url or "https://" + domain,
                   "acquiredVia": "publisher-rss" if direct else "google-news-publisher-discovery"}
        # Google discovery includes aggregator blurbs, not publisher synopses.
        # Never synthesize a preview from the headline or scrape an article.
        if direct:
            preview = publisher_preview(entry, title)
            if preview:
                article["preview"] = preview
                article["previewMethod"] = "publisher-rss-excerpt"
        articles.append(article)
    return sorted(articles, key=lambda row: row["publishedAt"], reverse=True)[:10]


def acquire_feed(task, now_seconds):
    source_id, domain, page, url = task
    try:
        with requests.get(url, timeout=(4, 8), stream=True, headers={"User-Agent": "NewsWeather-Personal-Headlines/1.0"}) as response:
            response.raise_for_status()
            chunks, size = [], 0
            for chunk in response.iter_content(16384):
                size += len(chunk)
                if size > MAX_FEED_BYTES:
                    raise ValueError("RSS response exceeds size limit")
                chunks.append(chunk)
        parsed = feedparser.parse(b"".join(chunks))
        if not parsed.entries:
            raise ValueError("No RSS entries returned")
        articles = qualify_entries(parsed.entries, domain, now_seconds)
        return {"sourceId": source_id, "page": page, "url": url, "ok": True,
                "articles": articles, "currentCount": len(articles)}
    except Exception as error:
        return {"sourceId": source_id, "page": page, "url": url, "ok": False,
                "articles": [], "currentCount": 0, "error": str(error)[:200]}


def build_publication(results, now_seconds):
    sources = {key: [] for key in SOURCES}
    status = {key: {"feeds": [], "currentCount": 0, "previewCount": 0} for key in SOURCES}
    seen = {key: set() for key in SOURCES}
    for result in results:
        key = result["sourceId"]
        status[key]["feeds"].append({field: value for field, value in result.items()
                                      if field not in {"articles", "sourceId", "page"}})
        articles = []
        for article in result["articles"]:
            identity = article["title"].casefold().strip()
            if identity in seen[key]:
                continue
            seen[key].add(identity)
            articles.append(article)
        if articles:
            sources[key].append({"page": result["page"], "articles": articles})
            status[key]["currentCount"] += len(articles)
            status[key]["previewCount"] += sum(bool(row.get("preview")) for row in articles)
    if not any(row["currentCount"] for row in status.values()):
        raise ValueError("No verified current newspaper headlines; refusing empty/stale publication")
    return {"schemaVersion": 2, "lastUpdated": datetime.fromtimestamp(now_seconds, timezone.utc).isoformat(),
            "provenance": "publisher-rss-and-scoped-discovery", "maxAgeHours": 48,
            "sources": sources, "sourceStatus": status}


def collect_publication(now, fetcher=acquire_feed):
    tasks = [(key, config["domain"], page, url) for key, config in SOURCES.items()
             for page, url in config["feeds"]]
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda task: fetcher(task, now), tasks))
    # Discovery is a source-specific recovery, never permission to substitute a
    # different publisher or infer a publication date from the acquisition clock.
    for key, config in SOURCES.items():
        if any(row["sourceId"] == key and row["articles"] for row in results):
            continue
        for page, url in config.get("fallbackFeeds", []):
            results.append(fetcher((key, config["domain"], page, url), now))
    return build_publication(results, now)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default="public/data/epaper_data.json")
    parser.add_argument("--probe-source", choices=SOURCES,
                        help="Read only the configured direct feeds and report live qualification without publishing.")
    args = parser.parse_args()
    now = datetime.now(timezone.utc).timestamp()
    if args.probe_source:
        key = args.probe_source
        source = SOURCES[key]
        readings = [acquire_feed((key, source["domain"], page, url), now)
                    for page, url in source["feeds"]]
        counts = {"articles": sum(len(row["articles"]) for row in readings),
                  "previews": sum(sum(bool(article.get("preview")) for article in row["articles"])
                                  for row in readings)}
        print(json.dumps({"source": key, "counts": counts,
                          "feeds": [{field: value for field, value in row.items()
                                     if field != "articles"} for row in readings]}, ensure_ascii=False))
        # Fail live acceptance for a publisher that still supplies no usable preview.
        return 0 if counts["previews"] else 1
    publication = collect_publication(now)
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes((json.dumps(publication, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    print(json.dumps({"lastUpdated": publication["lastUpdated"], "sources": {
        key: {"articles": value["currentCount"], "previews": value["previewCount"]}
        for key, value in publication["sourceStatus"].items()}}))


if __name__ == "__main__":
    raise SystemExit(main())
