import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DESKTOP_FILE, DESKTOP_LABEL } from '../config/publicStore.js';
import '../market-s/market-s.css';

/** Market_B runs only on a PC of one's own. The public site leaves its code out and explains how to start it. */
const Desk = import.meta.env.VITE_MARKET_B === '1' ? lazy(() => import('../market-b/MarketB.jsx')) : null;
const isLabel = value => /^[0-9a-f]{16}$/.test(value?.id) && value.file === DESKTOP_FILE && value.bytes > 0 && Number.isFinite(Date.parse(value.built));

/** Some sites have the download beside the page, and some answer every address with the page itself. So only a proper label counts. */
function useDownload() {
  const [found, setFound] = useState(undefined);
  useEffect(() => {
    const stop = new AbortController();
    fetch(DESKTOP_LABEL, { cache: 'no-cache', signal: stop.signal }).then(reply => (reply.ok ? reply.json() : null)).then(label => setFound(isLabel(label) ? label : null), () => { if (!stop.signal.aborted) setFound(null); });
    return () => stop.abort();
  }, []);
  return found;
}
function Download({ label }) {
  return <div className="ms-stack"><p>A market desk for Windows: your own lists, charts, scans, funds, portfolio and alerts, in your browser. It can&apos;t place orders, and your records stay on your PC.</p>
    <p><a className="ms-button" href={`${DESKTOP_FILE}?v=${label.id}`} download={DESKTOP_FILE}>Download for Windows, {Math.max(1, Math.round(label.bytes / 1_048_576))} MB</a></p>
    <ol className="ms-steps"><li>Open this page on that PC and download the file.</li><li>Install Node.js LTS, 22.13 or newer, from <a href="https://nodejs.org" target="_blank" rel="noreferrer">nodejs.org</a>.</li><li>Right-click the ZIP, choose Extract All, and open the new folder.</li><li>Double-click run_market_b.bat. If Windows says it protected your PC, choose More info, then Run anyway.</li><li>Your browser opens Market(Desktop). Keep the black window open while you use it.</li></ol>
    <p className="ms-note">Version of {new Date(label.built).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}. It needs about 2 GB of free space. Prices come a few minutes late, or live with your own Upstox token.</p></div>;
}
function Start() {
  const label = useDownload();
  if (label === undefined) return <p className="ms-quiet" role="status">Looking for the download</p>;
  if (label) return <Download label={label} />;
  return <><p>Open the app&apos;s folder on your PC and start run_market_b.bat. Your browser then opens Market(Desktop) by itself.</p>
    <p className="ms-note">It needs Windows, Node 22.13 or newer and about 2 GB of free space. Live prices need your own Upstox token.</p></>;
}

export default function MarketBPage() {
  if (Desk) return <Suspense fallback={null}><Desk /></Suspense>;
  return <div className="ms"><header className="ms-head"><h1>Market(Desktop)</h1></header>
    <main className="ms-body ms-stack"><section className="ms-box"><h2>This part runs on your own PC</h2><Start />
      <p className="ms-next"><Link className="ms-button" to="/market-s">Open Quick Market info</Link></p></section></main></div>;
}
