// Groups different publishers' reports of one story. Used by Following and the
// Hub. This is display grouping only: read state, alerts and exact-copy
// removal keep using sameFollowingStory and buzzArticleIdentity.

const HOUR = 3_600_000;

const STOP = new Set(`a an the and or but if of at by for with about against between into through during before after above below to from up down in out on off over under again
then once here there when where why how all any both each few more most other some such no nor not only own same so than too very can will just should now is are was were be been being have has
had do does did doing would could may might must it its this that these those he she they them his her their we our you your i my me who whom which what as says say said saying claims claim
report reports reported reportedly according news latest live update updates watch video exclusive explained explainer breaking today new here's heres know everything amid after ahead set get gets
got make makes made take takes big first one two three day days week year years vs v via per like likely`.split(/\s+/));

const FOLD = { captaincy: 'captain', skipper: 'captain', centuries: 'century', ton: 'century', odis: 'odi', t20is: 't20i', pm: 'minister', pact: 'deal', agreement: 'deal', accord: 'deal',
  dies: 'death', died: 'death', dead: 'death', deaths: 'death', killed: 'death', kills: 'death', polls: 'election', poll: 'election', elections: 'election', probe: 'investigation', probes: 'investigation',
  married: 'wedding', marry: 'wedding', weddings: 'wedding', halts: 'stop', halt: 'stop', halted: 'stop', stops: 'stop', stopped: 'stop', pauses: 'stop', paused: 'stop', shuts: 'stop', shut: 'stop',
  suspends: 'stop', suspended: 'stop', acquires: 'acquire', acquisition: 'acquire', buys: 'acquire', purchase: 'acquire', resigns: 'resign', resignation: 'resign', resignations: 'resign' };

// Newsrooms report one event in different everyday words: "prices hiked", "gets costlier".
const SAME_MEANING = {
  hike: 'hikes hiked rise rises rising rose raise raises raised raising increase increases increased increasing costlier pricier dearer expensive',
  cut: 'cuts cutting slash slashes slashed reduce reduces reduced reduction lower lowers lowered cheaper discount discounts discounted',
  fall: 'falls falling fell slump slumps slumped slide slides slid plunge plunges plunged tumble tumbles tumbled sink sinks sank drop drops dropped',
  steal: 'steals stealing stole stolen theft thefts',
  deny: 'denies denied denying denial refute refutes refuted rubbish rubbishes',
  exit: 'exits leave leaves leaving left quit quits depart departs departure',
  invest: 'invests invested investing investment investments',
  aircraft: 'plane planes aeroplane airplane jet jets airliner',
  phone: 'phones smartphone smartphones handset handsets',
  vehicle: 'vehicles car cars',
  talk: 'talks discuss discusses discussed discussion discussions meet meets met meeting meetings negotiate negotiation negotiations',
  visit: 'visits visiting trip trips travel travels travelling',
  injury: 'injuries injured injures hurt',
  ban: 'bans banned bar bars barred prohibit prohibits prohibited',
  jail: 'jailed prison imprisoned',
  lawsuit: 'lawsuits sue sues sued suing',
  outage: 'outages disruption disruptions disrupted disrupts',
  worker: 'workers employee employees staff staffer staffers',
  produce: 'produces produced production producing',
  develop: 'develops developed developing development',
  announce: 'announces announced announcement',
  billion: 'bn',
  million: 'mn',
  praise: 'praises praised laud lauds lauded hail hails hailed',
  warn: 'warns warned warning warnings caution cautions scold scolds slam slams blasts rebuke',
  reveal: 'reveals revealed disclose discloses disclosed unveil unveils unveiled',
  appoint: 'appoints appointed appointment named names',
  recruit: 'recruits recruitment hiring hire hires vacancy vacancies jobs job',
  extend: 'extends extended extension',
  test: 'tests tested testing trial trials',
  protest: 'protests protesters demonstration demonstrations',
  retire: 'retires retired retirement',
  // "Venezuelan oil", "Spanish firm".
  venezuela: 'venezuelan', spain: 'spanish', france: 'french', germany: 'german', uk: 'british britain', us: 'american', china: 'chinese',
  russia: 'russian', japan: 'japanese', korea: 'korean', italy: 'italian', iran: 'iranian', iraq: 'iraqi', israel: 'israeli', oman: 'omani',
  uae: 'emirati', pakistan: 'pakistani', bangladesh: 'bangladeshi', nepal: 'nepali nepalese', australia: 'australian', canada: 'canadian',
  brazil: 'brazilian', turkey: 'turkish', ukraine: 'ukrainian', eu: 'european europe',
};
for (const [word, others] of Object.entries(SAME_MEANING)) for (const other of [word, ...others.split(' ')]) FOLD[other] = word;
// "V80FE" is "V80 FE".
const JOINED_MODEL = /\b([a-z]*\d+)(fe|pro|ultra|plus|lite)\b/gi;

// One Tamil letter with the sign that belongs to it.
const TAMIL_LETTER = /[\u0b85-\u0bb9][\u0bbe-\u0bcd\u0bd7]*/g;
const TAMIL_ENDING = /(?<=[\u0b85-\u0bb9].*)(?:[யவ](?:ில்|ின்|ும்|ுடன்|ிடம்|ால்|ுக்கு|ிலிருந்து)|யை|க்கு)$/;
const TAMIL_WORD = /^(?:[\u0b85-\u0bb9][\u0bbe-\u0bcd\u0bd7]*)+$/;

function stem(word) {
  if (Object.hasOwn(FOLD, word)) return FOLD[word];
  // Tamil endings change the last letters: கோவை, கோவையில்; பெட்ரோல், பெட்ரோலுக்கு.
  if (TAMIL_WORD.test(word)) return (word.replace(TAMIL_ENDING, '') || word).match(TAMIL_LETTER).slice(0, 4).join('').replace(/[\u0bbe-\u0bcd\u0bd7]+$/, '');
  if (!/^[a-z]{5,}$/.test(word)) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (/(?:ss|us|is)$/.test(word)) return word;
  let out = word;
  if (out.endsWith('s')) out = out.slice(0, -1);
  if (out.length > 6 && out.endsWith('ing')) out = out.slice(0, -3);
  else if (out.length > 5 && out.endsWith('ed')) out = out.slice(0, -2);
  if (out.length > 5 && out.endsWith('e')) out = out.slice(0, -1);
  return Object.hasOwn(FOLD, out) ? FOLD[out] : out;
}

export function storyWords(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase()
    .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/'s\b/g, '')
    .replace(/(\d)[,](\d)/g, '$1$2')
    .replace(JOINED_MODEL, '$1 $2')
    // "A350-1000" is one name, not two facts.
    .replace(/\b([a-z]+\d+)-(\d+)\b/g, '$1$2')
    .split(/[^\p{L}\p{M}\p{N}.]+/u).map(word => word.replace(/^\.+|\.+$/g, ''))
    .filter(word => word && !STOP.has(word) && (word.length > 1 || /\p{N}/u.test(word))).map(stem);
}

