import { expect, it } from 'vitest';
import { searchUpAhead } from './upAheadSearch.js';

const items = [
  { id: 'a', title: 'Margazhi Café concert', venue: 'Music Academy', city: 'Chennai' },
  { id: 'b', title: 'Street food walk', city: 'Bangalore' },
  { id: 'c', title: 'Croma sale', retailer: 'Croma', cities: ['Trichy'] },
];
const ids = query => searchUpAhead(items, query).map(item => item.id);

it('needs every word, at the start of a word, in any field', () => {
  expect(ids('conc academy')).toEqual(['a']);
  expect(ids('concert bangalore')).toEqual([]);
  expect(ids('emy')).toEqual([]);
  expect(ids('CAFE')).toEqual(['a']);
  expect(ids('  ')).toEqual([]);
});

it('knows other spellings of a city', () => {
  expect(ids('Bengaluru food')).toEqual(['b']);
  expect(ids('Tiruchirappalli')).toEqual(['c']);
});
