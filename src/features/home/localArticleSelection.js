// Select explicit city evidence, never relabel an entire regional lane as a city.
const cities={chennai:['chennai','madras'],trichy:['trichy','tiruchirappalli','tiruchi'],muscat:['muscat','muttrah','seeb','bawshar']};
export function selectCityArticles(rows,city,limit=5) {
  const key=String(city||'').toLowerCase();
  if(!key)return [];
  const terms=cities[key]||[key];
  const normalize=value=>String(value||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const matches=value=>terms.some(term=>(' '+normalize(value)+' ').includes(' '+normalize(term)+' '));
  return rows.filter(row=>matches(row.city||row.location?.city||row.geo?.city)||matches(row.title))
    .sort((a,b)=>(b.publishedAt||0)-(a.publishedAt||0)||a.key.localeCompare(b.key)).slice(0,limit);
}
