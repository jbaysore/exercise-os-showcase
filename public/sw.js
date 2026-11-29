/* Exercise OS service worker — cache shell + recent navigations for offline browse.
   Writes still require the local server (or fail clearly).
   BASE is derived from this script's path so Funnel /praxis stays scoped away from Odds Tool. */
const BASE = self.location.pathname.replace(/\/sw\.js$/, "") || "";
const CACHE = "praxis-shell-v2";
const PRECACHE = [`${BASE}/`, `${BASE}/manifest.webmanifest`, `${BASE}/icon-192.png`, `${BASE}/icon-512.png`];

function underBase(pathname) {
  if (!BASE) return true;
  return pathname === BASE || pathname.startsWith(`${BASE}/`);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!underBase(url.pathname)) return;

  // Never cache API / auth / backup / sync
  if (url.pathname.includes("/api/")) return;

  event.respondWith(
    (async () => {
      try {
        const network = await fetch(req);
        const nextAsset = url.pathname.includes("/_next/") || url.pathname.match(/\.(js|css|png|svg|ico|woff2?)$/);
        if (network.ok && (req.mode === "navigate" || nextAsset)) {
          const cache = await caches.open(CACHE);
          cache.put(req, network.clone());
        }
        return network;
      } catch {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === "navigate") {
          const home = await caches.match(`${BASE}/`);
          if (home) return home;
        }
        return new Response("Offline — start Exercise OS locally to write or load fresh data.", {
          status: 503,
          headers: { "Content-Type": "text/plain" },
        });
      }
    })(),
  );
});
