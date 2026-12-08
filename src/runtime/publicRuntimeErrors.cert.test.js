// @vitest-environment jsdom
import {act, createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {describe, expect, it, vi} from 'vitest';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import {publicReactErrorOptions, reportStartupFailure} from './publicRuntimeErrors.js';

describe('production renderer error reporting', () => {
  it('does not forward raw exception values, URLs or React component stacks', () => {
    const logger={error:vi.fn(),warn:vi.fn()};
    const error=new Error('https://private-owner.example.test/private-app');
    const info={componentStack:'private/owner/source.js'};
    Object.values(publicReactErrorOptions(logger)).forEach(report=>report(error,info));
    reportStartupFailure(error,true,logger);
    expect(logger.error.mock.calls).toEqual([
      ['Application view could not render.'],
      ['Application rendering stopped. Please reload.'],
      ['Application failed to start. Please reload.'],
    ]);
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith('Application rendering recovered.');
  });
  it('retains the original startup exception for local development', () => {
    const logger={error:vi.fn()}, error=new Error('debug');
    reportStartupFailure(error,false,logger);
    expect(logger.error).toHaveBeenCalledExactlyOnceWith('Critical Application Failure:',error);
  });
  it('keeps the real render fallback usable without leaking an identifying error', async () => {
    const logger={error:vi.fn(),warn:vi.fn()};
    const consoleError=vi.spyOn(console,'error').mockImplementation(() => {});
    const host=document.createElement('div');
    document.body.appendChild(host);
    vi.stubEnv('DEV',false);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
    const root=createRoot(host,publicReactErrorOptions(logger));
    function Fails() { throw new Error('https://private-owner.example.test/private-app'); }
    try {
      await act(async()=>root.render(createElement(ErrorBoundary,null,createElement(Fails))));
      expect(host.querySelector('[role="alert"]').textContent).toContain('This view could not load. Try again.');
      expect(host.querySelector('button').textContent).toBe('Retry');
      expect(logger.error).toHaveBeenCalledWith('Application view could not render.');
      expect(JSON.stringify([host.innerHTML,logger.error.mock.calls,consoleError.mock.calls])).not.toMatch(/private-owner\.example\.test|private-app/i);
    } finally {
      await act(async()=>root.unmount());
      host.remove();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      consoleError.mockRestore();
    }
  });

});
