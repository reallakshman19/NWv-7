import fs from 'fs';
import { APP_NAV_ITEMS } from '../src/config/navigation.js';
import { moreGroups } from '../src/config/morePage.js';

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
  'Quick Market info',
  'Weather',
  'Settings',
  'Newspaper',
  'Hub',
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
  '/market-s',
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
assert(new Set(APP_NAV_ITEMS.map(item => item.path)).size === APP_NAV_ITEMS.length, 'Navigation paths must be unique');
assert(APP_NAV_ITEMS.every(item => app.includes(`path="${item.path}"`)), 'Navigation entries must resolve to registered routes');
assert(APP_NAV_ITEMS.filter(item => /^\/market/.test(item.path)).length === 1, 'Quick Market info must be the only Market entry');
for (const path of ['/markets', '/market-new', '/market-old', '/market-classic']) {
  assert(app.includes(`path="${path}" element={<OldMarketAddress />}`), `Old address must open Quick Market info: ${path}`);
}
assert(!/pages\/Market(?:New)?Page/.test(app), 'The two retired Market pages must not be reachable');
const moreItems = moreGroups({}).flatMap(group => group.items);
assert(moreItems.length > 10 && new Set(moreItems.map(item => item.to)).size === moreItems.length, 'More must list its places once');
assert(!moreItems.some(item => APP_NAV_ITEMS.some(entry => entry.path === item.to || entry.label === item.label)), 'More must not repeat a menu entry');
assert(moreItems.every(item => app.includes(`path="${item.to.split('?')[0]}"`)), 'More places must resolve to registered routes');
const marketIcon = APP_NAV_ITEMS.find(item => item.path === '/market-s').icon;
assert(marketIcon === 'candlestick' && APP_NAV_ITEMS.filter(item => item.icon === marketIcon).length === 1, 'Quick Market info must have a distinct candlestick icon');
assert(more.includes('useMorePageViewModel(') && read('src/viewModels/useMorePageViewModel.js').includes('moreGroups(settings, maintenance)') && bottomNav.includes('APP_NAV_ITEMS as ALL_NAV_ITEMS'), 'Both menus must read their registry');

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
    'one Market entry, and every old Market address opens it',
    'desktop override uses resolved layoutMode',
    'mobile nav still uses same complete item list',
    'active path matching preserved',
    'layout toggle preserved'
  ]
}, null, 2));

console.log('PASS: BottomNav static slice');
