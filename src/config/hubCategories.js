// The one registry for Hub categories: what exists, what is on by default, and
// how a story's publisher path or wording maps onto a sub-category.
// Terms are matched as whole words by hubClassifier, never as substrings.

const freeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

export const HUB_THIN_COUNT = 3;

export const HUB_CATEGORIES = freeze([
  {
    // On by itself for people who read the app in this language; others can switch it on.
    id: 'tamil-news', label: 'Tamil news', icon: '📰', lanes: ['tamil-news'], halfLifeHours: 12, language: 'ta', cap: 400,
    subs: [
      { id: 'tamilnadu', label: 'Tamil Nadu' },
      { id: 'india', label: 'India' },
      { id: 'world', label: 'World' },
      { id: 'gulf', label: 'Gulf' },
      { id: 'cinema', label: 'Cinema' },
      { id: 'sports', label: 'Sports' },
      { id: 'business', label: 'Business' },
    ],
  },
  {
    id: 'entertainment', label: 'Entertainment', icon: '🎬', lanes: ['entertainment'], halfLifeHours: 18,
    subs: [
      { id: 'tamil', label: 'Tamil' },
      { id: 'hindi', label: 'Hindi' },
      { id: 'south', label: 'Other South' },
      { id: 'hollywood', label: 'Hollywood' },
      { id: 'ott', label: 'OTT' },
      { id: 'tv', label: 'TV & reality' },
      { id: 'other', label: 'More' },
    ],
  },
  {
    id: 'sports', label: 'Sports', icon: '🏆', lanes: ['sports'], halfLifeHours: 12,
    subs: [
      { id: 'cricket', label: 'Cricket' },
      { id: 'football', label: 'Football' },
      { id: 'tennis', label: 'Tennis' },
      { id: 'badminton-chess', label: 'Badminton & chess' },
      { id: 'motorsport', label: 'F1 & motorsport' },
      { id: 'other', label: 'Other sports', defaultOff: true },
      { id: 'us-leagues', label: 'US leagues', defaultOff: true },
      { id: 'combat', label: 'MMA, boxing & WWE', defaultOff: true },
    ],
  },
  {
    id: 'technology', label: 'Tech & startups', icon: '🚀', lanes: ['technology'], halfLifeHours: 20, subs: [],
  },
  {
    id: 'ai', label: 'AI', icon: '🤖', lanes: ['technology'], halfLifeHours: 20, subs: [],
  },
  {
    id: 'business', label: 'Business & money', icon: '💼', lanes: ['business'], halfLifeHours: 14,
    subs: [
      { id: 'markets', label: 'Markets' },
      { id: 'economy', label: 'Economy' },
      { id: 'companies', label: 'Companies' },
      { id: 'crypto', label: 'Crypto' },
    ],
  },
  {
    id: 'science', label: 'Science & space', icon: '🔭', lanes: ['science'], halfLifeHours: 48,
    subs: [{ id: 'space', label: 'Space' }, { id: 'science', label: 'Science' }],
  },
  {
    id: 'health', label: 'Health & lifestyle', icon: '🩺', lanes: ['health'], halfLifeHours: 40,
    subs: [{ id: 'health', label: 'Health' }, { id: 'lifestyle', label: 'Lifestyle' }],
  },
  {
    id: 'gaming', label: 'Gaming & gadgets', icon: '🎮', lanes: ['gaming'], halfLifeHours: 24,
    subs: [{ id: 'games', label: 'Games' }, { id: 'gadgets', label: 'Phones & gadgets' }],
  },
  {
    id: 'social', label: 'Trending & social', icon: '👥', lanes: ['social', 'world', 'india', 'chennai', 'local', 'trichy'],
    halfLifeHours: 14, hideWhenThin: true,
    subs: [
      { id: 'india', label: 'India' },
      { id: 'tamilnadu', label: 'Tamil Nadu' },
      { id: 'muscat', label: 'Oman & Gulf' },
      { id: 'world', label: 'World' },
    ],
  },
]);

export const HUB_CATEGORY_IDS = Object.freeze(HUB_CATEGORIES.map(row => row.id));
const byId = new Map(HUB_CATEGORIES.map(row => [row.id, row]));
export const hubCategory = id => byId.get(id) || null;

export const DEFAULT_HUB_SETTINGS = freeze({
  version: 1,
  order: [...HUB_CATEGORY_IDS],
  hidden: [],
  // Categories of another language that the reader asked for.
  shown: [],
  // Sub-categories switched off, as "category:sub". Storing what is off means a
  // sub-category added in a later release appears without a migration.
  hiddenSubs: HUB_CATEGORIES.flatMap(row => row.subs.filter(sub => sub.defaultOff).map(sub => `${row.id}:${sub.id}`)),
  favourites: [],
});

/** Keep only values this release understands; add categories it has gained. */
export function normalizeHubSettings(value) {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const list = (rows, allowed) => [...new Set(Array.isArray(rows) ? rows : [])].filter(row => typeof row === 'string' && allowed(row));
  const saved = list(input.order, id => byId.has(id));
  const allowedSub = key => {
    const [category, sub, extra] = key.split(':');
    return extra === undefined && Boolean(byId.get(category)?.subs.some(row => row.id === sub));
  };
  return {
    version: 1,
    // A list saved before this category existed gets it in front, not at the far end.
    order: [...HUB_CATEGORY_IDS.filter(id => byId.get(id).language && !saved.includes(id)), ...saved,
      ...HUB_CATEGORY_IDS.filter(id => !byId.get(id).language && !saved.includes(id))],
    hidden: list(input.hidden, id => byId.has(id)),
    shown: list(input.shown, id => Boolean(byId.get(id)?.language)),
    hiddenSubs: Array.isArray(input.hiddenSubs) ? list(input.hiddenSubs, allowedSub) : [...DEFAULT_HUB_SETTINGS.hiddenSubs],
    favourites: list((Array.isArray(input.favourites) ? input.favourites : [])
      .map(row => (typeof row === 'string' ? row.trim().replace(/\s+/g, ' ').slice(0, 60) : '')), Boolean)
      .filter((row, index, rows) => rows.findIndex(other => other.toLowerCase() === row.toLowerCase()) === index)
      .slice(0, 24),
  };
}

