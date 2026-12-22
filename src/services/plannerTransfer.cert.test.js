import { describe, expect, it } from 'vitest';
import { buildPlannerTransfer, countPlanItems, decodePlannerLink, encodePlannerLink, parsePlannerTransfer, plannerTransferFilename, readPlannerLinkPayload } from './plannerTransfer.js';

const plan = {
  '2026-12-24': [{ title: 'Dentist', id: 'a', savedPlanId: 'a', plannerTime: '17:30', note: 'தமிழ் ✓', link: 'https://example.org/a' }],
  undated: [{ title: 'Someday', id: 'b' }],
};
const file = value => JSON.stringify({ format: 'newsnweather-planner', version: 1, plan, ...value });

describe('Planner file', () => {
  it('returns exactly what was exported, dismissed ideas included', () => {
    const parsed = parsePlannerTransfer(JSON.stringify(buildPlannerTransfer(plan, new Set(['idea-1']), Date.UTC(2026, 11, 22))));
    expect(parsed).toEqual({ ok: true, plan, dismissed: ['idea-1'], rejected: 0, exportedAt: '2026-12-22T00:00:00.000Z' });
    expect(countPlanItems(parsed.plan)).toBe(2);
    expect(plannerTransferFilename(new Date(2026, 0, 5))).toBe('newsnweather_plan_2026-01-05.json');
  });

  it('refuses anything that is not a readable plan file', () => {
    for (const text of ['', 'hello', '[]', 'null', '{"plan":{}}', file({ version: 0 }), file({ plan: [] })]) {
      const result = parsePlannerTransfer(text);
      expect(result.ok, text).toBe(false);
      expect(result.error).toBeTruthy();
    }
    expect(parsePlannerTransfer(file({ version: 2 })).error).toMatch(/newer version/);
  });

  it('keeps good rows, counts bad ones and drops unsafe content at any depth', () => {
    const hostile = '{"format":"newsnweather-planner","version":1,"plan":{"2026-02-30":[{"title":"No such day"}],"2026-12-24":['
      + '{"title":"Good","link":"javascript:alert(1)","__proto__":{"polluted":1},"venue":{"x":1},"id":7,'
      + '"civicSnapshot":{"url":"data:text/html,x","sources":[{"url":"javascript:1","name":"n"},{"url":"https://ok.example/"}],"links":["javascript:2","https://ok.example/2"]}},'
      + '{"title":"   "},"text",null],"x":5}}';
    const parsed = parsePlannerTransfer(hostile);
    expect(parsed.rejected).toBe(5);
    expect(parsed.plan).toEqual({ '2026-12-24': [{ title: 'Good', id: '7',
      civicSnapshot: { sources: [{ name: 'n' }, { url: 'https://ok.example/' }], links: ['https://ok.example/2'] } }] });
    expect({}.polluted).toBeUndefined();
  });

  it('refuses a plan with too many items and skips an oversized one', () => {
    expect(parsePlannerTransfer(file({ plan: { undated: Array.from({ length: 2001 }, (_, i) => ({ title: `${i}` })) } })).ok).toBe(false);
    expect(parsePlannerTransfer(file({ plan: { undated: [{ title: 'x', note: 'y'.repeat(21000) }] } })).rejected).toBe(1);
  });
});

describe('Planner share link', () => {
  const base = 'https://example.org/NWv-7/';
  it('carries the plan after the # and reads it back', async () => {
    const link = await encodePlannerLink(plan, base);
    expect(link.ok).toBe(true);
    expect(link.url.startsWith(`${base}#/my-planner?import=`)).toBe(true);
    expect(new URL(link.url).search).toBe('');
    expect((await decodePlannerLink(readPlannerLinkPayload(new URL(link.url).hash))).plan).toEqual(plan);
  });

  it('sends a large plan to the file instead', async () => {
    const random = () => Array.from({ length: 900 }, () => Math.random().toString(36).slice(2)).join('');
    const result = await encodePlannerLink({ undated: [{ title: 'a', note: random() }, { title: 'b', note: random() }] }, base);
    expect(result).toMatchObject({ ok: false, reason: 'too-large' });
  });

  it('reports a damaged link and ignores an address without one', async () => {
    for (const payload of ['', 'z', 'z!!!', 'zAAAA', 'jbm90IGpzb24', 'q123']) expect((await decodePlannerLink(payload)).ok, payload).toBe(false);
    expect(readPlannerLinkPayload('#/my-planner')).toBeNull();
    expect(readPlannerLinkPayload('')).toBeNull();
  });

  it('stops reading a link that expands without limit', async () => {
    const bytes = new Uint8Array(13_000_000).fill(32);
    const packed = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    const payload = `z${Buffer.from(packed).toString('base64url')}`;
    expect((await decodePlannerLink(payload)).ok).toBe(false);
  });
});