// Everyday headline words: weak evidence on their own.
const GENERIC = new Set(['play', 'player', 'team', 'seri', 'series', 'match', 'plan', 'record', 'minister', 'india', 'indian', 'deal', 'stop', 'sign', 'open', 'company',
  'people', 'world', 'top', 'best', 'full', 'final', 'start', 'launch', 'show', 'post', 'live', 'model', 'time', 'use', 'back', 'next', 'high', 'low', 'miss', 'call', 'film',
  'movie', 'price', 'share', 'state', 'govt', 'government', 'court', 'police', 'man', 'woman', 'fan', 'off', 'near', 'co', 'help', 'gaming', 'cloud',
  // When something happens is not what happens.
  'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'month', 'coming', 'upcoming', 'expect', 'debut',
  // The same in Tamil: minister, leader, price, today, match, film, government, always, must, new.
  'முதல்வர்', 'முதலமைச்சர்', 'முதல்', 'அமைச்சர்', 'பிரதமர்', 'தலைவர்', 'விலை', 'இன்று', 'இன்றைய', 'நாள்', 'நினைவு', 'தினம்', 'போட்டி', 'தொடர்', 'அணி', 'படம்', 'படத்தில்', 'திரைப்படம்',
  'நடிகர்', 'நடிகை', 'அரசு', 'போலீசார்', 'கைது', 'பலி', 'என்றும்', 'வேண்டும்', 'புதிய', 'புகழ்', 'தமிழக', 'தமிழ்நாடு', 'இந்தியா', 'இந்திய', 'என்ன', 'மக்கள்', 'விஜய்',
  ...Array.from({ length: 12 }, (_, index) => String(2020 + index))].map(stem));

const OPPOSITES = [
  [/\b(?:reject|den(?:y|ies|ied)|dismiss|block|refus|quash|strikes? down|turns? down|defeat(?:s|ed)? (?:bill|motion))/i, /\b(?:accept|grant|approv|clear(?:s|ed)\b|pass(?:es|ed)\b|uphold|upheld|allow)/i],
  [/\b(?:shuts?|clos(?:e|es|ed|ure)|halt|suspend|ground(?:s|ed)\b)/i, /\b(?:reopen|resum|restor|restart)/i],
  [/\b(?:ris(?:e|es|ing)|rose|rais(?:e|es|ed)|increas|gain|jump|surg|climb|soar)/i, /\b(?:fall|fell|reduc|decreas|drop|cuts?\b|slump|slid|plung|crash|tumbl)/i],
  [/\b(?:wins?|won|beats?|victory)\b/i, /\b(?:loses?|lost|defeated by)\b/i],
  [/\b(?:acquitted|not guilty|freed|bail granted|gets bail)\b/i, /\b(?:convicted|guilty|sentenced|jailed|bail denied|denied bail)\b/i],
];
const NEGATED = /\b(?:not|never|no longer|won't|isn't|didn't|denies|denied)\b/i;
const matchAll = (text, regex) => new Set([...text.matchAll(regex)].map(hit => hit[0].toLowerCase().replace(/\s+/g, ' ')));
const disjoint = (a, b) => a.size > 0 && b.size > 0 && ![...a].some(value => b.has(value));

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*';
const ROLE = '(?:captain|vice-captain|coach|manager|ceo|chief|chairman|chairperson|president|minister|governor|director|ambassador|principal|boss)';
const APPOINTED = new RegExp(`^((?:\\p{Lu}[\\p{L}.'-]*\\s+){1,3})(?:(?:is|was|has been|re)[\\s-]?)?(?:named|appointed|confirmed as|unveiled as|elected|sworn in)\\b.{0,60}\\b${ROLE}\\b`, 'iu');

/** Who got the job: "Pooran named LSG captain" gives pooran. */
function appointee(text) {
  const found = APPOINTED.exec(text)?.[1].trim().split(/\s+/) || [];
  // The pattern ignores case, so check here that these really are names.
  return new Set(found.every(word => /^\p{Lu}/u.test(word)) ? storyWords(found.join(' ')).filter(word => !GENERIC.has(word) && !NOT_A_PERSON.has(word)) : []);
}
const NOT_A_PERSON = new Set(['captain', 'coach', 'skipper', 'squad', 'manager', 'boss', 'successor', 'replacement', 'former', 'ex']);

/** Headline shorthand for names that are long to print. */
const SHORT_NAMES = [[/\bman(?:chester)? (?:utd|united)\b/gi, 'Manchester United'], [/\bman city\b/gi, 'Manchester City'], [/\bspurs\b/gi, 'Tottenham']];
const longNames = title => SHORT_NAMES.reduce((text, [short, long]) => text.replace(short, long), String(title || ''));

const plainLetters = text => text.normalize('NFD').replace(/\p{M}/gu, '');
const TEAM = "[A-Z][\\w']*(?:\\s+(?:(?:de|la|del|a)\\s+)?[A-Z][\\w']*){0,2}";
const MATCH = new RegExp(`(${TEAM}),?\\s+(?:vs?\\.?|VS|versus|\\d{1,3}\\s?-\\s?\\d{1,3})\\s+(${TEAM})`, 'g');
const DASHED = new RegExp(`(${TEAM})\\s?-\\s?(${TEAM})`, 'g');
// Parts of many clubs' names, and headline words that sit beside a team.
const NOT_A_TEAM = new Set(`real united city club fc cf rc sc ac de la del the hotspur women ladies sri new south west confirmed preview report highlights watch live reaction immediate lineups lineup
  predicted player players ratings top team news how starting analysis tactical match video game key stats liga league cup copa`.split(/\s+/));
const teamWords = (name, topic) => {
  const words = name.toLowerCase().split(/\s+/);
  if (topic.size && [...topic].every(word => words.includes(word))) return ['@'];
  // "LFC", or "City" and "United" for the followed team itself.
  if (topic.size && words.every(word => (topic.has(word) && NOT_A_TEAM.has(word)) || word === `${[...topic].map(part => part[0]).join('')}fc`)) return ['@'];
  const own = words.filter(word => !NOT_A_TEAM.has(word));
  return own.length ? own : words;
};

/** The two sides of a match, however it is written: "Arsenal v Man Utd", "Man United vs. Arsenal". '@' is the followed team. */
function matchSides(text, topic) {
  const plain = text
    // "Arsenal 3 Manchester United 2" and "Arsenal - Chelsea 0-3" are scores too.
    .replace(/\b([A-Z][\w-]*)\s+(\d{1,2})\s+([A-Z][\w-]*(?:\s+[A-Z][\w-]*)?)\s+(\d{1,2})\b/g, '$1 $2-$4 $3')
    // "Man United player ratings vs Arsenal": the coverage words are not a team.
    .replace(/\s+(?:(?:predicted|confirmed|possible|probable|starting|players?)\s+)*(?:ratings?|line[- ]?ups?|xi|team news|preview|prediction|highlights)\s+(?=(?:vs?\.?|versus)\s)/gi, ' ');
  const read = regex => [...plain.matchAll(regex)].map(([, left, right]) => [teamWords(left, topic), teamWords(right, topic)]);
  const found = read(MATCH);
  if (found.length || !topic.size) return found;
  // "line-up for the Cup tie at Burnley"
  const visit = plain.match(/\b(?:tie|clash|trip|visit|game|match|fixture)\s+(?:at|to|with|against|vs?)\s+([A-Z][\w'-]+(?:\s+[A-Z][\w'-]+)?)/);
  const host = visit && teamWords(visit[1], topic);
  if (host?.length && host[0] !== '@' && BEFORE_MATCH.test(plain)) return [[['@'], host]];
  // A bare dash is only a match when the followed team is on one side of it.
  return read(DASHED).filter(([left, right]) => (left[0] === '@') !== (right[0] === '@'));
}
// "IND" is India and "SL" is Sri Lanka: a short form only has to start the same way.
const sameWord = (a, b) => a === b || (a !== '@' && b !== '@' && Math.min(a.length, b.length) <= 4 && Math.min(a.length, b.length) >= 2 && a[0] === b[0]);
const sameSide = (a, b) => a.some(one => b.some(two => sameWord(one, two)));
const sameMatch = ([a, b], [c, d]) => (sameSide(a, c) && sameSide(b, d)) || (sameSide(a, d) && sameSide(b, c));

