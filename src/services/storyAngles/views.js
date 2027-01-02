// Who takes a position, and which. Only a named speaker or body in the publisher's own words counts.
import settings from './settings/angles.json' with { type: 'json' };
import { isTitleCase, wordsOf } from './passages.js';

const UNNAMED = new Set(settings.unnamed);
const PARTIES = new Set(settings.parties);
const BODY = new RegExp(settings.bodies, 'i');
const SILENT = new RegExp(settings.notSpeakers, 'i');
// "Hasina enters India, calls for ...": the name ends where its first verb starts.
const DOING = new RegExp(`(?<![\\p{L}-])(?:${[...settings.stances.map(({ verbs }) => verbs), settings.notInName].join('|')})\\b`, 'iu');
const NOT_ALONE = new RegExp(settings.notAlone, 'i');
const NOT_AT_START = new RegExp(settings.notAtStart, 'i');
const ROLE = new RegExp(`^(?:${settings.roles})$`, 'i');
const INVESTIGATORS = new RegExp(settings.investigators, 'i');
const PUBLIC = new RegExp(settings.public.words, 'i');
const THREAT = new RegExp(settings.threat.words, 'i');
const GREETING = new RegExp(settings.greeting, 'i');
const NOUN_LIKE = new RegExp(settings.nounLike, 'i');
const CROWD = new RegExp(`^(?:${settings.demanding.groups.join('|')})$`, 'i');
const ONLY_TITLE = new RegExp(settings.onlyTitle, 'i');
const SAYING = new RegExp(`\\b(?:${settings.saying})\\b`, 'i');
const stances = settings.stances.map(({ id, label, verbs }) => ({ id, label, verb: new RegExp(`^(.{2,110}?)\\s+(?:also |has |have |had |on \\p{Lu}[\\p{L}]+day |strongly |again |publicly |later )?(?<![\\p{L}-])(${verbs})\\b(.*)$`, 'iu') }));
const ORDER = ['denies', 'warns', 'demands', 'against', 'for'];
const judgements = ORDER.filter(id => settings.judgement[id]).map(id => ({ id, words: new RegExp(settings.judgement[id], 'i') }));
export const stanceLabel = id => settings.stances.find(stance => stance.id === id)?.label || id;
export const oneName = word => settings.sameSpeaker[word.toLowerCase()] || word.toLowerCase();
/** "Mr. Trump" and "Donald Trump" */
export const sameSpeaker = (a, b) => { const [x, y] = [a, b].map(name => wordsOf(name).filter(word => /^\p{Lu}/u.test(word)).map(oneName)); return x.some(word => word.length > 2 && y.includes(word)) && (x.at(-1) === y.at(-1) || x.every(word => y.includes(word)) || y.every(word => x.includes(word))); };
const judge = text => judgements.find(({ words }) => words.test(text))?.id || null;
// "Iran accused of ...", "plan backed by ...", "denied bail": the named one receives, it does not speak.
const PASSIVE = /^(?:\s+(?:of|by|for|in|over|from|as|to|bail|entry|permission|visa|visas|access)\b|\s*$)/i;
const SPEECH_ACT = /^(?:object|warn|call|appeal|protest|walk|hit|lash|demand|insist|vow|den(?:y|ies)|threat)/i;
const VERBAL = /\b(?:is|are|was|were|has|have|had|will|would|to|after|when|if|that|who|which|by|because|during|amid|over|not|says?|said)\b/i;

