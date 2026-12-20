import { canonicalFundCode, canonicalInstrumentKey } from '../../contracts/instrumentIdentity.js';

const str = value => typeof value === 'string' ? value.trim() : '';
const isin = value => /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(str(value).toUpperCase()) ? str(value).toUpperCase() : null;
const isinsOf = values => [...new Set(values.map(isin).filter(Boolean))];
const seriesOf = value => /^[A-Z0-9-]{1,12}$/.test(str(value).toUpperCase()) ? str(value).toUpperCase() : null;
export const EMPTY_MASTER = Object.freeze({ records: [], conflicts: [], pages: [], imports: [] });

export function normalizeFundDirectory(rows, checkedAt) {
  if (!Array.isArray(rows)) throw new Error('MFapi directory response is not an array');
  const records = [], rejected = [];
  for (const row of rows) {
    const code = canonicalFundCode(row?.schemeCode), name = str(row?.schemeName);
    if (!code || !name) { rejected.push('INVALID_SCHEME_IDENTITY'); continue; }
    const isins = isinsOf([row.isinGrowth, row.isinDivReinvestment]);
    records.push({ id:'FUND:'+code, key:'FUND:'+code, type:'FUND', venue:'AMFI', code, name,
      isins, growthIsin:isin(row.isinGrowth), reinvestmentIsin:isin(row.isinDivReinvestment),
      source:'MFapi directory', checkedAt, activeStatus:'UNKNOWN', aliases:[] });
  }
  return { records, rejected, received:rows.length };
}

// RFC 4180-style CSV (quoted commas, escaped quotes and embedded newlines).
export function parseCatalogueCsv(csv) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (ch === '"') {
      if (quoted && csv[i+1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && ch === ',') { row.push(cell); cell = ''; }
    else if (!quoted && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && csv[i+1] === '\n') i++;
      row.push(cell); if (row.some(v=>v.trim())) rows.push(row); row=[]; cell='';
    } else cell += ch;
  }
  if (quoted) throw new Error('Unclosed CSV quote');
  row.push(cell); if (row.some(v=>v.trim())) rows.push(row);
  return rows;
}

export function normalizeEquityCsv(csv, venue, checkedAt, fileName) {
  if (!['NSE','BSE'].includes(venue)) throw new Error('Choose the exchange explicitly');
  const [header, ...rows] = parseCatalogueCsv(csv.replace(/^\uFEFF/, ''));
  const labels = header?.map(v=>v.trim().toUpperCase().replace(/[^A-Z0-9]/g,'')) ?? [];
  const col = (...names) => labels.findIndex(v=>names.includes(v));
  const codeCol = venue === 'NSE' ? col('SYMBOL','TRADINGSYMBOL') : col('SECURITYCODE','SCRIPCODE','CODE');
  const nameCol = col('NAMEOFCOMPANY','SECURITYNAME','ISSUERNAME','COMPANYNAME','SCRIPNAME','NAME');
  const isinCol = col('ISINNUMBER','ISIN','ISINNO','ISINCODE');
  const seriesCol = col('SERIES','GROUP','GROUPNAME');
  if ([codeCol,nameCol,isinCol].some(i=>i<0)) throw new Error('CSV requires exchange symbol/security code, company name and ISIN');
  const typeCol=col('SECURITYTYPEFLAG');
  const records = [], rejected = [];
  for (const row of rows) {
    if(venue==='BSE'&&typeCol>=0&&str(row[typeCol]).toUpperCase()!=='EQ'){rejected.push('NOT_EQUITY_SEGMENT');continue;}
    const code = str(row[codeCol]).toUpperCase(), key = canonicalInstrumentKey(venue,code), name = str(row[nameCol]);
    const identifier = isin(row[isinCol]), series = seriesOf(row[seriesCol]);
    if (!key || !name || !identifier || (venue==='BSE' && !/^\d+$/.test(code))) {
      rejected.push('INVALID_LISTING_IDENTITY'); continue;
    }
    records.push({ id:key+(series?':'+series:''), key, type:'EQUITY', venue, code, name, series,
      isins:[identifier], source:'User-authorized '+venue+' CSV', fileName, checkedAt, activeStatus:'UNKNOWN', aliases:[] });
  }
  return { records, rejected, received:rows.length };
}


