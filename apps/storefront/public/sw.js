/* global self, caches */
const cacheName = "rish-offline-v1";
self.addEventListener("install", event => event.waitUntil(caches.open(cacheName).then(cache => cache.add("/offline.html"))));
self.addEventListener("activate", event => event.waitUntil(Promise.all([
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("rish-offline-") && key !== cacheName).map(key => caches.delete(key)))),
  self.clients.claim()
])));
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.mode !== "navigate" || url.origin !== self.location.origin || /^\/(?:vendor|backoffice|api)(?:\/|$)/.test(url.pathname)) return;
  // Live commerce and private content are always requested from the server.
  event.respondWith(fetch(event.request).catch(() => caches.match("/offline.html").then(response => response ?? Response.error())));
});
