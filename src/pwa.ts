// Install support: registers the service worker, keeps it checking for a new
// build, and makes the new build the one on screen.
//
// The old build sat on a phone because nothing asked the browser to look for a
// new worker, and a worker that did arrive waited politely. Now: the worker is
// checked on load, when the app comes back to the foreground and every few
// minutes; a new one takes over at once; and the page reloads itself exactly
// once so the first open after a deploy is the new build.

const CHECK_EVERY_MS = 5 * 60 * 1000;

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (import.meta.env.DEV) return; // a dev server and a cached shell fight each other

  // a first install claims the page and fires controllerchange too; only a
  // page that was already under a worker's control reloads
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });

  const start = () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
      .then((registration) => {
        const look = () => registration.update().catch(() => undefined);
        look();
        // a worker that finished installing while the page is open takes over
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              worker.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
        if (registration.waiting && navigator.serviceWorker.controller) {
          registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        window.setInterval(() => {
          if (document.visibilityState === 'visible') look();
        }, CHECK_EVERY_MS);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') look();
        });
      })
      .catch(() => {
        /* installability is a bonus, never a reason for the app to fail */
      });
  };

  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
}

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

let deferred: InstallPrompt | null = null;
const listeners = new Set<(available: boolean) => void>();

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferred = event as InstallPrompt;
  listeners.forEach((fn) => fn(true));
});

window.addEventListener('appinstalled', () => {
  deferred = null;
  listeners.forEach((fn) => fn(false));
});

export function onInstallAvailable(fn: (available: boolean) => void) {
  listeners.add(fn);
  fn(Boolean(deferred));
  return () => listeners.delete(fn);
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  await deferred.prompt();
  const choice = await deferred.userChoice;
  deferred = null;
  listeners.forEach((fn) => fn(false));
  return choice.outcome === 'accepted';
}

export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
}