const isForeign = (id, language) => Boolean(byId.get(id)?.language) && byId.get(id).language !== (language || 'en');

export const isHubCategoryOff = (hub, id, language) => hub.hidden.includes(id) || (isForeign(id, language) && !hub.shown.includes(id));

/** The change that switches a category on or off for a reader of this language. */
export function switchHubCategory(hub, id, on, language) {
  const without = rows => rows.filter(row => row !== id);
  if (isForeign(id, language)) return { hidden: on ? without(hub.hidden) : hub.hidden, shown: on ? [...without(hub.shown), id] : without(hub.shown) };
  return { hidden: on ? without(hub.hidden) : [...without(hub.hidden), id] };
}

/** Violent crime fills many Tamil front pages. It stays in the list, lower down. */
export const TAMIL_HARSH_WORDS = freeze(['கொலை', 'தற்கொலை', 'வன்கொடுமை', 'பாலியல்', 'சடலம்', 'பிணம்', 'வெட்டிக்']);

/* ── Entertainment ─────────────────────────────────────────────────────── */

export const ENTERTAINMENT_TERMS = freeze({
  tamil: [
    'vijay', 'thalapathy vijay', 'ajith', 'ajith kumar', 'rajini', 'rajinikanth', 'kamal haasan', 'dhanush', 'suriya',
    'vikram', 'simbu', 'silambarasan', 'sivakarthikeyan', 'siva karthikeyan', 'trisha', 'nayanthara', 'anirudh',
    'ar rahman', 'a r rahman', 'thalapathy', 'thala', 'udhayanidhi', 'vetri maaran', 'vetrimaaran', 'lokesh', 'lokesh kanagaraj',
    'nelson', 'jailer 2', 'leo movie', 'kanguva', 'indian 2', 'vettaiyan', 'viduthalai', 'karthi', 'sethupathi',
    'vijay sethupathi', 'mani ratnam', 'gautham menon', 'pa ranjith', 'arya', 'santhanam', 'soori', 'raghava lawrence',
    'kollywood', 'k-town', 'tamil cinema', 'tamil film', 'tamil movie', 'tamil actor', 'tamil actress', 'tamil box office',
    'vadivelu', 'yogi babu', 'atlee', 'karthik subbaraj', 'simran', 'prabhu deva', 'sun pictures',
    'vijay antony', 'jyotika', 'sarathkumar', 'varalaxmi sarathkumar', 'radikaa', 'radhika sarathkumar', 'khushbu', 'kushboo', 'sundar c', 'sundar.c',
    'ar murugadoss', 'a r murugadoss', 'shankar shanmugam', 'selvaraghavan', 'mari selvaraj', 'vignesh shivan', 'gv prakash', 'g v prakash',
    'yuvan shankar raja', 'ilaiyaraaja', 'ilayaraja', 'harris jayaraj', 'santhosh narayanan', 'sean roldan', 'sam cs', 'arun vijay', 'ashok selvan',
    'harish kalyan', 'jayam ravi', 'ravi mohan', 'aarti ravi', 'atharvaa', 'gautham karthik', 'vishnu vishal', 'vijay yesudas',
    'sivaji ganesan', 'mgr', 'gemini ganesan', 'prakash raj', 'sathyaraj', 'sibiraj', 'goundamani', 'parthiban', 'samuthirakani',
    'sasikumar', 'pandiraj', 'pradeep ranganathan', 'ashwath marimuthu', 'adhik ravichandran', 'h vinoth', 'magizh thirumeni', 'arunraja kamaraj', 'desingu periyasamy',
    'sivakumar', 'chinmayi', 'shruti haasan', 'akshara haasan', 'gauthami', 'priya bhavani shankar', 'priyanka mohan', 'aishwarya rajesh', 'aishwarya lekshmi',
    'dushara vijayan', 'nadigar sangam', 'lyca', 'red giant movies', 'ags entertainment', 'cooku with comali', 'vijay tv', 'tamil serial',
  ],
  hindi: [
    'shah rukh', 'shahrukh', 'srk', 'suhana khan', 'aryan khan', 'salman', 'salman khan', 'aamir', 'aamir khan', 'ranbir',
    'alia', 'alia bhatt', 'deepika', 'ranveer', 'kareena', 'akshay', 'akshay kumar', 'bachchan', 'amitabh', 'hrithik',
    'rakesh roshan', 'katrina', 'vicky kaushal', 'karan johar', 'yrf', 'yash raj', 'dharma productions', 'pathaan', 'jawan',
    'tiger 3', 'dunki', 'war 2', 'singham', 'dhurandhar', 'kajol', 'mukerji', 'mukherjee', 'kapoor', 'deol', 'govinda',
    'jeetendra', 'naseeruddin shah', 'jaideep ahlawat', 'sanjay mishra', 'sanjay dutt', 'ajay devgn', 'kartik aaryan',
    'kiara advani', 'priyanka chopra', 'kriti sanon', 'anushka sharma', 'ayushmann khurrana', 'rajkummar rao',
    'pankaj tripathi', 'nawazuddin siddiqui', 'manoj bajpayee', 'saif ali khan', 'taapsee pannu', 'ananya panday',
    'ahaan panday', 'mohit suri', 'rohit shetty', 'sanjay leela bhansali', 'anurag kashyap', 'farah khan', 'rakul preet',
    'shankar mahadevan', 'arijit singh', 'shreya ghoshal', 'sonu nigam', 'malaika arora', 'seema pahwa', 'nitesh tiwari',
    'sara ali khan', 'ibrahim ali khan', 'sohail khan', 'arbaaz khan', 'fawad khan', 'disha patani', 'tiger shroff',
    'jackie shroff', 'suniel shetty', 'shilpa shetty', 'dia mirza', 'johny lever', 'simi garewal', 'honey singh', 'badshah',
    'diljit dosanjh', 'karan aujla', 'imtiaz ali', 'sooraj barjatya', 'kailash kher', 'mahesh bhatt', 'vikram bhatt', 'anupam kher',
    'swara bhasker', 'aishwarya rai', 'kangana ranaut', 'vidya balan', 'tabu', 'rani mukerji', 'madhuri dixit', 'juhi chawla', 'preity zinta',
    'raveena tandon', 'sushmita sen', 'bipasha basu', 'john abraham', 'emraan hashmi', 'sidharth malhotra', 'varun dhawan', 'kajal aggarwal',
    'bhumi pednekar', 'yami gautam', 'triptii dimri', 'mrunal thakur', 'sharvari', 'wamiqa gabbi', 'aditya roy kapur', 'randeep hooda',
    'vikrant massey', 'boman irani', 'paresh rawal', 'arshad warsi', 'riteish deshmukh', 'genelia', 'sunny leone', 'nora fatehi', 'urvashi rautela',
    'huma qureshi', 'sonakshi sinha', 'shatrughan sinha', 'dharmendra', 'hema malini', 'rekha', 'zeenat aman', 'mithun chakraborty', 'raj kundra',
    'zoya akhtar', 'javed akhtar', 'shabana azmi', 'vishal bhardwaj', 'kabir khan', 'rajkumar hirani', 'ashutosh gowariker', 'munawar faruqui',
    'neha kakkar', 'jasleen royal', 'udit narayan', 'asha bhosle', 'lata mangeshkar', 'orry', 'sonam bajwa', 'laxman utekar', 'aaliyah kashyap',
    'bollywood', 'b-town', 'hindi cinema', 'hindi film', 'hindi movie', 'hindi actor', 'hindi actress', 'hombale films',
    'excel entertainment', 't-series', 'marathi film', 'bhojpuri', 'punjabi film', 'punjabi singer',
    'ramayana', 'eetha', 'ranveer singh', 'deepika padukone', 'arjun kapoor', 'arjun rampal', 'abhishek bachchan', 'tara sutaria', 'aditi rao hydari',
    'sonakshi', 'zaheer iqbal', 'neha dhupia', 'angad bedi', 'ishaan khatter', 'siddhant chaturvedi', 'vedang raina', 'veer pahariya', 'rasha thadani', 'ahan shetty',
    'sussanne khan', 'saba azad', 'gauri khan', 'gauri spratt', 'kiran rao', 'reena dutta', 'twinkle khanna', 'dimple kapadia', 'neetu singh', 'soha ali khan',
    'kunal kemmu', 'sharmila tagore', 'vivek oberoi', 'sunny deol', 'esha deol', 'amisha patel', 'ameesha patel', 'celina jaitly', 'lara dutta', 'dino morea',
    'zayed khan', 'fardeen khan', 'tusshar', 'ekta kapoor', 'manish malhotra', 'pulkit samrat', 'kriti kharbanda', 'patralekhaa', 'fatima sana shaikh', 'sanya malhotra',
    'ali fazal', 'richa chadha', 'konkona sen', 'kalki koechlin', 'radhika apte', 'neena gupta', 'ratna pathak', 'seema biswas', 'ashish vidyarthi', 'saurabh shukla',
    'rajpal yadav', 'annu kapoor', 'satish kaushik', 'om puri', 'irrfan', 'babil khan', 'sushant singh', 'rhea chakraborty', 'vidhu vinod chopra', 'ram gopal varma',
    'sandeep reddy vanga', 'aditya dhar', 'aditya chopra', 'siddharth anand', 'ayan mukerji', 'kunal kohli', 'abhinav kashyap', 'sajid khan', 'sajid nadiadwala',
    'boney kapoor', 'armaan malik', 'amaal mallik', 'vishal dadlani', 'shekhar ravjiani', 'pritam', 'a. r. ameen', 'kumar sanu', 'alka yagnik', 'sunidhi chauhan',
    'jubin nautiyal', 'b praak', 'guru randhawa', 'yo yo', 'ap dhillon', 'talwiinder', 'mika singh', 'tanishk bagchi', 'daler mehndi', 'hans raj hans',
    'ila arun', 'anu malik', 'jatin-lalit', 'r d burman', 'kishore kumar', 'mohammed rafi', 'raj kapoor', 'dev anand', 'guru dutt', 'rajesh khanna', 'vinod khanna',
    'waheeda rehman', 'saira banu', 'sridevi', 'rishi kapoor', 'madhubala', 'dilip kumar', 'prateik babbar', 'neil nitin mukesh', 'harshvardhan rane', 'mouni roy',
    'adah sharma', 'elnaaz norouzi', 'kubbra sait', 'jim sarbh', 'gulshan devaiah', 'vijay varma', 'tripti dimri', 'nushrratt bharuccha', 'bhagyashree', 'sunita ahuja',
    'malvika raaj', 'samay raina', 'ranveer allahbadia', 'orhan awatramani', 'cintaa', 'fwice', 'pakistani actor', 'pakistani actress', 'mahira khan', 'hania aamir',
    'coke studio',
  ],
  south: [
    'tollywood', 'telugu', 'telugu film', 'telugu cinema', 'malayalam', 'malayalam film', 'malayalam cinema', 'mollywood',
    'kannada film', 'kannada cinema', 'sandalwood', 'south cinema', 'mohanlal', 'mammootty', 'fahadh faasil', 'dulquer salmaan',
    'prithviraj sukumaran', 'tovino thomas', 'nivin pauly', 'prabhas', 'allu arjun', 'ram charan', 'chiranjeevi',
    'pawan kalyan', 'mahesh babu', 'jr ntr', 'nagarjuna', 'naga chaitanya', 'nani', 'vijay deverakonda', 'ravi teja',
    'rashmika', 'rashmika mandanna', 'samantha ruth prabhu', 'sai pallavi', 'anushka shetty', 'rajamouli', 'yash', 'rishab shetty',
    'kichcha sudeep', 'adivi sesh', 'kantara', 'pushpa 3', 'toxic movie', 'sukumar', 'nag ashwin', 'nandamuri balakrishna', 'balakrishna', 'venkatesh daggubati',
    'rana daggubati', 'sreeleela', 'keerthy suresh', 'kalyani priyadarshan', 'basil joseph', 'vishwak sen', 'siddu jonnalagadda', 'upendra', 'shiva rajkumar',
    'rashmika-vijay', 'raj nidimoru', 'naga vamsi', 'trivikram', 'trivikram srinivas', 'boyapati', 'sandeep raj',
    'anil ravipudi', 'koratala siva', 'prasanth neel', 'prashanth neel', 'prashanth varma', 'teja sajja', 'varun tej', 'sai dharam tej', 'allari naresh', 'sharwanand',
    'sundeep kishan', 'naveen polishetty', 'vishnu manchu', 'manchu manoj', 'mohan babu', 'lakshmi manchu', 'dil raju', 'mythri movie makers', 'akhil akkineni',
    'sobhita dhulipala', 'konidela', 'ram pothineni', 'nithiin', 'gopichand', 'brahmanandam', 'jagapathi babu', 'srikanth odela', 'sekhar kammula',
    'sailesh kolanu', 'thaman', 'devi sri prasad', 'keeravani', 'ruhani sharma', 'pavan sadineni', 'meenakshi chaudhary', 'pooja hegde', 'bhagyashri borse', 'nabha natesh',
    'eesha rebba', 'anupama parameswaran', 'nazriya', 'parvathy thiruvothu', 'manju warrier', 'jayasurya', 'kunchacko boban', 'asif ali', 'unni mukundan',
    'suresh gopi', 'kalidas jayaram', 'lijo jose pellissery', 'jeethu joseph', 'aashiq abu', 'rima kallingal', 'amma association', 'drishyam',
    'soubin shahir', 'vineeth sreenivasan', 'naslen', 'mamitha baiju', 'prithviraj', 'indrajith', 'darshan thoogudeepa', 'dhruva sarja', 'puneeth rajkumar', 'raj b shetty',
    'rakshit shetty', 'srinidhi shetty', 'rukmini vasanth', 'ragini dwivedi', 'ramya divya spandana',
  ],
  hollywood: [
    'oscar', 'oscars', 'grammy', 'grammys', 'emmy', 'emmys', 'golden globe', 'golden globes', 'bafta', 'cannes', 'marvel',
    'avengers', 'spider-man', 'batman', 'superman', 'dc studios', 'dune', 'star wars', 'harry potter', 'james bond',
    'disney', 'pixar', 'warner bros', 'universal pictures', 'paramount pictures', 'sony pictures', 'lionsgate', 'a24',
    'columbia pictures', 'tom cruise', 'dicaprio', 'nolan', 'timothee chalamet', 'timothée chalamet', 'zendaya',
    'taylor swift', 'beyonce', 'beyoncé', 'kim kardashian', 'kanye', 'justin bieber', 'selena gomez', 'bad bunny', 'rihanna',
    'billie eilish', 'ariana grande', 'sydney sweeney', 'pedro pascal', 'bts', 'blackpink', 'bruce willis', 'baywatch',
    'game of thrones', 'house of the dragon', 'emilia clarke', 'florence pugh', 'margot robbie', 'ryan reynolds',
    'chris hemsworth', 'chris evans', 'robert downey', 'scarlett johansson', 'jennifer lawrence', 'anne hathaway',
    'cate blanchett', 'meryl streep', 'brad pitt', 'angelina jolie', 'johnny depp', 'keanu reeves', 'george clooney',
    'wandavision', 'visionquest', 'x-men', 'jurassic world', 'mission: impossible', 'fast & furious', 'toy story', 'narnia', 'magician\'s nephew', 'steven spielberg',
    'christopher nolan', 'greta gerwig', 'martin scorsese', 'quentin tarantino', 'denis villeneuve', 'jennifer aniston', 'jennifer lopez', 'meghan markle',
    'euphoria', 'stranger things', 'last of us', 'yellowstone', 'hollywood', 'hollywood reporter', 'indiewire', 'broadway',
    'miley cyrus', 'american rapper', 'american singer', 'british singer', 'american actor', 'american actress', 'british actor', 'british actress', 'us rapper',
    'canadian singer', 'k-pop', 'k-drama', 'kdrama', 'korean actor', 'korean actress', 'korean drama', 'hugh jackman', 'matt damon', 'ben affleck', 'tom holland',
    'tom hanks', 'tom hardy', 'tom hiddleston', 'chris pratt', 'chris rock', 'will smith', 'jada pinkett', 'jamie foxx', 'denzel washington', 'morgan freeman',
    'samuel l jackson', 'leonardo dicaprio', 'robert de niro', 'al pacino', 'robert pattinson', 'kristen stewart', 'emma stone', 'emma watson', 'daniel radcliffe',
    'rupert grint', 'j k rowling', 'jk rowling', 'jason momoa', 'amber heard', 'henry cavill', 'gal gadot', 'ben stiller', 'jim carrey', 'adam sandler', 'dwayne johnson',
    'vin diesel', 'mark wahlberg', 'mark ruffalo', 'jeremy renner', 'ryan gosling', 'blake lively', 'justin baldoni', 'natalie portman', 'nicole kidman', 'keith urban',
    'julia roberts', 'sandra bullock', 'charlize theron', 'halle berry', 'salma hayek', 'penelope cruz', 'demi moore', 'sharon stone', 'harrison ford',
    'sylvester stallone', 'arnold schwarzenegger', 'mel gibson', 'kevin costner', 'kevin spacey', 'cillian murphy', 'austin butler', 'jacob elordi', 'jenna ortega',
    'millie bobby brown', 'anya taylor-joy', 'saoirse ronan', 'paul mescal', 'andrew garfield', 'glen powell', 'michael b jordan', 'viola davis', 'oprah winfrey',
    'ellen degeneres', 'jimmy kimmel', 'jimmy fallon', 'stephen colbert', 'conan o\'brien', 'ridley scott', 'james cameron', 'avatar: fire and ash', 'george lucas',
    'peter jackson', 'tim burton', 'guy ritchie', 'michael bay', 'james gunn', 'zack snyder', 'jon favreau', 'russo brothers', 'harry styles', 'ed sheeran',
    'coldplay', 'chris martin', 'dua lipa', 'lady gaga', 'katy perry', 'orlando bloom', 'britney spears', 'justin timberlake', 'christina aguilera', 'sabrina carpenter',
    'olivia rodrigo', 'chappell roan', 'doja cat', 'cardi b', 'nicki minaj', 'jay-z', 'eminem', 'kendrick lamar', 'snoop dogg', 'diddy', 'travis scott', 'post malone',
    'shakira', 'madonna', 'celine dion', 'mariah carey', 'elton john', 'paul mccartney', 'beatles', 'michael jackson', 'bruno mars', 'the weeknd', 'travis kelce',
    'hailey bieber', 'kylie jenner', 'kendall jenner', 'khloe kardashian', 'kourtney kardashian', 'paris hilton', 'prince harry', 'george r r martin', 'matthew perry',
    'courteney cox', 'jumanji', 'frozen 3', 'shrek', 'inside out', 'lion king', 'terminator', 'john wick', 'top gun',
    'gladiator', 'deadpool', 'black panther', 'captain america', 'iron man', 'sherlock holmes', 'saturday night live', 'sundance',
    'sag awards', 'tony awards', 'mtv',
  ],
  ott: [
    'netflix', 'prime video', 'amazon prime', 'hotstar', 'jiohotstar', 'disney+', 'sonyliv', 'sony liv', 'zee5', 'zee 5',
    'hulu', 'apple tv', 'hbo max', 'streaming', 'web series', 'web-series', 'limited series', 'original series', 'ott',
    'jiocinema', 'jio cinema', 'mx player', 'mxplayer', 'altbalaji', 'panchayat', 'mirzapur', 'family man',
    'sacred games', 'farzi', 'kota factory', 'heeramandi', 'delhi crime', 'squid game',
    'chiraiya', 'web show', 'digital debut', 'streaming on', 'now streaming', 'when and where to watch', 'crunchyroll', 'paramount+', 'lionsgate play',
    'manoramamax', 'sun nxt', 'aha video', 'rangbaaz', 'aashram', 'scam 1992', 'paatal lok', 'made in heaven', 'four more shots', 'the night manager',
    'criminal justice', 'special ops', 'jamtara', 'guns & gulaabs', 'black warrant', 'the royals', 'khakee', 'rocket boys', 'tvf', 'gullak',
    'the crown', 'bridgerton', 'emily in paris', 'money heist', 'call me bae',
  ],
  tv: [
    'bigg boss', 'splitsvilla', 'roadies', 'indian idol', 'kaun banega crorepati', 'kbc', 'khatron ke khiladi',
    'koffee with karan', 'kapil sharma show', 'reality show', 'reality tv', 'tv show', 'tv serial', 'tv actor', 'tv actress',
    'kapil sharma', 'sunil grover', 'archana puran singh', 'star plus', 'colors tv', 'zee tv', 'sony tv', 'naagin', 'laughter chefs', 'jhalak dikhhla jaa',
    'shark tank india', 'karan kundrra', 'tejasswi prakash', 'neil bhatt', 'eisha singh', 'avinash mishra', 'rubina dilaik', 'hina khan', 'shehnaaz gill',
    'taarak mehta', 'anupamaa', 'love island', 'talk show', 'game show', 'masterchef', 'india\'s got latent', 'the traitors',
    'sarabhai vs sarabhai', 'kapil show', 'kyunki saas', 'kasautii', 'kumkum bhagya', 'kundali bhagya', 'yeh rishta', 'ghum hai', 'balika vadhu', 'crime patrol',
    'mahabharat serial', 'ramanand sagar', 'tmkoc', 'pati patni aur panga', 'dance deewane', 'india\'s best dancer', 'super dancer', 'dance india dance', 'sa re ga ma pa',
    'nach baliye', 'lock upp', 'celebrity masterchef', 'wheel of fortune', 'television actor', 'television actress', 'television show', 'tv star', 'tv couple',
    'tv celebrity',
  ],
});

