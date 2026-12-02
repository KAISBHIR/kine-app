/**
 * Service worker: makes the patient app open and run without a connection.
 *
 * Nothing heavy is downloaded up front (a patient on mobile data should not
 * pay 40 MB to install). Files are cached as the app uses them, so after one
 * online session everything a session needs — app code, pose model, pose
 * engine, voice clips — is on the phone. Sessions done offline wait in the
 * app's outbox and are sent when the connection returns.
 *
 * Never cached: the API (live data, sign-in) and anything from another origin.
 */
const VERSION = 'kine-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Hashed build files and large static assets never change under the same name. */
function isImmutable(path) {
  return /^\/(assets|models|mediapipe|voice)\//.test(path);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Pages: the network first (fresh app), the cached copy when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(VERSION).then((c) => c.put(url.pathname === '/index.html' ? '/' : req, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(req)) ?? (await caches.match('/')) ?? Response.error()),
    );
    return;
  }

  // Code, models, engine, voice: the cache first; fetched once, kept.
  if (isImmutable(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ??
          fetch(req).then((res) => {
            if (res.ok && res.status === 200) {
              const copy = res.clone();
              void caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Everything else (icons, legal pages, manifest): fresh when online, cached when not.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.status === 200) {
          const copy = res.clone();
          void caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => (await caches.match(req)) ?? Response.error()),
  );
});
