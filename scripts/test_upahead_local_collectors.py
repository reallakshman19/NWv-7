"""Independent expectations for structured schedules/official source statuses."""
from datetime import datetime
from unittest import TestCase
from unittest.mock import patch
import json

import upahead_local_collectors as local
from fetch_upahead_events import feed_image, has_category_intent, fetch_category_items
from time import gmtime
from types import SimpleNamespace
from enrich_upahead_contract import merge_upahead_snapshot

NOW = int(datetime.fromisoformat('2026-11-18T16:00:00+00:00').timestamp() * 1000)


def chennai_row(name='Chennai music show', day='2026-11-19', slug='music', venue='Music Academy', minute='1140'):
    return f'<li data-ev="{slug}" data-name="{name}" data-date="{day}" data-clock="7:00 PM" data-min="{minute}" data-venue="{venue}"><a href="/event/{slug}">{name}</a></li>'


def oman_row(venue='Al Qurum, Muscat', dates='20261119T150000Z/20261121T220000Z'):
    from urllib.parse import urlencode
    query = urlencode(dict(text='Classic Cars Exhibition', location=venue, dates=dates, details='Vintage cars at the exhibition.'))
    return f'<div class="card event-card"><a href="https://calendar.google.com/calendar/render?{query}">Calendar</a><a href="/events/classic-cars">Classic Cars</a></div>'


BULLETIN = '''NOWCAST FOR CHENNAI DATE 18-11-2026
TIME OF ISSUE 2030 HOURS IST VALID
FROM 2030 HOURS IST OF 18.11.2026 TO 2330 HOURS IST OF 18.11.2026
SEVERE WEATHER WARNING NIL NEXT UPDATE 2330 HOURS IST OF 18.11.2026'''


