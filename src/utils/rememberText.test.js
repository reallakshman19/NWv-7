import { expect, it, vi } from 'vitest';
import { rememberText } from './rememberText.js';

it('works a text out once and stays within its limit', () => {
  const work = vi.fn(value => `${value}!`);
  const remembered = rememberText(work, 4);
  expect([remembered('a'), remembered('a')]).toEqual(['a!', 'a!']);
  expect(work).toHaveBeenCalledTimes(1);
  for (const value of ['b', 'c', 'd', 'e']) remembered(value);
  expect(remembered('d')).toBe('d!');
  expect(work).toHaveBeenCalledTimes(5);
  remembered('a');
  expect(work).toHaveBeenCalledTimes(6);
});

it('does not remember values that are not text', () => {
  const work = vi.fn(value => String(value));
  const remembered = rememberText(work);
  remembered(undefined); remembered(undefined);
  expect(work).toHaveBeenCalledTimes(2);
});
