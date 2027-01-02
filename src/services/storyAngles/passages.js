// The publisher's own words, cut into the passages that can each say something else.
import { storyText } from './text.js';

const sentences = text => text.split(/(?<=[.!?]["']?)(?<!\b(?:Mr|Mrs|Ms|Dr|St|No|Jr|Sr|Gen|Lt|Col|Rs|Sen|Rep|Gov|\p{Lu})\.)\s+(?=["'\p{Lu}])|\s*(?:;(?!\s+(?:says?|warns?|calls?|urges?|vows?|slams?|demands?|hails?|deems?|rejects?|denies)\b)|\|)\s+/u).map(part => part.trim()).filter(part => /\p{L}{2}/u.test(part));

/** { title, summary, passages: [{ text, where }] }. A cut-off last sentence is kept as it is: it is still their wording. */
export function readPassages(report) {
  const { title, summary } = Object.fromEntries(Object.entries(storyText(report)).map(([name, text]) => [name, text.replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/\s+/g, ' ')]));
  // "MUSCAT: ..." and "The post ... appeared first on ..." are no statement.
  const body = summary.replace(/^(?:\p{Lu}[\p{L}'-]*[ ,]*){1,4}(?:\s*[([][^)\]]*[)\]])?(?:\s*[:—]|\s+[–-]+)[\s—–-]*(?=\p{Lu})/u, '').replace(/\bThe post .*$/, '').replace(/\bRead more.*$/i, '');
  return { title, summary: body, passages: [...sentences(title).map(text => ({ text, where: 'headline' })), ...sentences(body).map(text => ({ text, where: 'summary' }))] };
}

const WORD = /[\p{L}\p{N}][\p{L}\p{N}'.&-]*/gu;
export const wordsOf = text => (String(text || '').match(WORD) || []).map(word => word.replace(/'s$|[.'-]+$/gi, ''));
/** Headlines With Every Word Like This say nothing about what is a name. */
export const isTitleCase = text => { const long = wordsOf(text).filter(word => word.length > 3 && /\p{L}/u.test(word)); return long.length > 2 && long.filter(word => /^\p{Lu}/u.test(word)).length / long.length > 0.8; };
