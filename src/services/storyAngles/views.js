// Who takes a position, and which. Only a named speaker or body in the publisher's own words counts.
import settings from './settings/angles.json' with { type: 'json' };
import { isTitleCase, wordsOf } from './passages.js';

const UNNAMED = new Set(settings.unnamed);
const BODY = new RegExp(settings.bodies, 'i');
const SILENT = new RegExp(settings.notSpeakers, 'i');
// "Hasina enters India, calls for ...": the name ends where its first verb starts.
const DOING = new RegExp(`\\b(?:${[...settings.stances.map(({ verbs }) => verbs), settings.notInName].join('|')})\\b`, 'iu');
const ONLY_TITLE = new RegExp(settings.onlyTitle, 'i');
const SAYING = new RegExp(`\\b(?:${settings.saying})\\b`, 'i');
const stances = settings.stances.map(({ id, label, verbs }) => ({ id, label, verb: new RegExp(`^(.{2,110}?)\\s+(?:also |has |have |had |on \\p{Lu}[\\p{L}]+day |strongly |again |publicly |later )?\\b(${verbs})\\b(.*)$`, 'iu') }));
const ORDER = ['denies', 'warns', 'demands', 'against', 'for'];
const judgements = ORDER.filter(id => settings.judgement[id]).map(id => ({ id, words: new RegExp(settings.judgement[id], 'i') }));
export const stanceLabel = id => settings.stances.find(stance => stance.id === id)?.label || id;
const judge = text => judgements.find(({ words }) => words.test(text))?.id || null;
// "Iran accused of ...", "plan backed by ...", "denied bail": the named one receives, it does not speak.
const PASSIVE = /^(?:\s+(?:of|by|for|in|over|from|as|bail|entry|permission|visa|visas|access)\b|\s*$)/i;
const SPEECH_ACT = /^(?:object|warn|call|appeal|protest|walk|hit|lash|demand|insist|vow|den(?:y|ies)|threat)/i;
const VERBAL = /\b(?:is|are|was|were|has|have|had|will|would|to|after|when|if|that|who|which|by|because|during|amid|over|not|says?|said)\b/i;

