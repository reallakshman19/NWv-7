/** Shared lists and topic results. The site passes these addresses on, so the browser never sees where they are kept. */
const site = () => globalThis.location?.origin || 'https://app.invalid';
export const PUBLIC_STORE = 'the owner of the list/shared';
export const storeFile = path => `${site()}/store/${path}`;
export const storeEditPage = path => `${site()}/store-edit/${path}`;
/** The download of Market(Desktop) and its label, beside the page. */
export const DESKTOP_FILE = 'market-desktop.zip';
export const DESKTOP_LABEL = 'market-desktop.json';
