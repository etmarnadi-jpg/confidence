// Service worker (FULL-BUILD-SPEC §1.9). Built by vite.config.ts: the two
// placeholders below are replaced with this build's file list and its hash.
// Rules:
// - /api, /api/* and /status are never answered here, navigations included, so
//   the sign-in link /api/auth/verify?token= always reaches the Worker.
// - Other navigations: the network first, the cached shell when offline.
// - Hashed JS/CSS, /fonts, the icons and the manifest: cache first.
// - No cached data, no write queue.
const VERSION = "__VERSION__";
const PRECACHE = __PRECACHE__;
const CACHE = "confidence-" + VERSION;

function workerPath(path) {
  return path === "/api" || path.startsWith("/api/") || path === "/status";
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("confidence-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (workerPath(url.pathname)) return;
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() =>
        caches.open(CACHE).then((cache) => cache.match("/")).then((shell) => shell || Response.error()),
      ),
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE).then((cache) => cache.match(req)).then((hit) => hit || fetch(req)),
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Confidence", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      data: { path: data.path || "/app" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let path = (event.notification.data && event.notification.data.path) || "/app";
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) path = "/app";
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          return client.navigate(target).then((c) => (c || client).focus());
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
