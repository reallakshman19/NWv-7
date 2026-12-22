/**
 * What kind of fund a name and category mean. In 2026 the industry body moved to new category names, and
 * its list holds both the old and the new ones. Here both land in the same place, so a rank counts everyone.
 */
const KINDS = [
  ['Equity', 'Large and mid cap', /large (?:&|and) mid ?cap/], ['Equity', 'Flexi cap', /flexi ?cap/], ['Equity', 'Multi cap', /multi ?cap/], ['Equity', 'Large cap', /large ?cap/], ['Equity', 'Mid cap', /mid ?cap/], ['Equity', 'Small cap', /small ?cap/],
  ['Equity', 'Focused', /focused/], ['Equity', 'Value', /value fund/], ['Equity', 'Contra', /contra/], ['Equity', 'Dividend yield', /dividend yield/], ['Equity', 'Tax saver (ELSS)', /elss/], ['Equity', 'Sector and theme', /^equity.*(?:sector|themat)/],
  ['Hybrid', 'Arbitrage', /arbitrage/], ['Hybrid', 'Equity savings', /equity savings/], ['Hybrid', 'Balanced advantage', /balanced advantage|dynamic asset/], ['Hybrid', 'Multi asset', /multi asset/], ['Hybrid', 'Aggressive', /aggressive/], ['Hybrid', 'Conservative', /conservative/], ['Hybrid', 'Balanced', /balanced hybrid/],
  ['Debt', 'Overnight', /overnight/], ['Debt', 'Liquid', /liquid/], ['Debt', 'Money market', /money market/], ['Debt', 'Low duration', /ultra short to short|low duration/], ['Debt', 'Ultra short', /ultra short/], ['Debt', 'Medium to long', /medium to long/],
  ['Debt', 'Short', /short (?:term|duration)/], ['Debt', 'Medium', /medium (?:term|duration)/], ['Debt', 'Gilt, 10 years', /10-year/], ['Debt', 'Long', /long (?:term|duration)/], ['Debt', 'Dynamic bond', /dynamic (?:term|bond)/], ['Debt', 'Corporate bond', /corporate bond/],
  ['Debt', 'Credit risk', /credit risk/], ['Debt', 'Banking and PSU', /banking and psu/], ['Debt', 'Gilt', /gilt/], ['Debt', 'Floating rate', /floating|floater/], ['Debt', 'Fixed term', /fixed term/], ['Debt', 'Other debt', /^(?:income|debt)/],
  ['Goal', 'Retirement', /retirement/], ['Goal', 'Children', /child/], ['Goal', 'Life cycle', /life cycle/],
];
const DEBT_INDEX = /\b(sdl|g-?sec|gilt|bond|psu bond|crisil|ibx|cpse bond|t-?bill|treasury|aaa|1d rate|liquid|target maturity)\b/i;

export const GROUP_ORDER = Object.freeze(['Equity', 'Index', 'Hybrid', 'Debt', 'ETF', 'Fund of funds', 'Goal', 'Other']);
export function kindOf(category, name = '') {
  const text = String(category ?? '').toLowerCase().replace(/\s+/g, ' ');
  if (/etf|exchange traded/.test(text)) return ['ETF', /gold/i.test(text + name) ? 'Gold' : /silver/i.test(text + name) ? 'Silver' : /debt/.test(text) || DEBT_INDEX.test(name) ? 'Debt' : /overseas/.test(text) || /nasdaq|s&p 500|nyse|hang seng|msci|japan|topix/i.test(name) ? 'Overseas' : 'Shares'];
  if (/fund of funds?|fof/.test(text)) return ['Fund of funds', /overseas/.test(text) ? 'Overseas' : /gold|silver/i.test(name) ? 'Gold and silver' : 'India'];
  if (/index funds?/.test(text)) return ['Index', /hybrid/.test(text) ? 'Shares and debt' : /debt/.test(text) || DEBT_INDEX.test(name) ? 'Debt' : 'Shares'];
  const found = KINDS.find(([, , pattern]) => pattern.test(text));
  return found ? [found[0], found[1]] : ['Other', 'Other'];
}
/** direct or regular, growth or payout. Null for what nobody can buy: unclaimed money and split-off bad debts. */
export function planOf(name) {
  if (/unclaimed|segregated|investor education/i.test(name)) return null;
  const text = name.replace(/dividend yield/gi, '');
  return { plan: /\bdirect\b/i.test(text) ? 'direct' : 'regular', option: /idcw|dividend|pay-?out|reinvest|distribution|withdrawal|\bbonus\b/i.test(text) ? 'payout' : 'growth' };
}
/** "Parag Parikh Flexi Cap Fund - Direct Plan - Growth" becomes "Parag Parikh Flexi Cap Fund". Lists that show one plan don't need it in each row. */
export function plainName(name) {
  const text = String(name).replace(/[\s\-–(]*\b(?:regular\s+)?(?:growth|cumulative)(?:\s+(?:option|plan))?\b(?!\s*(?:fund|and|&|opportunit|leaders|enterprises))\)?/gi, ' ').replace(/[\s\-–(]*\b(?:direct|regular)\b(?:\s+plan)?\)?/gi, ' ')
    .replace(/\s+/g, ' ').replace(/(?:\s*[-–])+\s*$/, '').trim();
  return text === text.toUpperCase() ? text.toLowerCase().replace(/\b[a-z]/g, letter => letter.toUpperCase()).replace(/\b(Sbi|Hdfc|Icici|Uti|Dsp|Lic|Hsbc|Elss|Etf|Psu|It|Idbi|Jm|Nj|Mf|Iti|Bse|Fof|Fmcg|Pgim|Bnp)\b/g, word => word.toUpperCase()) : text;
}
/** The same scheme, whichever way it is held. */
export const familyOf = name => plainName(name).toLowerCase().replace(/\b(?:(?:daily|weekly|fortnightly|monthly|quarterly|half yearly|annual|yearly)\s+)?(?:idcw|payout|pay-out|reinvestment|income distribution|bonus)\b.*$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** The tax law treats funds with at least 65% in Indian shares like shares. The category is a good first guess, and can be changed. */
export const taxedLikeShares = (group, name) => group === 'Equity' || (group === 'Index' && name === 'Shares') || (group === 'ETF' && name === 'Shares') || (group === 'Hybrid' && ['Arbitrage', 'Equity savings', 'Aggressive', 'Balanced advantage'].includes(name));
