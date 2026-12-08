"""
breaking_news_core.py — pure, network-free breaking-news detection.

Computed server-side (in the workflow) where the cross-source view is clean and
there are no CORS limits, so the browser can *trust* these flags instead of
recomputing them from a thin client-side window (which almost never fires on
snapshot data because of its < 60-min, multi-source-within-session gate).

A clustered story is flagged "breaking" when EITHER:
  (A) multi-source velocity — >= MIN_SOURCES distinct source groups report the
      same story within VELOCITY_WINDOW_MS, OR
  (B) severity lexicon — a recent story (<= SEVERITY_MAX_AGE_MS old) whose text
      matches a high-severity term (killed / strike / missile / earthquake / …).

Trigger (B) is guarded against entertainment franchise false-positives so a game
reveal like "God of War" is not mistaken for an actual war (see ENTERTAINMENT_GUARD).

Kept import-light and deterministic so it can be unit-tested without network.
"""
import re
import json
import math
from functools import lru_cache
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from sections_news_identity import canonical_news_url
from news_publisher_identity import story_source_family

POLICY = json.loads((Path(__file__).resolve().parent.parent / 'config' / 'breaking_policy.json').read_text(encoding='utf-8'))
H_MS = 3_600_000
MIN_SOURCES = POLICY['minSources']
VELOCITY_WINDOW_MS = POLICY['velocityWindowMs']
SEVERITY_MAX_AGE_MS = POLICY['maxAgeMs']
SHARED_TOKEN_THRESHOLD = POLICY['minSharedTokens']
MIN_TITLE_SIMILARITY = POLICY['minSimilarity']
MAX_BREAKING = POLICY['maxItems']
SEVERITY_TERMS = POLICY['severityTerms']
STOPWORDS = set(POLICY['stopwords'])
ENTERTAINMENT_GUARD = re.compile(POLICY['entertainmentGuard'], re.I)


# ── Text helpers ──────────────────────────────────────────────────────────────
def normalize_title(title):
    text = (title or '').lower()
    text = re.sub(r'[^\w\s]', ' ', text, flags=re.UNICODE)
    return re.sub(r'\s+', ' ', text).strip()


def significant_tokens(title):
    return [w for w in normalize_title(title).split(' ')
            if len(w) > 2 and w not in STOPWORDS]


# Bound ambiguous words to their news meaning. Inflected unambiguous terms
# remain supported; do not infer urgency from generic substring matches.
CONTEXTUAL_TERMS = POLICY['contextualTerms']
NON_EVENT_CONTEXT = re.compile(POLICY['nonEventContext'], re.I)
NON_EVENT_HEADLINE = re.compile(POLICY['nonEventHeadline'], re.I)
WIRE_CREDIT = re.compile(POLICY['wireCredit'], re.I)
WIRE_NAMES = POLICY['wireNames']


def severity_hits(text):
    low = (text or '').lower()
    # Figurative uses must not supply actual conflict severity.
    low = re.sub(POLICY['figurativeConflict'], ' ', low)
    hits = []
    for term in SEVERITY_TERMS:
        word = term.strip()
        suffix = r'\w*' if word in ('casualt', 'evacuat', 'assassinat') else r'(?:s|es|ed|ing)?'
        if not re.search(r'\b' + re.escape(word) + suffix + r'\b', low):
            continue
        context = CONTEXTUAL_TERMS.get(word)
        if context and not re.search(context, low):
            continue
        hits.append(word)
    return hits


def explicit_wire_origin(item):
    explicit = str(item.get('sourceOrigin') or item.get('wireService') or '').strip().lower()
    signals = item.get('storySignals') or {}
    if not isinstance(signals, dict):
        signals = {}
    author = str(item.get('author') or item.get('byline') or item.get('wireOrigin') or item.get('originalPublisher') or signals.get('wireOrigin') or '').strip().lower()
    if explicit in WIRE_NAMES or explicit in WIRE_NAMES.values():
        return WIRE_NAMES.get(explicit, explicit)
    if author in WIRE_NAMES:
        return WIRE_NAMES[author]
    credit = re.search(POLICY['wireByline'], author, re.I) or re.search(POLICY['wireSummaryPrefix'], item.get('summary') or item.get('description') or '', re.I)
    if credit:
        return WIRE_NAMES.get(credit.group(1).lower(), '')
    credit = WIRE_CREDIT.search(f"{item.get('title') or item.get('headline') or ''} {item.get('summary') or item.get('description') or ''}")
    if credit:
        return WIRE_NAMES.get(credit.group('wire').lower(), '')
    return ''


def source_origin(item):
    credit = explicit_wire_origin(item)
    if credit:
        return credit
    if re.search(POLICY['unattributedWire'], item.get('summary') or item.get('description') or '', re.I) or item.get('sourceDistributionType') == 'aggregator':
        return ''
    raw_family = story_source_family(item)
    family = POLICY['publisherAliases'].get(raw_family, raw_family)
    return family if not re.match(r'^(?:unknown(?:_.*)?|source|publisher|google_news|unattributed)$', family) else ''


