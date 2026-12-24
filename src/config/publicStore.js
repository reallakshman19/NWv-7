/** The public repository that holds the family site, the shared lists and the topic search. It is named here only. */
export const PUBLIC_STORE = 'reallakshman-web/common';
export const storeFile = (path, branch = 'main') => `https://raw.githubusercontent.com/${PUBLIC_STORE}/${branch}/${path}`;
export const storeEditPage = path => `https://github.com/${PUBLIC_STORE}/edit/main/${path}`;
/** The branch with the built site, and the address GitHub gives it. */
export const SITE_BRANCH = 'site';
export const FAMILY_SITE = `https://${PUBLIC_STORE.split('/')[0]}.github.io/${PUBLIC_STORE.split('/')[1]}/`;
/** The download of Market(Desktop) and its label, beside the page. */
export const DESKTOP_FILE = 'market-desktop.zip';
export const DESKTOP_LABEL = 'market-desktop.json';
