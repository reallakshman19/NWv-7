// An incident date needs an affirmative occurrence and a local attachment.
// This does not alter the general calendar parser or its UpAhead semantics.
const nonAssertion = /\b(?:no|not|never|neither|den(?:y|ies|ied|ial|ying)|disput(?:e|es|ed|ing)|refut(?:e|es|ed|ing)|falsely|false|unconfirmed|alleged(?:ly)?|rumou?rs?|if|unless|whether|would|could|might|may(?=\s+(?:have|be|occur|happen|take|strike)\b)|did(?=\s+(?:an?|the)\b))\b|n['’]t\b/iu;

export function isAssertedIncidentScope(scope) {
  return typeof scope === 'string' && !scope.includes('?') &&
    !nonAssertion.test(scope.replace(/\bNo\.?\s*\d+\b/giu, ''));
}

// Permit transparent time/shift and location qualifiers, not another verb.
// In a named location preserve case; arbitrary prose is not a place name.
const clock = '(?:\\s+(?:at|around|about|approximately)\\s+\\d{1,2}(?::[0-5]\\d)?(?:\\s*(?:a\\.?m\\.?|p\\.?m\\.?|hours?))?)?';
const shiftClause = '(?:\\s+during\\s+(?:the\\s+)?(?:first|second|third|night|day|morning|evening)\\s+shift)';
const shift = shiftClause + '?';
const name = "[\\p{Lu}][\\p{L}'’-]*(?:[ -](?:[\\p{Lu}][\\p{L}'’-]*|of|the)){0,5}";
// A numbered physical facility is one geographical qualifier, not a clock.
const numbered = '(?:\\s+(?:No\\.?|Number)\\s+\\d{1,4}\\s+(?:[Cc]olliery|[Mm]ine|[Ff]actory|[Rr]efinery|[Tt]unnel|[Bb]ridge))?';
const geography = '(?:\\s+(?:at|in|near|within)\\s+(?:the\\s+)?'+name+numbered+'(?:\\s+\\([A-Z][A-Z0-9]{1,9}\\))?(?:\\s+(?:area|district|region|city|province|state))?){0,3}';
const appositive = '(?:\\s*,\\s*(?:an?\\s+)?(?:(?:active|auctioned|coal|underground|private|public|open-cast)\\s+){0,3}(?:mine|colliery|factory|refinery|warehouse|tunnel|bridge|construction\\s+site)(?:\\s+located)?'+geography+'(?:\\s*,\\s*'+name+')?\\s*,?)?';
// A bounded administrative area, shift and clock can qualify the original
// incident; never skip over arbitrary prose or another action.
const managedArea = '\\s+under\\s+(?:the\\s+)?'+name+'\\s+(?:[Aa]rea|[Dd]istrict|[Dd]ivision|[Rr]egion|[Ss]ector|[Zz]one)(?:\\s+of\\s+'+name+'(?:\\s+\\([A-Z][A-Z0-9]{1,9}\\))?)?';
const shiftTime = '(?:\\s*,\\s*|\\s+)(?:at\\s+)?(?:(?:around|about|approximately)\\s+)?(?:[01]?\\d|2[0-3]):[0-5]\\d(?:\\s+(?:hr|hrs|hour|hours))?';
const officialShiftAttachment = new RegExp('^'+managedArea+shiftClause+shiftTime+'\\s*,?\\s*$', 'u');

const attachment = new RegExp('^'+clock+shift+geography+appositive+'\\s*,?\\s*$', 'u');

export function isIncidentDateAttachment(bridge) {
  return typeof bridge === 'string' && bridge.length <= 150 && (attachment.test(bridge) || officialShiftAttachment.test(bridge));
}
