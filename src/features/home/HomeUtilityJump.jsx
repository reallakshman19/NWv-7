import React from 'react';
export default function HomeUtilityJump(){
  const jump=()=>{
    const rail=document.getElementById('home-utilities');
    if(!rail)return;
    const summary=rail.querySelector('summary');
    if(summary){summary.focus({preventScroll:true});}
    rail.scrollIntoView({block:'start',behavior:'auto'});
  };
  return <button className="home-utility-jump" type="button" onClick={jump} aria-controls="home-utilities">Weather &amp; digest</button>;
}
