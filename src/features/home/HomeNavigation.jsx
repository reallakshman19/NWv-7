import React,{useEffect,useState} from 'react';
import './homeNavigation.css';
export default function HomeNavigation({sections}){
  const [scrolled,setScrolled]=useState(false);
  useEffect(()=>{const observe=()=>setScrolled(window.scrollY>400);observe();window.addEventListener('scroll',observe,{passive:true});return()=>window.removeEventListener('scroll',observe);},[]);
  return <><nav className="home-jump-nav" aria-label="Jump to news section">{sections.map(item=><button key={item.id} type="button" onClick={()=>document.getElementById(item.id)?.scrollIntoView({block:'start',behavior:'smooth'})}>{item.label}</button>)}</nav>
    {scrolled&&<button className="home-back-top" type="button" aria-label="Back to top" onClick={()=>window.scrollTo({top:0,behavior:'smooth'})}>↑</button>}</>;
}
