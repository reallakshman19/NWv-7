"""Replay actual pinned publisher health snapshots, not fabricated outages."""
import json
from pathlib import Path
from insight_endpoint_health import persist_endpoint_health, endpoint_health
from insight_source_policy import get_slot_feeds_map, get_active_slot_feeds_map, source_backoff_reason

FIXTURE = Path(__file__).resolve().parents[1] / 'benchmarks/insight/endpoint-health-observations.json'


def test_actual_endpoint_history():
    editions = json.loads(FIXTURE.read_text(encoding='utf-8'))['observations']
    state, states, seen = {}, [], set()
    for edition in editions:
        snap = edition['snapshot']
        actual = {group: row for group, row in snap['sources'].items()
                  if row.get('feedUrl') and row.get('lastCheckedAt')}
        for group, row in actual.items():
            seen.add((group, row['feedUrl']))
        state = persist_endpoint_health(state, actual, snap['lastChecked'])
        states.append(state)
    old, recovered, final = states[0], states[1], states[-1]
    ie = editions[0]['snapshot']['sources']['indian_express']['feedUrl']
    hindu_a = editions[0]['snapshot']['sources']['the_hindu']['feedUrl']
    hindu_b = editions[1]['snapshot']['sources']['the_hindu']['feedUrl']
    et = editions[0]['snapshot']['sources']['economic_times']['feedUrl']
    last = editions[-1]['snapshot']['lastChecked']
    first = editions[0]['snapshot']
    latest = editions[-1]['snapshot']
    checks = {
        'C1_actual_sibling_history': hindu_a != hindu_b and
            set(final['the_hindu']['feeds']) >= {hindu_a, hindu_b},
        'C2_real_failed_feed_recovery': not endpoint_health(old['indian_express'], ie)['ok']
            and endpoint_health(recovered['indian_express'], ie)['items'] == 9
            and endpoint_health(recovered['indian_express'], ie)['zeroItemRuns'] == 0,
        'C3_real_recurrent_failure_retains_success':
            not endpoint_health(final['indian_express'], ie)['ok'] and
            endpoint_health(final['indian_express'], ie)['lastSuccess']
            == editions[1]['snapshot']['sources']['indian_express']['lastCheckedAt'],
        'C4_same_observation_idempotent':
            persist_endpoint_health(final, latest['sources'], last) == final,
        'C5_out_of_order_observation_ignored':
            persist_endpoint_health(final, first['sources'], last) == final,
        'C6_empty_feed_preserves_own_clock':
            endpoint_health(final['economic_times'], et)['items'] == 0
            and endpoint_health(final['economic_times'], et)['lastCheckedAt'] == latest['sources']['economic_times']['lastCheckedAt'],
        'G1_no_invented_endpoint': {(group, url) for group, record in final.items()
                                    for url in record.get('feeds', {})} == seen,
        'G2_actual_active_slots_retained':
            all(get_active_slot_feeds_map(final, ts=last)[slot] for slot in get_slot_feeds_map()),
        'G3_known_failure_not_copied_to_unknown_sibling':
            all(not source_backoff_reason(group, endpoint_health(final.get(group), url), last)
                for slot in get_slot_feeds_map().values() for url, source, group in slot
                if (group, url) not in seen),
    }
    print(json.dumps({'scope': 'actual historical observed endpoints only',
                      'editions': len(editions), 'uniqueObservedEndpoints': len(seen),
                      'sourceObservations': sum(len(e['snapshot']['sources']) for e in editions),
                      'checks': checks}))
    assert all(checks.values()), checks


if __name__ == '__main__':
    test_actual_endpoint_history()
