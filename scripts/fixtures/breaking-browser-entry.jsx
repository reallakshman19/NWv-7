import React from 'react';
import {createRoot} from 'react-dom/client';
import Banner from '../../src/components/BreakingNews.jsx';
const root=createRoot(document.querySelector('#root'));
const row=id=>({id,title:'Breaking '+id,link:'https://example.com/'+id,time:'now',source:'Example',publishedAt:Date.now(),isBreaking:true});
window.setBreakingRows=ids=>root.render(React.createElement(Banner,{items:ids.map(row)}));
window.setBreakingRows(['one','two','three']);
