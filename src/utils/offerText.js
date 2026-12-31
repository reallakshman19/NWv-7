// Reads the discount and the last day from a shop's or airline's own words.
// What it cannot read stays null; it never guesses a price or a date.
const AMOUNT = String.raw`(?:(?:₹|\brs\.?|\b(?:inr|omr|aed|sar|qar))\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:omr|aed|sar|qar|inr)\b)`;
const OFF = String.raw`(?:off|discount|savings?)`;
const PERCENT = String.raw`(\d{1,3}(?:\.\d+)?)\s*%`;
const RULES = [
  ['cashback', new RegExp(String.raw`(?:up\s?to\s+|flat\s+)?(?:${PERCENT}|${AMOUNT})\s+(?:instant\s+)?cash\s?back`, 'i')],
  ['bundle', /\bbuy\s+(?:any\s+)?(?:\d+|one|two|three)(?:\s+(?!get\b|for\b|and\b)[a-z]+){0,2}\s*,?\s*(?:and\s+)?(?:get\s+(?:\d+|one|two|three)(?:\s+(?:free|(?:at\s+)?\d{1,3}\s*%\s*off))?|for\s+\S+(?:\s+\S*\d\S*)?)|\bbogo\b/i],
  ['percent', new RegExp(String.raw`(?:up\s?to\s+|flat\s+)?(?:(\d{1,3})\s*%?\s*(?:to|-|–|—)\s*)?${PERCENT}(?:\s+(?:flat|instant))?\s*${OFF}`, 'i')],
  ['percent', new RegExp(String.raw`\bflat\s+${PERCENT}|${PERCENT}\s+flat\b`, 'i')],
  ['amountOff', new RegExp(String.raw`(?:up\s?to\s+|flat\s+|extra\s+)?${AMOUNT}\s+(?:instant\s+)?${OFF}`, 'i')],
  ['from', new RegExp(String.raw`(?:from|starting\s+at|at|only)\s+${AMOUNT}`, 'i')],
];

/** `{ kind, text }` for the first discount in a text, or null. */
export function offerBenefit(value) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  for (const [kind, rule] of RULES) {
    const match = text.match(rule);
    if (!match) continue;
    // "100% cotton" is not a discount, and nothing is sold at 100% off.
    if ((match[0].match(/\d+(?=(?:\.\d+)?\s*%)/g) || []).some(number => Number(number) < 1 || Number(number) > 95)) continue;
    return { kind, text: match[0] };
  }
  return null;
}

const DAY = 86400000;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
const DAY_NUMBER = String.raw`(\d{1,2})(?:st|nd|rd|th)?`;
const YEAR = String.raw`(?:,?\s+(20\d{2}))?`;
const NUMERIC = String.raw`(\d{1,2})[/.](\d{1,2})[/.](20\d{2})`;
// Each date form gives day, month and year in that order.
const FORMS = [
  [String.raw`(20\d{2})-(\d{2})-(\d{2})`, m => [m[3], m[2], m[1]]],
  [NUMERIC, m => [m[1], m[2], m[3]]],
  [`${DAY_NUMBER}\\s+${MONTH}${YEAR}`, m => [m[1], m[2], m[3]]],
  [`${MONTH}\\s+${DAY_NUMBER}${YEAR}`, m => [m[2], m[1], m[3]]],
];
const CUE = String.raw`\b(?:until|till|thru|through|ends?(?:\s+on)?|ending(?:\s+on)?|expires?(?:\s+on)?|by|before|up\s?to|valid\s+to|only\s+on|last\s+day\s*:?)\s*`;
const uncaptured = pattern => pattern.replace(/\((?!\?)/g, '(?:');
const FIRST_DAY = uncaptured(String.raw`(?:${DAY_NUMBER}(?:\s+${MONTH})?${YEAR}|${MONTH}\s+${DAY_NUMBER}${YEAR}|${NUMERIC}|20\d{2}-\d{2}-\d{2})`);
const RANGE = String.raw`(?:^|[^\d/.-])${FIRST_DAY}\s*(?:to|-|–|—|until|till)\s*`;

function dateKey([day, month, year], seenAt, offsetMinutes) {
  const index = /^\d+$/.test(month) ? Number(month) - 1 : MONTHS.indexOf(month.slice(0, 3).toLowerCase());
  const make = y => {
    const date = new Date(Date.UTC(y, index, Number(day)));
    return date.getUTCMonth() === index && date.getUTCDate() === Number(day) ? date : null;
  };
  // Without a year, the closest one: "25 December" read on 31 December has passed.
  const seen = seenAt + offsetMinutes * 60000;
  const near = new Date(seen).getUTCFullYear();
  const date = year ? make(Number(year)) : [near - 1, near, near + 1].map(make).filter(Boolean)
    .sort((a, b) => Math.abs(a - seen) - Math.abs(b - seen))[0];
  return date ? date.toISOString().slice(0, 10) : null;
}

/** The moment a local calendar day ends. */
export function endOfDay(key, offsetMinutes) {
  return Date.parse(`${key}T00:00:00Z`) + DAY - offsetMinutes * 60000;
}

/** The last day to buy, as `{ endDateKey, endsAt }`, or null. Travel dates are not sale dates. */
export function offerEnd(value, seenAt, offsetMinutes) {
  if (!Number.isFinite(seenAt)) return null;
  const text = String(value || '').replace(/\s+/g, ' ')
    .replace(/\b(?:for\s+)?(?:travel(?:ling|ing)?|fly(?:ing)?|journeys?)\b[^.;|]*/gi, '.');
  for (const lead of [CUE, RANGE]) {
    for (const [form, order] of FORMS) {
      const match = text.match(new RegExp(`${lead}${form}(?!\\d)`, 'i'));
      const key = match && dateKey(order([match[0], ...match.slice(1)]), seenAt, offsetMinutes);
      if (key) return { endDateKey: key, endsAt: endOfDay(key, offsetMinutes) };
    }
  }
  return null;
}
