// @vitest-environment jsdom
import React, { StrictMode } from 'react';
import { act, cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { usePullToRefresh } from './usePullToRefresh.js';
import { loadNewAppVersion } from '../runtime/routeChunkRecovery.js';

vi.mock('../runtime/routeChunkRecovery.js', () => ({ loadNewAppVersion: vi.fn(async () => false) }));

const point = (clientY, clientX = 80) => ({ identifier: 0, clientX, clientY });
const start = () => fireEvent.touchStart(document.body, { touches: [point(0)] });
const drag = (y, x) => fireEvent.touchMove(document.body, { touches: [point(y, x)] });
const end = () => fireEvent.touchEnd(document.body, { touches: [] });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('starts exactly one refresh with a top-edge pull, even while rendering in StrictMode', async () => {
  let done;
  const refresh = vi.fn(() => new Promise(resolve => { done = resolve; }));
  const { result } = renderHook(() => usePullToRefresh(refresh), { wrapper: StrictMode });
  start();
  drag(150);
  expect(result.current.pullDistance).toBe(75);
  end();
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(result.current.refreshing).toBe(true);
  start();
  drag(150);
  end();
  expect(refresh).toHaveBeenCalledTimes(1);
  await act(async () => { done(); });
  expect(result.current.refreshing).toBe(false);
});

it('ignores a horizontal swipe, a cancelled touch, scroll away from top, and an undershoot', () => {
  const refresh = vi.fn();
  renderHook(() => usePullToRefresh(refresh));
  start();
  drag(20, 240);
  end();
  start();
  drag(150);
  fireEvent.touchCancel(document.body);
  end();
  start();
  drag(150);
  drag(20);
  end();
  vi.stubGlobal('scrollY', 200);
  start();
  drag(150);
  end();
  expect(refresh).not.toHaveBeenCalled();
});

it('looks for a newer version of the app with every pull, and never without one', async () => {
  loadNewAppVersion.mockClear();
  const refresh = vi.fn(async () => {});
  renderHook(() => usePullToRefresh(refresh));
  start(); drag(40); end();
  expect(loadNewAppVersion).not.toHaveBeenCalled();
  for (let pull = 1; pull < 3; pull += 1) {
    start(); drag(150);
    await act(async () => { end(); });
    expect(loadNewAppVersion).toHaveBeenCalledTimes(pull);
    expect(refresh).toHaveBeenCalledTimes(pull);
  }
});
