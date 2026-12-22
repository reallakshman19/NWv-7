"""NDMA SACHET warnings: places, validity, replacement and honest failure."""
from datetime import datetime
from unittest import TestCase
from unittest.mock import patch

import upahead_disaster_alerts as disaster
from enrich_upahead_contract import merge_upahead_snapshot
from upahead_place_files import file_ids_for, in_main_file

NOW = int(datetime.fromisoformat('2026-12-22T17:00:00+00:00').timestamp() * 1000)


def cap(identifier='IN-1_53', headline='Dense Fog is possible over Amritsar, Hisar', area='fog for Haryana', severity='Severe', event='Dense Fog',
        kind='Alert', status='Actual', expires='2026-12-23T03:40:00+05:30', references='', scope='Public'):
    return f'''<cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2"><cap:identifier>{identifier}</cap:identifier>
<cap:sender>IMD-Test</cap:sender><cap:sent>2026-12-22T21:39:59+05:30</cap:sent><cap:status>{status}</cap:status><cap:msgType>{kind}</cap:msgType>
<cap:scope>{scope}</cap:scope><cap:references>{references}</cap:references>
<cap:info><cap:language>hi-IN</cap:language><cap:event>घना कोहरा</cap:event></cap:info>
<cap:info><cap:language>en-IN</cap:language><cap:event>{event}</cap:event><cap:severity>{severity}</cap:severity>
<cap:onset>2026-12-22T21:40:00+05:30</cap:onset><cap:expires>{expires}</cap:expires><cap:headline>{headline}</cap:headline>
<cap:area><cap:areaDesc>{area}</cap:areaDesc></cap:area></cap:info></cap:alert>'''


class DisasterAlertTests(TestCase):
    def test_a_named_district_gives_a_city_warning_with_severity_and_expiry(self):
        items, _ = disaster.parse_warning(cap(), NOW)
        self.assertEqual([item['title'] for item in items], ['Dense Fog warning for Amritsar'])
        self.assertEqual((items[0]['severity'], items[0]['region'], items[0]['category']), ('Severe', 'punjab', 'weather_alerts'))
        self.assertEqual(items[0]['expiryAt'], int(datetime.fromisoformat('2026-12-23T03:40:00+05:30').timestamp() * 1000))
        self.assertEqual(file_ids_for(items[0]), ['amritsar'])
        self.assertFalse(in_main_file(items[0]))

    def test_district_names_that_differ_from_the_city_are_known(self):
        for headline, city in (('Heavy rain over Ernakulam, Idukki', 'Kochi'), ('Heavy rain over Dakshina Kannada', 'Mangalore'),
                               ('Heavy rain over Tiruchirappalli', 'Trichy'), ('Heavy rain over Bengaluru Urban', 'Bangalore')):
            self.assertEqual([item['city'] for item in disaster.parse_warning(cap(headline=headline, area='rain'), NOW)[0]], [city])

    def test_only_a_large_district_count_describes_a_whole_state(self):
        wide, _ = disaster.parse_warning(cap(headline='आपके जनपद में घना कोहरा', area='41 districts of Uttar Pradesh'), NOW)
        self.assertEqual([(item['city'], item['region'], item['affectedScope']) for item in wide], [(None, 'uttar pradesh', 'statewide')])
        self.assertEqual(file_ids_for(wide[0]), ['india'])
        self.assertEqual(disaster.parse_warning(cap(headline='आपके जनपद में घना कोहरा', area='4 districts of Uttar Pradesh'), NOW)[0], [])
        self.assertEqual(disaster.parse_warning(cap(headline='Dense fog over Hisar', area='fog for Haryana'), NOW)[0], [])

    def test_exercises_cancellations_and_expired_warnings_are_not_shown(self):
        for change in (dict(status='Exercise'), dict(kind='Cancel'), dict(expires='2026-12-22T21:45:00+05:30'), dict(scope='Restricted')):
            self.assertEqual(disaster.parse_warning(cap(**change), NOW)[0], [], change)

    def test_an_update_or_cancellation_retires_the_earlier_warning(self):
        old = disaster.parse_warning(cap(), NOW)
        update = disaster.parse_warning(cap(identifier='IN-2_53', kind='Update', references='IMD,IN-1_53,2026-12-22T21:39:59+05:30'), NOW)
        current, retired = disaster.current_warnings([old, update], NOW)
        self.assertEqual([item['occurrenceId'] for item in current], ['ndma-sachet:IN-2_53:Amritsar'])
        self.assertEqual([row['retireOccurrenceId'] for row in retired], ['ndma-sachet:IN-1_53:Amritsar'])
        earlier = merge_upahead_snapshot({}, old[0], NOW, fetched=True)
        self.assertEqual(len(earlier['items']), 1)
        after = merge_upahead_snapshot(earlier, current + retired, NOW + 60_000, fetched=True)
        self.assertEqual([item['occurrenceId'] for item in after['items']], ['ndma-sachet:IN-2_53:Amritsar'])
        self.assertEqual([row['source'] for row in after['retiredOccurrences']], ['ndma-sachet'])

    def test_a_weaker_warning_stays_when_it_lasts_longer(self):
        short = disaster.parse_warning(cap(severity='Extreme', expires='2026-12-23T01:00:00+05:30'), NOW)
        long = disaster.parse_warning(cap(identifier='IN-3_53', severity='Moderate', expires='2026-12-23T12:00:00+05:30'), NOW)
        covered = disaster.parse_warning(cap(identifier='IN-4_53', severity='Minor', expires='2026-12-23T00:30:00+05:30'), NOW)
        self.assertEqual(sorted(item['severity'] for item in disaster.current_warnings([short, long, covered], NOW)[0]), ['Extreme', 'Moderate'])

    def test_collection_reports_unreadable_sources_instead_of_an_all_clear(self):
        feed = ''.join(f'<a href="FetchXMLFile?identifier={n}">x</a> Tue, 22 Dec 2026 16:0{n}:00 GMT' for n in range(1, 5)).encode()
        good = lambda url: feed if url == disaster.FEED else cap().encode()
        items, health = disaster.collect_disaster_alerts(NOW, read=good)
        self.assertTrue(health['ndma-sachet']['ok'])
        self.assertEqual({item['city'] for item in items}, {'Amritsar'})

        def broken(url):
            if url == disaster.FEED:
                return feed
            raise OSError('HTTP 503')
        for reader in (broken, lambda url: b'<html>maintenance</html>'):
            items, health = disaster.collect_disaster_alerts(NOW, read=reader)
            self.assertEqual((items, health['ndma-sachet']['ok'], health['ndma-sachet']['status']), ([], False, 'unavailable'))