const SCORE = /\b\d{1,2}\s?-\s?\d{1,2}\b(?!-)/;
const BEFORE_MATCH = /\b(?:preview|prediction|line[- ]?ups?|team news|(?:how|where) to watch|playing xi|possible xi|starting xi|live stream(?:ing)?|probable|to face|prepares?|expected to|aim(?:s|ing)|looks? to)\b/i;
const AFTER_MATCH = /\b(?:ratings?|rated|highlights|match report|^report|takeaways|reaction|player stats|game analysis|beat|beats|thrash(?:es)?|cruise|victory|win over|winning|down|deadlock|draws?|held(?! (?:for|over|in|by|after)\b)|defeat(?:ed|s)?|scores?|brace|double)\b/i;
const SQUAD_NEWS = /\bsquad\b/i;
const phaseOf = text => (SCORE.test(text) ? 'after' : SQUAD_NEWS.test(text) && !/line[- ]?ups?|\bxi\b/i.test(text) ? 'squad' : BEFORE_MATCH.test(text) ? 'before' : AFTER_MATCH.test(text) ? 'after' : '');
const squadOf = text => (/\b(?:women|wsl|ladies)\b/i.test(text) ? 'women' : /\b(?:youth|u-?\d\ds?)\b/i.test(text) ? 'youth' : '');

/** "IndiGo shares fall 4%" is the market's reaction, not the news it reacts to. */
const MARKET_MOVE = /\b(?:shares?|stocks?|scrip)\b(?:\s+price)?.{0,14}\b(?:falls?|fell|falling|slid(?:es?|ing)?|slump(?:s|ed)?|sinks?|tanks?|plung(?:es?|ed)|drops?|down|declin(?:es?|ed)|ris(?:es?|ing)|rose|surg(?:es?|ed)|jump(?:s|ed)?|soar(?:s|ed)?|gains?|rall(?:y|ies|ied)|climb(?:s|ed)?|up|pressure)\b|\b(?:slides?|sinks|tanks|plunges|slips)\s+(?:on|after|\d)/i;

// Selling a stake is itself market news, so it may sit with the fall it caused.
const STAKE_SALE = /\b(?:block deals?|bulk deals?|stake|offloads?|sells?|sold|equity)\b/i;

/** True or false, or null when the price move is only a side note ("signs plant deal; shares down 2%"). */
function marketMove(text) {
  if (STAKE_SALE.test(text)) return null;
  const at = text.search(MARKET_MOVE);
  if (at < 0) return false;
  return /[;|]/.test(text.slice(0, at)) ? null : true;
}

