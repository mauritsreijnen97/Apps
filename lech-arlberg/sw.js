// Lech Live: keeps the app itself available offline. Map tiles and live data always come from the network.
var CACHE = "lechlive-v11";
var SHELL = ["./", "./index.html", "./app.css?v=11", "./app.js?v=11", "./vendor/maplibre-gl.js", "./vendor/maplibre-gl.css", "./icon.svg", "./manifest.webmanifest", "./img/lech.webp?v=2"];
self.addEventListener("install", function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n !== CACHE; }).map(function (n) { return caches.delete(n); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) {
    if (r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
    return r;
  }).catch(function () { return caches.match(e.request).then(function (m) { return m || caches.match("./index.html"); }); }));
});
