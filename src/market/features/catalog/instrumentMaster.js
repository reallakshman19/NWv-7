import {sourceInventory} from './catalogSourceInventory.js';
import { reconcileListingChanges } from './listingChanges.js';
import { canonicalFundCode, canonicalInstrumentKey } from '../../contracts/instrumentIdentity.js';

const str = value => typeof value === 'string' ? value.trim() : '';
const isin = value => /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(str(value).toUpperCase()) ? str(value).toUpperCase() : null;
const isinsOf = values => [...new Set(values.map(isin).filter(Boolean))];
const seriesOf = value => /^[A-Z0-9-]{1,12}$/.test(str(value).toUpperCase()) ? str(value).toUpperCase() : null;
export const EMPTY_MASTER = Object.freeze({ records: [], conflicts: [], pages: [], imports: [], changes: [], inventories: {} });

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
  const etfCol=col('ETFUNDERLYING'),underlyingCol=col('UNDERLYINGASSET');
  const records = [], rejected = [];
  for (const row of rows) {
    if(venue==='BSE'&&typeCol>=0&&str(row[typeCol]).toUpperCase()!=='EQ'){rejected.push('NOT_EQUITY_SEGMENT');continue;}
    const code = str(row[codeCol]).toUpperCase(), key = canonicalInstrumentKey(venue,code), name = str(row[nameCol]);
    const identifier = isin(row[isinCol]), series = seriesOf(row[seriesCol]);
    if (!key || !name || !identifier || (venue==='BSE' && !/^\d+$/.test(code))) {
      rejected.push('INVALID_LISTING_IDENTITY'); continue;
    }
    records.push({ id:key+(series?':'+series:''), key, type:'EQUITY', venue, code, name, series,
      isins:[identifier], source:'User-authorized '+venue+(etfCol>=0?' ETF directory':' CSV'), fileName, checkedAt, activeStatus:'UNKNOWN', aliases:[],
      ...(venue==='NSE'&&etfCol>=0?{assetClass:'ETF',underlying:str(row[underlyingCol])||str(row[etfCol])||null}:{}) });
  }
  return { records, rejected, received:rows.length, profile:venue==='BSE'?'BSE_CATALOGUE':etfCol>=0?'NSE_ETF':'NSE_EQUITY' };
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
const contradictory=(a,b)=>a!=null&&b!=null&&a!==b;
const primaryFundIsin=row=>row.payoutOrGrowthIsin??row.growthIsin??null;
function identityConflict(prior,next){
  if(!compatible(prior,next))return true;
  if(next.type==='EQUITY')return contradictory(prior.securityId,next.securityId);
  return contradictory(primaryFundIsin(prior),primaryFundIsin(next))||contradictory(prior.reinvestmentIsin,next.reinvestmentIsin)||
    contradictory(prior.plan?.toLowerCase(),next.plan?.toLowerCase())||contradictory(prior.option?.toLowerCase(),next.option?.toLowerCase());
}
function recordIdentityVersion(versions,row){
  const version=JSON.stringify([row.series??null,row.securityId??null,[...row.isins].sort(),primaryFundIsin(row),
    row.reinvestmentIsin??null,row.plan?.toLowerCase()??null,row.option?.toLowerCase()??null]);
  const date=row.observedSession??row.reportedDate??null;
  const evidence={date,checkedAt:row.checkedAt??null,source:row.source,fileName:row.fileName??null,reportDigest:row.reportDigest??null};
  const prior=versions.get(version);
  if(!prior)versions.set(version,{version,identity:row,firstEvidence:evidence,lastEvidence:evidence});
  else {
    const order=item=>/^\d{4}-\d{2}-\d{2}$/.test(item.date??'')?item.date+'|'+(item.checkedAt??''):item.checkedAt??'';
    versions.set(version,{...prior,firstEvidence:order(evidence)<order(prior.firstEvidence)?evidence:prior.firstEvidence,
      lastEvidence:order(evidence)>order(prior.lastEvidence)?evidence:prior.lastEvidence});
  }
}
export function mergeMaster(snapshot, batch, receipt) {
  const map = new Map(snapshot.records.map(r=>[r.id,r]));
  const conflicts = new Map(snapshot.conflicts.map(c=>[c.id,c]));
  const keys=new Map();
  for(const r of map.values()){if(!keys.has(r.key))keys.set(r.key,new Set());keys.get(r.key).add(r.id);}
  let accepted = 0, collisions = 0;
  for (const next of batch.records) {
    // An ETF directory may omit series. Fold a sole compatible explicit
    // listing, never two series or two distinct ISINs.
    const sameKey=next.type==='EQUITY'?[...(keys.get(next.key)||[])].map(id=>map.get(id)).filter(Boolean):[];
    const related=next.type==='EQUITY'&&sameKey.length===1&&(!sameKey[0].series||!next.series)?sameKey[0]:null;
    const prior = map.get(next.id)??related;
    const id=next.series?next.id:prior?.series?prior.id:next.id;
    const conflictId=prior?.id??id,oldConflict=conflicts.get(conflictId);
    if (prior && (oldConflict || identityConflict(prior,next))) {
      const versions=new Map((oldConflict?.versions??[]).map(v=>[v.version,v]));
      recordIdentityVersion(versions,prior);
      if(oldConflict?.incoming&&!oldConflict.versions)recordIdentityVersion(versions,oldConflict.incoming);
      recordIdentityVersion(versions,next);
      conflicts.set(conflictId,{id:conflictId,retained:prior,incoming:next,reason:'IDENTIFIER_CONFLICT',versions:[...versions.values()]});
      collisions++; continue;
    }
    if (prior && Date.parse(prior.checkedAt)>Date.parse(next.checkedAt)) continue;
    const preferOfficial=(prior?.source?.includes('AMFI NAVAll')&&!next.source.includes('AMFI NAVAll'))||(prior&&next.source.includes('cash report identity')&&!prior.source.includes('cash report identity'));
    const preferred=preferOfficial?prior:next;
    const aliases = [...new Set([...(prior?.aliases??[]),...(next.aliases??[]),...(prior && prior.name!==next.name?[preferOfficial?next.name:prior.name]:[])])].slice(-20);
    if(prior&&prior.id!==id){map.delete(prior.id);keys.get(next.key)?.delete(prior.id);}
    if(!keys.has(next.key))keys.set(next.key,new Set());keys.get(next.key).add(id);
    map.set(id,{...preferred,id,
      ...(next.type==='EQUITY'?{series:next.series??prior?.series??null,assetClass:next.assetClass==='ETF'||prior?.assetClass==='ETF'?'ETF':preferred.assetClass??prior?.assetClass,
        underlying:next.underlying??prior?.underlying??null,observedSession:[prior?.observedSession,next.observedSession].filter(Boolean).sort().at(-1),securityId:next.securityId??prior?.securityId,ticker:next.ticker??prior?.ticker}:{}),
      isins:preferred.isins.length?preferred.isins:(prior?.isins??next.isins),
      ...(next.type==='FUND'?{growthIsin:preferred.growthIsin??prior?.growthIsin??null,reinvestmentIsin:preferred.reinvestmentIsin??prior?.reinvestmentIsin??null,
        payoutOrGrowthIsin:preferred.payoutOrGrowthIsin??prior?.payoutOrGrowthIsin??null,plan:preferred.plan??prior?.plan??null,option:preferred.option??prior?.option??null}:{}),aliases});
    accepted++;
  }
  const entry={...receipt, received:batch.received, accepted, rejected:batch.rejected.length, collisions};
  const pages = receipt.kind==='page'
    ? [...snapshot.pages.filter(v=>v.offset!==receipt.offset || v.limit!==receipt.limit),entry]
    : snapshot.pages;
  const imports = receipt.kind==='import' ? [...snapshot.imports,entry].slice(-30) : snapshot.imports;
  const changes=new Map((snapshot.changes??[]).map(c=>[c.id,c]));
  for(const c of batch.changes??[])changes.set(c.id,c);
  const reconciled=reconcileListingChanges([...map.values()],[...changes.values()],new Set(conflicts.keys()));
  const inventory=sourceInventory(batch,receipt),inventories={...(snapshot.inventories??{})};
  if(inventory){
    const previous=inventories[inventory.profile];
    // Keep last eligible source snapshot on rejected/older import.
    if(!previous||Date.parse(inventory.checkedAt)>=Date.parse(previous.checkedAt))inventories[inventory.profile]=inventory;
  }
  return {records:reconciled.records,changes:reconciled.changes,conflicts:[...conflicts.values()],pages,imports,inventories};
}

