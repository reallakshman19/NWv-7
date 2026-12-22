// @vitest-environment jsdom
import React from 'react';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import UpAheadRelatedListings from './UpAheadRelatedListings.jsx';

const calendar={id:'original',title:'Photography workshop',source:'City calendar',venue:'Library room 2',
 link:'https://city.example/event/42',eventDateKey:'2026-12-19',category:'events'};
afterEach(cleanup);
describe('Related event listings display',()=>{
 it('shows evidence and exact link but never adds a related card to Planner',()=>{
  const add=vi.fn();
  render(<UpAheadRelatedListings item={{}} matches={[{listing:calendar,href:calendar.link,reason:'Same organizer, listed start time and venue'}]} onAddToPlan={add}/>);
  const summary=screen.getByText('Related listings (1)');
  expect(summary.parentElement.open).toBe(false);
  expect(screen.getByText(/Same organizer, listed start time and venue/)).not.toBeNull();
  const link=screen.getByText(/Photography workshop/);
  expect(link.getAttribute('href')).toBe(calendar.link);
  expect(screen.queryByText('+ Plan this listing')).toBeNull();
  expect(add).not.toHaveBeenCalled();
 });
 it('preserves a separate, explicitly selected Planner action for each unconfirmed source',()=>{
  const other={...calendar,id:'second',title:'Photography two-day workshop',link:'https://city.example/event/43'};
  const add=vi.fn();
  render(<UpAheadRelatedListings item={{reviewGroupStatus:'POSSIBLE_DUPLICATE_UNCONFIRMED',reviewGroupCount:2,reviewAlternateListings:[calendar,other]}} onAddToPlan={add}/>);
  expect(screen.getByText('2 similar listings · not confirmed duplicates')).not.toBeNull();
  expect(screen.getByText(/These may be separate sessions/)).not.toBeNull();
  fireEvent.click(screen.getAllByText('+ Plan this listing')[1]);
  expect(add).toHaveBeenCalledExactlyOnceWith(other,other.eventDateKey);
 });
 it('names each source once per listing behind a grouped card and keeps every link',()=>{
  const news=n=>({...calendar,id:`n${n}`,source:`Paper ${n}`,link:`https://paper${n}.example/fair`,publishedAt:Date.parse('2026-12-20T06:00:00Z')});
  const copies=[news(1),{...news(2),title:'Photography workshop returns'}];
  render(<UpAheadRelatedListings item={{...copies[0],groupedListings:copies,listingCount:2,listingSourceCount:2}}/>);
  expect(screen.getByText('2 listings from 2 sources')).not.toBeNull();
  expect(screen.getAllByRole('link',{hidden:true}).map(link=>link.getAttribute('href'))).toEqual(copies.map(row=>row.link));
  expect(screen.getByText(/Photography workshop returns · Library room 2 · reported 20 Dec/)).not.toBeNull();
 });
 it('has no empty control with neither matches nor reviewed listings',()=>{
  const ui=render(<UpAheadRelatedListings item={{}}/>);
  expect(ui.container.innerHTML).toBe('');
 });
});
