// Text helpers and the small pattern language of the settings file.
// The same as storyRanking/text.js, which must not be used by the app before its ranking is connected.
// When it is, this file goes and both read one.

const ENTITIES = { nbsp: ' ', ndash: '–', mdash: '—', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', hellip: '…' };

/** Plain text of a title or summary: entities decoded, markup and doubled spaces removed. */
export function cleanText(value) {
  return String(value ?? '')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, name) => {
      if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? entity;
      const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    })
    .replace(/<[^>]+>/g, ' ').replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();
}

/** Google News puts the publisher at the end: "Headline - The Times of India". */
export function storyText(story = {}) {
  let title = cleanText(story.title || story.headline);
  let summary = cleanText(story.summary || story.description);
  if (/news\.google\.|google news/i.test(`${story.url || ''} ${story.source || ''}`)) {
    // Title: "Headline - Publisher". Summary: the headline again, then the publisher, which is no place: "The Times of India".
    const publisher = /\s[-–|]\s+([^–|]{2,60})$/.exec(title)?.[1];
    if (publisher && summary.toLowerCase().endsWith(publisher.toLowerCase())) title = title.slice(0, -publisher.length).replace(/\s+[-–|]\s*$/, '');
    summary = '';
  }
  // Some feeds repeat the headline as the summary.
  if (summary.toLowerCase().startsWith(title.toLowerCase().slice(0, 40))) summary = summary.slice(title.length).replace(/^[\s.:|-]+/, '');
  return { title, summary };
}

const escape = text => text.replace(/[.+?^${}()[\]\\/]/g, '\\$&');
const LEFT = '(?<![\\p{L}\\p{N}])';
const RIGHT = '(?![\\p{L}\\p{N}])';

/**
 * One wording from a settings file, as a regular expression.
 *   crash*            any ending: crash, crashes, crashed
 *   (bus|car|truck)   one of these words
 *   ...               up to six words in between
 *   ^ at the start    only at the start of the headline
 *   # a number, in digits or words
 *   re: at the start  the rest is a plain regular expression, for what the signs above cannot say
 */
export function compileWording(wording) {
  const source = String(wording).trim();
  if (source.startsWith('re:')) return new RegExp(source.slice(3).trim(), 'iu');
  const anchored = source.startsWith('^');
  const parts = (anchored ? source.slice(1) : source).trim().split(/\s+/);
  let pattern = '';
  let gap = '';
  for (const part of parts) {
    if (part === '...') { gap = "(?:[^\\p{L}\\p{N}.!?;]+|\\.(?=\\p{L}))(?:[\\p{L}\\p{N}][\\p{L}\\p{N}'’.,&-]*[^\\p{L}\\p{N}!?;]+){0,6}?"; continue; }
    const body = escape(part).replace(/\\\(/g, '(?:').replace(/\\\)/g, ')').replace(/\*/g, "[\\p{L}'’-]*").replace(/_/g, '[\\s-]*').replace(/#/g, NUMBER_SOURCE);
    pattern += (pattern ? gap || "[^\\p{L}\\p{N}!?;]+" : '') + body;
    gap = '';
  }
  return new RegExp(`${anchored ? '^[^\\p{L}\\p{N}]*' : LEFT}${pattern}${RIGHT}`, 'iu');
}

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, dozen: 12, dozens: 24, scores: 40, hundreds: 200, thousands: 2000 };
const NUMBER_SOURCE = `(?:\\d{1,3}(?:,\\d{2,3})+|\\d{1,6}|${Object.keys(NUMBER_WORDS).join('|')})`;

const cache = new Map();
/** The first wording of a list that fits, or null: { wording, text, index }. */
export function firstWording(list, text) {
  for (const wording of list || []) {
    if (!cache.has(wording)) cache.set(wording, compileWording(wording));
    const found = cache.get(wording).exec(text);
    if (found) return { wording, text: found[0].trim(), index: found.index };
  }
  return null;
}
