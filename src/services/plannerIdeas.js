const TYPES = [
  ['events', 'Events', ['event', 'events', 'sports']],
  ['releases', 'Releases', ['movies']],
  ['offers', 'Offers', ['shopping', 'offer', 'airlines', 'airline_offer']],
  ['holidays', 'Holidays', ['festivals']],
  ['notices', 'Alerts and civics', ['alerts', 'weather_alerts', 'civic']],
];

export const ideaType = item => TYPES.find(([, , categories]) => categories.includes(item?.category))?.[0] || 'other';

// The ideas to list, and only the choices that would show something. A saved
// choice that no longer matches anything counts as "all".
export function filterPlannerIdeas(items = [], { type = 'all', day = 'all' } = {}) {
  const types = [...TYPES.map(([id, label]) => ({ id, label })), { id: 'other', label: 'Other' }]
    .map(row => ({ ...row, count: items.filter(item => ideaType(item) === row.id).length })).filter(row => row.count);
  const days = [...new Set(items.map(item => item.planDate))].sort();
  const chosenType = types.some(row => row.id === type) ? type : 'all';
  const chosenDay = days.includes(day) ? day : 'all';
  return {
    type: chosenType, day: chosenDay, types, days,
    items: items.filter(item => (chosenType === 'all' || ideaType(item) === chosenType) && (chosenDay === 'all' || item.planDate === chosenDay)),
  };
}
