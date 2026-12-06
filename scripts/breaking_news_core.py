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
from pathlib import Path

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


def source_origin(item):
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
    credit = WIRE_CREDIT.search(f"{item.get('title','')} {item.get('summary','')}")
    if credit:
        return WIRE_NAMES.get(credit.group('wire').lower(), '')
    if re.search(POLICY['unattributedWire'], item.get('summary') or item.get('description') or '', re.I) or item.get('sourceDistributionType') == 'aggregator':
        return ''
    source = re.sub(r'[^a-z0-9]+', '_', str(item.get('sourceGroup') or item.get('source') or '').strip().lower()).strip('_')
    if re.match(r'^(?:google_news|googlenews)(?:_|$)', source):
        return ''
    family = POLICY['publisherAliases'].get(source, source)
    return WIRE_NAMES.get(family, family) if not re.match(r'^(?:unknown(?:_.*)?|source|publisher|unattributed)$', family) else ''


def _distinct_sources(items):
    # Identical substantial copy is not independent corroboration, even where
    # the syndication credit is missing. Retain the articles for presentation.
    origins, copies = set(), set()
    for item in items:
        origin = source_origin(item)
        copy = normalize_title(item.get('summary', ''))
        if len(copy.split()) >= 12 and copy in copies:
            continue
        if len(copy.split()) >= 12:
            copies.add(copy)
        if origin:
            origins.add(origin)
    return origins


def eligible_publication(item, now_ms):
    stamp = item.get('publishedAt')
    provenance = str(item.get('publishedAtSource') or item.get('timestampSource') or '').lower().replace('-', '_')
    return (isinstance(stamp, (int, float)) and not isinstance(stamp, bool)
            and 0 < stamp <= now_ms and now_ms - stamp <= SEVERITY_MAX_AGE_MS
            and str(item.get('timestampConfidence') or item.get('publishedAtConfidence') or '').lower() not in POLICY['lowConfidence']
            and provenance not in POLICY['invalidProvenance'])


def event_tokens(title):
    # Normalize reporting verb variants without conflating event subjects.
    aliases = POLICY['eventAliases']
    return {aliases.get(word, word) for word in significant_tokens(title)}


# Name anchors recover paraphrases with different headlines. Require an
# event-action family AND shared headline context; a person alone is not an event.
NAME_PAIR = re.compile(r"\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}\b")
ANCHOR_EXCLUSIONS = set(POLICY['anchorExclusions'])
FATAL_ACTION = re.compile(POLICY['fatalAction'], re.I)
def name_anchors(item):
    text=f"{item.get('title','')} {item.get('summary','')}"
    return {name.lower() for name in NAME_PAIR.findall(text)} - ANCHOR_EXCLUSIONS
def shared_named_event(a,b,left,right):
    if not (name_anchors(a)&name_anchors(b)): return False
    text_a=f"{a.get('title','')} {a.get('summary','')}"
    text_b=f"{b.get('title','')} {b.get('summary','')}"
    context=(left&right)-set(POLICY['genericEventTokens'])
    return len(context)>=2 and bool(FATAL_ACTION.search(text_a) and FATAL_ACTION.search(text_b))

def same_event(a, b):
    # Existing breaking engine, stricter overlap and temporal correlation.
    # Explicit conflicting event dates/locations cannot corroborate each other.
    for key in ('eventDate', 'eventStartAt', 'city'):
        if a.get(key) and b.get(key) and a[key] != b[key]:
            return False
    if abs((a.get('publishedAt') or 0) - (b.get('publishedAt') or 0)) > VELOCITY_WINDOW_MS:
        return False
    left, right = event_tokens(a.get('title', '')), event_tokens(b.get('title', ''))
    common = left & right
    return (len(common) >= SHARED_TOKEN_THRESHOLD
            and len(common) / max(1, len(left | right)) >= MIN_TITLE_SIMILARITY) or shared_named_event(a,b,left,right)


def cluster_stories(stories):
    # Deterministic newest-first complete-link clusters avoid topic chaining.
    clusters = []
    for story in sorted(stories, key=lambda x: (-(x.get('publishedAt') or 0), normalize_title(x.get('title','')), str(x.get('sourceGroup','')))):
        for cluster in clusters:
            if all(same_event(member, story) for member in cluster):
                cluster.append(story)
                break
        else:
            clusters.append([story])
    return clusters


