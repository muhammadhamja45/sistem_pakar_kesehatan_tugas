/* ============================================================================
   Aplikasi Kesehatan — service-worker.js
   Offline shell + cache aset statis. Database Supabase, Realtime, dan Edge
   Functions AI selalu memerlukan internet dan tidak pernah di-cache.
   ============================================================================ */

const VERSION = "Aplikasi Kesehatan-v2";
const STATIC_CACHE = VERSION + "-static";
const RUNTIME_CACHE = VERSION + "-runtime";
const OFFLINE_URL = "offline.html";

const CORE_ASSETS = [
  "../index.html",
  "../cara-kerja.html",
  "../login.html",
  "../register.html",
  "../forgot-password.html",
  "../reset-password.html",
  "../dashboard.html",
  "../diagnosis.html",
  "../symptoms.html",
  "../diseases.html",
  "../assistant.html",
  "../history.html",
  "../profile.html",
  "../settings.html",
  "../admin.html",
  "../css/style.css",
  "../css/components.css",
  "../css/responsive.css",
  "../js/vendor/supabase.js",
  "../js/config.js",
  "../js/ui.js",
  "../js/supabase.js",
  "../js/auth.js",
  "../js/expert-system.js",
  "../js/dashboard.js",
  "../js/diagnosis.js",
  "../js/symptoms.js",
  "../js/diseases.js",
  "../js/ai-assistant.js",
  "../js/history.js",
  "../js/profile.js",
  "../js/settings.js",
  "../js/admin.js",
  OFFLINE_URL,
  "manifest.json",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/maskable-512.png",
  "icons/apple-touch-icon.png",
  "icons/favicon-32.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.allSettled(
        CORE_ASSETS.map((asset) =>
          cache.add(new Request(asset, { cache: "reload" })).catch(() => null)
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(VERSION))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

function isSupabaseRequest(url) {
  return /supabase\.(co|in)$/.test(url.hostname) || url.pathname.startsWith("/rest/") || url.pathname.startsWith("/functions/");
}

function isStaticAsset(url) {
  return (
    /\.(?:css|js|png|jpg|jpeg|webp|svg|ico|woff2?|ttf)$/i.test(url.pathname) ||
    url.pathname.endsWith("/manifest.json")
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (isSupabaseRequest(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match(OFFLINE_URL))
        )
    );
    return;
  }

  if (url.origin === self.location.origin && isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
  }
});
