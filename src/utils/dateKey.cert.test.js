import { afterEach, describe, expect, it } from 'vitest';
import { toLocalDateKey, isCalendarDateKey } from './dateKey.js';

const originalTz = process.env.TZ;

describe('toLocalDateKey', () => {
  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it('formats from local date parts rather than UTC ISO slicing', () => {
    process.env.TZ = 'Asia/Kolkata';
    const localMidnight = new Date(2026, 4, 30, 0, 0, 0);

    expect(toLocalDateKey(localMidnight)).toBe('2026-05-30');
  });

  it('round-trips an existing server date key through the client parser', () => {
    expect(toLocalDateKey('2026-05-30')).toBe('2026-05-30');
  });
});

it('matches ISO UTC roundtrip calendar validity over a complete Gregorian cycle',()=>{
 for(let year=2000;year<2400;year++)for(let month=1;month<=12;month++)for(let day=1;day<=31;day++){
  const key=[String(year),String(month).padStart(2,'0'),String(day).padStart(2,'0')].join('-');
  const date=new Date(key+'T00:00:00Z');
  const expected=Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===key;
  if(isCalendarDateKey(key)!==expected)throw new Error('Calendar mismatch: '+key);
 }
 for(const key of ['0000-01-01','0001-01-01','0099-02-29','0100-02-29','0400-02-29','9999-12-31','2026-12-07\n','2026-00-12','2026-01-00','2026-13-01','2026-01-32']){
  const date=new Date(key+'T00:00:00Z');
  const expected=/^\d{4}-\d{2}-\d{2}$/.test(key)&&!key.startsWith('0000')&&Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===key;
  expect(isCalendarDateKey(key)).toBe(expected);
 }
});
