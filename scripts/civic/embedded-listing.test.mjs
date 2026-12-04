import test from 'node:test';
import assert from 'node:assert/strict';
import {listingLinks} from './acquisition.mjs';

test('public embedded story list keeps civic publisher links and original publication time only',()=>{
 const source={url:'https://local.example/news/tamilnadu',linkPattern:'^/news/tamilnadu/',embeddedListing:'quintype'};
 const valid={headline:'சென்னையில் நாளை மின்தடை',slug:'news/tamilnadu/notice','first-published-at':1796353823520,'last-published-at':1796380800000};
 const html='<script id="static-page" type="application/json">'+JSON.stringify({qt:{data:{collection:{items:[
  {story:valid},{story:{...valid,url:'https://other.example/news/tamilnadu/notice'}},
  {story:{...valid,slug:'news/tamilnadu/music',headline:'Concert tickets for sale'}},
 ]}}}})+'</script>';
 const links=listingLinks(html,source);
 assert.equal(links.length,1);
 assert.equal(links[0].url,'https://local.example/news/tamilnadu/notice');
 assert.equal(links[0].publishedAt,1796353823520);
});
