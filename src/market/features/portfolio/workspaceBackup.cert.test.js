import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {WORKSPACE_ROOT_KEY,WORKSPACE_STAGE_KEY,WORKSPACE_WRITE_KEY} from '../../contracts/marketWorkspaceState.js';
import {dailyExchangeStatus,dailyNavStatus} from '../eod/dailyReportStatus.js';
import {exportWorkspaceSnapshot,previewWorkspaceSnapshot,recoverInterruptedWorkspaceRestore,restoreWorkspaceSnapshot} from './workspaceBackup.js';

const io=vi.hoisted(()=>({archive:vi.fn(),notify:vi.fn(),events:vi.fn(),stageEvents:vi.fn()}));
vi.mock('../eod/eodWorkerClient.js',()=>({workspaceArchiveRequest:io.archive,publishArchiveChange:io.notify}));
vi.mock('./portfolioEventStore.js',()=>({readEvents:io.events,stageAccountEvents:io.stageEvents,deletePortfolioEvents:vi.fn()}));

const today='2026-11-08';
const archive={eod:{sessions:[],receipts:[],sessionRevisions:[],sessionRevisionRows:[]},nav:{reports:[],receipts:[],originals:[]}};
const initial={version:1,revision:3,activePortfolioId:'original',portfolios:[{id:'original',name:'Original account',
  transactions:[{type:'BUY',id:'trade',instrumentKey:'NSE:TEST',date:today,quantity:2,price:100,fee:0}],manualPriceMarks:{}}]};
let storage,initialRaw,deleted;

beforeEach(()=>{
  const values=new Map();
  initialRaw=JSON.stringify(initial);values.set(WORKSPACE_ROOT_KEY,initialRaw);
  storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  deleted=[];
  vi.stubGlobal('localStorage',storage);
  vi.stubGlobal('window',{localStorage:storage});
  vi.stubGlobal('navigator',{locks:{request:(_name,_options,task)=>task()}});
  vi.stubGlobal('indexedDB',{deleteDatabase(name){
    deleted.push(name);const request={};queueMicrotask(()=>request.onsuccess());return request;
  }});
  io.archive.mockReset().mockImplementation(async data=>data.kind==='archive-snapshot'?archive:true);
  io.events.mockReset().mockResolvedValue([{id:'cash',type:'DEPOSIT',date:today,sequenceIndex:1,amount:300}]);
  io.stageEvents.mockReset().mockResolvedValue(undefined);
  io.notify.mockReset();
});
afterEach(()=>vi.unstubAllGlobals());

async function preview(){return previewWorkspaceSnapshot(await exportWorkspaceSnapshot(today,false),today);}

describe('atomic workspace backup and daily receipt states',()=>{
  it('publishes one generation after staging the account, and retires only the journal',async()=>{
    const restore=await preview();
    io.stageEvents.mockImplementation(async()=>{
      expect(storage.getItem(WORKSPACE_ROOT_KEY)).toBe(initialRaw);
      expect(storage.getItem(WORKSPACE_STAGE_KEY)).toMatch(/^restore-/);
    });
    await restoreWorkspaceSnapshot(restore,today);
    expect(JSON.parse(storage.getItem(WORKSPACE_ROOT_KEY))).toMatchObject({version:2,activePortfolioId:'original',archiveGeneration:expect.stringMatching(/^restore-/)});
    expect(storage.getItem(WORKSPACE_STAGE_KEY)).toBeNull();
    expect(io.notify).toHaveBeenCalledOnce();
    expect(deleted).toHaveLength(0);
  });

  it('leaves the old workspace active and cleans staging after a failed final publication',async()=>{
    const restore=await preview(),set=storage.setItem;
    storage.setItem=(key,value)=>{
      if(key===WORKSPACE_ROOT_KEY)throw new DOMException('Designed quota denial','QuotaExceededError');
      return set(key,value);
    };
    await expect(restoreWorkspaceSnapshot(restore,today)).rejects.toThrow('quota denial');
    expect(storage.getItem(WORKSPACE_ROOT_KEY)).toBe(initialRaw);
    expect(storage.getItem(WORKSPACE_STAGE_KEY)).toBeNull();
    expect(deleted).toHaveLength(3);
    expect(io.notify).not.toHaveBeenCalled();
  });

  it('rejects changed backup content and a stale preview before staging',async()=>{
    const document=JSON.parse(await (await exportWorkspaceSnapshot(today,false)).text());
    document.payload.accounts[0].portfolio.transactions[0].price=101;
    await expect(previewWorkspaceSnapshot(new Blob([JSON.stringify(document)]),today)).rejects.toThrow('integrity check');
    const restore=await preview();
    storage.setItem(WORKSPACE_WRITE_KEY,'another source write');
    await expect(restoreWorkspaceSnapshot(restore,today)).rejects.toThrow('workspace changed');
    expect(io.stageEvents).not.toHaveBeenCalled();
    expect(storage.getItem(WORKSPACE_ROOT_KEY)).toBe(initialRaw);
  });

  it('discards an unpublished generation after restart and retains a published one',async()=>{
    const abandoned='restore-00000000-0000-4000-8000-000000000001';
    storage.setItem(WORKSPACE_STAGE_KEY,abandoned);
    await recoverInterruptedWorkspaceRestore();
    expect(deleted).toHaveLength(3);
    expect(deleted.every(name=>name.endsWith(abandoned))).toBe(true);
    storage.setItem(WORKSPACE_ROOT_KEY,JSON.stringify({...initial,version:2,archiveGeneration:abandoned}));
    storage.setItem(WORKSPACE_STAGE_KEY,abandoned);
    await recoverInterruptedWorkspaceRestore();
    expect(deleted).toHaveLength(3);
    expect(storage.getItem(WORKSPACE_STAGE_KEY)).toBeNull();
  });

  it('cancels after staging and before any visible pointer update',async()=>{
    const restore=await preview(),controller=new AbortController();
    io.stageEvents.mockImplementation(async()=>controller.abort(new Error('Designed cancellation after event staging')));
    await expect(restoreWorkspaceSnapshot(restore,today,controller.signal)).rejects.toThrow('cancellation after event staging');
    expect(storage.getItem(WORKSPACE_ROOT_KEY)).toBe(initialRaw);
    expect(storage.getItem(WORKSPACE_STAGE_KEY)).toBeNull();
    expect(deleted).toHaveLength(3);
    expect(io.notify).not.toHaveBeenCalled();
  });

  it('distinguishes special sessions, closures, unverified calendars and restored receipts',()=>{
    expect(dailyExchangeStatus('NSE',today,today,[]).status).toBe('Special session · awaiting local report');
    expect(dailyExchangeStatus('NSE','2026-11-07',today,[]).status).toBe('Scheduled non-trading day');
    expect(dailyExchangeStatus('BSE',today,today,[]).status).toContain('calendar unverified');
    expect(dailyExchangeStatus('NSE',today,today,[{venue:'NSE',date:today,backupOnly:true}])).toEqual({status:'Restored receipt needs its original',last:null});
    expect(dailyNavStatus('AMFI_NAVALL_LOCAL',today,[{source:'MFAPI_HISTORY_LOCAL',dates:[today]}]).status).toContain('No local');
  });
});