// Built-in terms from earlier releases that proved ambiguous ("got", "max") or
// belong elsewhere now. A saved copy of an old list must not bring them back.
export const RETIRED_ENTERTAINMENT_TERMS = freeze({
  tamil: ['kamal', 'k-town news', 'shankar director', 'kollywood news', 'kollywood update'],
  hindi: ['dharma', 'marathi', 'tollywood', 'bollywood news', 'bollywood update', 't series'],
  hollywood: ['got', 'dc', 'universal', 'variety', 'deadline', 'drake', 'mgm', 'paramount', 'succession', 'hotd', 'screen rant',
    'netflix', 'hbo', 'hwood', 'h\'wood', 'meryl street'],
  ott: ['aha', 'max', 'season 2', 'season 3', 'season 4', 'binge', 'voot', 'ott release', 'ott platform', 'ott exclusive',
    'bigg boss', 'splitsvilla', 'roadies'],
});

// Industry names outrank a performer's name when both appear.
export const ENTERTAINMENT_INDUSTRY_WORDS = freeze({
  tamil: ['kollywood', 'tamil cinema', 'tamil film', 'tamil movie', 'tamil box office'],
  hindi: ['bollywood', 'hindi cinema', 'hindi film', 'hindi movie'],
  south: ['tollywood', 'mollywood', 'sandalwood', 'telugu film', 'telugu cinema', 'malayalam cinema', 'malayalam film',
    'kannada film', 'kannada cinema', 'south cinema'],
  hollywood: ['hollywood'],
});

