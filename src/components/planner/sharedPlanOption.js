import { createElement, lazy } from 'react';

const NotLoaded = ({ active }) => (active ? createElement('p', { className: 'nw-hint', role: 'alert' }, 'The shared plan could not be loaded. Check your connection, then reload the page.') : null);

// The shared plan is an optional extra. Without an address at build time it is
// left out of the app altogether: no tab, no request and no code to download.
// Steps to switch it on: docs/operations/SHARED_PLAN_NETLIFY.md
export const SharedPlan = import.meta.env.VITE_SHARED_PLAN_URL
  ? lazy(() => import('./SharedPlan.jsx').catch(() => ({ default: NotLoaded }))) : null;
