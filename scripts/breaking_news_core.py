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

H_MS = 3_600_000

# ── Tunables ──────────────────────────────────────────────────────────────────
MIN_SOURCES = 2                        # distinct source groups for velocity trigger
VELOCITY_WINDOW_MS = 90 * 60 * 1000    # co-reporting must fall within 90 min
SEVERITY_MAX_AGE_MS = 6 * H_MS         # severity trigger only for stories < 6 h old
SHARED_TOKEN_THRESHOLD = 4             # event corroboration, not a shared topic
MIN_TITLE_SIMILARITY = 0.60
MAX_BREAKING = 8                       # cap emitted breaking items

SEVERITY_TERMS = [
    'kill', 'killed', 'dead', 'death toll', 'casualt', 'injured', 'wounded',
    'strike', 'airstrike', 'missile', 'drone attack', 'attack', 'explosion',
    'blast', 'bombing', 'shooting', 'gunman', 'hostage',
    'earthquake', 'tsunami', 'cyclone', 'hurricane', 'flood', 'wildfire', 'landslide',
    'evacuat', 'state of emergency', 'lockdown', 'outbreak', 'pandemic',
    'invasion', 'ceasefire', 'coup', 'assassinat', ' war ',
    'resigns', 'resignation', 'impeach', 'verdict', 'arrested',
    'crash', 'derail', 'collapse',
    'recession', 'market crash', 'default', 'bankrupt',
]

STOPWORDS = {
    'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have',
    'in', 'is', 'it', 'its', 'of', 'on', 'or', 'that', 'the', 'to', 'was', 'were',
    'will', 'with', 'after', 'over', 'amid', 'says', 'say', 'new', 'live', 'latest',
    'update', 'updates', 'breaking', 'report', 'reports', 'watch', 'video', 'news',
}

# 'war' is a severity signal but also appears in entertainment IP titles
# ("God of War", "Call of Duty", "State of Play"). Guard that false-positive class.
ENTERTAINMENT_GUARD = re.compile(
    r'\b(god of war|call of duty|state of play|gameplay|trailer|teaser|'
    r'box office|web series|season \d|episode \d|streaming|ott release)\b',
    re.IGNORECASE,
)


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
CONTEXTUAL_TERMS = {
    'strike': r'\b(?:air|military|missile|drone|rocket|workers?|union|rail|doctors?|airport|nationwide)\b',
    'attack': r'\b(?:military|missile|drone|armed|terror|gun|knife|bomb|killed|injured|cyber)\b',
    'default': r'\b(?:debt|loan|bond|payment|creditor|sovereign|financial)\b',
    'crash': r'\b(?:bus|train|plane|aircraft|helicopter|car|truck|vehicle|market|stock|fatal|killed|injured)\b',
    'collapse': r'\b(?:building|buildings|bridge|mine|roof|government|bank|killed|injured)\b',
    'blast': r'\b(?:bomb|explosion|gas|factory|killed|injured|fatal)\b',
    'arrested': r'\b(?:murder|manslaughter|terrorism|terrorist|fatal|death|dies|killed|hostage|kidnap\w*|shooting|minister|president|major corruption|mass fraud)\b',
}
NON_EVENT_CONTEXT = re.compile(r'\b(?:anniversary|on this day|years? ago|(?:one|two|three|four|five|ten|\d+) years? (?:on|later)|retrospective|historical review|death hoax|looking back)\b', re.I)
WIRE_CREDIT = re.compile(r'(?:\bby\s+|\bvia\s+|\bsource:\s*|\bcredit:\s*|\()(?P<wire>reuters|associated press|agence france-presse|afp|press trust of india|pti|ap)(?:\b|\))', re.I)
WIRE_NAMES = {'ap':'associated_press','associated press':'associated_press','afp':'afp','agence france-presse':'afp','pti':'pti','press trust of india':'pti','reuters':'reuters'}


def severity_hits(text):
    low = (text or '').lower()
    # Figurative uses must not supply actual conflict severity.
    low = re.sub(r'\b(?:war of words|price war|bidding war|tug of war|culture war|star wars)\b', ' ', low)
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
    author = str(item.get('author') or '').strip().lower()
    if explicit or author in WIRE_NAMES:
        return WIRE_NAMES.get(explicit or author, explicit or author)
    credit = WIRE_CREDIT.search(f"{item.get('title','')} {item.get('summary','')}")
    if credit:
        return WIRE_NAMES[credit.group('wire').lower()]
    source = str(item.get('sourceGroup') or item.get('source') or '').strip().lower()
    return WIRE_NAMES.get(source, source) if source not in ('unknown', 'google_news', 'google news') else ''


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
    provenance = str(item.get('publishedAtSource') or '').lower().replace('-', '_')
    return (isinstance(stamp, (int, float)) and not isinstance(stamp, bool)
            and 0 < stamp <= now_ms and now_ms - stamp <= SEVERITY_MAX_AGE_MS
            and str(item.get('timestampConfidence') or '').lower() != 'low'
            and provenance not in ('missing','invalid','unknown','fetch_time_fallback','updated','feed_updated','first_seen','discovery'))


def event_tokens(title):
    # Normalize reporting verb variants without conflating event subjects.
    aliases = {'hit':'impact','hits':'impact','hitting':'impact','strikes':'impact','struck':'impact'}
    return {aliases.get(word, word) for word in significant_tokens(title)}


# Name anchors recover paraphrases with different headlines. Require an
# event-action family AND shared headline context; a person alone is not an event.
NAME_PAIR = re.compile(r"\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}\b")
ANCHOR_EXCLUSIONS = {'prime minister','president elect','united states','united nations','white house','national assembly','supreme court','new delhi','middle east','world health','breaking news','associated press','press trust'}
FATAL_ACTION = re.compile(r'\b(?:kill(?:s|ed|ing)?|assassinat\w*|death|dead|dies|died)\b',re.I)
def name_anchors(item):
    text=f"{item.get('title','')} {item.get('summary','')}"
    return {name.lower() for name in NAME_PAIR.findall(text)} - ANCHOR_EXCLUSIONS
def shared_named_event(a,b,left,right):
    if not (name_anchors(a)&name_anchors(b)): return False
    text_a=f"{a.get('title','')} {a.get('summary','')}"
    text_b=f"{b.get('title','')} {b.get('summary','')}"
    context=(left&right)-{'kill','kills','killed','dead','death','dies','died','strike','impact','chief','commander'}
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
