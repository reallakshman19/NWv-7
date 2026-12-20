import { searchInstrumentMaster } from '../catalog/catalogStore.js';
import { canonicalFundCode } from '../../contracts/instrumentIdentity.js';

/**
 * Curated AMFI scheme identity starter catalog (verified real scheme codes & names only).
 * Identity and plan verified against https://portal.amfiindia.com/spages/NAVAll.txt.
 * Contains ZERO NAV prices, dates, or returns; selecting any entry still triggers
 * on-demand MFapi / AMFI verification.
 */
export const COMMON_AMFI_SCHEMES = Object.freeze([
  Object.freeze({ schemeCode: '122639', schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth', tags: 'ppfas flexi cap' }),
  Object.freeze({ schemeCode: '118989', schemeName: 'HDFC Mid Cap Fund - Direct Plan - Growth Option', tags: 'hdfc mid cap' }),
  Object.freeze({ schemeCode: '118955', schemeName: 'HDFC Flexi Cap Fund - Direct Plan - Growth Option', tags: 'hdfc flexi cap' }),
  Object.freeze({ schemeCode: '130498', schemeName: 'HDFC Large & Mid Cap Fund - Direct Plan - Growth Option', tags: 'hdfc large mid' }),
  Object.freeze({ schemeCode: '125497', schemeName: 'SBI SMALL CAP FUND - Direct Plan - Growth', tags: 'sbi small cap' }),
  Object.freeze({ schemeCode: '120586', schemeName: 'ICICI Prudential Large Cap Fund (erstwhile Bluechip Fund) - Direct Plan - Growth', tags: 'icici bluechip large cap' }),
  Object.freeze({ schemeCode: '118778', schemeName: 'Nippon India Small Cap Fund - Direct Plan - Growth Option', tags: 'nippon small cap' }),
  Object.freeze({ schemeCode: '118825', schemeName: 'Mirae Asset Large Cap Fund - Direct Plan - Growth', tags: 'mirae large cap' }),
  Object.freeze({ schemeCode: '150313', schemeName: 'UTI Nifty Midcap 150 Quality 50 Index Fund - Direct Plan - Growth', tags: 'uti nifty index' }),
  Object.freeze({ schemeCode: '143341', schemeName: 'UTI - Nifty Next 50 Index Fund - Direct Plan - Growth', tags: 'uti nifty next 50 index' }),
  Object.freeze({ schemeCode: '119779', schemeName: 'Kotak Global Emerging Market Overseas Equity Active FOF - Direct Plan - Growth', tags: 'kotak emerging' }),
]);

const STARTER_BY_CODE = new Map(COMMON_AMFI_SCHEMES.map((item) => [item.schemeCode, item]));

/**
 * Search locally cached/saved schemes plus curated AMFI starter identities.
 * @returns {Array<{ schemeCode: string, schemeName: string, origin: 'Saved / Cached' | 'Starter directory' }>}
 */
export function searchLocalFundSuggestions(
  query = '',
  { savedCodes = [], historyCache = {}, newestKnownNav = null, limit = 8, instrumentMaster } = {}
) {
  const tokens = String(query || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const byCode = new Map();

  // 1. Prefer schemes already retained/saved on this device (no NAVs exposed here).
  for (const code of savedCodes) {
    const canonical = canonicalFundCode(code);
    if (!canonical) continue;
    const known = typeof newestKnownNav === 'function' ? newestKnownNav(canonical) : null;
    const hist = historyCache?.[canonical];
    const starter = STARTER_BY_CODE.get(canonical);
    const schemeName = known?.schemeName || hist?.schemeName || starter?.schemeName || `Scheme ${canonical}`;
    byCode.set(canonical, { schemeCode: canonical, schemeName, origin: 'Saved / Cached', tags: starter?.tags || '' });
  }

  for (const [code, hist] of Object.entries(historyCache || {})) {
    const canonical = canonicalFundCode(code);
    if (!canonical || byCode.has(canonical)) continue;
    const starter = STARTER_BY_CODE.get(canonical);
    const schemeName = (typeof hist?.schemeName === 'string' && hist.schemeName.trim())
      ? hist.schemeName.trim()
      : (starter?.schemeName || `Scheme ${canonical}`);
    byCode.set(canonical, { schemeCode: canonical, schemeName, origin: 'Saved / Cached', tags: starter?.tags || '' });
  }

  // 2. Append curated AMFI starter schemes.
  for (const item of COMMON_AMFI_SCHEMES) {
    if (!byCode.has(item.schemeCode)) {
      byCode.set(item.schemeCode, {
        schemeCode: item.schemeCode,
        schemeName: item.schemeName,
        origin: 'Starter directory',
        tags: item.tags || '',
      });
    }
  }

  for (const record of searchInstrumentMaster(query, {type:'FUND',limit},instrumentMaster)) {
    if (!byCode.has(record.code)) byCode.set(record.code, {
      schemeCode:record.code, schemeName:record.name, origin:'Local instrument master',
      tags:[...record.isins,...record.aliases].join(' ')
    });
  }
  const all = Array.from(byCode.values());
  const matched = tokens.length === 0
    ? all
    : all.filter((item) => {
        const haystack = `${item.schemeCode} ${item.schemeName} ${item.tags}`.toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      });

  return matched
    .slice(0, limit)
    .map(({ schemeCode, schemeName, origin }) => ({ schemeCode, schemeName, origin }));
}
