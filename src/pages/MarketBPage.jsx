import React, { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import '../market-s/market-s.css';

/** Market_B runs only on the owner's PC. The public site leaves its code out and explains how to start it. */
const Desk = import.meta.env.VITE_MARKET_B === '1' ? lazy(() => import('../market-b/MarketB.jsx')) : null;

export default function MarketBPage() {
  if (Desk) return <Suspense fallback={null}><Desk /></Suspense>;
  return <div className="ms"><header className="ms-head"><h1>Market(Desktop)</h1></header>
    <main className="ms-body ms-stack"><section className="ms-box"><h2>This part runs on your own PC</h2>
      <p>Open the app's folder on your PC and start run_market_b.bat. Your browser then opens Market(Desktop) by itself.</p>
      <p className="ms-note">It needs Windows, Node 22.13 or newer and about 2 GB of free space. Live prices need your own Upstox token.</p>
      <p><Link className="ms-button" to="/market-s">Open Quick Market info</Link></p></section></main></div>;
}