/** "10 best wins over Tottenham" looks back; it is not a report of this week's match. */
const LOOK_BACK = /\b(?:\d+|our|the)\s+(?:of\s+(?:our|the|their)\s+)?(?:best|greatest|biggest|most memorable)\s+(?:[\w'-]+\s+){0,4}(?:wins?|victories|goals|matches|games|moments|innings|knocks)\b|\bon this day\b|\bthrowback\b/i;

/** "OnePlus 13 vs iQOO 16" weighs two products; it is not news of either. Teams carry no model number. */
const COMPARISON = /^compar(?:e|ing)\b|\b(?!\d{4}|\d+(?:st|nd|rd|th)\b)[a-z]*\d{1,3}[a-z]*\+?(?:\s[\w()+]+){0,3}\s+vs?\.?\s/i;

// "Under-19s vs", "3/46 vs Kerala", "after 179 vs Sri Lanka".
const SPORT_FIGURES = /\bunder-?\s?\d\d|u-?\d\d\b|\d\/\d+\s+vs?\b|\b(?:with|after|of|for|his|her)\s+\d+\*?\s+vs?\b/i;

const LAUNCHED = /\b(?:launch(?:es|ed)|debut(?:s|ed)|(?:goes?|is|are|now|went) official|announce[sd]|unveil(?:s|ed)|introduce[sd])\b/i;
// "To be unveiled", "launch date announced": still to come. So is a bare "India launch".
const TO_COME = /\b(?:to|will) be \w+|\blaunch(?: date)? (?:\w+ )?announced\b/gi;
const hasLaunched = text => LAUNCHED.test(text.replace(TO_COME, ''));
const RUMOUR = /\b(?:may|might|could|leak(?:s|ed)?|tipped|tipster|hints?|rumou?r(?:s|ed)?|expected|to (?:launch|debut)|set to|launching|launch (?:today|soon|date)|drops today|reportedly)\b/i;
const MODEL = /\b([A-Z][A-Za-z]*)[ -]?(?!20[2-4]\d\b)(\d{1,4}[A-Za-z]?)\b(?![,.]\d|[-–]\d{1,2}\b|\s?(?:%|(?:crore|lakh|million|billion|fps|hz|mah|mp|mw|kw|gb|tb|km|inch(?:es)?|years?|days?|hours?|people)\b))/gi;
const NOT_A_MODEL = /^(?:[tug]|launch\w*|debut\w*|unveil\w*|announc\w*|introduc\w*|claims?|gets?|hits?|reveals?|promis\w*|first|new|dual|triple|upcoming|its?|the|and|but|all|no|than|from|above|about|among|against|since|just|nearly|every|most|last|your|used|score|match|signs|check|feature|are|network|wins?|beats?|rs|inr|usd|top|over|in|for|to|by|at|of|under|day|after|only|with|phase|season|group|class|stage|round|part|week|chapter|gen|level|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)$/i;
const MARKET = /\b(?:in|for) (india|china|europe|japan|indonesia|malaysia|pakistan|bangladesh|nepal|(?:the )?(?:us|uk|uae)|global)\b/i;

const modelsIn = text => [...text.matchAll(MODEL)].filter(([, name]) => !NOT_A_MODEL.test(name) && /^[A-Z]/.test(name));
const modelName = ([, name, number]) => `${name} ${number}`.toLowerCase();
/** "OnePlus Turbo 7 Pro debuts in China": the model that was launched, and where. */
function launchOf(text) {
  if (!hasLaunched(text) || RUMOUR.test(text)) return null;
  // The first model is the product; later ones are its chip or its rivals.
  const [model] = modelsIn(text);
  // "Unveils a gaming mode on the 17 Ultra" launches the mode, not the phone.
  if (!model || /\s(?:on|to|for|with|of)\s/i.test(text.slice(0, model.index))) return null;
  return { model: modelName(model), place: text.match(MARKET)?.[1].toLowerCase().replace('the ', '') || '' };
}
// "Kia Carens vs Tata Punch - Price, Mileage & Features": no model number needed.
const SPEC_SHEET = /\svs?\.?\s.*\b(?:price|specs|mileage|range)\b.*\b(?:features|compared|comparison)\b/i;
/** What a headline about a product that is not out yet actually reports. The first that fits, wins. */
const PREVIEWS = [
  ['trial', /\b(?:drop|durability|bend|torture) tests?\b|\b(?:guinness|world)\b.{0,20}\brecord\b/i],
  ['video', /\bhands-on\b|\bunboxing\b/i],
  ['photo', /\b(?:live|real-life|leaked|new) (?:photos?|images?|pictures)\b/i],
  ['price', /\b(?:price|pricing)s? (?:\w+ )?(?:leak\w*|tipped|surfaces?|confirmed)\b|\bcould cost\b/i],
  ['tease', /\bteas(?:es|ed|er)\b|\bfirst official look\b/i],
  ['tip', /\b(?:may|might|could|leak(?:s|ed)?|tipped|tipster|rumou?r(?:s|ed)?|reportedly)\b/i],
  ['design', /\bdesign\b.{0,60}\b(?:revealed|explained|teased)\b/i],
  ['date', new RegExp(`\\blaunch date\\b|\\b(?:will|to) (?:launch|debut|be unveiled|arrive)\\b.*\\b(?:this week|next week|${MONTH} \\d{1,2})\\b`, 'i')],
];
const GADGET = /\b(?:smart)?phones?\b|\bfoldables?\b|\btablets?\b|\bsmartwatch\b|\bearbuds\b/i;
const PRODUCT_TALK = /\b(?:launch\w*|debut\w*|price\w*|pricing|specs?|specifications?|design|battery|camera|display|chip\w*|processor|colou?rs?|renders?|variant|leak\w*|tipped|tipster|\d+ ?mah)\b|\b(?:smart)?phones?\b/i;
function previewOf(text) {
  if (!modelsIn(text).length && !GADGET.test(text)) return '';
  const kind = PREVIEWS.find(([, wording]) => wording.test(text))?.[0] || '';
  // "Boeing 787 crash report may never be public" is no product rumour.
  return kind === 'tip' && !PRODUCT_TALK.test(text) ? '' : kind;
}
const samePreview = (a, b) => ['price', 'date', 'design', 'photo', 'video'].includes(a.preview) && a.preview === b.preview
  && a.lead !== '' && a.lead === b.lead;

/** The things weighed in "Compare A vs. B vs. C", in any order. */
function comparedIn(text) {
  const plain = /\s/.test(text) ? text : text.replace(/-/g, ' ');
  if (!(COMPARISON.test(plain) || SPEC_SHEET.test(plain)) || SPORT_FIGURES.test(plain)) return null;
  return plain.toLowerCase().replace(/^compare\s/, '').replace(/\(20\d\d\)/g, '').split(/[:?]|\s-\s/)[0].split(/\svs?\.?\s/)
    .map(side => new Set(side.match(/[a-z0-9+]+/g) || []));
}
const VARIANT = /^(?:pro\+?|max|ultra|plus|mini|lite|neo|fe|se|fold|flip|air)$/;
// "Galaxy S26" may be "Samsung Galaxy S26", but it is not "Galaxy S26 Ultra".
const within = (a, b) => [...a].every(word => b.has(word)) && ![...b].some(word => VARIANT.test(word) && !a.has(word));
const otherComparison = (a, b) => Boolean(a) !== Boolean(b) || Boolean(a && b
  && (a.length !== b.length || !a.every(side => b.some(other => within(side, other) || within(other, side)))));
/** "Xiaomi Redmi Note 18 Pro (China)": a product page's title, not news. */
const isProductPage = text => modelsIn(text).length > 0 && !LAUNCHED.test(text) && !/[-:]/.test(text)
  && text.replace(/\([^)]*\)/g, '').trim().split(/\s+/).every(word => /^[A-Z\d]/.test(word)) && text.trim().split(/\s+/).length <= 7;
const sameLaunch = (a, b) => Boolean(a.launch && b.launch) && a.launch.model === b.launch.model;
const otherPlace = (a, b) => sameLaunch(a, b) && Boolean(a.launch.place && b.launch.place) && a.launch.place !== b.launch.place;

/** A handshake or a viral clip from a match is not the match result. */
const SIDELINE = /\b(?:hand-?shakes?|shak(?:e|es|ing) hands|eye contact|body language|(?:goes|went|going) viral|viral (?:video|clip|moment)|fans (?:point|spot|notice|react))\b/i;
const RESULT = /\b(?:wins?|won|victory|beat|beats|clinch(?:es)?|seals?|century|centuries|tons?|hundreds?)\b/i;

/** A record in runs, the next century on the list, and a target of 100 centuries are three subjects. */
function milestones(text) {
  const found = new Set();
  if (/\b\d{1,3}(?:,\d{3})+\s+(?:[\w'-]+\s+){0,3}runs\b|\b\d{4,}\s+(?:[\w'-]+\s+){0,3}runs\b/i.test(text)) found.add('runs');
  if (/\b\d+(?:st|nd|rd|th)\s+(?:[\w'-]+\s+){0,2}(?:centur(?:y|ies)|tons?|hundreds?)\b/i.test(text)) found.add('next century');
  if (/\b\d{2,3}\s+(?:[\w'-]+\s+){0,1}(?:centuries|tons|hundreds)\b/i.test(text)) found.add('century count');
  return found;
}

/** Standing pages cut from one template: on-road prices by town, used-car adverts, player statistics, share-price tickers. */
const REFERENCE_PAGE = /\bon[- ]road price\b|\bprice in [A-Z]\w+ - \w+ 20\d\d\b|\bcareer stats\b|\blive scores?$|\b(?:market cap|current ratio|p\/e ratio|number of employees|share price today|live price)\b|^full match\b|^(?:second[- ]hand|used) (?:19|20)\d\d\b|\bfor sale (?:at|in)\b/i;
const REVIEW = /\breview(?:ed)?\s*(?::|-|\||$)|\bfirst impressions?\b/i;
const GUIDE = /\b(?:all|everything) (?:you|we) (?:need to )?know\b|\bwhat (?:we|to|you) (?:know|expect)\b|\bwhat(?:'s| is) at stake\b/i;
const FULL_LIST = /\b(?:full|complete) (?:players?|squad|list|schedule)\b.*\b(?:list|players|prices?|squad)\b|\b(?:standings|points table)\b/i;
/** What sort of piece this is, when it is not a plain report of an event. */
function formOf(text) {
  if (REVIEW.test(text)) return 'review';
  // "X launched: here's all you need to know" is still the news of the launch.
  if (GUIDE.test(text) && !/\bhere(?:'s| is)\b/i.test(text) && !hasLaunched(text) && !RUMOUR.test(text) && !RESULT.test(text)) return 'guide';
  return FULL_LIST.test(text) ? 'list' : '';
}
const VEHICLE = /\b(?:e-?suvs?|suvs?|evs?|cars?|sedan|hatchback|motorcycle|scooter)\b/i;
const TEASED = /\bteas(?:es|ed|ers?)\b/i;
const BOMB_SCARE = /\bbomb\b|\bhoax (?:call|threat|e-?mail)|\bsuspicious (?:bag|box|object|package|suitcase)|\bunattended bag/i;
/** Pairs of wording that report different events about one subject. */
const STAGES = [
  // The attempt that was called off, and the one that worked.
  [/\b(?:aborts?|aborted|scrubs?|scrubbed|postpon\w+|called off|calls off|halts? (?:launch|countdown)|delay(?:s|ed))\b/i,
    /\b(?:achiev\w+|complet\w+|catch(?:es)?|caught|lands|landed|recovers?|recovered|succe\w+|lifts? off|blasts? off)\b/i],
  // A vote, and what others say about it.
  [/\b(?:pass(?:es|ed)|votes?|voted|approv(?:es|ed)|clears?|cleared)\b.*\b(?:bills?|law|act|resolution|controls?|exports?)\b/i,
    /\b(?:critici[sz]\w+|condemn\w*|vows?|slams?|slammed|urges?|backlash|reacts?|hits? (?:out|back)|calls? for)\b/i],
];
const [, [VOTED]] = STAGES;
const CHAMBER = /\b(?:house|senate|lok sabha|rajya sabha|assembly|council)\b/gi;

/** "Kane's contract: years, money, analysis" and "Musiala's contract: years, money, analysis". */
function sameTemplate(a, b) {
  const [one, two] = [a.text, b.text].map(text => text.match(/^(.+?)(?:: | - )(.+)$/));
  return Boolean(one && two) && !a.compared && one[2] === two[2] && one[1] !== two[1] && one[2].split(' ').length >= 3;
}

/** What a company or person did, in a few broad kinds. */
const ACTS = [
  ['drop', /^(?:drops?|dropped|removes?|removed|cancels?|cancelled|omits?|scraps?|scrapped|won't|suspends?|suspended)$/i],
  ['buy', /^(?:orders|ordered|buys|bought|acquires|acquired)$/i],
  ['launch', /^(?:launch(?:es|ed)|unveil(?:s|ed)|introduce[sd])$/i],
  ['record', /^(?:surpass(?:es|ed)|overtakes?|overtook|breaks|broke|equals|equalled|becomes|became|achieves|achieved)$/i],
];
/** "Emirates drops the 777X": who, and which kind of act. */
function actOf(text) {
  const words = text.replace(/^[^:]{2,30}:\s+/, '').split(/\s+/);
  for (let at = 1; at <= 3 && at < words.length && /^\p{Lu}/u.test(words[at - 1]); at += 1) {
    const kind = ACTS.find(([, wording]) => wording.test(words[at]))?.[0];
    if (kind) return { kind, who: words.slice(0, at).flatMap(word => word.toLowerCase().replace(/'s$/, '').match(/[\p{L}\p{N}]+/gu) || []) };
  }
  return null;
}
/** Emirates and Lufthansa each dropping one jet are two decisions, unless a headline names both. */
function otherActor(a, b) {
  if (!a.act || !b.act || a.act.kind !== b.act.kind) return false;
  const names = (fact, who) => who.some(word => fact.text.toLowerCase().includes(word));
  return !names(b, a.act.who) && !names(a, b.act.who);
}

function otherKind(a, b) {
  if (a.reference || b.reference || a.form !== b.form || a.scare !== b.scare || sameTemplate(a, b) || otherActor(a, b)) return true;
  // A new teaser for a car is not the news of its name or its price.
  if (a.teased !== b.teased && (a.vehicle || b.vehicle)) return true;
  // One bill, voted on in two houses.
  if (a.voted && b.voted && disjoint(a.chambers, b.chambers)) return true;
  return a.stages.some(([first, second], index) => {
    const [otherFirst, otherSecond] = b.stages[index];
    return (first && !second && otherSecond && !otherFirst) || (second && !first && otherFirst && !otherSecond);
  });
}

/** Facts that make two similar headlines different stories. */
function facts(title, topic = new Set()) {
  const text = plainLetters(longNames(title.replace(/[\u2010-\u2015]/g, '-')));
  return {
    text,
    // Scorelines and matches: "2-1", "IND vs ZIM", "3rd ODI", "Day 4".
    scores: matchAll(text, /\b\d{1,3}-\d{1,3}\b(?!-)/g),
    matches: matchSides(text, topic),
    phase: phaseOf(text),
    squad: squadOf(text),
    ordinals: matchAll(text, /\b\d+(?:st|nd|rd|th)\s+(?:odi|t20i?|test|match|phase|round|edition|quarter)\b|\b(?:first|second|third|fourth|fifth)\s+(?:odi|t20i?|test|phase|round)\b|\bday\s+\d+\b|\bq[1-4]\b/gi),
    sides: OPPOSITES.map(([left, right]) => [left.test(text), right.test(text)]),
    negated: NEGATED.test(text),
    market: marketMove(text),
    lookBack: LOOK_BACK.test(text),
    milestones: milestones(text),
    // "Reaches 12th ODI hundred" and "fastest to 12 ODI hundreds" count the same one.
    centuries: text.match(/\b(\d{1,3})(?:st|nd|rd|th)?\s+(?:[\w'-]+\s+){0,2}(?:centur(?:y|ies)|tons?|hundreds?)\b/i)?.[1] || '',
    sideline: SIDELINE.test(text),
    launch: launchOf(text),
    rumour: RUMOUR.test(text) && !hasLaunched(text),
    preview: previewOf(text),
    lead: modelsIn(text).slice(0, 1).map(modelName).join(''),
    compared: comparedIn(text),
    models: new Set(modelsIn(text).map(modelName)),
    // A page titled with a name alone reports nothing.
    bare: text.trim().split(/\s/.test(text.trim()) ? /\s+/ : '-').length <= 2 || isProductPage(text),
    result: RESULT.test(text),
    appointee: appointee(text),
    form: formOf(text),
    act: actOf(text),
    reference: REFERENCE_PAGE.test(text),
    scare: BOMB_SCARE.test(text),
    teased: TEASED.test(text),
    vehicle: VEHICLE.test(text),
    voted: VOTED.test(text),
    chambers: matchAll(text, CHAMBER),
    stages: STAGES.map(([first, second]) => [first.test(text), second.test(text)]),
  };
}

const FULL_DATE = new RegExp(`\\b(?:(\\d{1,2}) (${MONTH})|(${MONTH}) (\\d{1,2})),? 20\\d\\d\\b`, 'gi');
const NUMBERED = /\b([a-z]{0,2}[A-Z][A-Za-z]*)[ -]?(\d+(?:\.\d+)*)(?![\d,]|\s?(?:%|crore|lakh|million|billion))/g;
const NOT_A_SERIES = new RegExp(`^(?:${MONTH}|rs|inr|usd|magnitude|top|over|in|for|to|by|at|of|under|day|after|only)$`, 'i');

/**
 * "iOS 27.3" and "iOS 27.4", lottery draws "BT-85" and "SM-86", two dated
 * fixtures: headlines cut from one template, each about its own item.
 */
function numberSeries(all) {
  const plain = new Set(all.flatMap(fact => fact.text.match(/\b[a-z]+\b/g) || []));
  const seen = new Map();
  for (const fact of all) {
    fact.series = new Map();
    for (const [, name, number] of fact.text.matchAll(NUMBERED)) {
      const key = name.toLowerCase();
      if (NOT_A_SERIES.test(key) || plain.has(key)) continue;
      fact.series.set(key, (fact.series.get(key) || new Set()).add(number));
      seen.set(key, (seen.get(key) || new Set()).add(number));
    }
    fact.dates = new Set([...fact.text.matchAll(FULL_DATE)].map(([, day, month, other, date]) => `${Number(day || date)} ${(month || other).slice(0, 3).toLowerCase()}`));
    // A draw number names one item outright, whatever letters come first.
    fact.codes = new Set([...matchAll(fact.text, /\b[A-Z]{2}[- ]\d{2,3}\b/g)].map(code => code.replace(' ', '-')));
  }
  for (const fact of all) for (const key of fact.series.keys()) if (seen.get(key).size < 2) fact.series.delete(key);
  return all;
}

const otherItem = (a, b) => Boolean(a.series && b.series) && (disjoint(a.dates, b.dates) || disjoint(a.codes, b.codes)
  || [...a.series].some(([key, numbers]) => b.series.has(key) && disjoint(numbers, b.series.get(key))));

const otherMatch = (a, b) => a.matches.length > 0 && b.matches.length > 0 && !a.matches.some(one => b.matches.some(two => sameMatch(one, two)));
const sameCoverage = (a, b) => a.phase && a.phase === b.phase && a.squad === b.squad && a.ordinals.size === b.ordinals.size
  && a.matches.length > 0 && b.matches.length > 0 && !otherMatch(a, b);

function conflicts(a, b) {
  if (otherKind(a, b) || otherItem(a, b) || disjoint(a.scores, b.scores) || otherMatch(a, b) || disjoint(a.ordinals, b.ordinals)) return true;
  // The women's match is not the men's.
  if (a.squad !== b.squad && a.phase && b.phase && a.matches.length && b.matches.length) return true;
  // Line-ups and results of one match are read at different times.
  if (a.phase && b.phase && a.phase !== b.phase && a.matches.length && b.matches.length) return true;
  if (a.market !== null && b.market !== null && a.market !== b.market) return true;
  if (a.lookBack !== b.lookBack && (a.lookBack ? b : a).phase) return true;
  if ((disjoint(a.milestones, b.milestones) && !(a.centuries && a.centuries === b.centuries)) || otherComparison(a.compared, b.compared) || a.bare || b.bare) return true;
  // What may come next is not the launch itself, nor is a launch elsewhere.
  if ((a.launch && b.rumour) || (b.launch && a.rumour) || otherPlace(a, b)) return true;
  if (a.preview && b.preview && a.preview !== b.preview) return true;
  // Two models from one maker, each with its own launch.
  if ((a.launch || b.launch || a.preview || b.preview) && disjoint(a.models, b.models)) return true;
  if (a.sideline !== b.sideline && (a.sideline ? b : a).result) return true;
  // The same job title at two teams, given to two people.
  if (disjoint(a.appointee, b.appointee)) return true;
  return a.sides.some(([left, right], index) => {
    const [otherLeft, otherRight] = b.sides[index];
    // A headline naming both sides ("rejected, then approved") conflicts with neither.
    return (left && !right && otherRight && !otherLeft) || (right && !left && otherLeft && !otherRight);
  });
}

/**
 * Following a team: once "Deportivo vs Real Madrid" is seen, "Mbappe double in
 * win over Deportivo" is about that match too.
 */
function nameOpponents(all) {
  const opponents = new Set(all.flatMap(fact => fact.matches).filter(sides => sides.some(side => side[0] === '@')).flat().flat().filter(word => word !== '@' && word.length > 3));
  for (const fact of all) {
    if (fact.matches.length || !fact.phase) continue;
    const named = [...new Set(fact.text.toLowerCase().match(/[a-z']+/g) || [])].filter(word => opponents.has(word));
    if (named.length) fact.matches = [[['@'], named]];
  }
  return all;
}

/**
 * "Rohit" and "Sharma" are one fact, not two. Words that nearly always sit next
 * to each other in this batch are folded into one subject.
 */
function subjects(docs) {
  const alone = new Map();
  const pairs = new Map();
  for (const words of docs) {
    new Set(words).forEach(word => alone.set(word, (alone.get(word) || 0) + 1));
    new Set(words.slice(1).map((word, index) => `${words[index]} ${word}`)).forEach(pair => pairs.set(pair, (pairs.get(pair) || 0) + 1));
  }
  const owner = new Map();
  [...pairs].filter(([pair, count]) => {
    const [left, right] = pair.split(' ');
    return count >= 3 && left !== right && count >= 0.6 * Math.max(alone.get(left), alone.get(right));
  }).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).forEach(([pair]) => {
    const [left, right] = pair.split(' ');
    if (!owner.has(left) && !owner.has(right)) { owner.set(left, pair); owner.set(right, pair); }
  });
  return owner;
}

/**
 * Names these reports write two ways: "RIL" beside "Reliance Industries",
 * "Venezuelan" beside "Venezuela". Learned from the batch, so no list to keep.
 */
function spellings(titles) {
  const initials = new Map();
  const known = new Set();
  for (const title of titles) {
    const words = title.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    words.forEach(word => known.add(word.toLowerCase()));
    words.forEach((word, at) => {
      const next = words[at + 1];
      if (!next || !/^\p{Lu}/u.test(word) || !/^\p{Lu}/u.test(next)) return;
      const names = storyWords(`${word} ${next}`);
      const key = (word[0] + next[0]).toLowerCase();
      if (names.length === 2) initials.set(key, (initials.get(key) || new Map()).set(names.join(' '), (initials.get(key)?.get(names.join(' ')) || 0) + 1));
    });
  }
  const usual = key => {
    const [first, second] = [...(initials.get(key) || [])].sort((a, b) => b[1] - a[1]);
    return first && first[1] >= 4 && first[1] >= 4 * (second?.[1] || 0) ? first[0].split(' ') : null;
  };
  return word => {
    // Companies: the letters of the name, then L for Limited.
    if (/^[a-z]{2}l$/.test(word)) return usual(word.slice(0, 2)) || [word];
    if (word.length > 6 && word.endsWith('n') && known.has(word.slice(0, -1))) return storyWords(word.slice(0, -1));
    return [word];
  };
}

/** "Pakistan Super League" beside "PSL" is one name written two ways. */
function shortenNames(titles) {
  const short = new Set(titles.flatMap(title => title.match(/\b[A-Z]{3,5}\b/g) || []));
  const LONG = /\b[A-Z][a-z]+(?:\s+(?:of|and|for|the)\b)?(?:\s+[A-Z][a-z]+){2,4}\b/g;
  const names = new Map();
  for (const title of titles) {
    for (const [phrase] of title.matchAll(LONG)) {
      const words = phrase.split(/\s+/);
      for (let from = 0; from < words.length; from += 1) {
        for (let to = from + 3; to <= words.length; to += 1) {
          const part = words.slice(from, to);
          const letters = part.filter(word => /^[A-Z]/.test(word)).map(word => word[0]).join('');
          if (short.has(letters)) names.set(part.join(' '), letters);
        }
      }
    }
  }
  return titles.map(title => [...names].reduce((text, [long, letters]) => text.split(long).join(letters), title));
}

function vectorise(reports, ignored) {
  const full = shortenNames(reports.map(report => longNames(report.title)));
  const spell = spellings(full);
  const titles = full.map(title => storyWords(title).flatMap(spell).filter(word => !ignored.has(word)));
  const owner = subjects(titles);
  const docs = reports.map((report, at) => {
    const terms = new Map();
    const words = titles[at].map(word => owner.get(word) || word).filter((word, index, all) => word !== all[index - 1]);
    words.forEach((word, index) => {
      terms.set(word, GENERIC.has(word) ? 0.45 : 1);
      if (index) terms.set(`${words[index - 1]}+${word}`, OPTIONS.pairWeight);
    });
    terms.titleTerms = new Set(words);
    // Aggregator feeds repeat the headline as the summary; only use real ones.
    const summary = report.summary && !String(report.summary).startsWith(String(report.title).slice(0, 40)) ? storyWords(String(report.summary).slice(0, 240)) : [];
    for (const raw of summary) {
      const word = owner.get(raw) || raw;
      if (!ignored.has(raw) && !terms.has(word)) terms.set(word, 0.3);
    }
    return terms;
  });
  const seen = new Map();
  for (const terms of docs) for (const term of terms.keys()) seen.set(term, (seen.get(term) || 0) + 1);
  const total = docs.length;
  return docs.map(terms => {
    const out = new Map();
    for (const [term, weight] of terms) {
      // Capped, so one-off words cannot drown what the reports have in common.
      const rarity = Math.min(OPTIONS.rarityCap, Math.log((total + 2) / (seen.get(term) + 0.5)));
      if (rarity > 0) out.set(term, weight * rarity);
    }
    out.titleTerms = terms.titleTerms;
    return out;
  });
}

const OPTIONS = { rarityCap: 2.4, threshold: 0.31, mixedThreshold: 0.3, sameSource: 0.5, gapHours: 240, minShared: 2, pairWeight: 0.25,
  coreSize: 3,
  // One topic's search results share a subject; a mixed page needs stronger proof.
  coreTopic: { share: 0.15, match: 0.32, rareWords: 2, rareMatch: 0.22 }, coreMixed: { share: 0.25, match: 0.6, rareWords: 2, rareMatch: 0.24 }, coreHits: 3, rareSize: 2, rareHours: 36, coreHours: 96, matchHours: 36, launchHours: 120,
  sequelSide: 3, sequelGap: 8, oldShare: 0.6, newShare: 0.4, leak: 0.12, alike: 0.65, strayConflicts: 0.1 };

const norm = vector => Math.sqrt([...vector.values()].reduce((sum, value) => sum + value * value, 0)) || 1;

const hoursApart = (a, b) => Math.max(0, Math.max(a.from, b.from) - Math.min(a.to, b.to)) / HOUR;

function similarity(a, b) {
  const [small, large] = a.vector.size <= b.vector.size ? [a, b] : [b, a];
  let dot = 0;
  let shared = 0;
  for (const [term, value] of small.vector) {
    const other = large.vector.get(term);
    if (other) { dot += value * other; if (!term.includes('+') && !GENERIC.has(term)) shared += 1; }
  }
  if (shared < OPTIONS.minShared) return 0;
  const gap = hoursApart(a, b);
  // One site repeating a headline shape ("Dream11 prediction…") is a series, not a story.
  const sameSource = a.sources.size === 1 && b.sources.size === 1 && [...a.sources][0] === [...b.sources][0];
  return (dot / (a.norm * b.norm)) * Math.max(0.4, 1 - gap / OPTIONS.gapHours) * (sameSource ? OPTIONS.sameSource : 1);
}

function merge(a, b) {
  const vector = new Map(a.vector);
  for (const [term, value] of b.vector) vector.set(term, (vector.get(term) || 0) + value);
  return { members: [...a.members, ...b.members], vector, norm: norm(vector), from: Math.min(a.from, b.from), to: Math.max(a.to, b.to),
    sources: new Set([...a.sources, ...b.sources]), facts: [...a.facts, ...b.facts], titles: [...a.titles, ...b.titles] };
}

const wordCounts = cluster => {
  const count = new Map();
  cluster.titles.forEach(terms => terms.forEach(term => count.set(term, (count.get(term) || 0) + 1)));
  return count;
};

/**
 * "Oocyte case takes a political turn", "minister on oocyte case": two reports
 * worded differently, joined by words that no other story on the page uses.
 */
function joinOnRareWords(clusters, allowed, core) {
  const all = clusters.map(cluster => ({ cluster, count: wordCounts(cluster) }));
  const spread = new Map();
  for (const { count } of all) for (const [term, n] of count) spread.set(term, (spread.get(term) || 0) + n);
  const scoreOf = (a, b) => {
    if (Math.min(a.cluster.members.length, b.cluster.members.length) > OPTIONS.rareSize || hoursApart(a.cluster, b.cluster) > OPTIONS.rareHours) return 0;
    const rare = [...a.count].filter(([term, n]) => b.count.has(term) && !GENERIC.has(term) && !/^\d{1,2}$/.test(term) && spread.get(term) === n + b.count.get(term));
    if (rare.length < core.rareWords) return 0;
    const score = similarity(a.cluster, b.cluster);
    return score >= core.rareMatch && allowed(a.cluster, b.cluster) ? score : 0;
  };
  for (;;) {
    let top = { score: 0 };
    for (let one = 0; one < all.length; one += 1) for (let two = one + 1; two < all.length; two += 1) {
      const score = scoreOf(all[one], all[two]);
      if (score > top.score) top = { score, one, two };
    }
    if (!top.score) return all.map(({ cluster }) => cluster);
    const cluster = merge(all[top.one].cluster, all[top.two].cluster);
    all[top.one] = { cluster, count: wordCounts(cluster) };
    all.splice(top.two, 1);
  }
}

/**
 * Second look at reports left on their own. A short or oddly worded headline
 * scores low on overall similarity, yet clearly belongs to a story when most of
 * its words are the ones that story's headlines keep using.
 */
function gather(found, allowed, core) {
  // Previews of one match are one story, and so are its scores and ratings.
  const clusters = [];
  for (const cluster of found) {
    const at = clusters.findIndex(other => allowed(cluster, other) && (
      (hoursApart(cluster, other) <= OPTIONS.matchHours && cluster.facts.some(a => other.facts.some(b => sameCoverage(a, b))))
      || (hoursApart(cluster, other) <= OPTIONS.launchHours && cluster.facts.some(a => other.facts.some(b => sameLaunch(a, b) || samePreview(a, b))))));
    if (at < 0) clusters.push(cluster);
    else clusters[at] = merge(clusters[at], cluster);
  }
  const titleTerms = cluster => cluster.titles.flatMap(terms => [...terms]);
  const spread = new Map();
  clusters.forEach(cluster => cluster.titles.forEach(terms => terms.forEach(term => spread.set(term, (spread.get(term) || 0) + 1))));
  const weigh = term => (GENERIC.has(term) ? 0.45 : 1) * Math.min(OPTIONS.rarityCap, Math.log((spread.total + 2) / (spread.get(term) + 0.5)));
  spread.total = clusters.reduce((sum, cluster) => sum + cluster.members.length, 0);
  const cores = new Map();
  const coreOf = cluster => {
    if (!cores.has(cluster)) {
      const count = new Map();
      titleTerms(cluster).forEach(term => count.set(term, (count.get(term) || 0) + 1));
      cores.set(cluster, new Set([...count].filter(([, n]) => n >= Math.max(2, core.share * cluster.members.length)).map(([term]) => term)));
    }
    return cores.get(cluster);
  };
  const big = clusters.filter(cluster => cluster.members.length >= OPTIONS.coreSize);
  let rest = clusters.filter(cluster => cluster.members.length < OPTIONS.coreSize);
  /** Share of a headline's words, by weight, that the story's headlines keep using. */
  const fitOf = (terms, story) => {
    const own = [...terms];
    const hit = own.filter(term => coreOf(story).has(term));
    const part = hit.reduce((sum, term) => sum + weigh(term), 0) / (own.reduce((sum, term) => sum + weigh(term), 0) || 1);
    return hit.filter(term => !GENERIC.has(term)).length >= OPTIONS.coreHits ? part : 0;
  };
  const added = new Map(big.map(cluster => [cluster, []]));
  rest = rest.filter(cluster => {
    let top = null;
    for (const story of big) {
      if (hoursApart(cluster, story) > OPTIONS.coreHours || !allowed(cluster, story)) continue;
      const fits = cluster.titles.map(terms => fitOf(terms, story));
      const fit = Math.min(...fits);
      if (fit >= core.match && fit > (top?.fit || 0)) top = { fit, story };
    }
    if (top) added.get(top.story).push(cluster);
    return !top;
  });
  const out = big.map(story => added.get(story).reduce(merge, story));
  return joinOnRareWords([...out, ...rest], allowed, core);
}

/**
 * Two events on one subject share most of their words: a parachute test, then a
 * capsule test for the same spacecraft. Split a story where, after a quiet spell,
 * the word its earlier headlines kept using gives way to a new one. Both signs are
 * needed: a follow-up keeps the old word, and a second angle arrives alongside.
 */
function splitSequels(cluster, list) {
  const rows = cluster.members.map((member, index) => ({ member, at: Number(list[member].publishedAt) || 0, terms: cluster.titles[index] })).sort((a, b) => a.at - b.at);
  const { sequelSide, sequelGap, oldShare, newShare, leak } = OPTIONS;
  const shareOf = (part, term) => part.filter(row => row.terms.has(term)).length / part.length;
  const words = [...new Set(rows.flatMap(row => [...row.terms]))].filter(term => !GENERIC.has(term));
  // Two halves that read alike are one story told over days, not two events.
  const likeness = (x, y) => {
    const [p, q] = [x, y].map(part => new Map(words.map(term => [term, shareOf(part, term)])));
    return words.reduce((sum, term) => sum + p.get(term) * q.get(term), 0) / (norm(p) * norm(q));
  };
  let best = null;
  for (let cut = sequelSide; cut <= rows.length - sequelSide; cut += 1) {
    if ((rows[cut].at - rows[cut - 1].at) / HOUR < sequelGap) continue;
    const [before, after] = [rows.slice(0, cut), rows.slice(cut)];
    const gone = words.filter(term => shareOf(before, term) >= oldShare && shareOf(after, term) <= leak).sort((a, b) => shareOf(before, b) - shareOf(before, a))[0];
    const fresh = words.filter(term => shareOf(after, term) >= newShare && shareOf(before, term) <= leak).sort((a, b) => shareOf(after, b) - shareOf(after, a))[0];
    if (!gone || !fresh) continue;
    if (likeness(before, after) > OPTIONS.alike) continue;
    const strength = shareOf(before, gone) + shareOf(after, fresh);
    if (strength > (best?.strength || 0)) best = { strength, cut, gone, fresh };
  }
  if (!best) return [cluster.members];
  const late = rows.filter((row, index) => (row.terms.has(best.gone) ? false : row.terms.has(best.fresh) || index >= best.cut)).map(row => row.member);
  return [cluster.members.filter(member => !late.includes(member)), late];
}

/**
 * Returns arrays of the given reports, largest evidence first within each.
 * Agglomerative on cluster centroids: the shared vocabulary of a growing story
 * dominates, so a stray word in one headline cannot chain two stories together.
 */
export function groupStoryReports(reports, { ignoreWords = [], threshold = ignoreWords.some(Boolean) ? OPTIONS.threshold : OPTIONS.mixedThreshold } = {}) {
  const list = (Array.isArray(reports) ? reports : []).filter(report => report && String(report.title || '').trim());
  if (list.length < 2) return list.map(report => [report]);
  const ignored = new Set(ignoreWords.map(longNames).flatMap(storyWords));
  const topic = new Set(ignoreWords.length === 1 ? plainLetters(longNames(ignoreWords[0])).toLowerCase().split(/\s+/).filter(word => word && word !== 'fc') : []);
  const named = nameOpponents(list.map(report => facts(String(report.title).replace(JOINED_MODEL, '$1 $2'), topic)));
  const known = ignored.size ? numberSeries(named) : named;
  let clusters = vectorise(list, ignored).map((vector, index) => {
    const at = Number(list[index].publishedAt) || 0;
    return { members: [index], vector, norm: norm(vector), from: at, to: at, sources: new Set([String(list[index].source || '').toLowerCase()]), facts: [known[index]], titles: [vector.titleTerms] };
  });
  // One oddly worded report must not cut a large story off from its other half.
  const allowed = (a, b) => {
    const most = Math.floor(a.facts.length * b.facts.length * OPTIONS.strayConflicts);
    let found = 0;
    return !a.facts.some(left => b.facts.some(right => conflicts(left, right) && (found += 1) > most));
  };
  const scoreOf = (a, b) => { const score = similarity(a, b); return score >= threshold && allowed(a, b) ? score : 0; };
  // best[i] = strongest partner with a higher position; refreshed only when needed.
  const bestFor = index => {
    let top = { score: 0, with: -1 };
    for (let other = index + 1; other < clusters.length; other += 1) {
      if (!clusters[other]) continue;
      const score = scoreOf(clusters[index], clusters[other]);
      if (score > top.score) top = { score, with: other };
    }
    return top;
  };
  const best = clusters.map((_, index) => bestFor(index));
  for (;;) {
    let at = -1;
    for (let index = 0; index < best.length; index += 1) if (clusters[index] && best[index].score > 0 && (at < 0 || best[index].score > best[at].score)) at = index;
    if (at < 0) break;
    const gone = best[at].with;
    clusters[at] = merge(clusters[at], clusters[gone]);
    clusters[gone] = null;
    best[gone] = { score: 0, with: -1 };
    for (let index = 0; index < clusters.length; index += 1) {
      if (!clusters[index]) continue;
      if (index === at || best[index].with === gone || best[index].with === at) best[index] = bestFor(index);
      else if (index < at) {
        const score = scoreOf(clusters[index], clusters[at]);
        if (score > best[index].score) best[index] = { score, with: at };
      }
    }
  }
  clusters = gather(clusters.filter(Boolean), allowed, ignored.size ? OPTIONS.coreTopic : OPTIONS.coreMixed);
  return clusters.flatMap(cluster => splitSequels(cluster, list)).map(members => members.sort((a, b) => a - b).map(index => list[index]));
}

// The pair rules of this module, for the Main page story ranking (storyRanking/grouping.js).
export { facts as headlineFacts, conflicts as headlinesConflict };
export const __storyGroupingInternalsForTest = { OPTIONS, conflicts, facts, storyWords };
