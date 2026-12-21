import {describe, expect, it} from 'vitest';
import {MAX_OFFICIAL_INDEX_CLOSE_BYTES, parseLocalOfficialCloseFile} from './officialIndexClose.js';

const date = {day:'2026-12-18', fileName:'ind_close_all_18122026.csv'};
const header = 'Index Name,Index Date,Open Index Value,High Index Value,Low Index Value,Closing Index Value,Points Change,Change(%),Volume,Turnover (Rs. Cr.),P/E,P/B,Div Yield';
const equity = 'Nifty 50,18-12-2026,101.10,104.2,98.0,100.2500,-0.1499,-0.1,1000,0.10,21.20,3.1,0';
const volatility = 'India VIX,18-12-2026,10.01,10.10,9.9,9.9500,-0.06,-0.5,0,0,-,-,';
const excluded = '"Nifty 50, Other Series",18-12-2026,98,105,98,101,3,3.06,10,0.01,20,3.1,0';
const encoder = new TextEncoder();
const file = (...rows) => encoder.encode([header,...rows].join('\r\n'));

describe('official closing CSV', () => {
  it('shows exact published precision and saves the complete untouched attachment', async () => {
    const bytes = encoder.encode('\uFEFF' + [header,equity,excluded,volatility,''].join('\r\n'));
    const report = parseLocalOfficialCloseFile(bytes, date);
    expect(report).toMatchObject(date);
    expect(new Uint8Array(await report.blob.arrayBuffer())).toEqual(bytes);
    expect(report.rows).toEqual([
      expect.objectContaining({id:'INDEX:NSE:NIFTY50', value:100.25, publishedClose:'100.2500',
        asOf:null, date:date.day, kind:'close', source:'NSE Indices · Closing CSV',
        open:101.1, high:104.2, low:98, changePercent:-0.1, pe:21.2, pb:3.1, dividendYield:0}),
      expect.objectContaining({id:'INDEX:NSE:INDIAVIX', value:9.95, publishedClose:'9.9500', pe:null, pb:null, dividendYield:null}),
    ]);
  });

  it('rejects guessed or mixed dates, an invalid calendar date, and misleading filenames', () => {
    expect(()=>parseLocalOfficialCloseFile(file(equity, excluded.replace('18-12-2026','17-12-2026')), date)).toThrow(/report date/);
    expect(()=>parseLocalOfficialCloseFile(file(equity), {...date, day:'2026-02-30'})).toThrow(/valid NSE closing report date/);
    expect(()=>parseLocalOfficialCloseFile(file(equity), {...date, fileName:'ind_close_all_17122026.csv'})).toThrow(/filename/);
    expect(()=>parseLocalOfficialCloseFile(file(equity), {...date, fileName:'../../'+date.fileName})).toThrow(/filename/);
    expect(()=>parseLocalOfficialCloseFile(file(equity), {fileName:'ind_close_all_30022026.csv'})).toThrow(/valid NSE closing report date/);
    expect(()=>parseLocalOfficialCloseFile(file(equity), {fileName:date.fileName+'\n'})).toThrow(/filename/);
  });

  it('infers the day and canonical publisher name from ordinary duplicate downloads', () => {
    expect(parseLocalOfficialCloseFile(file(equity), {fileName:date.fileName})).toMatchObject(date);
    expect(parseLocalOfficialCloseFile(file(equity), {fileName:'ind_close_all_18122026 (2).csv'})).toMatchObject(date);
    expect(()=>parseLocalOfficialCloseFile(file(equity), {fileName:'export (2).csv'})).toThrow(/filename/);
    expect(()=>parseLocalOfficialCloseFile(file(equity), {fileName:'ind_close_all_17122026 (1).csv'})).toThrow(/report date/);
  });

  it('requires the full unique schema and consistent row width', () => {
    expect(()=>parseLocalOfficialCloseFile(encoder.encode('symbol,date,close\nNIFTY,18-12-2026,100'), date)).toThrow(/header/);
    expect(()=>parseLocalOfficialCloseFile(encoder.encode(header.replace('High Index Value','Low Index Value')+'\n'+equity), date)).toThrow(/header/);
    expect(()=>parseLocalOfficialCloseFile(file(equity+',extra'), date)).toThrow(/row width/);
    expect(()=>parseLocalOfficialCloseFile(file('"unclosed'), date)).toThrow(/Unclosed CSV quote/);
  });

  it('does not turn duplicate or similar names into the requested benchmark', () => {
    expect(()=>parseLocalOfficialCloseFile(file(equity, equity.replace('Nifty 50','nifty 50')), date)).toThrow(/more than once/);
    expect(()=>parseLocalOfficialCloseFile(file(excluded, equity.replace('Nifty 50','SENSEX')), date)).toThrow(/no matching/);
    const smallcap = equity.replace('Nifty 50','NIFTY SMLCAP 250');
    expect(parseLocalOfficialCloseFile(file(smallcap), date).rows[0].id).toBe('INDEX:NSE:NIFTYSMALLCAP250');
    expect(()=>parseLocalOfficialCloseFile(file(smallcap,smallcap.replace('SMLCAP','SMALLCAP')), date)).toThrow(/more than once/);
  });

  it('rejects an invalid close, oversized input and invalid UTF-8', () => {
    expect(()=>parseLocalOfficialCloseFile(file(equity.replace('100.2500','NaN')), date)).toThrow(/invalid published close/);
    expect(()=>parseLocalOfficialCloseFile(new Uint8Array(MAX_OFFICIAL_INDEX_CLOSE_BYTES+1), date)).toThrow(/size/);
    expect(()=>parseLocalOfficialCloseFile(new Uint8Array([255, 255]), date)).toThrow();
  });

  it('preserves only the selected typed-array range when saving a file', async () => {
    const bytes = file(equity);
    const backing = new Uint8Array(bytes.byteLength+3).fill(255);
    backing.set(bytes, 2);
    const report = parseLocalOfficialCloseFile(backing.subarray(2, -1), date);
    backing.fill(0);
    expect(new Uint8Array(await report.blob.arrayBuffer())).toEqual(bytes);
  });
});