class LocalCollectors(TestCase):
    def test_chennai_source_start_uses_venue_offset_without_invented_publication_or_end(self):
        row = local.parse_chennai_calendar(chennai_row(), NOW)[0]
        self.assertEqual(row['eventStartAt'], int(datetime.fromisoformat('2026-11-19T13:30:00+00:00').timestamp() * 1000))
        self.assertIsNone(row['publishedAt'])
        self.assertIsNone(row['eventEndAt'])
        self.assertEqual(row['eventDateKey'], '2026-11-19')
        self.assertEqual(row['expiryAt'], int(datetime.fromisoformat('2026-11-19T18:30:00+00:00').timestamp() * 1000))

    def test_chennai_old_far_future_virtual_and_invalid_days_are_rejected(self):
        value = ''.join([chennai_row(day='2026-11-17'), chennai_row(day='2026-12-19'),
                         chennai_row(day='2026-02-31'), chennai_row(venue='Online via Zoom')])
        self.assertEqual(local.parse_chennai_calendar(value, NOW), [])
        with self.assertRaises(ValueError):
            local.parse_chennai_calendar('<h1>Loading events</h1>', NOW)

    def test_chennai_advertised_final_day_survives_midnight_and_year_boundary(self):
        value = chennai_row(day='2026-11-17').replace('</li>', '<span>Runs until Thu 19 Nov</span></li>')
        row = local.parse_chennai_calendar(value, NOW)[0]
        self.assertEqual(row['eventDateEndKey'], '2026-11-19')
        self.assertEqual(row['eventDateEndExclusiveKey'], '2026-11-20')
        self.assertEqual(row['expiryAt'], int(datetime.fromisoformat('2026-11-19T18:30:00Z').timestamp()*1000))
        self.assertTrue(row['plannerEligible'])
        self.assertEqual(len(merge_upahead_snapshot({}, [row], NOW, fetched=True)['items']), 1)
        clock = int(datetime.fromisoformat('2026-12-30T16:00:00Z').timestamp()*1000)
        value = chennai_row(day='2026-12-31').replace('</li>', '<span>Runs until Sun 3 Jan</span></li>')
        self.assertEqual(local.parse_chennai_calendar(value, clock)[0]['eventDateEndKey'], '2027-01-03')

    def test_chennai_listing_brings_its_own_picture_and_ticket_price(self):
        def row(price, src='/img/chennai/ev/music.webp?w=112'):
            return local.parse_chennai_calendar(chennai_row().replace('<li ', f'<li data-price="{price}" ')
                                                .replace('</li>', f'<img src="{src}"></li>'), NOW)[0]
        self.assertEqual(row('1499')['imageUrl'], 'https://chennai2go.in/img/chennai/ev/music.webp?w=112')
        self.assertIn('Tickets from ₹1,499.', row('1499')['summary'])
        self.assertIn('Free entry.', row('0')['summary'])
        for unknown in ('', 'ask'):
            self.assertNotRegex(row(unknown)['summary'], 'Free|Tickets')
        for src in ('https://tracker.example/img/a.png', 'http://chennai2go.in/img/a.png', '/ads/a.png', 'javascript:alert(1)'):
            self.assertIsNone(row('', src)['imageUrl'], src)
        self.assertIsNone(local.parse_chennai_calendar(chennai_row(), NOW)[0]['imageUrl'])

    def test_oman_listing_uses_a_small_picture_and_not_the_stock_one(self):
        def picture(src):
            return local.parse_oman_calendar(oman_row().replace('</div>', f'<img src="{src}"></div>'), NOW)[0]['imageUrl']
        self.assertEqual(picture('/media/ab/سباق.jpg?width=516&height=330&v=1'),
                         'https://experienceoman.om/media/ab/%D8%B3%D8%A8%D8%A7%D9%82.jpg?width=320')
        self.assertIsNone(picture('/images/lifestyle.jpg?width=516'))

    def test_news_picture_is_small_or_left_out(self):
        base = 'https://www.hindustantimes.com/ht-img/img/2026/12/23/'
        self.assertEqual(feed_image(dict(media_content=[dict(url=base + '1600x900/logo/film.jpg', width='1600')])), base + '400x225/film.jpg')
        self.assertEqual(feed_image(dict(media_thumbnail=[dict(url='https://news.example/a.jpg', width='240')])), 'https://news.example/a.jpg')
        for row in (dict(url='https://news.example/a.jpg', width='1600'), dict(url='https://news.example/a.jpg'), dict(url='http://news.example/a.jpg', width='100'), {}):
            self.assertIsNone(feed_image(dict(media_content=[row])))
        self.assertIsNone(feed_image({}))

    def test_oman_country_calendar_does_not_become_muscat(self):
        self.assertEqual(local.parse_oman_calendar(oman_row(venue='Bidiyah, North Al Sharqiyah'), NOW), [])
        row = local.parse_oman_calendar(oman_row(), NOW)[0]
        self.assertEqual(row['city'], 'Muscat')
        self.assertEqual(row['eventEndAt'], int(datetime.fromisoformat('2026-11-21T22:00:00+00:00').timestamp() * 1000))
        self.assertEqual(row['expiryAt'], row['eventEndAt'])
        self.assertIsNone(row['publishedAt'])

    def test_oman_calendar_filtered_for_muscat_keeps_every_venue_and_later_events(self):
        january = oman_row(venue='Royal Opera House, The Garden', dates='20270106T180000Z/20270106T220000Z')
        self.assertEqual(local.parse_oman_calendar(january, NOW), [])
        self.assertEqual(len(local.parse_oman_calendar(january, NOW, muscat_only=True)), 1)
        self.assertEqual(local.parse_oman_calendar('<p>No events found matching your criteria.</p>', NOW, muscat_only=True), [])
        with self.assertRaises(ValueError):
            local.parse_oman_calendar('<p>New design</p>', NOW, muscat_only=True)

    def test_oman_expired_or_reversed_schedule_is_not_visible(self):
        for dates in ('20261115T150000Z/20261117T220000Z', '20261121T220000Z/20261119T150000Z'):
            self.assertEqual(local.parse_oman_calendar(oman_row(dates=dates), NOW), [])

    def test_imd_nil_is_current_coverage_not_an_alert(self):
        rows, status = local.parse_imd_nowcast(BULLETIN, NOW)
        self.assertEqual(rows, [])
        self.assertEqual(status['status'], 'checked_empty')
        self.assertEqual(status['issuedAt'], NOW - local.HOUR)
        self.assertEqual(status['validUntil'], NOW + 2 * local.HOUR)
        for timestamp in (NOW + 2 * local.HOUR, NOW - 2 * local.HOUR):
            with self.assertRaises(ValueError):
                local.parse_imd_nowcast(BULLETIN, timestamp)

    def test_actual_imd_warning_has_original_validity_and_source(self):
        rows, status = local.parse_imd_nowcast(BULLETIN.replace('WARNING NIL', 'WARNING Thunderstorm with lightning'), NOW)
        self.assertEqual(status['status'], 'active')
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['expiryAt'], NOW + 2 * local.HOUR)
        self.assertEqual(rows[0]['publishedAt'], NOW - local.HOUR)
        self.assertEqual(rows[0]['sourceAuthority'], 'official')

    def test_empty_tneb_page_is_distinct_from_failed_or_unreadable_page(self):
        rows, status = local.parse_tneb('SORRY, NO PRESS RELEASE ARE AVAILABLE', NOW)
        self.assertEqual(rows, [])
        self.assertEqual(status['status'], 'checked_empty')
        with self.assertRaises(ValueError):
            local.parse_tneb('<table><tr><td>Loading</td></tr></table>', NOW)
        with patch.object(local, 'read_public', side_effect=TimeoutError('Timed out')):
            rows, health = local.collect_local_source('tneb-shutdowns', NOW)
        self.assertEqual(rows, [])
        self.assertFalse(health['tneb-shutdowns']['ok'])
        self.assertEqual(health['tneb-shutdowns']['status'], 'unavailable')

    def test_tneb_rows_preserve_affected_area_identity_and_published_times(self):
        value = 'between 9.00 A.M. to 2.00 P.M. for maintenance work.<table><tr><td>19-11-2026</td><td>Adyar</td></tr><tr><td>19-11-2026</td><td>Mylapore</td></tr></table>'
        rows, _status = local.parse_tneb(value, NOW)
        self.assertEqual(len(rows), 2)
        self.assertNotEqual(rows[0]['id'], rows[1]['id'])
        self.assertEqual(rows[0]['eventEndAt'] - rows[0]['eventStartAt'], 5 * local.HOUR)
        self.assertIsNone(rows[0]['publishedAt'])

    def test_oman_public_ui_empty_response_is_qualified_but_bad_schema_fails_closed(self):
        config = 'var oman_js_object = ' + json.dumps(dict(ajax_url='https://met.caa.gov.om/wp-admin/admin-ajax.php', nonce='test-public-nonce')) + ';'
        for result, expected in ((dict(success=True, data=dict(alerts=[])), True),
                                 (dict(success=True, data={}), False), (dict(success=False), False)):
            with patch.object(local, 'read_public', side_effect=[config.encode(), json.dumps(result).encode()]):
                rows, health = local.collect_local_source('oman-warnings', NOW)
            self.assertEqual(rows, [])
            self.assertEqual(health['oman-warnings']['ok'], expected)
            self.assertNotIn('test-public-nonce', json.dumps(health))

    def test_refresh_appends_new_occurrences_deduplicates_and_expires_old(self):
        a = local.parse_chennai_calendar(chennai_row(), NOW)[0]
        b = local.parse_chennai_calendar(chennai_row(name='Art workshop', slug='art'), NOW)[0]
        first = merge_upahead_snapshot({}, [a], NOW, fetched=True)
        second = merge_upahead_snapshot(first, [a, b], NOW + 1000, fetched=True)
        self.assertEqual({row['id'] for row in second['items']}, {a['id'], b['id']})
        final = merge_upahead_snapshot(second, [], a['expiryAt'] + 1, fetched=False)
        self.assertEqual(final['items'], [])
        self.assertEqual(final['fetchedAt'], second['fetchedAt'])

    def test_civic_intent_excludes_projects_and_legal_notices_but_keeps_traffic_restrictions(self):
        for text in ('Chennai plans desalination plant to bridge water supply deficit',
                     'Madras High Court issues notice to Collector on road dispute',
                     'Chennai starts major road project next decade'):
            self.assertFalse(has_category_intent('civic', text), text)
        for text in ('Muscat truck traffic will be suspended on November 20',
                     'Chennai water supply interrupted tomorrow', 'Chennai application deadline November 21'):
            self.assertTrue(has_category_intent('civic', text), text)

    def test_source_notice_hours_are_preserved_in_the_venue_timezone(self):
        entry = dict(title='Muscat truck traffic restrictions November 20',
                     summary='Truck traffic will be suspended from 12pm to 7pm on November 20.',
                     link='https://example.org/traffic', published_parsed=gmtime(NOW/1000))
        with patch('fetch_upahead_events._safe_feed_parse', return_value=SimpleNamespace(entries=[entry])):
            items, _ = fetch_category_items('civic', 'Muscat', [('https://example.org/feed', 'Publisher', 'pub')], NOW)
        self.assertEqual(len(items), 1)
        row = items[0]
        self.assertEqual(row['eventDateKey'], '2026-11-20')
        self.assertEqual(row['eventStartAt'], int(datetime.fromisoformat('2026-11-20T08:00:00+00:00').timestamp()*1000))
        self.assertEqual(row['expiryAt'], int(datetime.fromisoformat('2026-11-20T15:00:00+00:00').timestamp()*1000))

    def test_oman_cap_active_warning_requires_named_city_and_genuine_zoned_validity(self):
        info = dict(language='en-GB', area=[dict(areaDesc='Muscat Governorate')],
                    onset='2026-11-18T15:00:00+00:00', expires='2026-11-18T20:00:00+04:00',
                    headline='Thunderstorm warning', description='Heavy rain and lightning.', instruction='Avoid wadis.')
        # End at NOW is expired; no grace period creates a current warning.
        alert = dict(identifier='cap-001', status='Actual', msgType='Alert', sent='2026-11-18T14:50:00Z', info=[info])
        self.assertEqual(local.parse_oman_warnings(dict(success=True, data=dict(alerts=[alert])), NOW)[0], [])
        info['expires'] = '2026-11-18T23:00:00+04:00'
        rows, status = local.parse_oman_warnings(dict(success=True, data=dict(alerts=[alert])), NOW)
        self.assertEqual(status['status'], 'active')
        self.assertEqual(rows[0]['expiryAt'], NOW+3*local.HOUR)
        self.assertEqual(rows[0]['publishedAt'], NOW-70*60000)
        info['area'][0]['areaDesc'] = 'Dhofar Governorate'
        self.assertEqual(local.parse_oman_warnings(dict(success=True, data=dict(alerts=[alert])), NOW)[0], [])
        info['area'][0]['areaDesc'] = 'Muscat'
        info['expires'] = '2026-11-18T23:00:00'
        with self.assertRaises(ValueError):
            local.parse_oman_warnings(dict(success=True, data=dict(alerts=[alert])), NOW)

    def test_oman_cap_cancellation_retires_only_the_referenced_occurrence(self):
        info = dict(language='en', area=[dict(areaDesc='Muscat')], onset='2026-11-18T15:00:00Z',
                    expires='2026-11-18T19:00:00Z', headline='Heavy rain', description='Weather warning')
        alert = dict(identifier='old-warning', status='Actual', msgType='Alert', info=[info])
        rows, _ = local.parse_oman_warnings(dict(success=True, data=dict(alerts=[alert])), NOW)
        first = merge_upahead_snapshot({}, rows, NOW, fetched=True)
        cancel = dict(identifier='cancel-warning', status='Actual', msgType='Cancel',
                      references='CAA,old-warning,2026-11-18T15:00:00Z')
        changes, _ = local.parse_oman_warnings(dict(success=True, data=dict(alerts=[cancel])), NOW+1000)
        final = merge_upahead_snapshot(first, changes, NOW+1000, fetched=True)
        self.assertEqual(final['items'], [])
        replay = merge_upahead_snapshot(final, rows, NOW+2000, fetched=True)
        self.assertEqual(replay['items'], [])
        self.assertEqual(len(replay['retiredOccurrences']), 2)
        expired = merge_upahead_snapshot(final, [], NOW+8*local.DAY, fetched=False)
        self.assertNotIn('retiredOccurrences', expired)


