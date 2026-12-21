import {describe,expect,it,vi} from 'vitest';
import {decodeBhavcopyFile} from './bhavcopyZip.js';
import {intakeDecision,parseEodSession} from './eodSession.js';
import {sealCanonicalSession} from './eodIntegrity.js';
import {parseReceiptManifest,reconcileReceipts,verifyManifestSession} from './eodManifest.js';
import {EMPTY_MASTER,mergeMaster,normalizeAmfiDirectory} from '../catalog/instrumentMaster.js';
import {normalizeObservedListingRows} from '../catalog/listingChanges.js';
import {portfolioPositionKey} from '../portfolio/listingIdentity.js';
import {describePortfolioValuation} from '../portfolio/portfolioValuation.js';
import {verifySavedLocalSourceMark} from '../portfolio/localSourceMark.js';
import {parseAmfiNavFile} from '../nav/amfiNavArchive.js';

const readWorker=vi.hoisted(()=>vi.fn());
vi.mock('./eodWorkerClient.js',()=>({eodWorkerRequest:readWorker,getSourceArchiveRevision:()=>0}));

const day='2026-12-18',name='BhavCopy_NSE_CM_0_0_0_20261218_F_0000.csv';
const key='NSE:IRB2TEST',isin='INE000A01017',secondIsin='INE000A01025';
const listing={id:key+':EQ',key,series:'EQ',securityId:'40001',isins:[isin]};
const csv=['TradDt,BizDt,Sgmt,Src,FinInstrmTp,FinInstrmId,ISIN,TckrSymb,SctySrs,FinInstrmNm,OpnPric,HghPric,LwPric,ClsPric,PrvsClsgPric,TtlTradgVol',
  `${day},${day},CM,NSE,STK,40001,${isin},IRB2TEST,EQ,Designed Control,100,110,99,104,101,5`].join('\n');
const navHeader='Scheme Code;ISIN Div Payout/ISIN Growth;ISIN Div Reinvestment;Scheme Name;Net Asset Value;Date';
const read=async (fileName=name,text=csv)=>parseEodSession(await decodeBhavcopyFile(new File([text],fileName)),{venue:'NSE',today:day});

describe('Batch 2 designed source controls',()=>{
  it('accepts the exact final name and rejects provisional, renamed, and date-inconsistent controls',async()=>{
    expect(await read()).toMatchObject({venue:'NSE',date:day,accepted:1,profile:'UDIFF_CM_FINAL'});
    await expect(read(name.replace('_F_','_P_'))).rejects.toThrow('final cash report name');
    await expect(read('previous_'+name)).rejects.toThrow('final cash report name');
    await expect(read(name.replace('20261218','20261217'))).rejects.toThrow('filename and content');
  });

  it('distinguishes exact duplicates, envelope changes, and equal-length corrected values',async()=>{
    const session=await sealCanonicalSession(await read());
    const revised=await sealCanonicalSession(await read(name,csv.replace(',104,',',105,')));
    const receipt=intakeDecision(null,session).receipt;
    expect(intakeDecision(receipt,session).state).toBe('IDENTICAL');
    const otherEnvelope={...session,archiveDigest:'a'.repeat(64),archiveBytes:session.archiveBytes+12};
    expect(intakeDecision(receipt,otherEnvelope)).toMatchObject({state:'REPACKAGED',incoming:{archiveDigest:'a'.repeat(64)}});
    expect(revised.archiveBytes).toBe(session.archiveBytes);
    expect(intakeDecision(receipt,revised)).toMatchObject({state:'CONFLICT',receipt:{archiveDigest:session.archiveDigest},incoming:{archiveDigest:revised.archiveDigest}});
    const manifest=parseReceiptManifest({version:1,receipts:[receipt]});
    expect(reconcileReceipts(manifest,[{...receipt,revisionPending:true}])[0].state).toBe('CONFLICT');
    expect(()=>verifyManifestSession(otherEnvelope,manifest)).toThrow('does not match manifest');
  });

  it('retains all dated identifier versions and does not overwrite the original equity or AMFI role',()=>{
    const record={key,date:day,series:'EQ',securityId:'40001',isin,ticker:'IRB2TEST',name:'Designed Control'};
    const stamp=day+'T15:00:00Z',receipt={kind:'import',checkedAt:stamp};
    const add=(prior,row)=>mergeMaster(prior,normalizeObservedListingRows([row],stamp,name),receipt);
    let master=add(EMPTY_MASTER,record);
    master=add(master,{...record,date:'2026-12-17',securityId:'40002'});
    master=add(master,{...record,date:'2026-12-16',securityId:'40003'});
    expect(master.records[0].securityId).toBe('40001');
    expect(master.conflicts[0].versions.map(v=>[v.identity.securityId,v.firstEvidence.date])).toEqual([
      ['40001',day],['40002','2026-12-17'],['40003','2026-12-16'],
    ]);
    const fund=(primary,reinvest)=>normalizeAmfiDirectory(`${navHeader}\n123456;${primary};${reinvest};Designed Fund;100.50;18-Dec-2026`,stamp,'control.txt');
    const first=mergeMaster(EMPTY_MASTER,fund(isin,secondIsin),receipt);
    const changed=mergeMaster(first,fund(secondIsin,isin),receipt);
    expect(changed.records[0].payoutOrGrowthIsin).toBe(isin);
    expect(changed.conflicts[0].versions).toHaveLength(2);
    expect(()=>parseAmfiNavFile(`${navHeader}\n123456;${isin};${secondIsin};Designed Fund;100.50;18-Dec-2026\n123456;${secondIsin};${isin};Designed Fund;100.50;18-Dec-2026`,day)).toThrow('Conflicting AMFI observation');
  });

  it('withholds a saved source mark until the exact archive digest and observation verify',async()=>{
    const tx={type:'BUY',id:'buy',instrumentKey:key,listingIdentity:listing,date:day,quantity:2,price:100,fee:0};
    const position=portfolioPositionKey(tx);
    const {rows,...receipt}=await sealCanonicalSession(await read());
    const localSource={kind:'EXCHANGE_EOD_LOCAL',key:position,date:day,price:104,
      identityFingerprint:JSON.stringify([key,'EQ','40001',[isin]]),sourceRow:2,reportDigest:receipt.archiveDigest,
      decodedDigest:receipt.digest,canonicalSha256:receipt.canonicalSha256,fileName:name,observationId:rows[0].id,restoredReceipt:true};
    const saved={price:104,asOfDate:day,localSource};
    const value=mark=>describePortfolioValuation([tx],{[position]:mark},day);
    expect(value(saved)).toMatchObject({status:'UNVERIFIED_SOURCE',totalCurrentValue:null});
    readWorker.mockResolvedValueOnce({row:rows[0],receipt:{...receipt,archiveDigest:'b'.repeat(64)}});
    await expect(verifySavedLocalSourceMark([tx],position,saved)).rejects.toThrow('differs from the current exact source');
    readWorker.mockResolvedValueOnce({row:rows[0],receipt});
    expect(value(await verifySavedLocalSourceMark([tx],position,saved)).totalCurrentValue).toBe(208);
    expect(value(saved).totalCurrentValue).toBeNull();
  });
});