# ── Verdict ───────────────────────────────────────────────────────────────────
def decide_breaking(cluster, now_ms):
    items = sorted((item for item in cluster if eligible_publication(item, now_ms)), key=lambda x: x.get('publishedAt', 0), reverse=True)
    if not items:
        return {'isBreaking': False, 'breakingScore': 0, 'reasons': [], 'sourceCount': 0, 'sources': [], 'firstSeen': None}
    rep = items[0]
    text = f"{rep.get('title', '')} {rep.get('summary', '')}"

    pub_times = [i.get('publishedAt', 0) for i in items if i.get('publishedAt')]
    first_seen = min(pub_times) if pub_times else now_ms
    last_seen = max(pub_times) if pub_times else now_ms
    age_ms = max(0, now_ms - last_seen)

    sources = _distinct_sources(items)
    source_count = len(sources)

    reasons = []
    score = 0.0

    # Trigger A — multi-source velocity
    span_ms = last_seen - first_seen if last_seen > first_seen else 0
    if (source_count >= MIN_SOURCES and span_ms <= VELOCITY_WINDOW_MS
            and all(same_event(a, b) for index, a in enumerate(items) for b in items[index+1:])
            and not NON_EVENT_CONTEXT.search(text) and not ENTERTAINMENT_GUARD.search(text)):
        reasons.append('multi_source_velocity')
        score += min(source_count, 5) * 1.0

    # Trigger B — severity lexicon (recent + not an entertainment title)
    hits = severity_hits(text)
    if hits and age_ms <= SEVERITY_MAX_AGE_MS and not ENTERTAINMENT_GUARD.search(text) and not NON_EVENT_CONTEXT.search(text):
        reasons.append('severity_lexicon')
        score += min(len(hits), 4) * 1.5

    # Recency bonus — newer stories rank higher within the breaking set.
    score += max(0.0, 1.0 - (age_ms / (12 * H_MS)))

    return {
        'isBreaking': bool(reasons),
        'breakingScore': round(score, 3),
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
        rep = sorted(cluster, key=lambda x: x.get('publishedAt', 0), reverse=True)[0]
        item = dict(rep)
        item.update({
            'isBreaking': True,
            'breakingScore': verdict['breakingScore'],
            'breakingReasons': verdict['reasons'],
            'sourceCount': verdict['sourceCount'],
            'allSources': verdict['sources'],
            'firstSeen': verdict['firstSeen'],
        })
        breaking.append(item)

    breaking.sort(
        key=lambda x: (x.get('breakingScore', 0), x.get('publishedAt', 0)),
        reverse=True,
    )
    return breaking[:MAX_BREAKING]
, family) else ''


def _distinct_sources(items):
    # Identical substantial copy is not independent corroboration, even where
    # the syndication credit is missing. Retain the articles for presentation.
    origins, copies = set(), set()
    for item in items:
        origin = source_origin(item)
        copy = normalize_title(item.get('summary', ''))
        if len(copy.split()) >= 12 and copy in copies:
            continue
        if len(copy.split()) >= 12:
            copies.add(copy)
        if origin:
            origins.add(origin)
    return origins


def eligible_publication(item, now_ms):
    stamp = item.get('publishedAt')
    provenance = str(item.get('publishedAtSource') or item.get('timestampSource') or '').lower().replace('-', '_')
    return (isinstance(stamp, (int, float)) and not isinstance(stamp, bool)
            and 0 < stamp <= now_ms and now_ms - stamp <= SEVERITY_MAX_AGE_MS
            and str(item.get('timestampConfidence') or item.get('publishedAtConfidence') or '').lower() not in POLICY['lowConfidence']
            and provenance not in POLICY['invalidProvenance'])


def event_tokens(title):
    # Normalize reporting verb variants without conflating event subjects.
    aliases = POLICY['eventAliases']
    return {aliases.get(word, word) for word in significant_tokens(title)}


# Name anchors recover paraphrases with different headlines. Require an
# event-action family AND shared headline context; a person alone is not an event.
NAME_PAIR = re.compile(r"\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}\b")
ANCHOR_EXCLUSIONS = set(POLICY['anchorExclusions'])
FATAL_ACTION = re.compile(POLICY['fatalAction'], re.I)
def name_anchors(item):
    text=f"{item.get('title','')} {item.get('summary','')}"
    return {name.lower() for name in NAME_PAIR.findall(text)} - ANCHOR_EXCLUSIONS