/** The speaker's name, or '' when nobody is named. `lower`: words that the group's running text writes small. */
export function speakerIn(raw, { titleCase = false, lower = new Set() } = {}) {
  // "... after Trump blamed", "..., as Netanyahu vows": the speaker is who stands nearest before the verb.
  const nearest = raw.split(/\s(?:after|as|while|when|because|before|since)\s+(?=\p{Lu})/u);
  if (nearest.length > 1) return speakerIn(nearest.at(-1), { titleCase, lower });
  // "West Asia war LIVE: Bahrain", "'Blatant violation': Iran": the name stands after the colon.
  const text = raw.replace(/["“”]/g, '').replace(/^.*:\s+/, '').replace(/^[\s,:;.–—-]+|[\s,:;–—-]+$|(?<!\b\p{Lu})\.+$/gu, '').replace(/^(?:but|and|however|meanwhile|while|as|also|earlier),?\s+/i, '').replace(/^the\s+/i, '').replace(/^[^,]*\s[^,]*,\s+(?=\p{Lu}[\p{L}.]+\s+\p{Lu})/u, '').replace(/,\s.*$/, '').replace(/\s+(?:had|has|have|also|later|earlier|now|again|still)$/i, '').trim();
  const doing = DOING.exec(text);
  if (doing?.index > 1) {
    // "As Hasina reaches Kolkata, BNP activists chant": what follows the comma is somebody else.
    const other = /,\s+(?=\p{Lu})(.*)$/u.exec(raw.slice(raw.indexOf(doing[0])))?.[1];
    const rest = text.slice(doing.index + doing[0].length);
    return VERBAL.test(rest) ? '' : speakerIn(other || text.slice(0, doing.index), { titleCase, lower });
  }
  if (ONLY_TITLE.test(text)) return '';
  const words = wordsOf(text);
  if (!words.length || words.length > settings.speakerWords || VERBAL.test(text) || SILENT.test(text) || doing || /[?!]/.test(text)) return '';
  if (UNNAMED.has(words[0].toLowerCase()) && !(words.length > 1 && BODY.test(text) && words.slice(1).some(word => /^\p{Lu}/u.test(word) && !lower.has(word.toLowerCase())))) return '';
  const names = words.filter(word => /^\p{Lu}/u.test(word) && !UNNAMED.has(word.toLowerCase()) && !(titleCase && lower.has(word.toLowerCase())));
  // One capital at the start of a sentence proves nothing: it has to be a name elsewhere, a short form, or stand before a body's name.
  if (!names.length || (names.length === 1 && names[0] === words[0] && lower.has(names[0].toLowerCase()))) return '';
  if (/^\d/.test(text)) return '';
  return text;
}

const clauses = text => [...new Set([text, ...text.split(/[:;]\s+|,\s+(?=(?:while|but|as|and|with)\b)|\s+(?:while|whereas|but|as)\s+(?=\p{Lu})|\s[–—]\s|["”]\s+/u)].map(part => part.trim()).filter(part => wordsOf(part).length > 2))];

/** The positions in one passage: [{ speaker, stance, rule, text }]. */
export function viewsIn(passage, lower) {
  const titleCase = isTitleCase(passage);
  const named = raw => speakerIn(raw, { titleCase, lower });
  const found = [];
  const add = (speaker, stance, rule) => { if (speaker && stance && !found.some(view => view.speaker === speaker)) found.push({ speaker, stance, rule, text: passage }); };
  for (const clause of clauses(passage)) {
    for (const { id, verb } of stances) {
      const hit = verb.exec(clause);
      if (!hit || wordsOf(hit[3]).length < 1 || (/ed$/i.test(hit[2]) && !SPEECH_ACT.test(hit[2]) && PASSIVE.test(hit[3])) || /^\s+off\b/i.test(hit[3])) continue;
      add(named(hit[1]), id, `"${hit[2].toLowerCase()}"`);
    }
    // "... is illegal, says X" and "X says ... is illegal"
    const saying = SAYING.exec(clause);
    if (saying) {
      // What comes after "after" or "as" is somebody else's act.
      const [before, after] = [clause.slice(0, saying.index), clause.slice(saying.index + saying[0].length).split(/\s(?:after|as|while)\s/)[0]];
      if (!/^t(?:old|ells?)$/i.test(saying[0]) && wordsOf(before).length > 3 && judge(before)) add(named(after), judge(before), 'a judgement, then its speaker');
      else if (judge(after)) add(named(before), judge(after), 'the speaker, then a judgement');
    }
  }
  // "I cannot work against conscience," Mr. Reddy said
  const quoted = new RegExp(`["”,]\\s+((?:Mr|Ms|Mrs|Dr)?\\.?\\s*[^,"”]{3,70}?)\\s+(?:said|told|added|says)\\b`, 'u').exec(passage);
  if (quoted && judge(passage.slice(0, quoted.index))) add(named(quoted[1]), judge(passage.slice(0, quoted.index)), 'a quote, then its speaker');
  // "'Won't work': PM Modi on Rahul Gandhi's remark" and "... must go: BJP"
  const parts = /^(.{12,}?)["']?\s*[:|]\s+(.{2,70})$/u.exec(passage);
  if (parts && judge(parts[1]) && !SAYING.test(parts[2])) add(named(parts[2].replace(/\s+(?:on|in|to|after|over|as)\s+.*$/i, '')), judge(parts[1]), 'a statement, then its speaker');
  // "'Some of them I do not like', Trump on G20 leaders"
  const remark = /^["'](.{6,}?),?["'],?\s+(.{2,50}?)\s+(?:on|at|after|about|in)\s/u.exec(passage);
  if (remark && judge(remark[1])) add(named(remark[2]), judge(remark[1]), 'a quote, then its speaker');
  // "Rahul Gandhi's "Don't care" reply to ..."
  const quote = /^(.{3,50}?)'s\s+["'](.{3,80}?)["']/u.exec(passage);
  if (quote && judge(quote[2])) add(named(quote[1]), judge(quote[2]), 'the speaker, then a quote');
  return found;
}
