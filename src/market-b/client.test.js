// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { dropDoc, reload, saveDoc, useDoc } from './client.js';

/** A stand-in program that answers only when the test says so. */
function slowProgram() {
  const asked = [], kept = new Map();
  vi.stubGlobal('fetch', vi.fn((path, { method, body }) => new Promise(resolve => {
    const reply = value => resolve(new Response(JSON.stringify(value), { status: 200 }));
    // What a question sees is settled when it arrives, not when its answer does.
    if (method === 'PUT') kept.set(path, JSON.parse(body)); if (method === 'DELETE') kept.delete(path);
    const value = method === 'DELETE' ? { gone: 1 } : kept.get(path) ?? null;
    asked.push({ method, body: body && JSON.parse(body), answer: () => reply(value), fail: () => resolve(new Response(JSON.stringify({ error: 'The disk is full' }), { status: 507 })) });
  })));
  return { asked, kept };
}
const turn = () => act(async () => { for (let count = 0; count < 5; count += 1) await new Promise(resolve => setTimeout(resolve, 0)); });
afterEach(() => vi.unstubAllGlobals());

describe('things you keep', () => {
  it('two fields filled in quickly are both kept, whatever order the answers come in', async () => {
    const { asked, kept } = slowProgram(), { result } = renderHook(() => useDoc('note', 'case-a', {})), set = patch => act(() => { result.current[1]({ ...result.current[0], ...patch }); });
    await turn(); asked[0].answer(); await turn();
    set({ text: 'Sells well' }); await turn(); set({ buyBelow: '3000' }); await turn();
    // The second save waits for the first, and the late first answer doesn't undo what is shown.
    expect(asked.filter(item => item.method === 'PUT')).toHaveLength(1); asked.at(-1).answer(); await turn(); expect(result.current[0]).toMatchObject({ text: 'Sells well', buyBelow: '3000' });
    set({ review: '2027-01-15' }); asked.at(-1).answer(); await turn(); asked.at(-1).answer(); await turn();
    expect([...kept.values()].at(-1)).toMatchObject({ text: 'Sells well', buyBelow: '3000', review: '2027-01-15' }); expect(result.current[0]).toMatchObject({ review: '2027-01-15' });
  });
  it('an answer that was on its way before a change is not shown after it', async () => {
    const { asked } = slowProgram(), { result } = renderHook(() => useDoc('list', 'mine', { keys: [] })); await turn();
    act(() => { saveDoc('list', 'mine', { keys: ['A'] }); }); await turn(); asked.find(item => item.method === 'GET').answer(); await turn(); expect(result.current[0].keys).toEqual(['A']);
    asked.find(item => item.method === 'PUT').answer(); await turn(); let gone; act(() => { gone = dropDoc('list', 'mine'); }); await turn(); asked.at(-1).answer(); await gone; await turn(); expect(result.current[0]).toEqual({ keys: [] });
  });
  it('a change that could not be kept shows what is really there', async () => {
    const { asked, kept } = slowProgram(), { result } = renderHook(() => useDoc('view', 'x', {})); kept.set('/api/mb/v1/docs/view/x', { rows: 'usual' }); await turn(); reload('/docs/view/x'); asked[0].answer(); await turn();
    let failed; act(() => { failed = saveDoc('view', 'x', { rows: 'tight' }).catch(error => error.message); }); await turn(); expect(result.current[0].rows).toBe('tight'); kept.set('/api/mb/v1/docs/view/x', { rows: 'usual' }); asked.at(-1).fail(); expect(await failed).toBe('The disk is full'); await turn(); asked.at(-1).answer(); await turn(); expect(result.current[0].rows).toBe('usual');
  });
});
