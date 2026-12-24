import {beginProductionActivity} from '../data/observability/runtime.js';
const BUILD_MARKER = 'meta[name="nw-app-build"]';
const MODULE_LOAD_FAILURE = /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i;

export const isModuleLoadFailure = error => MODULE_LOAD_FAILURE.test(error?.message ?? "");

export class RouteChunkLoadError extends Error {
    constructor(cause) {
        super('This page did not finish loading.', { cause });
        this.name = 'RouteChunkLoadError';
    }
}

export async function loadLazyRoute(importRoute) {
    const release=beginProductionActivity('route-chunk','navigation');
    try {
        return await importRoute();
    } catch (error) {
        if (isModuleLoadFailure(error)) {
            throw new RouteChunkLoadError(error);
        }
        throw error;
    } finally {release();}
}

const entryAddress = () => new URL('index.html', document.baseURI);

/** The build on the server when it differs from the one that is open, otherwise null. Throws when it cannot tell. */
async function findNewerBuild(timeoutMs) {
    if (typeof window === 'undefined' || window.navigator.onLine === false) return null;
    const currentBuild = document.querySelector(BUILD_MARKER)?.content;
    if (!currentBuild) return null;
    const response = await fetch(entryAddress(), { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return null;
    const html = new DOMParser().parseFromString(await response.text(), 'text/html');
    const publishedBuild = html.querySelector(BUILD_MARKER)?.content;
    return publishedBuild && publishedBuild !== currentBuild ? publishedBuild : null;
}

/** For a page that lost its files: reloads by itself, at most once per build. */
export async function recoverOutdatedAppBuild() {
    if (typeof window === 'undefined') return;
    const guardKey = `nw:chunk-reload:${entryAddress().pathname}:${document.querySelector(BUILD_MARKER)?.content}`;
    try {
        if (window.sessionStorage.getItem(guardKey)) return;
        if (!await findNewerBuild(4000)) return;

        // Set the guard before navigating, including when two boundaries catch together.
        if (window.sessionStorage.getItem(guardKey)) return;
        window.sessionStorage.setItem(guardKey, '1');
        window.location.reload();
    } catch {
        // The error boundary still offers a manual page reload.
    }
}

/** For a refresh the reader asked for: also moves to a newer version of the app. */
export async function loadNewAppVersion() {
    try {
        if (!await findNewerBuild(8000)) return false;
        window.location.reload();
        return true;
    } catch {
        return false; // The refresh of the news goes on.
    }
}
