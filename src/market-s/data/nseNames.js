/**
 * About 200 well-known NSE companies, for symbol search and for matching news.
 * Format: SYMBOL|Name|other words a headline may use. No prices. Any other
 * valid NSE symbol can still be typed in full.
 */
const ROWS = `
RELIANCE|Reliance Industries|RIL
TCS|Tata Consultancy Services|TCS
HDFCBANK|HDFC Bank
ICICIBANK|ICICI Bank
INFY|Infosys
SBIN|State Bank of India|SBI
BHARTIARTL|Bharti Airtel|Airtel
ITC|ITC
LT|Larsen & Toubro|L&T
HINDUNILVR|Hindustan Unilever|HUL
KOTAKBANK|Kotak Mahindra Bank|Kotak Bank
AXISBANK|Axis Bank
BAJFINANCE|Bajaj Finance
BAJAJFINSV|Bajaj Finserv
MARUTI|Maruti Suzuki|Maruti
M&M|Mahindra & Mahindra|M&M
SUNPHARMA|Sun Pharmaceutical|Sun Pharma
TITAN|Titan Company|Titan
ASIANPAINT|Asian Paints
ULTRACEMCO|UltraTech Cement|UltraTech
NESTLEIND|Nestle India|Nestle
HCLTECH|HCL Technologies|HCLTech
WIPRO|Wipro
TECHM|Tech Mahindra
NTPC|NTPC
POWERGRID|Power Grid Corporation|Power Grid
ONGC|Oil and Natural Gas Corporation|ONGC
COALINDIA|Coal India
TATASTEEL|Tata Steel
JSWSTEEL|JSW Steel
HINDALCO|Hindalco Industries|Hindalco
ADANIENT|Adani Enterprises
ADANIPORTS|Adani Ports
ADANIGREEN|Adani Green Energy|Adani Green
ADANIPOWER|Adani Power
ADANIENSOL|Adani Energy Solutions
ATGL|Adani Total Gas
AMBUJACEM|Ambuja Cements|Ambuja
ACC|ACC
GRASIM|Grasim Industries|Grasim
DRREDDY|Dr Reddy's Laboratories|Dr Reddy's
CIPLA|Cipla
DIVISLAB|Divi's Laboratories|Divi's Labs
APOLLOHOSP|Apollo Hospitals
MAXHEALTH|Max Healthcare
FORTIS|Fortis Healthcare|Fortis
BAJAJ-AUTO|Bajaj Auto
HEROMOTOCO|Hero MotoCorp
EICHERMOT|Eicher Motors|Royal Enfield
TVSMOTOR|TVS Motor
ASHOKLEY|Ashok Leyland
INDUSINDBK|IndusInd Bank
SBILIFE|SBI Life Insurance|SBI Life
HDFCLIFE|HDFC Life Insurance|HDFC Life
ICICILIFE|ICICI Life Insurance|ICICI Prudential Life, ICICI Life
ICICIAMC|ICICI Prudential AMC
ICICIGI|ICICI Lombard
LICI|Life Insurance Corporation|LIC
BRITANNIA|Britannia Industries|Britannia
TATACONSUM|Tata Consumer Products|Tata Consumer
DABUR|Dabur India|Dabur
MARICO|Marico
GODREJCP|Godrej Consumer Products
COLPAL|Colgate-Palmolive India|Colgate
PIDILITIND|Pidilite Industries|Pidilite
BERGEPAINT|Berger Paints
HAVELLS|Havells India|Havells
VOLTAS|Voltas
DMART|Avenue Supermarts|DMart
TRENT|Trent
ETERNAL|Eternal (Zomato)|Zomato, Blinkit
SWIGGY|Swiggy
PAYTM|One97 Communications|Paytm
NYKAA|FSN E-Commerce|Nykaa
POLICYBZR|PB Fintech|Policybazaar
JIOFIN|Jio Financial Services|Jio Financial
INDIGO|InterGlobe Aviation|IndiGo
IRCTC|Indian Railway Catering and Tourism|IRCTC
IRFC|Indian Railway Finance|IRFC
RVNL|Rail Vikas Nigam|RVNL
IRCON|Ircon International|Ircon
HAL|Hindustan Aeronautics|HAL
BEL|Bharat Electronics|BEL
BDL|Bharat Dynamics
MAZDOCK|Mazagon Dock Shipbuilders|Mazagon Dock
COCHINSHIP|Cochin Shipyard
BHEL|Bharat Heavy Electricals|BHEL
SIEMENS|Siemens
ABB|ABB India|ABB
CUMMINSIND|Cummins India
CGPOWER|CG Power
SUZLON|Suzlon Energy|Suzlon
TATAPOWER|Tata Power
JSWENERGY|JSW Energy
NHPC|NHPC
SJVN|SJVN
TORNTPOWER|Torrent Power
IREDA|Indian Renewable Energy Development Agency|IREDA
PFC|Power Finance Corporation|PFC
RECLTD|REC|REC
IOC|Indian Oil Corporation|Indian Oil, IOC
BPCL|Bharat Petroleum|BPCL
HINDPETRO|Hindustan Petroleum|HPCL
GAIL|GAIL India|GAIL
PETRONET|Petronet LNG
IGL|Indraprastha Gas
MGL|Mahanagar Gas
OIL|Oil India
VEDL|Vedanta
HINDZINC|Hindustan Zinc
NMDC|NMDC
SAIL|Steel Authority of India|SAIL
JINDALSTEL|Jindal Steel
NATIONALUM|National Aluminium|Nalco
HINDCOPPER|Hindustan Copper
DLF|DLF
GODREJPROP|Godrej Properties
OBEROIRLTY|Oberoi Realty
PRESTIGE|Prestige Estates
LODHA|Lodha Developers|Macrotech, Lodha
PHOENIXLTD|Phoenix Mills
BANKBARODA|Bank of Baroda
PNB|Punjab National Bank|PNB
CANBK|Canara Bank
UNIONBANK|Union Bank of India|Union Bank
INDIANB|Indian Bank
BANKINDIA|Bank of India
MAHABANK|Bank of Maharashtra
YESBANK|Yes Bank
IDFCFIRSTB|IDFC First Bank
FEDERALBNK|Federal Bank
AUBANK|AU Small Finance Bank|AU Bank
BANDHANBNK|Bandhan Bank
RBLBANK|RBL Bank
CUB|City Union Bank
CHOLAFIN|Cholamandalam Investment|Cholamandalam
SHRIRAMFIN|Shriram Finance
MUTHOOTFIN|Muthoot Finance
MANAPPURAM|Manappuram Finance
LICHSGFIN|LIC Housing Finance
M&MFIN|Mahindra & Mahindra Financial Services|Mahindra Finance
BAJAJHFL|Bajaj Housing Finance
SBICARD|SBI Cards|SBI Card
HDFCAMC|HDFC Asset Management|HDFC AMC
NAM-INDIA|Nippon Life India Asset Management|Nippon AMC
BSE|BSE Ltd
MCX|Multi Commodity Exchange|MCX
CDSL|Central Depository Services|CDSL
CAMS|Computer Age Management Services|CAMS
KFINTECH|KFin Technologies|KFin
ANGELONE|Angel One
MOTILALOFS|Motilal Oswal Financial Services
LTM|LTM (LTIMindtree)|LTIMindtree
PERSISTENT|Persistent Systems|Persistent
COFORGE|Coforge
MPHASIS|Mphasis
OFSS|Oracle Financial Services
TATAELXSI|Tata Elxsi
KPITTECH|KPIT Technologies|KPIT
LTTS|L&T Technology Services
CYIENT|Cyient
TATATECH|Tata Technologies
NAUKRI|Info Edge|Naukri
LUPIN|Lupin
AUROPHARMA|Aurobindo Pharma
TORNTPHARM|Torrent Pharmaceuticals|Torrent Pharma
ZYDUSLIFE|Zydus Lifesciences|Zydus
MANKIND|Mankind Pharma
ALKEM|Alkem Laboratories|Alkem
BIOCON|Biocon
GLENMARK|Glenmark Pharmaceuticals|Glenmark
LAURUSLABS|Laurus Labs
SYNGENE|Syngene International|Syngene
LALPATHLAB|Dr Lal PathLabs
MOTHERSON|Samvardhana Motherson|Motherson
BOSCHLTD|Bosch
BHARATFORG|Bharat Forge
MRF|MRF
APOLLOTYRE|Apollo Tyres
BALKRISIND|Balkrishna Industries
EXIDEIND|Exide Industries|Exide
ARE&M|Amara Raja Energy & Mobility|Amara Raja
SONACOMS|Sona BLW Precision|Sona Comstar
ESCORTS|Escorts Kubota
TMPV|Tata Motors Passenger Vehicles|Tata Motors
TMCV|Tata Motors (commercial vehicles)|Tata Motors
OLAELEC|Ola Electric
HYUNDAI|Hyundai Motor India|Hyundai
SHREECEM|Shree Cement
DALBHARAT|Dalmia Bharat
JKCEMENT|JK Cement
RAMCOCEM|Ramco Cements
SRF|SRF
PIIND|PI Industries
UPL|UPL
COROMANDEL|Coromandel International
CHAMBLFERT|Chambal Fertilisers
DEEPAKNTR|Deepak Nitrite
TATACHEM|Tata Chemicals
AARTIIND|Aarti Industries
SOLARINDS|Solar Industries
VBL|Varun Beverages
UNITDSPR|United Spirits
UBL|United Breweries
RADICO|Radico Khaitan
PATANJALI|Patanjali Foods|Patanjali
JUBLFOOD|Jubilant FoodWorks
INDHOTEL|Indian Hotels|Taj Hotels
ITCHOTELS|ITC Hotels
PAGEIND|Page Industries
KALYANKJIL|Kalyan Jewellers
DIXON|Dixon Technologies|Dixon
POLYCAB|Polycab India|Polycab
KEI|KEI Industries
CROMPTON|Crompton Greaves Consumer
BLUESTARCO|Blue Star
KAYNES|Kaynes Technology|Kaynes
SUPREMEIND|Supreme Industries
ASTRAL|Astral
APLAPOLLO|APL Apollo Tubes
CONCOR|Container Corporation of India|Concor
DELHIVERY|Delhivery
GMRAIRPORT|GMR Airports
IDEA|Vodafone Idea|Vi
INDUSTOWER|Indus Towers
TATACOMM|Tata Communications
HFCL|HFCL
ZEEL|Zee Entertainment|Zee
SUNTV|Sun TV Network|Sun TV
PVRINOX|PVR INOX|PVR
HUDCO|Housing and Urban Development Corporation|HUDCO
NBCC|NBCC India|NBCC
WAAREEENER|Waaree Energies|Waaree
PREMIERENE|Premier Energies
NTPCGREEN|NTPC Green Energy|NTPC Green
TATAINVEST|Tata Investment Corporation
GROWW|Groww (Billionbrains)|Groww
LENSKART|Lenskart
MEESHO|Meesho
`;

