import unittest
from datetime import datetime, timezone
from xml.sax.saxutils import escape

from refresh_market_economy_news import (
    ALTERNATE_INDEX_URLS, RELEASE_DETAIL_URL, RSS_URL, SOURCE_URL, build_feed, collect_feed,
)

NOW = datetime(2026, 11, 24, 3, tzinfo=timezone.utc)
FINANCE = "<h3>Ministry of Finance</h3>"
STATISTICS = "<h3>Ministry of Statistics &amp; Programme Implementation</h3>"


def release(code, day, title="Official release", href=None):
    href = href or f"/PressReleseDetail.aspx?PRID={code}"
    return (
        f'<li><a title="{title}" href="{href}">Short title…</a>'
        f'<span class="publishdatesmall">Posted on: {day}</li>'
    )


def rss_item(code, headline, host="pib.gov.in"):
    return (
        f"<item><title>{escape(headline)}</title>"
        f"<link>https://{host}/PressReleaseIframePage.aspx?PRID={code}</link></item>"
    )


def rss_document(*items):
    return "<rss><channel><title>Press Information Bureau</title>" + "".join(items) + "</channel></rss>"


def release_detail(code, headline, day, ministry="Ministry of Finance"):
    return (
        f'<input id="hydpermid" value="{code}">'
        f'<div id="MinistryName">{escape(ministry)}</div>'
        f'<h1 id="Titleh2">{escape(headline)}</h1>'
        f'<div id="PrDateTime">Posted On: {day} 10:45AM by PIB Delhi</div>'
    )