/** The speaker's name, or '' when nobody is named. `lower`: words that the group's running text writes small. */
export function speakerIn(raw, { titleCase = false, lower = new Set() } = {}) {
  // "Hezbollah rejects the ceasefire as strikes kill four; demands ...": after the semicolon the first name goes on.
  if (/;\s*$/.test(raw)) { const first = DOING.exec(raw); return first?.index > 1 ? speakerIn(raw.slice(0, first.index), { titleCase, lower }) : ''; }
  // "Minutes before the announcement, Iran's supreme leader": the name stands after the last comma.
  if (NOT_AT_START.test(raw.trim())) { const name = /^.*,\s+((?:the )?\p{Lu}.*)$/u.exec(raw)?.[1]; if (name) return speakerIn(name, { titleCase, lower }); if (!/^(?:as|after|while|when|because|before|since)\s+(?:the )?\p{Lu}/iu.test(raw.trim()) || raw.includes(',')) return ''; }
  // "... after Trump blamed", "..., as Netanyahu vows": the speaker is who stands nearest before the verb.
  const nearest = raw.split(/\s(?:[Aa]fter|[Aa]s|[Ww]hile|[Ww]hen|[Bb]ecause|[Bb]efore|[Ss]ince|[Bb]ut)\s+(?=(?:the )?\p{Lu})/u);
  if (nearest.length > 1) return speakerIn(nearest.at(-1), { titleCase, lower });
  // "West Asia war LIVE: Bahrain", "'Blatant violation': Iran": the name stands after the colon.
  const text = raw.replace(/["“”]|^\s*'|(?<=\s)'|'(?=\s*$)/g, '').replace(/^.*:\s+/, '').replace(/^[\s,:;.–—-]+|[\s,:;–—-]+$|(?<!\b\p{Lu})\.+$/gu, '').replace(/^(?:why|how|what|when|where)\s+(?=(?:the )?\p{Lu})/iu, '').replace(/^(?:but|and|however|meanwhile|while|as|also|earlier),?\s+/i, '').replace(/^the\s+/i, '').replace(/^[^,]*\s[^,]*,\s+(?=\p{Lu}[\p{L}.]+\s+\p{Lu})/u, '').replace(/,\s.*$/, '').replace(/^the\s+/i, '').replace(/\s+(?:had|has|have|also|later|earlier|now|again|still)$/i, '').replace(/^(?:wife|husband|son|daughter|brother|sister)\s+(?=\p{Lu})/u, '')
    // "Goyal on the trade deal", "Annamalai's only message", "Ben Gvir wrote", "Rodríguez angrily"
    .replace(/(?<=\S)\s+(?:on|at|as|amid|during|after)\s.*$/i, '').replace(/\s+in an?\s.*$/i, '').replace(/'s\s+(?:[\p{L}-]+\s+){0,3}(?:message|remarks?|reply|response|statement|warning)$/u, '').replace(/\s+(?:wrote|here|\p{Ll}+ly)$/u, '').trim();
  const doing = DOING.exec(text);
  if (doing?.index > 1) {
    // "As Hasina reaches Kolkata, BNP activists chant": what follows the comma is somebody else.
    const other = /,\s+(?=\p{Lu})(.*)$/u.exec(raw.slice(raw.indexOf(doing[0])))?.[1];
    const rest = text.slice(doing.index + doing[0].length);
    // "Rijiju said the Secretariat has asked ...": somebody else asks. "India says paid a price; calls for ...": the same one does.
    if (/^sa(?:ys|id)$/i.test(doing[0]) && !/[;,]\s*$|\band\s*$/.test(raw)) return '';
    return VERBAL.test(rest) ? '' : speakerIn(other || text.slice(0, doing.index), { titleCase, lower });
  }
  if (ONLY_TITLE.test(text)) return '';
  const words = wordsOf(text);
  if (!words.length || words.length > settings.speakerWords || VERBAL.test(text) || SILENT.test(text) || NOT_ALONE.test(text) || doing || /[?!]/.test(text)) return '';
  if (UNNAMED.has(words[0].toLowerCase().split('-')[0]) && !(words.length > 1 && BODY.test(text) && words.slice(1).some(word => /^\p{Lu}/u.test(word) && !lower.has(word.toLowerCase())))) return '';
  const names = words.filter(word => (/^\p{Lu}/u.test(word) || PARTIES.has(word)) && !UNNAMED.has(word.toLowerCase()) && !(titleCase && lower.has(word.toLowerCase())));
  // One capital at the start of a sentence proves nothing: it has to be a name elsewhere, a short form, or stand before a body's name.
  if (!names.length || (names.length === 1 && names[0] === words[0] && lower.has(names[0].toLowerCase()))) return '';
  if (/^\d/.test(text)) return '';
  // "US chip curbs threaten", "foreign inflows supported": a thing does not speak.
  const last = words.at(-1);
  if (/^\p{Ll}/u.test(last) && !ROLE.test(last) && !BODY.test(last)) return '';
  return text;
}

/** "Protesters demand ...": a crowd is no named speaker, but it may ask. */
const crowd = raw => { const last = wordsOf(raw.split(/:\s+/).at(-1).split(DOING)[0]); return last.length === 1 && CROWD.test(last[0]) ? last[0] : ''; };

const clauses = text => [...new Set([text, ...text.split(/[:;]\s+|,\s+(?=(?:while|but|as|and|with)\b)|\s+(?:while|whereas|but|as|after)\s+(?=(?:the )?\p{Lu})|\s[–—]\s|["”]\s+/u)].map(part => part.trim()).filter(part => wordsOf(part).length > 2))];

/** Is this use of the verb a position at all? `who`, `verb`, `rest`: what stands before it, the verb, what follows. */
function takesPosition(who, verb, rest) {
  if (/\b(?:is|are|was|were|be|been|being|that|which|who)$/i.test(who)) return false;
  if (/ed$/i.test(verb) && !SPEECH_ACT.test(verb) && PASSIVE.test(rest)) return false;
  const before = wordsOf(who).at(-1) || '';
  if (NOUN_LIKE.test(verb) && /^(?!and$|also$)\p{Ll}/u.test(before) && !ROLE.test(before) && !BODY.test(before)) return false;
  if (/^question/i.test(verb) && INVESTIGATORS.test(who)) return false;
  if (/^(?:urg|warn|caution|ask)/i.test(verb) && PUBLIC.test(rest)) return false;
  if (/^vow/i.test(verb) && !THREAT.test(rest.slice(0, 90))) return false;
  // "welcomed their fourth child", "Trump Welcomes Jensen Huang With ...": a greeting.
  return !(/^welcom/i.test(verb) && (GREETING.test(rest) || /^\s+\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+ (?:with|at|to|in|on|for)\s/u.test(rest.replace(/ (With|At|To|In|On|For) /g, word => word.toLowerCase()))));
}

/** The positions in one passage: [{ speaker, stance, rule, text }]. */
export function viewsIn(passage, lower) {
  const titleCase = isTitleCase(passage);
  const named = raw => speakerIn(raw, { titleCase, lower });
  const found = [];
  const add = (speaker, stance, rule) => { if (speaker && stance && !(/^(?:a judgement|the speaker, then a judgement)/.test(rule) && /\bofficials?$/i.test(speaker)) && !found.some(view => view.speaker === speaker)) found.push({ speaker, stance, rule, text: passage }); };
  // "China said the claims were fabricated and US Democrats said ...": two speakers in one sentence.
  const second = / and ((?:the )?\p{Lu}.*)$/u.exec(passage);
  const extra = second && SAYING.test(passage.slice(0, second.index)) ? [second[1]] : [];
  for (const clause of [...clauses(passage), ...extra]) {
    for (const { id, verb } of stances) {
      const hit = verb.exec(clause);
      if (!hit || wordsOf(hit[3]).length < 1 || /^\s+off\b/i.test(hit[3]) || !takesPosition(hit[1], hit[2], hit[3])) continue;
      add(named(hit[1]) || (id === 'demands' ? crowd(hit[1]) : ''), id, `"${hit[2].toLowerCase()}"`);
    }
    // "... is illegal, says X" and "X says ... is illegal"
    const saying = SAYING.exec(clause);
    if (saying) {
      // What comes after "after" or "as" is somebody else's act.
      const [before, after] = [clause.slice(0, saying.index), clause.slice(saying.index + saying[0].length).split(/\s(?:after|as|while|but)\s/i)[0]];
      if (!/^t(?:old|ells?)$/i.test(saying[0]) && wordsOf(before).length > 3 && judge(before)) add(named(after), judge(before), 'a judgement, then its speaker');
      // "The U.S., Mr. Rubio said, would not submit": he stands between the commas.
      else if (judge(after)) add(named(/^,/.test(after) ? before.split(/,\s+/).at(-1) : before) || (judge(after) === 'demands' ? crowd(before) : ''), judge(after), 'the speaker, then a judgement');
    }
  }
  // "I cannot work against conscience," Mr. Reddy said
  const quoted = new RegExp(`["”,]\\s+((?:Mr|Ms|Mrs|Dr)?\\.?\\s*[^,"”]{3,70}?)\\s+(?:said|told|added|says)\\b`, 'u').exec(passage);
  if (quoted && judge(passage.slice(0, quoted.index))) add(named(quoted[1]), judge(passage.slice(0, quoted.index)), 'a quote, then its speaker');
  // "'Won't work': PM Modi on Rahul Gandhi's remark" and "... must go: BJP"
  const parts = /^(.{12,}?)["']?\s*[:|]\s+(.{2,70})$/u.exec(passage);
  if (parts && judge(parts[1]) && !SAYING.test(parts[2])) add(named(parts[2].replace(/\s+(?:on|in|after|over|as|about|regarding)\s+.*$/i, '')), judge(parts[1]), 'a statement, then its speaker');
  // "Foreign Minister: the visit marks a new era", "Sayyid Badr: ..."
  const opening = /^((?:Sayyid|Dr|Mr|Ms|Mrs)\.? [^:]{3,40}|[^:]{4,50}):\s+(.{12,})$/u.exec(passage);
  if (opening && judge(opening[2]) && !SAYING.test(opening[2]) && (/^(?:Sayyid|Dr|Mr|Ms|Mrs)\b/.test(opening[1]) || BODY.test(wordsOf(opening[1]).at(-1)))) add(opening[1], judge(opening[2]), 'the speaker, then a statement');
  // "'Some of them I do not like', Trump on G20 leaders"
  const remark = /^["'](.{6,}?),?["'],?\s+(.{2,50}?)\s+(?:on|at|after|about|in)\s/u.exec(passage);
  if (remark && judge(remark[1])) add(named(remark[2]), judge(remark[1]), 'a quote, then its speaker');
  // "Rahul Gandhi's "Don't care" reply to ..."
  const quote = /^(.{3,50}?)'s\s+["'](.{3,80}?)["']/u.exec(passage);
  if (quote && judge(quote[2])) add(named(quote[1]), judge(quote[2]), 'the speaker, then a quote');
  return found;
}