export const NSE_NAMES = Object.freeze(ROWS.trim().split('\n').map(row => {
  const [symbol, name, words = ''] = row.split('|');
  return Object.freeze({ symbol, name, words: words.split(',').map(word => word.trim()).filter(Boolean) });
}));
const BY_SYMBOL = new Map(NSE_NAMES.map(row => [row.symbol, row]));
export const stockName = symbol => BY_SYMBOL.get(symbol)?.name ?? null;
/** Names a headline may use for this stock. */
export const stockWords = symbol => {
  const row = BY_SYMBOL.get(symbol);
  return row ? [row.name.replace(/\s*\(.*\)$/, ''), ...row.words] : [];
};

const plain = text => text.toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim();

/** Best matches first: exact symbol, symbol start, name start, then any word. */
export function searchStocks(query, limit = 8) {
  const text = plain(query);
  if (!text) return [];
  const score = row => {
    const symbol = plain(row.symbol), all = [row.name, ...row.words].map(plain);
    if (symbol === text || all.includes(text)) return 0;
    if (symbol.startsWith(text)) return 1;
    if (all.some(name => name.startsWith(text))) return 2;
    if (all.some(name => name.includes(' ' + text))) return 3;
    return 9;
  };
  return NSE_NAMES.map(row => ({ row, rank: score(row) })).filter(item => item.rank < 9)
    .sort((a, b) => a.rank - b.rank || a.row.name.length - b.row.name.length).slice(0, limit).map(item => item.row);
}
