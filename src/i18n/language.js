/** The language of the app's own words. News stays in the language it was written in. */
export const LANGUAGES = Object.freeze([['en', 'English'], ['ta', 'தமிழ்']]);
export const LANGUAGE_CODES = Object.freeze(LANGUAGES.map(([code]) => code));

let current = null;
let wanted = 'en';

/** One text in the chosen language, for places outside the page such as a confirm box or a browser alert. */
export const say = text => (current ? current.translate(text) : text);

/** English is what the pages are written in, so it needs nothing. Tamil is loaded only for people who choose it. */
export async function applyLanguage(language, load = () => import('./tamilPage.js')) {
  wanted = language === 'ta' ? 'ta' : 'en';
  if (wanted === 'en') {
    current?.stop();
    current = null;
    document.documentElement.lang = 'en';
    return 'en';
  }
  if (current) return 'ta';
  try {
    const { startTamil } = await load();
    // The reader may have switched back while this was loading.
    if (wanted === 'ta' && !current) { current = startTamil(); document.documentElement.lang = 'ta'; }
  } catch (error) {
    console.warn('[Language] Tamil could not be loaded; the app stays in English.', error);
  }
  return current ? 'ta' : 'en';
}

/** Before the first picture, so nobody sees English flash by. A slow connection does not hold the app up. */
export async function prepareLanguage(language, options = {}) {
  if (language !== 'ta') return;
  await Promise.race([applyLanguage('ta', options.load), new Promise(done => setTimeout(done, options.wait ?? 2500))]);
}
