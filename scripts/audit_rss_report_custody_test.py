import unittest
from xml.sax.saxutils import escape

from audit_rss_report_custody import audit_feed, _parse_date_ms

FEED = "https://news.example/rss"
STORY = "https://news.example/report?id=41"
PUB = "2026-12-17T09:00:00Z"
MS = _parse_date_ms(PUB)
NOW = MS + 3600000
ALIASES = {"pti": "pti", "reuters": "reuters", "press trust of india": "pti"}
TITLE = "A distinct headline from this paper"
URN = "urn:newsml:wire.example:20261217:despatch41:1"
ROW = {"url": STORY, "title": TITLE, "publishedAt": MS,
       "firstObservedAt": MS + 1000, "acquisitionFeedUrls": [FEED]}


def rss(extra="", url=STORY, title=TITLE, stamp=PUB, channel=""):
    return (f"<rss xmlns:dc='http://purl.org/dc/elements/1.1/'><channel>{channel}"
            f"<item><title>{title}</title><link>{escape(url)}</link>"
            f"<pubDate>{stamp}</pubDate>{extra}</item></channel></rss>").encode()


def audit(raw, row=None, cutoff=NOW, issuers=None, observed=NOW):
    return audit_feed(raw, FEED, observed, cutoff, [row or ROW], ALIASES, issuers)["records"][0]


class CustodyTest(unittest.TestCase):
    def test_publisher_guid_is_not_a_wire_id(self):
        out = audit(rss("<guid>article-71825642</guid>"))
        self.assertEqual("publisher-item-only", out["status"])
        self.assertEqual("article-71825642", out["publisherItemId"])
        self.assertIsNone(out["wireRevisionClaim"])

    def test_agency_byline_is_not_copy_identity(self):
        out = audit(rss("<dc:creator>By Press Trust of India</dc:creator><guid>article-1</guid>"))
        self.assertEqual("agency-credit-only", out["status"])
        self.assertEqual("pti", out["agencyCredit"])
        self.assertIsNone(out["wireRevisionClaim"])

    def test_newsml_claim_requires_reviewed_issuer_and_credit(self):
        raw = rss(f"<author>PTI</author><guid>{URN}</guid>")
        self.assertEqual("agency-credit-only", audit(raw)["status"])
        self.assertEqual("agency-credit-only", audit(raw, issuers={"wire.example": "reuters"})["status"])
        self.assertEqual({"issuer": "wire.example", "revisionUrn": URN},
                         audit(raw, issuers={"wire.example": "pti"})["wireRevisionClaim"])

    def test_newsml_revision_is_not_silently_removed(self):
        def take(urn):
            return audit(rss(f"<author>PTI</author><guid>{urn}</guid>"),
                         issuers={"wire.example": "pti"})["wireRevisionClaim"]
        self.assertNotEqual(take(URN), take(URN[:-1] + "2"))
        self.assertIsNone(take(URN.replace("20261217", "20260230")))
        self.assertIsNone(take(URN[:-2]))

    def test_no_channel_credit_or_ordinary_prose_inference(self):
        data = rss("<description>News report by Reuters</description>", channel="<dc:creator>PTI</dc:creator>")
        self.assertIsNone(audit(data)["agencyCredit"])

    def test_conflicting_item_credits_reported_not_resolved(self):
        data = rss("<author>PTI</author><dc:creator>Reuters</dc:creator>")
        self.assertEqual("conflicting-credits", audit(data)["status"])
        self.assertIsNone(audit(data)["agencyCredit"])

    def test_contact_and_human_byline_are_not_agency_claims(self):
        data = rss("<author>editor@example.test (PTI)</author>")
        self.assertIsNone(audit(data)["agencyCredit"])

    def test_same_headline_different_url_does_not_bind(self):
        self.assertEqual("not-in-feed", audit(rss(url="https://news.example/report?id=40"))["status"])

    def test_feed_and_story_custody_both_required(self):
        self.assertEqual("no-publisher-feed-custody", audit(rss(), {**ROW, "acquisitionFeedUrls": []})["status"])
        mirror = "https://news.example.evil.test/report?id=41"
        self.assertEqual("no-publisher-feed-custody", audit(rss(url=mirror), {**ROW, "url": mirror})["status"])

    def test_no_backdating_or_feed_revisions_after_cutoff(self):
        self.assertEqual("feed-observed-after-cutoff", audit(rss(), cutoff=NOW-1)["status"])
        self.assertEqual("report-version-mismatch", audit(rss(), {**ROW, "firstObservedAt": NOW+1})["status"])
        self.assertEqual("report-version-mismatch", audit(rss(stamp="2026-12-17T10:00:01Z"))["status"])

    def test_changed_title_or_publication_clock_does_not_bind(self):
        self.assertEqual("report-version-mismatch", audit(rss(title="Different version"))["status"])
        self.assertEqual("report-version-mismatch", audit(rss(stamp="2026-12-17T09:01:01Z"))["status"])

    def test_duplicate_exact_feed_entry_holds(self):
        raw = rss()
        entry = raw.split(b"<channel>", 1)[1].split(b"</channel>", 1)[0]
        self.assertEqual("ambiguous-feed-item", audit(raw.replace(entry, entry*2))["status"])

    def test_atom_author_and_alternate_link_are_item_local(self):
        raw = (f"<feed xmlns='http://www.w3.org/2005/Atom'><author><name>Reuters</name></author>"
               f"<entry><title>{TITLE}</title><link rel='self' href='{FEED}'/><link rel='alternate' href='{STORY}'/>"
               f"<id>pub99</id><author><name>PTI</name></author><published>{PUB}</published></entry></feed>").encode()
        self.assertEqual("pti", audit(raw)["agencyCredit"])

    def test_reject_dtd_and_oversize(self):
        for raw in (b"<!DOCTYPE rss [<!ENTITY e 'spam'>]><rss/>", b" " * 2000001):
            with self.assertRaises(ValueError):
                audit(raw)


if __name__ == "__main__":
    unittest.main()
