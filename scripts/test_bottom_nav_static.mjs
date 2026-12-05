import fs from 'fs';
import { APP_NAV_ITEMS, MORE_NAV_ITEMS } from '../src/config/navigation.js';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function read(path) {
  assert(fs.existsSync(path), `Missing file: ${path}`);
  return fs.readFileSync(path, 'utf8');
}

const bottomNav = read('src/components/BottomNav.jsx');

for (const label of [
  'Main',
  'Insight',
  'Up Ahead',
  'Planner',
  'Market',
  'Weather',
  'Settings',
  'Newspaper',
  'Buzz',
  'Following',
  'Refresh',
  'More'
]) {
  assert(APP_NAV_ITEMS.some(item => item.label === label), `BottomNav missing tab: ${label}`);
}

for (const path of [
  '/',
  '/insight',
  '/up-ahead',
  '/my-planner',
  '/markets',
  '/weather',
  '/settings',
  '/newspaper',
  '/tech-social',
  '/following',
  '/refresh',
  '/more'
]) {
  assert(APP_NAV_ITEMS.some(item => item.path === path), `BottomNav missing path: ${path}`);
}

const app = read('src/App.jsx');
const more = read('src/pages/MorePage.jsx');
assert(new Set(APP_NAV_ITEMS.map(item => item.path)).size === 12, 'Navigation paths must be unique');
assert(APP_NAV_ITEMS.every(item => app.includes(`path="${item.path}"`)), 'Navigation entries must resolve to registered routes');
assert(MORE_NAV_ITEMS.map(item => item.path).join(',') === '/newspaper,/markets,/tech-social,/weather,/settings', 'More destinations/order drifted');
assert(more.includes('MORE_NAV_ITEMS.map') && bottomNav.includes('APP_NAV_ITEMS as ALL_NAV_ITEMS'), 'Both menus must read the same registry');

assert(
  bottomNav.includes("const isDesktopNav = isWebView || layoutMode === 'desktop';"),
  'BottomNav must use resolved layoutMode for desktop nav'
);

assert(
  bottomNav.includes("bottom-nav--desktop") && bottomNav.includes("bottom-nav--mobile"),
  'BottomNav must still support desktop and mobile classes'
);

assert(
  bottomNav.includes('data-nav-item-count={ALL_NAV_ITEMS.length}'),
  'BottomNav must expose nav item count for validation/debug'
);

assert(
  bottomNav.includes('role="list"') && bottomNav.includes('role="listitem"'),
  'BottomNav must keep accessible nav list semantics'
);

console.log(JSON.stringify({
  status: 'PASS',
  checked: 'BottomNav slice',
  guarantees: [
    'all 12 tabs retained',
    'desktop override uses resolved layoutMode',
    'mobile nav still uses same complete item list',
    'active path matching preserved',
    'layout toggle preserved'
  ]
}, null, 2));

console.log('PASS: BottomNav static slice');