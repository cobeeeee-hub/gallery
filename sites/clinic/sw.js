"use strict";
const CACHE = "zhenjian-v18";
const FILES = ["./index.html", "./app.js", "./styles.css", "./icon.svg", "./manifest.webmanifest", "./record-store.js", "./ink-core.js", "./ink-ui.js", "./note-zip.js", "./prescription-ui.js", "./apple-touch-icon.png", "./icon-192.png", "./icon-512.png"];
self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const url of FILES) {
      const response = await fetch(new Request(url, { cache: "reload", credentials: "same-origin" }));
      if (!response.ok || response.redirected || (url.endsWith(".js") && !/javascript/.test(response.headers.get("Content-Type") || ""))) throw new Error("离线资源尚未准备好");
      await cache.put(url, response);
    }
    await cache.put("./__offline_ready", new Response(CACHE));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter((key) => key.startsWith("zhenjian-") && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  const known = FILES.some((file) => new URL(file, self.registration.scope).pathname === url.pathname);
  const navigation = event.request.mode === "navigate" && ["/", "/index.html"].includes(url.pathname);
  if (!known && !navigation) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(navigation ? "./index.html" : event.request, { ignoreSearch: true });
    return cached || fetch(event.request);
  })());
});