/** Television faces. They also act in films, so a film's own words come first. */
export const TV_PEOPLE = freeze([
  'arjun bijlani', 'divyanka tripathi', 'vivek dahiya', 'deven bhojani', 'sakshi tanwar', 'qazi touqeer', 'karan singh grover', 'karan wahi', 'karan patel', 'karan tacker',
  'karanvir bohra', 'karan veer mehra', 'nakuul mehta', 'disha parmar', 'rahul vaidya', 'jasmin bhasin', 'aly goni', 'ankita lokhande', 'vicky jain', 'devoleena',
  'gauahar khan', 'zaid darbar', 'prince narula', 'yuvika chaudhary', 'rakhi sawant', 'adil durrani', 'urfi javed', 'uorfi javed', 'elvish yadav', 'abhishek malhan',
  'abhishek kumar', 'mc stan', 'shiv thakare', 'priyanka chahar choudhary', 'ankit gupta', 'sumbul touqeer', 'nia sharma', 'surbhi chandna', 'surbhi jyoti',
  'jennifer winget', 'mohsin khan', 'shivangi joshi', 'erica fernandes', 'parth samthaan', 'sidharth shukla', 'asim riaz', 'himanshi khurana', 'paras chhabra',
  'mahira sharma', 'rashami desai', 'arti singh', 'krushna abhishek', 'kashmera shah', 'bharti singh', 'haarsh limbachiyaa', 'sudesh lehri', 'kiku sharda', 'ali asgar',
  'sumona chakravarti', 'gurmeet choudhary', 'debina bonnerjee', 'dipika kakar', 'shoaib ibrahim', 'ravi dubey', 'sargun mehta', 'drashti dhami', 'sanaya irani',
  'barun sobti', 'ram kapoor', 'gautami kapoor', 'ronit roy', 'shweta tiwari', 'palak tiwari', 'dilip joshi', 'disha vakani', 'munmun dutta', 'asit modi',
  'sudhaa chandran', 'rupali ganguly', 'gaurav khanna', 'tanya mittal', 'farrhana bhatt', 'kushal tandon', 'shivin narang', 'helly shah', 'reem shaikh', 'jannat zubair',
  'avneet kaur', 'siddharth nigam', 'faisal shaikh', 'mr faisu', 'anushka sen',
]);

