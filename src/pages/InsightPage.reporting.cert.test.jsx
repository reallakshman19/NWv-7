// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ICard } from './InsightPage.jsx';

afterEach(cleanup);

describe('Insight interaction for story updates and origins',()=>{
 it('shows an exact sourced follow-up and explicit wire credit on the expandable card',()=>{
  const now=Date.now(),first=now-7200000;
  const parent={canonicalHeadline:'Library closes for renovation',canonicalSummary:'The city announced work.',
   firstSeenAt:first,latestSeenAt:now-1500000,clusterStoryIds:['base','relay','wire','new'],childStoryIds:['relay','wire','new'],
   hiddenDuplicateIds:['collapsed']};
  const rows=new Map([
   ['base',{source:'Reuters',sourceGroup:'reuters',title:'Library closes',publishedAt:first,url:'https://news.example/one'}],
   ['relay',{source:'City Daily',sourceGroup:'city_daily',byline:'Reuters',title:'Library work begins',publishedAt:now-1600000,url:'https://news.example/relay'}],
   ['wire',{source:'Google News',sourceGroup:'google_news_city',sourceDistributionType:'aggregator',title:'Other coverage',publishedAt:now-1700000,url:'https://news.google.com/story'}],
   ['new',{source:'Indian Express',sourceGroup:'indian_express',title:'Library announces its reopening date',
     publishedAt:now-1500000,url:'https://news.example/follow',evolutionRole:'fact_update',informationDelta:{deltaScore:.6,newNumbers:['5 December']}}],
  ]);
  render(<ICard story={parent} index={0} storiesById={rows} source="snapshot" />);
  expect(screen.getByText('2 credited reporting origins · 1 repeat report excluded')).toBeTruthy();
  fireEvent.click(screen.getByRole('heading',{name:parent.canonicalHeadline}));
  const change=screen.getByRole('region',{name:'What changed'});
  expect(within(change).getByRole('link',{name:'Library announces its reopening date'}).getAttribute('href')).toBe('https://news.example/follow');
  const origins=screen.getByRole('region',{name:'Reporting origins'});
  expect(within(origins).getByText('Reuters · 2 reports credited to this origin')).toBeTruthy();
  expect(within(origins).getByText('1 report has no confirmed origin.')).toBeTruthy();
  expect(screen.getByText('Wire credit: Reuters')).toBeTruthy();
  expect(within(origins).getByText(/do not by themselves confirm/)).toBeTruthy();
 });
});
