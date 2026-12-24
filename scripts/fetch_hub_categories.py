#!/usr/bin/env python3
"""Collect the Hub's extra categories from their publishers' own RSS feeds.

Writes a short-lived input for build_buzz_retained.py. It never touches the
ten-lane Sections contract that Insight and Top Stories depend on.
Tamil news uses the same steps with config/tamil_sources.json.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit

import feedparser

from fetch_sections_stories import clean_story_text, parse_entry_timestamp
from prefetch_common import compute_content_hash, is_suppressed, normalize_basic_story, now_ms
from sections_feed_transport import acquisition_settings, fetch_unique_feeds
from sections_news_identity import canonical_news_url, section_story_id
from story_media import feed_media_candidates

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "config/hub_sources.json"
OUTPUT = ROOT / "artifacts/hub/hub_feeds.json"
SECTIONS = ROOT / "public/newsdata/sections_latest.json"
HOUR = 3_600_000
FUTURE_SKEW = 5 * 60_000


TAMIL = re.compile(r"[\u0b80-\u0bff]")


def place_by_path(item: dict, feed: dict, config: dict) -> str | None:
    """The publisher files each story in a folder: /news/world/... A folder that is
    not on the list, such as horoscopes, is left out. General folders go by wording."""
    if feed.get("onlyGroup"):
        return feed["group"]
    folders = [part.lower() for part in urlsplit(item["url"]).path.split("/") if part][:-1]
    groups = config["pathGroups"]
    known = [groups[part] for part in folders if part in groups]
    if any(part in config["skipPaths"] for part in folders) or not known:
        return None
    if any(known):
        return next(group for group in reversed(known) if group)
    text = f"{item['title']} {item['summary']}"
    return next((group for group, words in config["wording"] if any(word in text for word in words)), feed["group"])


def parse_feed(raw: bytes, feed: dict, limits: dict, now: int) -> list[dict]:
    """Dated, linked, unsuppressed stories. Undated rows are never given a date."""
    oldest = now - int(feed.get("maxStoryAgeHours") or limits["maxStoryAgeHours"]) * HOUR
    language = limits.get("language", "en")
    rows = []
    for entry in feedparser.parse(raw).entries[:int(limits["maxEntriesPerFeed"])]:
        published, clock, confidence = parse_entry_timestamp(entry)
        if not published or published < oldest or published > now + FUTURE_SKEW:
            continue
        item = normalize_basic_story({
            "title": clean_story_text(entry.get("title", "")),
            "summary": clean_story_text(entry.get("summary", ""))[:600],
            "url": entry.get("link", ""),
            "publishedAt": published, "publishedAtSource": clock, "timestampConfidence": confidence,
            "category": feed["category"], "region": "in", "language": language,
        }, feed["source"], feed["sourceGroup"], allow_fetch_time_fallback=False)
        if not item["title"] or not canonical_news_url(item["url"]) or is_suppressed(item, "any"):
            continue
        group = feed.get("group")
        if language == "ta":
            # Invisible break marks inside words split them on screen and in grouping.
            item["title"], item["summary"] = (re.sub("[\u200b\u00ad]", "", item[key]) for key in ("title", "summary"))
            if not TAMIL.search(item["title"]):
                continue
            # Some desks describe a Tamil story in English.
            if not TAMIL.search(item["summary"]):
                item["summary"] = ""
            group = place_by_path(item, feed, limits)
            if not group:
                continue
        images = feed_media_candidates(entry, entry.get("link") or feed["url"])
        if images:
            item["imageUrl"] = images[0]
            item["imageSource"] = "publisher_feed"
        item["id"] = section_story_id(item)
        if group:
            item["hubGroup"] = group
        rows.append(item)
    return rows


def shared_lanes(lanes: list[str], limits: dict, now: int, path: Path = SECTIONS) -> list[tuple[dict, list[dict]]]:
    """Lanes the Sections collector already gathered. The app itself loads only
    a few stories of each, and no sports, so the Hub publishes them in full."""
    try:
        sections = json.loads(path.read_text(encoding="utf-8")).get("sections") or {}
    except (OSError, ValueError):
        return []
    oldest = now - int(limits["maxStoryAgeHours"]) * HOUR
    return [({"category": lane, "group": None}, [
        {key: value for key, value in row.items() if key not in ("imageObservations", "imageAlternatives", "legacyId")}
        for row in sections.get(lane) or []
        if isinstance(row, dict) and row.get("title") and canonical_news_url(row.get("url", ""))
        and oldest <= int(row.get("publishedAt") or 0) <= now + FUTURE_SKEW
    ]) for lane in lanes]


def assemble(collected: list[tuple[dict, list[dict]]], limits: dict) -> dict[str, list[dict]]:
    """Newest first, one copy per article, no group crowding out another."""
    sections: dict[str, list[dict]] = defaultdict(list)
    used: set[tuple[str, str]] = set()
    per_group: Counter = Counter()
    rows = [(feed, item) for feed, items in collected for item in items]
    for feed, item in sorted(rows, key=lambda row: (-row[1]["publishedAt"], row[1]["id"])):
        key = (feed["category"], canonical_news_url(item["url"]))
        bucket = (feed["category"], item.get("hubGroup"))
        if key in used or per_group[bucket] >= int(limits["maxStoriesPerGroup"]):
            continue
        used.add(key)
        per_group[bucket] += 1
        sections[feed["category"]].append(item)
    return dict(sections)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", type=Path, default=CONFIG)
    parser.add_argument("--out", type=Path, default=OUTPUT)
    args = parser.parse_args()
    config = json.loads(args.config.read_text(encoding="utf-8"))
    workers, timeout = acquisition_settings()
    responses = fetch_unique_feeds(
        {"hub": [(feed["url"], feed["source"], feed["sourceGroup"]) for feed in config["feeds"]]},
        workers=workers, timeout=timeout)
    now = now_ms()
    collected, health = [], []
    for feed in config["feeds"]:
        raw, error = responses[feed["url"]]
        items = [] if error else parse_feed(raw, feed, config, now)
        collected.append((feed, items))
        health.append({"category": feed["category"], "group": feed.get("group"), "source": feed["source"],
                       "ok": not error, "items": len(items), **({"error": str(error)[:160]} if error else {})})
        print(f"  [{feed['category']}/{feed.get('group') or '-'}] {feed['source']}: "
              f"{len(items)}{' FAILED ' + str(error)[:120] if error else ''}")
    collected.extend(shared_lanes(config.get("sharedLanes", []), config, now))
    sections = assemble(collected, config)
    stories = [item for rows in sections.values() for item in rows]
    if not stories:
        print("HUB FEEDS HOLD: no dated stories; keeping the previous publication", file=sys.stderr)
        return 1
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({"schemaVersion": 2, "fetchedAt": now, "contentHash": compute_content_hash(stories),
                                    "sections": sections, "feeds": health}, ensure_ascii=False), encoding="utf-8")
    print(f"HUB FEEDS: {len(stories)} stories from {sum(row['ok'] for row in health)}/{len(health)} feeds")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