/** Hindi words left untranslated in English headlines, usually film or show titles. */
export const HINDI_TITLE_WORDS = freeze([
  'aur', 'tum', 'tujhe', 'mujhe', 'mera', 'meri', 'mere', 'tera', 'teri', 'tere', 'hamara', 'humari', 'kabhi', 'kyun', 'kyunki', 'nahi', 'nahin', 'pyaar', 'pyar', 'ishq',
  'mohabbat', 'dil', 'zindagi', 'dost', 'dosti', 'shaadi', 'dulhan', 'dulhania', 'kasam', 'maar', 'dunga', 'hai', 'hoon', 'raha', 'rahi', 'wala', 'waale', 'ki', 'ka', 'ke', 'bhai', 'phir',
]);

/** Trade papers that cover the American film and television business. */
export const HOLLYWOOD_TRADES = freeze(['variety.com', 'deadline.com', 'hollywoodreporter.com', 'indiewire.com', 'thewrap.com']);

export const ENTERTAINMENT_PATHS = freeze({
  tamil: 'tamil', kollywood: 'tamil', telugu: 'south', malayalam: 'south', kannada: 'south', bollywood: 'hindi', hindi: 'hindi',
  hollywood: 'hollywood', 'web-series': 'ott', ott: 'ott', streaming: 'ott', television: 'tv', tv: 'tv',
});

