const REST_MS = 5_000;

/**
 * On the very first visit the page loads its files before the worker exists, so the worker has no copy of them.
 * Asking for them once more, from the browser's own cache, lets it keep them: the app then opens offline from the second time on.
 */
async function keepLoadedFiles() {
    await new Promise((taken) => navigator.serviceWorker.addEventListener('controllerchange', taken, { once: true }));
    // Files that were already on their way come past the worker too, and are listed only once they are here.
    await new Promise((rested) => setTimeout(rested, REST_MS));
    const files = new Set(performance.getEntriesByType('resource').map((entry) => entry.name)
        .filter((name) => name.startsWith(new URL('./assets/', document.baseURI).href) && /\.(?:js|css|woff2?)$/.test(name)));
    await Promise.all([...files].map((name) => fetch(name).catch(() => {})));
}

export function registerSW() {
    if (!('serviceWorker' in navigator)) {
        return;
    }

    if (!import.meta.env.PROD) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.getRegistrations().then((registrations) => {
                const ownScope = new URL('./', window.location.href).href;
                registrations.filter(registration => registration.scope === ownScope)
                    .forEach(registration => registration.unregister());
            });
        });
        return;
    }

    window.addEventListener('load', () => {
        const hadController = Boolean(navigator.serviceWorker.controller);
        let reloadingForUpdate = false;
        if (hadController) {
            navigator.serviceWorker.addEventListener('controllerchange', () => {
                if (reloadingForUpdate) return;
                reloadingForUpdate = true;
                window.location.reload();
            }, { once: true });
        } else {
            void keepLoadedFiles();
        }

        const swPath = './sw.js';
        navigator.serviceWorker.register(swPath, { updateViaCache: 'none' })
            .then(async (registration) => {
                console.log('SW registered: ', registration);
                try {
                    await registration.update();
                } catch (updateError) {
                    console.warn('SW update check failed: ', updateError);
                }
            })
            .catch((registrationError) => {
                console.log('SW registration failed: ', registrationError);
            });
    });
}