class NewCityCalendarTests(TestCase):
    TS = int(datetime.fromisoformat('2026-12-22T06:00:00+00:00').timestamp() * 1000)

    def test_lamakaan_calendar_keeps_upcoming_events_with_their_type(self):
        rows = [dict(id=1, title='Jazz evening', type='Music', start='2026-12-26T15:30:00+05:30', end='2026-12-26T17:30:00+05:30',
                     description='Trio.', url='https://lamakaan.com/index.php/event-page/?event_id=1'),
                dict(title='Over', start='2026-12-21T10:00:00+05:30', end='2026-12-21T12:00:00+05:30', url='https://lamakaan.com/index.php/a'),
                dict(title='Elsewhere', start='2026-12-26T10:00:00+05:30', end=None, url='https://other.example/a'),
                dict(title='Far', start='2027-03-26T10:00:00+05:30', end=None, url='https://lamakaan.com/index.php/b')]
        items = local.parse_lamakaan(json.dumps(dict(events=rows)), self.TS)
        self.assertEqual([(row['title'], row['city'], row['region'], row['eventType'], row['eventDateKey']) for row in items],
                         [('Jazz evening', 'Hyderabad', 'telangana', 'Music', '2026-12-26')])
        with self.assertRaises(ValueError):
            local.parse_lamakaan('{}', self.TS)

    def test_delhi_traffic_uses_stated_dates_and_expires_undated_alerts_after_a_day(self):
        def entry(title, body, sent, kind='alerts'):
            tag = f'<a href="/en/news-alertadvisory/{kind}">x</a>' if kind else ''
            text = f'<div class="field field-name-field-news-alert-advisory"><div>News alert/advisory:&nbsp;</div>{body}</div>{tag}'
            escaped = text.replace('&', '&amp;').replace('<', '&lt;')
            return f'<item><title>{title}</title><link>https://traffic.delhipolice.gov.in/en/x</link><description>{escaped}</description><pubDate>{sent}</pubDate></item>'
        feed = '\n\n<?xml version="1.0"?><rss><channel>' + ''.join([
            entry('🚨 Lane Closure on Ring Road (22–24 Dec 2026) 🚧', '🚗 One lane closed.', 'Tue, 22 Dec 2026 05:16:23 +0000', 'advisory'),
            entry('⚠️Truck Breakdown near ITO 🚛', 'Traffic slow.', 'Tue, 22 Dec 2026 05:00:00 +0000'),
            entry('⚠️Old Breakdown', 'Traffic slow.', 'Mon, 21 Dec 2026 05:00:00 +0000'),
            entry('Delhi Traffic Police Newsletter October 2026', 'News', 'Tue, 22 Dec 2026 05:00:00 +0000', None)]) + '</channel></rss>'
        items = local.parse_delhi_traffic(feed, self.TS)
        self.assertEqual([row['title'] for row in items], ['Lane Closure on Ring Road (22–24 Dec 2026)', 'Truck Breakdown near ITO'])
        self.assertEqual(items[0]['summary'], 'One lane closed.')
        iso = lambda value: int(datetime.fromisoformat(value).timestamp() * 1000)
        self.assertEqual((items[0]['eventStartAt'], items[0]['expiryAt'], items[0]['plannerEligible']),
                         (iso('2026-12-22T00:00:00+05:30'), iso('2026-12-25T00:00:00+05:30'), True))
        self.assertEqual((items[1]['expiryAt'], items[1]['plannerEligible']), (iso('2026-12-23T05:00:00+00:00'), False))
        from fetch_upahead_events import still_admitted
        self.assertTrue(all(still_admitted(row) for row in items))
        self.assertFalse(still_admitted(dict(category='civic', title='Truck Breakdown near ITO', summary='')))
