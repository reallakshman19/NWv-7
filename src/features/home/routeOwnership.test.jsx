// @vitest-environment jsdom
import React from 'react';
import {render,cleanup} from '@testing-library/react';
import {afterEach,expect,it} from 'vitest';
import {HomeExecutionProvider} from './HomeExecutionContext.jsx';
import {useHomeExecution} from './useHomeExecution.js';
afterEach(cleanup);
it('does not republish equivalent non-home context on route changes; entering home still publishes selected engine',()=>{
 const seen=[];
 function Consumer(){const value=useHomeExecution();seen.push(value);return null;}
 const settings={uiMode:'timeline',homeExecution:'on-demand'},child=<Consumer/>;
 const tree=path=><HomeExecutionProvider path={path} settings={settings}>{child}</HomeExecutionProvider>;
 const view=render(tree('/weather'));
 const initial=seen.at(-1),count=seen.length;
 expect(initial.enabled).toEqual([]);
 for(const path of ['/up-ahead','/insight','/markets','/following/topic','/settings'])view.rerender(tree(path));
 expect(seen).toHaveLength(count);
 expect(seen.at(-1)).toBe(initial);
 view.rerender(tree('/'));
 expect(seen.at(-1).enabled).toEqual(['timeline']);
 view.rerender(tree('/weather'));
 expect(seen.at(-1).enabled).toEqual([]);
});
it('publishes changed settings and does not lose parallel mode selection',()=>{
 const seen=[];
 function Consumer(){seen.push(useHomeExecution());return null;}
 const child=<Consumer/>;
 const view=render(<HomeExecutionProvider path="/" settings={{uiMode:'classic',homeExecution:'on-demand'}}>{child}</HomeExecutionProvider>);
 expect(seen.at(-1).enabled).toEqual(['classic']);
 view.rerender(<HomeExecutionProvider path="/" settings={{uiMode:'newspaper',homeExecution:'parallel'}}>{child}</HomeExecutionProvider>);
 expect(seen.at(-1).active).toBe('newspaper');
 expect(seen.at(-1).enabled).toEqual(['classic','timeline','newspaper']);
});