/* ── Sports ────────────────────────────────────────────────────────────── */

export const SPORT_PATHS = freeze({
  cricket: 'cricket', ipl: 'cricket', football: 'football', soccer: 'football', isl: 'football', tennis: 'tennis',
  badminton: 'badminton-chess', chess: 'badminton-chess', formula1: 'motorsport', 'formula-1': 'motorsport', f1: 'motorsport',
  motorsport: 'motorsport', motogp: 'motorsport', nba: 'us-leagues', nfl: 'us-leagues', nhl: 'us-leagues', mlb: 'us-leagues',
  basketball: 'us-leagues', 'american-football': 'us-leagues', baseball: 'us-leagues', mma: 'combat', ufc: 'combat', wwe: 'combat',
  boxing: 'combat', wrestling: 'other', hockey: 'other', athletics: 'other', olympics: 'other', swimming: 'other', shooting: 'other', golf: 'other',
  'rugby-union': 'other', 'rugby-league': 'other', kabaddi: 'other', cycling: 'other', 'table-tennis': 'other', volleyball: 'other',
  'winter-sports': 'other', snooker: 'other', darts: 'other', netball: 'other', 'horse-racing': 'other', gymnastics: 'other', races: 'other',
});

export const SPORT_TERMS = freeze({
  cricket: [
    'cricket', 'cricketer', 'odi', 'odis', 't20', 't20i', 't20is', 't20s', 'ipl', 'wpl', 'psl', 'bbl', 'bcci', 'icc', 'pcb', 'ranji',
    'wicket', 'wickets', 'batter', 'bowler', 'test match', 'ashes', 'border-gavaskar', 'virat kohli', 'kohli', 'rohit sharma', 'dhoni',
    'bumrah', 'shubman gill', 'ishan kishan', 'gautam gambhir', 'super kings', 'csk', 'knight riders', 'mumbai indians', 'sooryavanshi',
  ],
  football: [
    'football', 'footballer', 'fifa', 'uefa', 'premier league', 'la liga', 'champions league', 'europa league', 'bundesliga', 'serie a',
    'ligue 1', 'fa cup', 'carabao cup', 'messi', 'ronaldo', 'mbappe', 'haaland', 'manchester united', 'manchester city', 'liverpool',
    'arsenal', 'chelsea', 'tottenham', 'real madrid', 'barcelona', 'chennaiyin', 'isl', 'sunil chhetri', 'transfer window',
  ],
  tennis: [
    'tennis', 'wimbledon', 'atp', 'wta', 'roland garros', 'australian open', 'us open', 'french open', 'davis cup', 'djokovic', 'alcaraz', 'sinner',
    'swiatek', 'sabalenka', 'nadal', 'federer', 'gauff', 'serena williams',
  ],
  'badminton-chess': [
    'badminton', 'bwf', 'pv sindhu', 'sindhu', 'lakshya sen', 'satwik', 'chirag shetty', 'thomas cup', 'chess', 'fide', 'gukesh',
    'vaishali', 'praggnanandhaa', 'magnus carlsen', 'carlsen', 'arjun erigaisi', 'grandmaster', 'viswanathan anand', 'divya deshmukh', 'koneru humpy',
  ],
  motorsport: [
    'formula 1', 'formula one', 'formula 2', 'f1', 'motogp', 'grand prix', 'verstappen', 'lewis hamilton', 'leclerc', 'lando norris', 'piastri',
    'red bull racing', 'mclaren', 'fia', 'nascar', 'indycar', 'dakar rally', 'wrc', 'narain karthikeyan', 'le mans',
  ],
  'us-leagues': ['nba', 'nfl', 'nhl', 'mlb', 'lebron', 'steph curry', 'super bowl', 'touchdown', 'lakers', 'warriors'],
  combat: ['ufc', 'mma', 'wwe', 'boxing', 'boxer', 'heavyweight', 'wrestlemania'],
  other: [
    'hockey', 'athletics', 'marathon', 'olympics', 'olympic', 'paralympic', 'khelo india', 'shooting', 'archery', 'swimming', 'swimmer',
    'golf', 'rugby', 'kabaddi', 'wrestler', 'weightlifting', 'javelin', 'neeraj chopra', 'table tennis', 'squash', 'gymnastics', 'cycling',
  ],
});

