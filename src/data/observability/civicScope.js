import config from '../../config/civic/cities.json';
export function civicScopeIds(locations=['Chennai','Muscat']){
 const selected=new Set((Array.isArray(locations)?locations:['Chennai','Muscat']).map(x=>String(x).trim().toLowerCase()));
 return config.cities.filter(c=>selected.has(c.name.toLowerCase())||selected.has(c.id)).map(c=>c.id);
}