export function buildMasterSearch(records) {
  const exactIndex=new Map(),entries=records.map(record=>{
    const entry={record,text:[record.id,record.code,record.name,record.venue,record.ticker,record.assetClass,record.underlying,...record.isins,...record.aliases].join(' ').toLowerCase()};
    for(const token of new Set([record.id,record.key,record.code,...record.isins].map(v=>v.toLowerCase()))){
      const rows=exactIndex.get(token)??[];rows.push(entry);exactIndex.set(token,rows);
    }
    return entry;
  });
  return (query='', {type, venue, assetClass, limit=30}={}) => {
    const text=str(query).toLowerCase(),tokens=text.split(/\s+/).filter(Boolean);
    const eligible=r=>(!type||r.type===type)&&(!venue||r.venue===venue)&&(!assetClass||r.assetClass===assetClass);
    if(!Number.isInteger(limit)||limit<=0)return [];
    const exact=text?(exactIndex.get(text)??[]).filter(e=>eligible(e.record)):[];
    if(exact.length>=limit)return exact.slice(0,limit).map(e=>e.record);
    const seen=new Set(exact),out=exact.map(e=>e.record);
    // Preserve substring search and exact-first ordering; stop only when
    // the output is full, since the exact postings are already known.
    for(const e of entries){
      if(seen.has(e)||!eligible(e.record)||!tokens.every(t=>e.text.includes(t)))continue;
      out.push(e.record);if(out.length>=limit)break;
    }
    return out;
  };
}