/* ── Technology lane: publisher paths that belong to another category ──── */

export const TECH_PATHS = freeze({
  ai: ['ai', null], 'artificial-intelligence': ['ai', null],
  space: ['science', 'space'], science: ['science', 'science'], sciences: ['science', 'science'], health: ['health', 'health'],
  culture: ['entertainment', null], entertainment: ['entertainment', null],
  gaming: ['gaming', 'games'], games: ['gaming', 'games'], esports: ['gaming', 'games'],
  mobiles: ['gaming', 'gadgets'], gadgets: ['gaming', 'gadgets'], audio: ['gaming', 'gadgets'], laptops: ['gaming', 'gadgets'],
  tablets: ['gaming', 'gadgets'], wearables: ['gaming', 'gadgets'], tv: ['gaming', 'gadgets'], cameras: ['gaming', 'gadgets'],
  'smart-home': ['gaming', 'gadgets'], 'home-appliances': ['gaming', 'gadgets'],
  cryptocurrency: ['business', 'crypto'], crypto: ['business', 'crypto'],
});

/** A general report joins Tech when its headline has one. Names with other meanings (Gemini, Claude) stay out. */
export const TECH_HEADLINE_TERMS = freeze([
  'startup', 'startups', 'start-up', 'start-ups', 'technology', 'technologies', 'software', 'chip', 'chips', 'chipmaker', 'chipmakers',
  'semiconductor', 'semiconductors', 'ai', 'artificial intelligence', 'openai', 'chatgpt',
]);