// AMFI NAVAll text is accepted only as an owner-authorized local import.
// NAV column is intentionally discarded. Date is the scheme's report date,
// not evidence of current listing activity or a live price.
export function normalizeAmfiDirectory(text, checkedAt, fileName) {
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/), header=lines.shift()?.trim().split(';').map(s=>s.trim().toLowerCase());
  if (header?.[0]!=='scheme code' || !header.includes('scheme name') || !header.includes('date'))
    throw new Error('Unrecognized AMFI NAVAll report header');
  const col=name=>header.indexOf(name), firstIsin=header.findIndex(v=>v.includes('isin')&&v.includes('growth'));
  const reinvest=header.findIndex(v=>v.includes('isin')&&v.includes('reinvestment'));
  if(firstIsin<0 || reinvest<0)throw new Error('AMFI report missing identity columns');
  const records=[], rejected=[]; let received=0;
  for(const line of lines) {
    if(!line.includes(';'))continue;
    received++;
    const row=line.split(';'), code=canonicalFundCode(str(row[0])), name=str(row[col('scheme name')]);
    if(!code||!name){rejected.push('INVALID_AMFI_SCHEME');continue;}
    const plan=str(row[col('plan')]),option=str(row[col('option')]);
    const isins=isinsOf([row[firstIsin],row[reinvest]]);
    records.push({id:'FUND:'+code,key:'FUND:'+code,type:'FUND',venue:'AMFI',code,
      name:[name,plan,option].filter(Boolean).join(' - '),plan:plan||null,option:option||null,schemeName:name,
      isins,payoutOrGrowthIsin:isin(row[firstIsin]),reinvestmentIsin:isin(row[reinvest]),
      source:'User-authorized AMFI NAVAll metadata',fileName,checkedAt,reportedDate:str(row[col('date')])||null,
      activeStatus:'UNKNOWN',aliases:[]});
  }
  return {records,rejected,received};
}

const compatible = (left,right) => !left.isins.length || !right.isins.length ||
  left.isins.some(value=>right.isins.includes(value));
export function mergeMaster(snapshot, batch, receipt) {
  const map = new Map(snapshot.records.map(r=>[r.id,r]));
  const conflicts = new Map(snapshot.conflicts.map(c=>[c.id,c]));
  let accepted = 0, collisions = 0;
  for (const next of batch.records) {
    const prior = map.get(next.id);
    if (prior && (!compatible(prior,next) || (next.type==='FUND' &&
        ((prior.growthIsin && next.growthIsin && prior.growthIsin!==next.growthIsin) ||
        (prior.reinvestmentIsin && next.reinvestmentIsin && prior.reinvestmentIsin!==next.reinvestmentIsin))))) {
      conflicts.set(next.id,{ id:next.id, retained:prior, incoming:next, reason:'IDENTIFIER_CONFLICT' });
      collisions++; continue;
    }
    if (prior && Date.parse(prior.checkedAt)>Date.parse(next.checkedAt)) continue;
    const preferOfficial=prior?.source?.includes('AMFI NAVAll') && !next.source.includes('AMFI NAVAll');
    const preferred=preferOfficial?prior:next;
    const aliases = [...new Set([...(prior?.aliases??[]),...(prior && prior.name!==next.name?[preferOfficial?next.name:prior.name]:[])])].slice(-20);
    map.set(next.id,{...preferred, isins:preferred.isins.length?preferred.isins:(prior?.isins??next.isins),
      ...(next.type==='FUND'?{growthIsin:preferred.growthIsin??prior?.growthIsin??null,reinvestmentIsin:preferred.reinvestmentIsin??prior?.reinvestmentIsin??null}:{}),aliases});
    accepted++;
  }
  const entry={...receipt, received:batch.received, accepted, rejected:batch.rejected.length, collisions};
  const pages = receipt.kind==='page'
    ? [...snapshot.pages.filter(v=>v.offset!==receipt.offset || v.limit!==receipt.limit),entry]
    : snapshot.pages;
  const imports = receipt.kind==='import' ? [...snapshot.imports,entry].slice(-30) : snapshot.imports;
  return {records:[...map.values()],conflicts:[...conflicts.values()],pages,imports};
}

export function buildMasterSearch(records) {
  const entries = records.map(record=>({
    record, exact:new Set([record.id,record.key,record.code,...record.isins].map(v=>v.toLowerCase())),
    text:[record.id,record.code,record.name,record.venue,...record.isins,...record.aliases].join(' ').toLowerCase()
  }));
  return (query='', {type, limit=30}={}) => {
    const text = str(query).toLowerCase(), tokens = text.split(/\s+/).filter(Boolean);
    const exact = [], partial = [];
    for (const item of entries) {
      if (type && item.record.type!==type) continue;
      if (text && item.exact.has(text)) exact.push(item.record);
      else if (partial.length<limit && tokens.every(t=>item.text.includes(t))) partial.push(item.record);
    }
    return [...exact,...partial].slice(0,limit);
  };
}
