// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerSW } from './registerSW.js';

const at = name => new URL(name, document.baseURI).href;
/** A browser with or without a worker already in charge. */
function browser({ inCharge = false } = {}) {
  const worker = Object.assign(new EventTarget(), { controller: inCharge ? {} : null, register: vi.fn(async () => ({ update: async () => {} })) });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: worker });
  vi.stubEnv('PROD', true); vi.spyOn(console, 'log').mockImplementation(() => {});
  const asked = vi.fn(async () => new Response('')); vi.stubGlobal('fetch', asked);
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue(['assets/index-C4ugd2Ex.js', 'assets/index-C4ugd2Ex.js', 'assets/index-DUSLmVPi.css', 'newsdata/breaking_latest.json', 'app-icon.svg'].map(name => ({ name: at(name) })).concat({ name: 'https://other.example/assets/their-12345678.js' }));
  registerSW(); window.dispatchEvent(new Event('load'));
  return { worker, asked };
}
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); delete navigator.serviceWorker; });

describe('the first visit', () => {
  it('hands the files that were loaded before the worker to it, once it is in charge', async () => {
    const { worker, asked } = browser();
    await vi.advanceTimersByTimeAsync(20_000); expect(asked).not.toHaveBeenCalled();
    worker.dispatchEvent(new Event('controllerchange')); await vi.advanceTimersByTimeAsync(4_900); expect(asked).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(asked.mock.calls.map(([name]) => name)).toEqual([at('assets/index-C4ugd2Ex.js'), at('assets/index-DUSLmVPi.css')]);
  });
  it('is the only one: later visits load through the worker', async () => {
    const { asked } = browser({ inCharge: true });
    await vi.advanceTimersByTimeAsync(20_000); expect(asked).not.toHaveBeenCalled();
  });
});
