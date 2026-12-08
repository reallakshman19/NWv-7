import { sanitizeHtmlText } from '../utils/htmlText.js';

const attribution = /(?<speaker>[\p{Lu}][\p{L}'’.-]*(?:\s+[\p{L}'’.-]+){0,6}?)\s+(?<verb>said|says|argued|argues|countered|counters|objected|objects|disputed|disputes|attributed|attributes|pointed|points)\s+(?<claim>[^.!?]+)/u.source;
const contrast = new RegExp(/(?:[,;.!?]\s+|\s+)(?:[Bb]ut|[Hh]owever,?|[Bb]y contrast,?|[Ii]nstead,?|[Ww]hereas|[Ii]n response,?)\s+/.source + attribution, 'gu');
const standalone = new RegExp('^' + attribution, 'u');
const challenge = /^(counter|object|disput)/i;
const alternative = /^(attribut|point)/i;
// A discourse marker alone can introduce a new fact rather than a different position.
const distinctClaim = /\b(?:because|due to|rather than|instead of|not|never|unlikely|wrong|overstate[ds]?|understate[ds]?)\b/i;
const editorialVerb = /^(argu|counter|object|disput|attribut|point)/i;
const unnamed = /^(?:he|she|they|it|we|a |an |officials\b|critics\b|experts\b|sources\b|some\b|one\b|the (?:report|statement|article|release|group|official|minister|agency|company)$)/i;
const terms = s => new Set(s.toLowerCase().match(/[\p{L}]{4,}/gu) || []);
const generic = new Set('said says argue argued according about after before because could would should their there these those which while where another being will that this have were from into also with over more'.split(' '));
const overlap = (a, b) => {
  const right = terms(b);
  return [...terms(a)].filter(w => !generic.has(w) && right.has(w)).length;
};
const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const claimKey = s => norm(s).replace(/^that /, '');
const excerpt = s => {
  const words = s.trim().split(/\s+/);
  return words.slice(0, 22).join(' ') + (words.length > 22 ? '…' : '');
};

export function findAttributedViews(row, article, primary) {
  if (article.type === 'Publisher correction') return [];
  const feedText = sanitizeHtmlText(row.summary || row.description || row.excerpt, { maxLength: 600 }).trim();
  if (!feedText || norm(feedText) === norm(article.title)) return [];
  const ownClaim = standalone.exec(feedText);
  const first = primary ? standalone.exec(primary) : null;
  const results = [];
  for (const match of feedText.matchAll(contrast)) {
    const before = feedText.slice(0, match.index);
    const base = standalone.exec(before);
    if (!base || overlap(base.groups.claim, article.title) === 0 || overlap(base.groups.claim, match.groups.claim) === 0) continue;
    if (editorialVerb.test(match.groups.verb) || distinctClaim.test(match.groups.claim)) {
      results.push(makeView(match, base.groups, article));
    }
  }
  if (first && ownClaim && (challenge.test(ownClaim.groups.verb) || alternative.test(ownClaim.groups.verb))
      && overlap(ownClaim.groups.claim, first.groups.claim) >= 2) {
    results.push(makeView(ownClaim, first.groups, article));
  }
  return results.filter(Boolean);
}

function makeView(match, base, article) {
  const { speaker, verb, claim } = match.groups;
  if (unnamed.test(speaker) || norm(speaker) === norm(base.speaker) || claimKey(claim) === claimKey(base.claim)
      || claim.trim().split(/\s+/).length < 4) return null;
  return {
    speaker, type: challenge.test(verb) ? 'Objection' : 'Alternative view',
    context: excerpt(base.claim),
    excerpt: excerpt(match[0].trim().replace(/^[,;.!?]\s*/, '')),
    url: article.url, title: article.title, source: article.source,
    key: norm(speaker) + ' ' + claimKey(claim),
  };
}