class OfficialReleaseFeedTest(unittest.TestCase):
    def test_captures_official_identity_and_filters_outside_ministries_and_dates(self):
        markup = (
            FINANCE + release("2331234", "20 Nov 2026", "Fiscal announcement")
            + release("2331235", "25 Nov 2026")
            + release("2331236", "31 Nov 2026")
            + release("2331237", "20 Nov 2026", href="https://example.com/PressReleseDetail.aspx?PRID=2331237")
            + "<h3>Other ministry</h3>" + release("2331238", "22 Nov 2026")
            + STATISTICS + release("2331239", "22 Nov 2026", "Consumer price index")
        )
        feed = build_feed(markup, {}, NOW)
        self.assertEqual(feed["checkedAt"], "2026-11-24T03:00:00.000Z")
        self.assertEqual([row["id"] for row in feed["items"]], ["2331239", "2331234"])
        self.assertEqual(feed["items"][0]["headline"], "Consumer price index")
        self.assertEqual(feed["items"][0]["ministry"], "Ministry of Statistics and Programme Implementation")
        self.assertEqual(feed["items"][0]["url"], "https://www.pib.gov.in/PressReleaseDetail.aspx?PRID=2331239&lang=1&reg=20")

    def test_merges_previous_month_and_caps_feed(self):
        prior = build_feed(FINANCE + release("2331234", "28 Oct 2026"), {}, NOW)
        fresh = FINANCE + "".join(release(str(2331300 + i), "24 Nov 2026") for i in range(19))
        output = build_feed(fresh + release("2331300", "24 Nov 2026"), prior, NOW)
        self.assertEqual(len(output["items"]), 20)
        self.assertEqual(output["items"][-1]["id"], "2331234")

    def test_empty_and_changed_index_refuse_publication(self):
        prior = build_feed(FINANCE + release("2331234", "20 Nov 2026"), {}, NOW)
        for markup in ("", "<h2>Unrecognized index layout</h2>", FINANCE + release("2331234", "20 Oct 2026")):
            with self.subTest(markup=markup), self.assertRaisesRegex(ValueError, "no recent"):
                build_feed(markup, prior, NOW)
        self.assertEqual(prior["items"][0]["id"], "2331234")

    def test_seizures_leave_the_feed_and_do_not_use_up_its_places(self):
        cases = ("DRI seizes 21.5 kg heroin; two persons arrested", "Smuggled gold worth Rs. 2 crore recovered",
                 "Central Bureau of Narcotics busts hydroponic weed operation")
        prior = {"items": build_feed(FINANCE + release("2331200", "20 Nov 2026"), {}, NOW)["items"]}
        prior["items"].append({**prior["items"][0], "id": "2331199", "headline": cases[0]})
        fresh = FINANCE + "".join(release(str(2331300 + i), "24 Nov 2026") for i in range(19))
        fresh += "".join(release(str(2331400 + i), "24 Nov 2026", title) for i, title in enumerate(cases))
        output = build_feed(fresh, prior, NOW)
        self.assertEqual(len(output["items"]), 20)
        self.assertEqual(output["items"][-1]["id"], "2331200")
        self.assertFalse([row for row in output["items"] if row["headline"] in cases])
        with self.assertRaisesRegex(ValueError, "no market-related"):
            build_feed(FINANCE + release("2331401", "24 Nov 2026", cases[0]), {}, NOW)

    def test_ordinary_finance_words_are_kept(self):
        for title in ("Customs duty on gold revised", "Bank recovery drug pricing notification", "Exports seen rising"):
            with self.subTest(title=title):
                self.assertEqual(len(build_feed(FINANCE + release("2331400", "24 Nov 2026", title), {}, NOW)["items"]), 1)

    def test_primary_feed_wins_without_rss_requests(self):
        def read_source(url, _types):
            self.assertEqual(url, SOURCE_URL)
            return FINANCE + release("2331234", "23 Nov 2026")

        feed, source = collect_feed({}, NOW, read_source)
        self.assertEqual(source, "PIB release index")
        self.assertEqual(feed["items"][0]["id"], "2331234")

    def test_alternate_keeps_original_dates_and_canonical_english_links(self):
        now = datetime(2026, 12, 5, 9, tzinfo=timezone.utc)
        prior = build_feed(FINANCE + release("2344810", "30 Nov 2026"), {}, now)
        alternate_markup = (
            FINANCE + release("2345314", "03 Dec 2026", "Banking stakeholder consultations")
            + release("2344941", "02 Dec 2026", "KYC workshop")
            + release("2345999", "06 Dec 2026")
            + '<h3>Other ministry</h3>' + release("2345488", "04 Dec 2026")
        )
        requests = []

        def read_source(url, _types):
            requests.append(url)
            if url == SOURCE_URL:
                return '<h3>Other ministry</h3>' + release("2345488", "04 Dec 2026")
            if url == ALTERNATE_INDEX_URLS[0]:
                return alternate_markup
            self.fail("RSS or another view should not be read after a valid alternate")

        feed, source = collect_feed(prior, now, read_source)
        self.assertEqual(requests, [SOURCE_URL, ALTERNATE_INDEX_URLS[0]])
        self.assertIn("reg=6", source)
        self.assertEqual([(row["id"], row["publishedOn"]) for row in feed["items"]],
                         [("2345314", "2026-12-03"), ("2344941", "2026-12-02"), ("2344810", "2026-11-30")])
        self.assertEqual(feed["items"][0]["url"],
                         "https://www.pib.gov.in/PressReleaseDetail.aspx?PRID=2345314&lang=1&reg=20")

    def test_second_alternate_after_stale_and_unreachable_indexes(self):
        prior = build_feed(FINANCE + release("2331234", "23 Nov 2026"), {}, NOW)
        requests = []

        def read_source(url, _types):
            requests.append(url)
            if url == SOURCE_URL:
                return FINANCE + release("2331233", "22 Nov 2026")
            if url == ALTERNATE_INDEX_URLS[0]:
                raise TimeoutError("unavailable")
            if url == ALTERNATE_INDEX_URLS[1]:
                return STATISTICS + release("2331235", "24 Nov 2026")
            self.fail("RSS must be deferred until all eligible index routes fail")

        feed, source = collect_feed(prior, NOW, read_source)
        self.assertEqual(requests, [SOURCE_URL, *ALTERNATE_INDEX_URLS])
        self.assertIn("reg=3", source)
        self.assertEqual([row["id"] for row in feed["items"]], ["2331235", "2331234"])

    def test_rss_fallback_requires_exact_id_ministry_headline_and_original_day(self):
        prior = build_feed(FINANCE + release("2331234", "20 Nov 2026"), {}, NOW)
        rss = rss_document(
            rss_item("2331235", "Official Finance release"),
            rss_item("2331236", "Official Statistics release"),
            rss_item("2331237", "Other ministry release"),
            rss_item("2331238", "ID mismatch"),
            rss_item("2331239", "Source headline mismatch"),
            rss_item("2331240", "Offsite link", host="example.com"),
        )
        details = {
            "2331235": release_detail("2331235", "Official Finance release", "23 NOV 2026"),
            "2331236": release_detail(
                "2331236", "Official Statistics release", "22 NOV 2026",
                "Ministry of Statistics & Programme Implementation",
            ),
            "2331237": release_detail("2331237", "Other ministry release", "24 NOV 2026", "Ministry of Textiles"),
            "2331238": release_detail("2331241", "ID mismatch", "24 NOV 2026"),
            "2331239": release_detail("2331239", "Different source headline", "24 NOV 2026"),
        }

        def read_source(url, _types):
            if url in (SOURCE_URL, *ALTERNATE_INDEX_URLS):
                raise OSError("simulated release-index outage")
            if url == RSS_URL:
                return rss
            return details[url.removeprefix(RELEASE_DETAIL_URL).split("&")[0]]

        feed, source = collect_feed(prior, NOW, read_source)
        self.assertEqual(source, "PIB RSS and release details")
        self.assertEqual([row["id"] for row in feed["items"]], ["2331235", "2331236", "2331234"])
        self.assertEqual(feed["items"][0]["publishedOn"], "2026-11-23")
        self.assertEqual(feed["items"][1]["publishedOn"], "2026-11-22")
        self.assertEqual(feed["items"][1]["ministry"], "Ministry of Statistics and Programme Implementation")
        self.assertEqual(feed["items"][2], prior["items"][0])

    def test_stale_primary_source_uses_newer_official_rss_release(self):
        prior = build_feed(FINANCE + release("2331234", "23 Nov 2026"), {}, NOW)

        def read_source(url, _types):
            if url in (SOURCE_URL, *ALTERNATE_INDEX_URLS):
                return FINANCE + release("2331233", "22 Nov 2026")
            if url == RSS_URL:
                return rss_document(rss_item("2331235", "New release"))
            return release_detail("2331235", "New release", "24 NOV 2026")

        feed, source = collect_feed(prior, NOW, read_source)
        self.assertEqual(source, "PIB RSS and release details")
        self.assertEqual([row["id"] for row in feed["items"]], ["2331235", "2331234"])

    def test_failed_or_older_rss_keeps_verified_edition(self):
        prior = build_feed(FINANCE + release("2331234", "23 Nov 2026"), {}, NOW)

        for rss in ("<broken", rss_document(), rss_document(rss_item("2331235", "Older release"))):
            with self.subTest(rss=rss):
                def read_source(url, _types):
                    if url in (SOURCE_URL, *ALTERNATE_INDEX_URLS):
                        return "<h2>Unrecognized index layout</h2>"
                    if url == RSS_URL:
                        return rss
                    return release_detail("2331235", "Older release", "22 NOV 2026")

                with self.assertRaisesRegex(ValueError, "No official PIB route"):
                    collect_feed(prior, NOW, read_source)
                self.assertEqual(prior["items"][0]["id"], "2331234")


if __name__ == "__main__":
    unittest.main()
