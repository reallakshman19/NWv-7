import json
import os
import subprocess
import sys
import tempfile
import unittest
from email.utils import formatdate
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
os.chdir(ROOT)
import fetch_hub_categories as hub  # noqa: E402

H = 3_600_000
NOW = 1_797_930_000_000
LIMITS = {"maxStoryAgeHours": 168, "maxEntriesPerFeed": 25, "maxStoriesPerGroup": 3}
FEED = {"category": "sports", "group": "tennis", "source": "Desk", "sourceGroup": "desk", "url": "https://desk.example/rss"}


def rss(*rows):
    items = "".join(f"<item><title>{title}</title><link>{link}</link>"
                    + (f"<pubDate>{formatdate(at / 1000)}</pubDate>" if at else "") + "</item>" for title, link, at in rows)
    return f'<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>{items}</channel></rss>'.encode()


class HubCollector(unittest.TestCase):
    def test_only_dated_current_linked_stories_are_kept(self):
        rows = hub.parse_feed(rss(
            ("Good", "https://desk.example/good", NOW - H),
            ("Undated", "https://desk.example/undated", None),
            ("Future", "https://desk.example/future", NOW + 9 * H),
            ("Old", "https://desk.example/old", NOW - 200 * H),
            ("Bad link", "javascript:alert(1)", NOW - H)), FEED, LIMITS, NOW)
        self.assertEqual([row["title"] for row in rows], ["Good"])
        self.assertEqual(rows[0]["publishedAt"], NOW - H)
        self.assertEqual((rows[0]["hubGroup"], rows[0]["category"]), ("tennis", "sports"))

    def test_one_copy_per_article_and_a_cap_per_group(self):
        rows = hub.parse_feed(rss(*[(f"S{n}", f"https://desk.example/{n}", NOW - n * H) for n in range(1, 7)]), FEED, LIMITS, NOW)
        out = hub.assemble([(FEED, rows), (FEED, rows)], LIMITS)
        self.assertEqual([row["title"] for row in out["sports"]], ["S1", "S2", "S3"])

    def test_tamil_news_is_sorted_by_the_publishers_own_folders(self):
        config = json.loads((ROOT / "config/tamil_sources.json").read_text(encoding="utf-8"))
        feed = {"category": "tamil-news", "group": "tamilnadu", "source": "Desk", "sourceGroup": "desk", "url": "https://desk.example/rss"}
        site = "https://desk.example/news"
        rows = hub.parse_feed(rss(
            ("சென்​னை செய்தி", f"{site}/tamilnadu/a", NOW - H), ("உலகச் செய்தி", f"{site}/world/b", NOW - H),
            ("படச் செய்தி", "https://desk.example/cinema/cinemanews/c", NOW - H), ("ஆட்டம்", f"{site}/sports/cricket/d", NOW - H),
            ("ஈரான் பேச்சு", f"{site}/topnews/e", NOW - H), ("முதல்வர் பேச்சு", f"{site}/topnews/f", NOW - H),
            ("ராசிபலன்", "https://desk.example/astrology/g", NOW - H), ("கொலை வழக்கு", f"{site}/tamilnadu/crime/h", NOW - H),
            ("Not in Tamil", f"{site}/world/i", NOW - H), ("பழைய செய்தி", f"{site}/world/j", NOW - 60 * H),
            ("தெரியாத பிரிவு", "https://desk.example/unknown/k", NOW - H)), feed, config, NOW)
        self.assertEqual(rows[0]["title"], "சென்னை செய்தி")
        self.assertEqual([(row["url"][-1], row["hubGroup"], row["language"]) for row in rows], [
            ("a", "tamilnadu", "ta"), ("b", "world", "ta"), ("c", "cinema", "ta"), ("d", "sports", "ta"), ("e", "world", "ta"), ("f", "tamilnadu", "ta")])

    def test_tamil_policy_matches_the_apps_contract(self):
        policy = json.loads((ROOT / "config/tamil_retention_policy.json").read_text(encoding="utf-8"))
        reader = (ROOT / "src/adapters/buzzRetentionFetcher.js").read_text(encoding="utf-8")
        for value in (policy["kind"], policy["version"], policy["inputs"]["rolling"].removeprefix("public/")):
            self.assertIn(f"'{value}'", reader)
        self.assertEqual((policy["maxItems"], policy["maxSnapshotBytes"], policy["freshHours"], policy["renewalHours"]), (400, 3_000_000, 36, 36))

    def test_shared_lanes_survive_a_missing_file(self):
        self.assertEqual(hub.shared_lanes(["sports"], LIMITS, NOW, Path("/nonexistent.json")), [])

    def test_a_busy_sport_cannot_push_out_a_quiet_one(self):
        def row(group, n):
            url = f"https://desk.example/{group}/{n}"
            return {"id": f"{group}-{n}", "title": f"{group} story {n}", "url": url, "source": "Desk", "sourceGroup": "desk", "hubGroup": group,
                    "publishedAt": NOW - (n + (30 * H if group == "tennis" else 0)), "publishedAtSource": "published_parsed", "timestampConfidence": "high"}
        with tempfile.TemporaryDirectory() as tmp:
            source, out, report = (Path(tmp) / name for name in ("in.json", "out.json", "report.json"))
            stories = [row("cricket", n) for n in range(600)] + [row("tennis", n) for n in range(5)]
            source.write_text(json.dumps({"schemaVersion": 2, "fetchedAt": NOW, "contentHash": "x", "sections": {"sports": stories}}))
            env = {**os.environ, "RETENTION_POLICY": "config/hub_retention_policy.json"}
            done = subprocess.run([sys.executable, "scripts/build_buzz_retained.py", "--now", str(NOW), "--current", str(source),
                                   "--existing", f"{tmp}/none.json", "--out", str(out), "--report", str(report)], env=env, capture_output=True, text=True)
            self.assertEqual(done.returncode, 0, done.stderr + done.stdout)
            data = json.loads(out.read_text())
            groups = [item["hubGroup"] for item in data["items"]]
            self.assertEqual(data["kind"], "hub_rolling_retention")
            self.assertEqual(groups.count("tennis"), 5)
            self.assertEqual(len(groups), 400)  # full, yet tennis kept its place

    def test_every_source_maps_to_a_published_category(self):
        config = json.loads(hub.CONFIG.read_text())
        policy = json.loads((ROOT / "config/hub_retention_policy.json").read_text())
        lanes = set(policy["sourceSections"])
        self.assertLessEqual({feed["category"] for feed in config["feeds"]} | set(config["sharedLanes"]), lanes)
        self.assertEqual(set(policy["categorySoftCaps"]), lanes)
        self.assertLessEqual(sum(policy["categorySoftCaps"].values()), policy["maxItems"])
        self.assertEqual(len({feed["url"] for feed in config["feeds"]}), len(config["feeds"]))


if __name__ == "__main__":
    unittest.main()
