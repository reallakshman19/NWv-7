// @vitest-environment jsdom
import React from 'react';
import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import {CivicPanel} from './CivicPanel.jsx';
const now=Date.parse('2026-12-04T15:00:00Z');
const row={id:'r',cityId:'muscat',city:'Muscat',timezone:'Asia/Muscat',kind:'road',title:'Traffic diversions',url:'https://example.org/road',areas:['Qurum'],impactWindows:[{startAt:Date.parse('2026-12-05T03:00:00Z'),endAt:Date.parse('2026-12-05T14:00:00Z'),precision:'time'}]};
describe('Civic panel',()=>{
 it('shows local schedule and routes independent refresh and existing Planner callback',()=>{
  const refresh=vi.fn(),save=vi.fn(()=>({ok:true}));
  render(<CivicPanel items={[row]} state={{now,refresh,loading:false,errors:[]}} channel="alerts" onAddToPlan={save}/>);
  expect(screen.getByText('Traffic diversions')).toBeTruthy();expect(screen.getByText('Qurum',{exact:false})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Refresh notices'}));expect(refresh).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'+ Plan'}));expect(save.mock.calls[0][0].eventDateKey).toBe('2026-12-05');
 });
 it('states the official severity and the end of a warning in the city\'s time',()=>{
  const warning={id:'w',category:'weather_alerts',title:'Rain warning for Chennai',city:'Chennai',severity:'Severe',datePrecision:'time',eventEndAt:now+3600000};
  const show=row=>render(<CivicPanel items={[row]} state={{now,refresh:vi.fn(),loading:false,errors:[]}} channel="alerts"/>).container.textContent;
  expect(show(warning)).toMatch(/Severe severity · Until 4 Dec,? 21:30/);
  expect(show({...warning,severity:'Unknown',datePrecision:'day'})).not.toMatch(/severity|Until/);
 });
 it('keeps partial data visible on refresh failure',()=>{
  render(<CivicPanel items={[row]} state={{now,refresh:vi.fn(),loading:false,errors:['timeout']}} channel="civics"/>);
  expect(screen.getByText('Traffic diversions')).toBeTruthy();expect(screen.getByRole('status')).toBeTruthy();
 });
});
