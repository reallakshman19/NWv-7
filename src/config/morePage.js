import { hubCategory, isHubCategoryOff, normalizeHubSettings } from './hubCategories.js';

/**
 * The More page: places inside the pages. The menu already shows every page on
 * phones and computers, so nothing here may be a menu entry.
 */
const MORE_GROUPS = Object.freeze([
  { label: 'Quick Market info', items: [
    { to: '/market-s?tab=indices&sub=world', label: 'World indices', icon: '🌐' },
    { to: '/market-s?tab=indices&sub=sectors', label: 'Sectors', icon: '🧩' },
    { to: '/market-s?tab=stocks', label: 'My stocks', icon: '📈' },
    { to: '/market-s?tab=funds', label: 'My funds', icon: '💰' },
    { to: '/market-s?tab=currency&sub=gold', label: 'Gold and energy', icon: '🪙' },
    { to: '/market-s?tab=news&sub=ipo', label: 'IPO', icon: '🆕' },
    { to: '/market-s?tab=news&sub=calendar', label: 'Results and events', icon: '📅' },
    { to: '/market-s?tab=portfolio&sub=calculators', label: 'Calculators', icon: '🧮' },
  ] },
  { label: 'Hub', items: ['entertainment', 'sports', 'technology', 'ai', 'business', 'science', 'health', 'gaming'].map(id => {
    const { label, icon } = hubCategory(id);
    return { to: `/tech-social?c=${id}`, label, icon, hub: id };
  }) },
  { label: 'Settings and checks', items: [
    { to: '/settings?section=sources', label: 'News sources', icon: '📡' },
    { to: '/settings?section=keywords', label: 'Keywords', icon: '📚' },
    { to: '/settings?section=ranking', label: 'Ranking', icon: '🧠' },
    { to: '/settings?section=weather', label: 'Weather settings', icon: '🌤️' },
    { to: '/data-health', label: 'Data health', icon: '🔎', maintenance: true },
  ] },
]);

/** The groups without the Hub categories this reader switched off, and without checks that readers don't need. */
export function moreGroups(settings, maintenance = true) {
  const hub = normalizeHubSettings(settings?.hub);
  return MORE_GROUPS
    .map(group => ({ ...group, items: group.items.filter(item => (maintenance || !item.maintenance)).filter(item => !item.hub || !isHubCategoryOff(hub, item.hub, settings?.language)) }))
    .filter(group => group.items.length);
}
