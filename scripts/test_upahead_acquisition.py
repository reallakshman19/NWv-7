"""Acquisition uses real publication time, category intent and full ranges."""
import unittest
from calendar import timegm
from time import gmtime
from unittest.mock import patch
from types import SimpleNamespace

import fetch_upahead_events as collector
from enrich_upahead_contract import DAY_MS

NOW = 1794677700000


class AcquisitionRecovery(unittest.TestCase):
    def test_common_feed_item_keeps_its_range_end_and_source_date(self):
        entry = dict(title='Chennai expo November 15 to 17, 2026',
                     summary='Register for the exhibition', link='https://example.org/expo',
                     published_parsed=gmtime(NOW / 1000))
        with patch.object(collector, '_safe_feed_parse', return_value=SimpleNamespace(entries=[entry])):
            items, health = collector.fetch_category_items('events', 'Chennai', [('https://example.org/rss', 'Example', 'example')], NOW)
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]['publishedAt'], timegm(entry['published_parsed']) * 1000)
        self.assertEqual(items[0]['eventEndAt'] - items[0]['eventStartAt'], 3 * DAY_MS)
        # The day keys stay UTC carriers. Expiry is midnight in Chennai.
        self.assertEqual(items[0]['expiryAt'], items[0]['eventEndAt'] - int(5.5 * 3_600_000))
        self.assertEqual(collector.acquisition_summary(health, NOW)['byCategory']['events']['successfulSources'], 1)

    def test_old_missing_and_future_publication_times_are_not_invented(self):
        for entry in ({}, {'published_parsed': gmtime((NOW - 8 * DAY_MS) / 1000)},
                      {'published_parsed': gmtime((NOW + DAY_MS) / 1000)}):
            self.assertIsNone(collector.recent_publication_ms(entry, NOW))

    def test_general_city_news_is_not_an_actionable_alert(self):
        self.assertFalse(collector.has_category_intent('alerts', 'Chennai minister attends film awards'))
        self.assertTrue(collector.has_category_intent('alerts', 'Chennai power shutdown tomorrow'))
        self.assertTrue(collector.has_category_intent('weather_alerts', 'Heavy rain warning for Chennai'))
        self.assertTrue(collector.has_category_intent('airlines', 'Oman Air launches fare sale'))
        for headline in ('IndiGo Launches Independence Day Sale', 'Akasa Air fares starting at Rs 1,499', 'SalamAir announces 20% off all flights'):
            self.assertTrue(collector.has_category_intent('airlines', headline), headline)
        # Every airline on the Offers tab is recognised, not only the first six.
        for headline in ('Air Arabia launches fare sale from Muscat', 'Emirates announces special fares to Dubai', 'flynas 26% off all flights',
                         'Alliance Air fares starting at Rs 999', 'Scoot sale: Chennai to Singapore', 'Riyadh Air global sale'):
            self.assertTrue(collector.has_category_intent('airlines', headline), headline)
        for headline in ('United Arab Emirates property sale breaks records', 'Emirates Stadium tickets on sale', 'Etihad Stadium final tickets on sale',
                         'Winter sale opens at the scoot shop'):
            self.assertFalse(collector.has_category_intent('airlines', headline), headline)
        for headline in ('Air India files FIR against 15 staff over unauthorised sale its aircraft parts', 'IndiGo cancels 250 flights, offers refunds',
                         'He now wants to buy SpiceJet after govt sale of Air India', 'Indigo Disruption Sends Fares Soaring', 'Indigo Girls tickets on sale in Atlanta', 'Second hand Tata Indigo for sale at Rs. 1,90,000', 'SpiceJet shares rally 5% as govt offers more time'):
            self.assertFalse(collector.has_category_intent('airlines', headline), headline)
        self.assertFalse(collector.has_category_intent('shopping', 'Every day is a sale day as India picks up shopping occasions'))
        self.assertFalse(collector.has_category_intent('shopping', 'Amazon adapter vanished after going on sale'))

    def test_airline_searches_are_short_and_skip_grounded_airlines(self):
        from urllib.parse import parse_qs, urlparse
        queries = [parse_qs(urlparse(url).query)['q'][0] for url, _, _ in collector.CATEGORY_FEEDS['airlines']['global']]
        self.assertEqual(len(queries), 2)
        for query in queries:
            self.assertLessEqual(len(query.replace(' OR ', ' ').split()), 32, query)
            self.assertNotIn('SpiceJet', query)
        self.assertIn('Star Air', queries[0])
        self.assertIn('Air Arabia', queries[1])

    def test_rescue_news_is_not_a_local_disruption_alert(self):
        headline = 'RAFO airlifts Russian national for medical emergency in Muscat'
        self.assertFalse(collector.has_category_intent('alerts', headline))
        self.assertFalse(collector.has_category_intent('alerts', 'Muscat patient medical evacuation completed'))
        self.assertFalse(collector.has_category_intent('alerts', 'Chennai newspaper issues a general advisory'))
        self.assertTrue(collector.has_category_intent('alerts', 'Muscat water supply interruption on November 24'))
        self.assertTrue(collector.has_category_intent('alerts', 'Chennai traffic diversion for commuters tomorrow'))
        self.assertTrue(collector.has_category_intent('alerts', 'Residents advised to avoid flooded roads'))
        self.assertTrue(collector.has_category_intent('alerts', 'Evacuation order for residents following a fire'))

    def test_F02_public_health_alerts_survive_and_medical_rescue_stays_excluded(self):
        admitted = [
            'Chennai boil-water advisory for contaminated tap water',
            'Muscat water-contamination warning instructing residents to boil drinking water',
            'Muscat contaminated tap water; residents advised to boil before drinking',
            'Chennai public health advisory: residents warned to boil drinking water',
            'Chennai power shutdown and traffic diversion tomorrow',
            'Muscat medical evacuation reported; residents warned to boil drinking water',
        ]
        rejected = [
            'RAFO airlifts Russian national for medical emergency in Muscat',
            'Muscat medevac of an injured sailor on an offshore ship',
            'Newspaper discusses the history of water-quality testing in Chennai',
            'Officials deny rumors of water contamination',
            'Muscat water conservation campaign asks households to save water',
        ]
        for title in admitted:
            with self.subTest(title=title):
                self.assertTrue(collector.has_category_intent('alerts', title))
        for title in rejected:
            with self.subTest(title=title):
                self.assertFalse(collector.has_category_intent('alerts', title))

    def test_utility_supply_notices_require_an_actual_interruption(self):
        self.assertTrue(collector.has_category_intent('alerts', 'TANGEDCO: Power supply will be suspended in Chennai on Saturday.'))
        self.assertTrue(collector.has_category_intent('alerts', 'Muscat water supply is temporarily interrupted on Saturday.'))
        self.assertFalse(collector.has_category_intent('alerts', 'Chennai power supply will not be suspended on Saturday.'))

    def test_existing_rescue_news_does_not_reenter_via_new_feed(self):
        from types import SimpleNamespace
        article = dict(title='RAFO airlifts Russian national for medical emergency',
                       summary='Muscat evacuation to hospital on a merchant vessel',
                       link='https://timesofoman.com/article/medical-evacuation',
                       published_parsed=gmtime(NOW / 1000))
        with patch.object(collector, '_safe_feed_parse',
                          return_value=SimpleNamespace(entries=[article])):
            rows, health = collector.fetch_category_items(
                'alerts', 'Muscat',
                [('https://timesofoman.com/feed', 'Times of Oman', 'times_of_oman')], NOW)
        self.assertEqual(rows, [])
        self.assertEqual(list(health.values())[0]['items'], 0)

    def test_date_only_today_and_ongoing_ranges_remain_plannable(self):
        item = dict(category='events', eventStartAt=NOW - 12 * 3_600_000,
                    datePrecision='day', expiryAt=NOW + DAY_MS, localityScore=1)
        self.assertTrue(collector.is_planner_eligible(item, NOW))
        item.update(eventStartAt=NOW - 2 * DAY_MS, eventEndAt=NOW + DAY_MS)
        self.assertTrue(collector.is_planner_eligible(item, NOW))

    def test_source_failures_are_not_overwritten_by_same_publisher_group(self):
        feeds = [('https://example.org/good', 'Good', 'same'), ('https://example.org/bad', 'Bad', 'same')]
        with patch.object(collector, '_safe_feed_parse', side_effect=[SimpleNamespace(entries=[]), RuntimeError('unavailable')]):
            _items, health = collector.fetch_category_items('events', 'Chennai', feeds, NOW)
        summary = collector.acquisition_summary(health, NOW)
        self.assertEqual((summary['attemptedSources'], summary['successfulSources'], summary['failedSources']), (2, 1, 1))
        self.assertEqual(summary['status'], 'partial')


if __name__ == '__main__':
    unittest.main()