def _distinct_sources(items):
    # Identical substantial copy is not independent corroboration, even where
    # the syndication credit is missing. Retain the articles for presentation.
    origins, copies, urls = set(), [], set()
    # Credited wire copies establish the origin ahead of inferred publishers.
    ranked = [(item, explicit_wire_origin(item), source_origin(item), item_url(item)) for item in items]
    ranked.sort(key=lambda row: (not row[1], not row[2], row[2], row[3]))
    for item, _, origin, url in ranked:
        copy = normalize_title(item.get('summary') or item.get('description') or '')
        if url and url in urls:
            continue
        tokens = copy.split()
        shingles = {' '.join(tokens[i:i+3]) for i in range(len(tokens)-2)}
        if len(tokens) >= 12 and any(len(shingles & other) / max(len(shingles), len(other), 1) >= 0.8 for other in copies):
            continue
        if url:
            urls.add(url)
        if len(tokens) >= 12:
            copies.append(shingles)
        if origin:
            origins.add(origin)
    return origins


def publication_time(value):
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        return 0
    raw = str(value).strip()
    if isinstance(value, (int, float)) or re.fullmatch(r'[0-9]+(?:\.[0-9]+)?', raw):
        try:
            n = float(raw)
            return int(n * 1000 if n < 10000000000 else n) if math.isfinite(n) and n > 0 else 0
        except (ValueError, OverflowError):
            return 0
    if not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?(?:Z|[+-][0-9]{2}:[0-9]{2})', raw):
        return 0
    try:
        if not raw.endswith('Z') and (int(raw[-5:-3]) > 23 or int(raw[-2:]) > 59):
            return 0
        parsed = datetime.fromisoformat(raw.replace('Z', '+00:00'))
        delta = parsed - datetime(1970, 1, 1, tzinfo=timezone.utc)
        stamp = delta.days * 86_400_000 + delta.seconds * 1000 + delta.microseconds // 1000
        return max(0, stamp)
    except (ValueError, OverflowError, OSError):
        return 0


def eligible_publication(item, now_ms):
    stamp = publication_time(item.get('publishedAt'))
    provenances = [str(item.get(key) or '').strip().lower().replace('-', '_') for key in ('publishedAtSource', 'timestampSource')]
    confidences = [str(item.get(key) or '').strip().lower() for key in ('timestampConfidence', 'publishedAtConfidence')]
    return (0 < stamp <= now_ms and now_ms - stamp <= SEVERITY_MAX_AGE_MS
            and not any(v in POLICY['lowConfidence'] for v in confidences)
            and not any(v in POLICY['invalidProvenance'] for v in provenances))


def event_text(item):
    return f"{item.get('title') or item.get('headline') or ''} {item.get('summary') or item.get('description') or ''}"


def event_report(item):
    text = event_text(item)
    return not (NON_EVENT_CONTEXT.search(text) or NON_EVENT_HEADLINE.search(item.get('title') or item.get('headline') or '') or ENTERTAINMENT_GUARD.search(text))


def item_url(item):
    return canonical_news_url(item.get('canonicalUrl') or item.get('canonical_url') or item.get('url') or item.get('link')) or ''


def event_order(item):
    return (-publication_time(item.get('publishedAt')), normalize_title(item.get('title') or item.get('headline') or ''), str(item.get('sourceGroup') or '').strip().lower(), item_url(item), str(item.get('id') or ''))


@lru_cache(maxsize=4096)
def event_tokens(title):
    # Normalize reporting verb variants without conflating event subjects.
    aliases = POLICY['eventAliases']
    return frozenset(aliases.get(word, word) for word in significant_tokens(title))


# Name anchors recover paraphrases with different headlines. Require an
# event-action family AND shared headline context; a person alone is not an event.
NAME_PAIR = re.compile(r"\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}\b")
ANCHOR_EXCLUSIONS = set(POLICY['anchorExclusions'])
FATAL_ACTION = re.compile(POLICY['fatalAction'], re.I)
INCIDENT_ACTION = re.compile(POLICY['namedIncidentAction'], re.I)
def name_anchors(item):
    text=event_text(item)
    return {name.lower() for name in NAME_PAIR.findall(text)} - ANCHOR_EXCLUSIONS
def name_skeleton(name):
    return ' '.join(part for word in name.split(' ') if len(part := re.sub('[aeiou]', '', word)) >= 2)


def shared_named_event(a,b,left,right,span):
    names_a, names_b = name_anchors(a), name_anchors(b)
    text_a=event_text(a)
    text_b=event_text(b)
    context=(left&right)-set(POLICY['genericEventTokens'])
    fatal = bool(FATAL_ACTION.search(text_a) and FATAL_ACTION.search(text_b))
    skeletons_a = {value for name in names_a if ' ' in (value := name_skeleton(name))}
    skeletons_b = {value for name in names_b if ' ' in (value := name_skeleton(name))}
    exact = any(context.isdisjoint(name.split()) for name in names_a & names_b)
    if fatal and ((len(context) >= 2 and exact) or (len(context) >= 3 and skeletons_a & skeletons_b)):
        return True
    if span > VELOCITY_WINDOW_MS or not names_a & names_b:
        return False
    return (len(context)>=2 and fatal) or (len(context)>=4 and bool(INCIDENT_ACTION.search(text_a) and INCIDENT_ACTION.search(text_b)))