def shared_named_event(a,b,left,right):
    if not (name_anchors(a)&name_anchors(b)): return False
    text_a=f"{a.get('title','')} {a.get('summary','')}"
    text_b=f"{b.get('title','')} {b.get('summary','')}"
    context=(left&right)-set(POLICY['genericEventTokens'])
    return len(context)>=2 and bool(FATAL_ACTION.search(text_a) and FATAL_ACTION.search(text_b))

def same_event(a, b):
    # Existing breaking engine, stricter overlap and temporal correlation.
    # Explicit conflicting event dates/locations cannot corroborate each other.
    for key in ('eventDate', 'eventStartAt', 'city'):
        if a.get(key) and b.get(key) and a[key] != b[key]:
            return False
    if abs((a.get('publishedAt') or 0) - (b.get('publishedAt') or 0)) > VELOCITY_WINDOW_MS:
        return False
    left, right = event_tokens(a.get('title', '')), event_tokens(b.get('title', ''))
    common = left & right
    return (len(common) >= SHARED_TOKEN_THRESHOLD
            and len(common) / max(1, len(left | right)) >= MIN_TITLE_SIMILARITY) or shared_named_event(a,b,left,right)


def cluster_stories(stories):
    # Deterministic newest-first complete-link clusters avoid topic chaining.
    clusters = []
    for story in sorted(stories, key=lambda x: (-(x.get('publishedAt') or 0), normalize_title(x.get('title','')), str(x.get('sourceGroup','')))):
        for cluster in clusters:
            if all(same_event(member, story) for member in cluster):
                cluster.append(story)
                break
        else:
            clusters.append([story])
    return clusters


# ── Verdict ───────────────────────────────────────────────────────────────────
def decide_breaking(cluster, now_ms):
    items = sorted((item for item in cluster if eligible_publication(item, now_ms)), key=lambda x: x.get('publishedAt', 0), reverse=True)
    if not items:
        return {'isBreaking': False, 'breakingScore': 0, 'reasons': [], 'sourceCount': 0, 'sources': [], 'firstSeen': None}
    rep = items[0]
    text = f"{rep.get('title', '')} {rep.get('summary', '')}"

    pub_times = [i.get('publishedAt', 0) for i in items if i.get('publishedAt')]
    first_seen = min(pub_times) if pub_times else now_ms
    last_seen = max(pub_times) if pub_times else now_ms
    age_ms = max(0, now_ms - last_seen)

    sources = _distinct_sources(items)
    source_count = len(sources)

    reasons = []
    score = 0.0

    # Trigger A — multi-source velocity
    span_ms = last_seen - first_seen if last_seen > first_seen else 0
    if (source_count >= MIN_SOURCES and span_ms <= VELOCITY_WINDOW_MS
            and all(same_event(a, b) for index, a in enumerate(items) for b in items[index+1:])
            and not NON_EVENT_CONTEXT.search(text) and not ENTERTAINMENT_GUARD.search(text)):
        reasons.append('multi_source_velocity')
        score += min(source_count, 5) * 1.0

    # Trigger B — severity lexicon (recent + not an entertainment title)
    hits = severity_hits(text)
    if hits and age_ms <= SEVERITY_MAX_AGE_MS and not ENTERTAINMENT_GUARD.search(text) and not NON_EVENT_CONTEXT.search(text):
        reasons.append('severity_lexicon')
        score += min(len(hits), 4) * 1.5

    # Recency bonus — newer stories rank higher within the breaking set.
    score += max(0.0, 1.0 - (age_ms / (12 * H_MS)))

    return {
        'isBreaking': bool(reasons),
        'breakingScore': round(score, 3),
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
        rep = sorted(cluster, key=lambda x: x.get('publishedAt', 0), reverse=True)[0]
        item = dict(rep)
        item.update({
            'isBreaking': True,
            'breakingScore': verdict['breakingScore'],
            'breakingReasons': verdict['reasons'],
            'sourceCount': verdict['sourceCount'],
            'allSources': verdict['sources'],
            'firstSeen': verdict['firstSeen'],
        })
        breaking.append(item)

    breaking.sort(
        key=lambda x: (x.get('breakingScore', 0), x.get('publishedAt', 0)),
        reverse=True,
    )
    return breaking[:MAX_BREAKING]
