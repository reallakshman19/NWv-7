// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useSwipeTabs } from './useSwipeTabs.js';

afterEach(cleanup);
function Page({ index = 1, onSelect }) {
  return <main {...useSwipeTabs({ count: 3, index, onSelect })}><p>story</p><input aria-label="amount" type="range" />
    <div data-testid="table" style={{ overflowX: 'auto' }}><span>wide</span></div></main>;
}
function swipe(node, from, to) {
  const at = ([clientX, clientY]) => ({ identifier: 1, target: node, clientX, clientY });
  fireEvent.touchStart(node, { touches: [at(from)], changedTouches: [at(from)] });
  fireEvent.touchEnd(node, { touches: [], changedTouches: [at(to)] });
}

describe('swiping between tabs', () => {
  it('opens the next tab to the left and the previous one to the right', () => {
    const onSelect = vi.fn();
    render(<Page onSelect={onSelect} />);
    swipe(screen.getByText('story'), [250, 300], [150, 310]);
    swipe(screen.getByText('story'), [150, 300], [250, 290]);
    expect(onSelect.mock.calls).toEqual([[2], [0]]);
  });

  it('leaves scrolling, short moves, the phone edge and the ends of the row alone', () => {
    const onSelect = vi.fn();
    const { rerender } = render(<Page onSelect={onSelect} />);
    const story = screen.getByText('story');
    swipe(story, [250, 300], [180, 380]);
    swipe(story, [250, 300], [210, 300]);
    swipe(story, [10, 300], [200, 300]);
    swipe(story, [window.innerWidth - 10, 300], [window.innerWidth - 200, 300]);
    rerender(<Page index={2} onSelect={onSelect} />);
    swipe(story, [250, 300], [150, 300]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('leaves sliders and sideways tables their own movement', () => {
    const onSelect = vi.fn();
    render(<Page onSelect={onSelect} />);
    const table = screen.getByTestId('table');
    Object.defineProperties(table, { scrollWidth: { value: 900 }, clientWidth: { value: 300 } });
    swipe(screen.getByLabelText('amount'), [250, 300], [150, 300]);
    swipe(screen.getByText('wide'), [250, 300], [150, 300]);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
