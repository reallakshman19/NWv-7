#!/usr/bin/env python3
"""Offline attribution receipts from already-acquired RSS/Atom. No ranking input."""
from collections import Counter
from datetime import date
import hashlib
import json
from pathlib import Path
import re
import sys
import unicodedata
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET

from sections_news_identity import canonical_news_url
from top_stories_rss_snapshot_producer import _parse_date_ms

ATOM = "{http://www.w3.org/2005/Atom}"
DC = "{http://purl.org/dc/elements/1.1/}"
MAX_BYTES = 2_000_000
MAX_ROWS = 250
PUBLICATION_TOLERANCE_MS = 60_000
NEWSML = re.compile(r"urn:newsml:([a-z0-9.-]+):(\d{8}):([a-zA-Z0-9._~-]{1,100}):([1-9][0-9]{0,13}U?)", re.ASCII)


def normalized(value):
    return " ".join(unicodedata.normalize("NFKC", str(value or "")).split()).casefold()


def host(url):
    try:
        p = urlsplit(url)
        if p.scheme == "https" and not p.username and not p.password and p.port is None and p.hostname:
            return p.hostname.removeprefix("www.")
    except (ValueError, TypeError):
        pass
    return ""


def valid_clock(value):
    return type(value) is int and value > 0


def article_link(entry, is_atom):
    if is_atom:
        alternatives = [node.get("href", "") for node in entry.findall(ATOM + "link")
                        if node.get("rel", "alternate") == "alternate"
                        and node.get("type", "text/html") == "text/html"]
        return alternatives[0] if len(alternatives) == 1 else ""
    links = entry.findall("link")
    return links[0].text if len(links) == 1 else ""


def attribution(entry, is_atom, aliases, issuer_agencies):
    authors = [node.text for node in entry.findall(DC + "creator")]
    if is_atom:
        authors += [node.text for node in entry.findall(f"{ATOM}author/{ATOM}name")]
    else:
        authors += [node.text for node in entry.findall("author")]
    credits = [normalized(value).removeprefix("by ") for value in authors if normalized(value)]
    # Keep the explicit credited agency, not private contact details embedded
    # in RSS author fields or arbitrary personal names.
    agencies = {aliases.get(credit) for credit in credits}
    agencies.discard(None)
    agency = next(iter(agencies)) if len(agencies) == 1 else None
    ids = entry.findall(ATOM + "id" if is_atom else "guid")
    guid = (ids[0].text or "").strip() if len(ids) == 1 else ""
    if len(guid) > 240 or any(ord(ch) < 32 or ord(ch) == 127 for ch in guid):
        guid = ""
    qualified = None
    if claim := NEWSML.fullmatch(guid):
        issuer, compact, _, _ = claim.groups()
        try:
            date(int(compact[:4]), int(compact[4:6]), int(compact[6:]))
            if agency and issuer_agencies.get(issuer) == agency:
                qualified = {"issuer": issuer, "revisionUrn": guid}
        except ValueError:
            pass
    return agency, len(agencies) > 1, guid or None, qualified


def audit_feed(raw, feed_url, observed_at, cutoff, targets, aliases, issuer_agencies=None):
    """Return per-target custody; a wire credit or an RSS GUID never merges events."""
    feed_host = host(feed_url)
    if not feed_host or not valid_clock(observed_at) or not valid_clock(cutoff) or len(targets) > MAX_ROWS:
        raise ValueError("Invalid bounded attribution audit scope")
    if len(raw) > MAX_BYTES or b"\x00" in raw or re.search(rb"<!\s*(?:DOCTYPE|ENTITY)\b", raw, re.I):
        raise ValueError("RSS payload outside accepted limits")
    root = ET.fromstring(raw)
    is_atom = root.tag == ATOM + "feed"
    if not is_atom and root.tag != "rss":
        raise ValueError("Unsupported publisher feed structure")
    entries = root.findall(ATOM + "entry" if is_atom else "./channel/item")
    if len(entries) > MAX_ROWS:
        raise ValueError("RSS entry count exceeds allowed limit")
    exact = {}
    for entry in entries:
        url = article_link(entry, is_atom) or ""
        if host(url) != feed_host:
            continue
        key = canonical_news_url(url)
        if key:
            exact.setdefault(key, []).append(entry)
    sha = hashlib.sha256(raw).hexdigest()
    results = []
    for row in targets:
        url = row.get("url", "")
        result = {"url": url, "feedUrl": feed_url, "observedAt": observed_at, "feedSha256": sha}
        results.append(result)
        def status(label):
            result["status"] = label
        if observed_at > cutoff:
            status("feed-observed-after-cutoff")
            continue
        if host(url) != feed_host or feed_url not in (row.get("acquisitionFeedUrls") or ()):
            status("no-publisher-feed-custody")
            continue
        matches = exact.get(canonical_news_url(url), [])
        if len(matches) != 1:
            status("ambiguous-feed-item" if matches else "not-in-feed")
            continue
        item = matches[0]
        title = item.findtext(ATOM + "title" if is_atom else "title")
        published_at = _parse_date_ms(item.findtext(ATOM + "published" if is_atom else "pubDate"))
        expected = row.get("publishedAt")
        if (not normalized(title) or normalized(title) != normalized(row.get("title")) or
                not valid_clock(published_at) or not valid_clock(expected) or
                not valid_clock(row.get("firstObservedAt")) or row["firstObservedAt"] > cutoff or
                published_at > observed_at or abs(published_at - expected) > PUBLICATION_TOLERANCE_MS):
            status("report-version-mismatch")
            continue
        agency, conflict, guid, wire = attribution(item, is_atom, aliases, issuer_agencies or {})
        result.update(itemPublishedAt=published_at, publisherItemId=guid,
                      agencyCredit=agency, wireRevisionClaim=wire)
        status("conflicting-credits" if conflict else "wire-revision-claimed" if wire else
               "agency-credit-only" if agency else "publisher-item-only")
    return {"mode": "offline-attribution-only", "entries": len(entries), "feedSha256": sha,
            "counts": dict(Counter(r["status"] for r in results)), "records": results}


def main(args):
    if len(args) != 2:
        raise SystemExit("usage: audit_rss_report_custody.py CAPTURED_FEED.xml PRIVATE_SCOPE.json")
    feed, scope = map(Path, args)
    data = json.loads(scope.read_text(encoding="utf-8"))
    aliases = json.loads((Path(__file__).resolve().parents[1] / "config/breaking_policy.json")
                         .read_text(encoding="utf-8"))["wireNames"]
    with feed.open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    print(json.dumps(audit_feed(raw, data["feedUrl"], data["observedAt"], data["cutoff"],
                                data["targets"], aliases, data.get("issuerAgencies")), indent=2))


if __name__ == "__main__":
    main(sys.argv[1:])