export const AI_TERMS = freeze([
  'ai', 'artificial intelligence', 'machine learning', 'deep learning', 'generative ai', 'chatgpt', 'gpt', 'openai', 'anthropic',
  'claude', 'gemini', 'llm', 'llms', 'large language model', 'large language models', 'copilot', 'deepmind', 'deepseek',
  'chatbot', 'chatbots', 'vibe coding', 'vibe coders', 'agentic', 'perplexity', 'mistral', 'grok', 'sarvam',
]);

export const GADGET_TERMS = freeze([
  'smartphone', 'smartphones', 'smartwatch', 'smartwatches', 'earbuds', 'headphones', 'laptop', 'laptops', 'iphone', 'ipad', 'macbook',
  'galaxy s26', 'galaxy z', 'redmi', 'oneplus', 'oppo', 'vivo', 'realme', 'poco', 'pixel phone', 'foldable', 'snapdragon', 'mah battery',
  'vacuum cleaner', 'smart tv', 'camera phone', 'tablet', 'watch ultra', 'android phone',
]);
export const GAME_TERMS = freeze([
  'playstation', 'ps5', 'ps6', 'xbox', 'nintendo', 'switch 2', 'steam deck', 'video game', 'video games', 'esports', 'grand theft auto', 'gta', 'gta 6', 'gta vi',
  'call of duty', 'fortnite', 'minecraft', 'bgmi', 'pubg', 'ubisoft', 'game pass', 'gamer', 'gamers',
]);

/* ── Business ──────────────────────────────────────────────────────────── */

export const BUSINESS_PATHS = freeze({
  market: 'markets', markets: 'markets', stocks: 'markets', 'stock-market-news': 'markets', ipo: 'markets', 'mutual-funds': 'markets',
  forex: 'economy', economy: 'economy', 'agri-business': 'economy', policy: 'economy', 'budget-2027': 'economy', budget: 'economy',
  companies: 'companies', company: 'companies', industry: 'companies', startups: 'companies', cryptocurrency: 'crypto', crypto: 'crypto',
});
export const BUSINESS_TERMS = freeze({
  crypto: ['bitcoin', 'ethereum', 'crypto', 'cryptocurrency', 'stablecoin', 'blockchain'],
  markets: ['sensex', 'nifty', 'share price', 'shares', 'stock', 'stocks', 'ipo', 'dividend', 'wall street', 'nasdaq', 'bond yields',
    'mutual fund', 'mutual funds', 'gold price', 'gold prices', 'oil prices', 'brent'],
  economy: ['inflation', 'gdp', 'rbi', 'federal reserve', 'interest rate', 'interest rates', 'repo rate', 'rupee', 'tariff', 'tariffs',
    'trade deal', 'exports', 'imports', 'central bank', 'central banks', 'central bankers', 'gst', 'income tax', 'budget', 'budgets', 'fiscal', 'economy',
    'economic', 'unemployment', 'export restrictions', 'subsidy'],
  companies: ['company', 'companies', 'ceo', 'startup', 'startups', 'funding', 'merger', 'acquisition', 'acquires', 'layoffs', 'profit',
    'revenue', 'quarterly results', 'bank', 'banks', 'airline', 'airlines', 'reliance', 'tata', 'adani', 'infosys', 'amazon', 'investment', 'invest'],
});

/* ── Trending & social ─────────────────────────────────────────────────── */

export const SPACE_TERMS = freeze(['nasa', 'isro', 'spacex', 'starship', 'starlink', 'rocket', 'rockets', 'astronaut', 'astronauts', 'satellite', 'satellites',
  'orbit', 'spacecraft', 'space station', 'moon', 'lunar', 'mars', 'jupiter', 'saturn', 'telescope', 'meteor shower', 'comet', 'asteroid', 'asteroids', 'galaxy',
  'galaxies', 'black hole', 'black holes', 'exoplanet', 'exoplanets', 'supernova', 'gaganyaan', 'chandrayaan', 'solar storm', 'northern lights']);

export const TREND_TERMS = freeze([
  'social media', 'instagram', 'tiktok', 'youtuber', 'youtubers', 'influencer', 'influencers', 'content creator', 'content creators',
  'reddit', 'reel', 'reels', 'twitter', 'snapchat', 'facebook',
]);
// Enough on their own, even when only the summary says so.
export const STRONG_TREND_TERMS = freeze([
  'viral', 'trending', 'netizens', 'meme', 'memes', 'hashtag', 'internet reacts', 'internet sensation', 'online trend', 'whatsapp forward',
]);
export const SOCIAL_REGION_TERMS = freeze({
  muscat: ['oman', 'omani', 'muscat', 'salalah', 'gulf', 'gcc', 'uae', 'dubai', 'abu dhabi', 'qatar', 'saudi', 'middle east'],
  tamilnadu: ['tamil nadu', 'tamilnadu', 'tamil', 'chennai', 'trichy', 'tiruchi', 'coimbatore', 'madurai', 'kollywood'],
  india: ['india', 'indian', 'delhi', 'mumbai', 'bengaluru', 'bangalore', 'hyderabad', 'kolkata', 'kerala', 'karnataka', 'bollywood',
    'modi', 'bcci', 'ipl', 'uttar pradesh', 'bihar', 'pune', 'gurugram', 'noida'],
});