def same_event(a, b):
    # Reject inexpensive time, location and lexical negatives before
    # canonical URL comparison. No change to positive match policy.
    for key in ('eventDate', 'eventStartAt', 'city'):
        if a.get(key) and b.get(key) and a[key] != b[key]:
            return False
    span = abs(publication_time(a.get('publishedAt')) - publication_time(b.get('publishedAt')))
    if span > POLICY['namedFatalMaxAgeMs']:
        return False
    left = event_tokens(a.get('title') or a.get('headline') or '')
    right = event_tokens(b.get('title') or b.get('headline') or '')
    common = left & right
    if len(common) < 2:
        return False
    lexical = (span <= VELOCITY_WINDOW_MS and len(common) >= SHARED_TOKEN_THRESHOLD
               and len(common) / max(1, len(left | right)) >= MIN_TITLE_SIMILARITY)
    if not lexical and not shared_named_event(a, b, left, right, span):
        return False
    ua, ub = item_url(a), item_url(b)
    if ua and ub and ua != ub:
        x, y = urlsplit(ua), urlsplit(ub)
        if (x.scheme, x.netloc) == (y.scheme, y.netloc):
            if x.path == y.path and x.query != y.query:
                return False
            if x.path != y.path and x.path.lower() == y.path.lower():
                return False
    return True


def cluster_stories(stories):
    # Deterministic newest-first complete-link clusters avoid topic chaining.
    clusters = []
    for story in sorted(stories, key=event_order):
        for cluster in clusters:
            if all(same_event(member, story) for member in cluster):
                cluster.append(story)
                break
        else:
            clusters.append([story])
    return clusters


# ── Verdict ───────────────────────────────────────────────────────────────────
def decide_breaking(cluster, now_ms):
    items = sorted((item for item in cluster if eligible_publication(item, now_ms) and event_report(item)), key=event_order)
    if not items:
        return {'isBreaking': False, 'breakingScore': 0, 'reasons': [], 'sourceCount': 0, 'sources': [], 'firstSeen': None}
    first_seen = publication_time(items[-1].get('publishedAt'))
    last_seen = publication_time(items[0].get('publishedAt'))
    age_ms = max(0, now_ms - last_seen)
    sources = _distinct_sources(items)
    source_count = len(sources)
    reasons = []
    score = 0.0
    if (source_count >= MIN_SOURCES and last_seen - first_seen <= VELOCITY_WINDOW_MS
            and all(same_event(a, b) for index, a in enumerate(items) for b in items[index+1:])):
        reasons.append('multi_source_velocity')
        score += min(source_count, 5) * 1.0
    hit_count = max(len(severity_hits(event_text(item))) for item in items)
    if hit_count:
        reasons.append('severity_lexicon')
        score += min(hit_count, 4) * 1.5

    # Recency bonus — newer stories rank higher within the breaking set.
    score = score + max(0.0, 1.0 - (age_ms / (12 * H_MS))) if reasons else 0.0

    return {
        'isBreaking': bool(reasons),
        'breakingScore': int(score * 1000 + 0.5) / 1000,
        'reasons': reasons,
        'sourceCount': source_count,
        'sources': sorted(sources),
        'firstSeen': first_seen,
    }


def build_breaking_items(stories, now_ms):
    """Cluster -> flag -> emit a ranked, capped list of breaking items."""
    breaking = []
    for cluster in cluster_stories(item for item in stories if eligible_publication(item, now_ms)):
        verdict = decide_breaking(cluster, now_ms)
        if not verdict['isBreaking']:
            continue
        rep = min((item for item in cluster if event_report(item)), key=event_order)
        item = dict(rep)
        item.update({
            'publishedAt': publication_time(rep.get('publishedAt')),
            'isBreaking': True,
            'breakingScore': verdict['breakingScore'],
            'breakingReasons': verdict['reasons'],
            'sourceCount': verdict['sourceCount'],
            'allSources': verdict['sources'],
            'firstSeen': verdict['firstSeen'],
            # Bounded, linkable original cluster members. No ranking fields are
            # rewritten; old snapshots remain valid without this optional field.
            'newsEvidenceRows': [
                {k: row[k] for k in (
                    'url', 'link', 'title', 'headline', 'source', 'sourceGroup',
                    'sourceOrigin', 'wireService', 'wireOrigin', 'author', 'byline',
                    'originalPublisher', 'sourceDistributionType', 'publishedAt',
                    'publishedAtSource', 'timestampConfidence', 'status', 'city',
                    'eventDate', 'eventStartAt'
                ) if k in row} | {
                    'summary': str(row.get('summary') or row.get('description') or '')[:600]
                }
                for row in sorted(cluster, key=event_order)[:16]
                if row.get('url') or row.get('link')
            ],
        })
        breaking.append(item)

    breaking.sort(
        key=lambda x: (x.get('breakingScore', 0), x.get('publishedAt', 0)),
        reverse=True,
    )
    return breaking[:MAX_BREAKING]
