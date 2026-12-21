// @vitest-environment jsdom
import React from 'react';
import {cleanup,render,screen,within} from '@testing-library/react';
import {afterEach,describe,expect,it} from 'vitest';
import {IndexDashboardPage} from '../overview/MarketDashboardBoards.jsx';

const now=Date.parse('2026-12-21T07:00:00+05:30');
const data={sourceMode:'free-open-only'};
const indices=[
  ['INDEX:NSE:NIFTY50','NIFTY 50','nifty-50'],
  ['INDEX:BSE:SENSEX','SENSEX','bse-sensex'],
  ['INDEX:NSE:BANKNIFTY','NIFTY BANK','nifty-bank'],
  ['INDEX:BSE:BSE500','BSE 500',null],
  ['INDEX:NSE:NIFTYMIDCAP150','NIFTY MIDCAP 150','nifty-midcap-150'],
  ['INDEX:NSE:NIFTYSMALLCAP250','NIFTY SMALLCAP 250','nifty-smallcap-250'],
  ['INDEX:NSE:NIFTYNEXT50','NIFTY NEXT 50','nifty-next-50'],
  ['INDEX:NSE:INDIAVIX','INDIA VIX','india-vix'],
];

afterEach(cleanup);

describe('Market_NEW index dashboards',()=>{
  it('offers all eight exact drilldowns and keeps display-only observations out of local CSV',()=>{
    render(<IndexDashboardPage data={data} now={now} session={{isOpen:false}} localQuotes={[]} hostedEnabled={false}
      indexObservations={[{id:indices[0][0],value:125,asOf:'2026-12-18T10:10:00Z',kind:'delayed',source:'NSE'}]}/>);
    const cards=within(screen.getByRole('list'));
    for(const [id,name] of indices){
      const link=cards.getByText(name).closest('a');
      expect(new URLSearchParams(link.hash.split('?')[1]).get('key')).toBe(id);
    }
    const nifty=cards.getByText('NIFTY 50').closest('a');
    expect(nifty.querySelector('time').dateTime).toBe('2026-12-18T10:10:00Z');
    expect(nifty.textContent).toMatch(/15:40:00.*IST/);
    expect(screen.getByRole('button',{name:'Save local CSV…'}).disabled).toBe(true);
  });

  it.each(indices)('renders the exact source view for %s', (id,name,slug)=>{
    const renderIndexSource=indexId=>indexId.startsWith('INDEX:NSE:')?<strong data-testid="native-index">{indexId}</strong>:null;
    render(<IndexDashboardPage data={data} now={now} localQuotes={[]} detailKey={id}
      hostedEnabled renderIndexSource={renderIndexSource}/>);
    expect(screen.getByRole('heading',{name})).toBeTruthy();
    expect(screen.getByRole('navigation',{name:'Switch index'}).querySelector('[aria-current="page"]').textContent).toBe(name);
    const widget=within(screen.getByRole('region',{name:'Hosted index quotes'})).getByTitle(new RegExp(`${name} from`));
    if(slug){
      expect(new URL(widget.src).searchParams.get('list')).toBe(slug);
      if(id.startsWith('INDEX:NSE:'))expect(screen.getByTestId('native-index').textContent).toBe(id);
      return;
    }
    expect(decodeURIComponent(widget.src)).toContain('"name":"BSE:BSE500"');
    expect(screen.queryByTestId('native-index')).toBeNull();
  });
});
