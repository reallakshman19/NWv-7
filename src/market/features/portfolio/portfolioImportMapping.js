import {parseCatalogueCsv} from '../catalog/instrumentMaster.js';
import {validateTransactionInputs} from './portfolioAccounting.js';
const clean=value=>String(value??'').trim();
export function mappingRows(csv){
  const rows=parseCatalogueCsv(csv.replace(/^\uFEFF/,'')).filter(r=>!r[0]?.startsWith('#'));
  if(rows.length<2)throw new Error('CSV requires a header and data');
  const [headers,...data]=rows;
  return {headers:headers.map(clean),data};
}
export function mappedPortfolioCsv(csv,config){
  const {headers,data}=mappingRows(csv),index=k=>Number(config[k]),has=k=>config[k]!==''&&config[k]!=null&&Number.isInteger(index(k))&&index(k)>=0&&index(k)<headers.length;
  if(!['type','symbol','date','quantity','price'].every(has)||(!has('exchange')&&!['NSE','BSE','FUND'].includes(config.fixedExchange))||
    (!has('fee')&&!['CONFIRMED_ZERO','UNKNOWN'].includes(config.feePolicy))||!['ISO','DMY','DMY_SLASH','DMY_MON'].includes(config.dateFormat))throw new Error('Select all required mappings, exchange, fee policy and date format');
  const get=(row,k)=>has(k)?clean(row[index(k)]):'';
  const currencyIndex=headers.findIndex(header=>/^(currency|currencycode)$/i.test(header.replace(/[\s_-]/g,'')));
  const errors=[],valid=[],orders=new Map();
  for(const [i,row] of data.entries()){
    if(row.length!==headers.length){errors.push('Row '+(i+2)+': field count differs from header');continue;}
    let date=get(row,'date');
    if(config.dateFormat==='DMY_MON'){const m=/^(\d{2})-([A-Z]{3})-(\d{4})$/.exec(date.toUpperCase()),month=m?'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ').indexOf(m[2])+1:0;date=month?m[3]+'-'+String(month).padStart(2,'0')+'-'+m[1]:'';}
    else if(config.dateFormat!=='ISO'){const r=(config.dateFormat==='DMY'?/^(\d{2})-(\d{2})-(\d{4})$/:/^(\d{2})\/(\d{2})\/(\d{4})$/).exec(date);date=r?r[3]+'-'+r[2]+'-'+r[1]:'';}
    let side=get(row,'type').toUpperCase();if(config.sideFormat==='BS')side=side==='B'?'BUY':side==='S'?'SELL':side;
    const order=orders.get(date)??0;orders.set(date,order+1);
    const t={type:side,exchange:has('exchange')?get(row,'exchange').toUpperCase():config.fixedExchange,symbol:get(row,'symbol').toUpperCase(),date,
      quantity:get(row,'quantity'),price:get(row,'price'),fee:has('fee')?get(row,'fee'):config.feePolicy==='CONFIRMED_ZERO'?0:null,
      currency:currencyIndex<0?null:clean(row[currencyIndex]),sequenceIndex:has('sequenceIndex')?get(row,'sequenceIndex'):order};
    const id=has('id')?get(row,'id'):'';
    if(!clean(t.quantity)||!clean(t.price)||has('fee')&&t.fee===''||has('exchange')&&!t.exchange||has('sequenceIndex')&&t.sequenceIndex===''||has('id')&&!id||id.length>128||/[\r\n,"\\]/.test(id)){
      errors.push('Row '+(i+2)+': missing or unsupported mapped value');continue;}
    const result=validateTransactionInputs(t);
    if(!result.ok){errors.push('Row '+(i+2)+': '+result.errors.join('; '));continue;}
    const v=result.sanitized;
    valid.push([v.type,v.exchange,v.symbol,v.date,v.sequenceIndex,v.quantity,v.price,v.fee,'',id]);
  }
  const escape=v=>{const s=String(v??'');return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  return {received:data.length,valid:valid.length,errors,hasIds:has('id'),orderedByRows:!has('sequenceIndex'),
    csv:['Type,Exchange,Symbol,Date,SequenceIndex,Quantity,Price,Fee,Notes,TransactionId',...valid.map(r=>r.map(escape).join(','))].join('\n')};
}
