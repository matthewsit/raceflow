const CACHE_NAME = "raceflow-shell-v4";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./js/app.js",
  "./data/feed.js",
  "./manifest.json",
  "./icon.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const req = event.request;
  const url = req.url;

  // 資料檔 network-first：以忽略 ?t=timestamp 的標準化 key 快取，確保更新與離線讀取對齊
  if (url.includes("data/feed.js")) {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("./data/feed.js", copy));
          }
          return networkRes;
        })
        .catch(() => caches.match("./data/feed.js", { ignoreSearch: true }))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(
      (cached) =>
        cached ||
        fetch(req)
          .then((networkRes) => {
            if (networkRes && networkRes.ok && url.startsWith(self.location.origin)) {
              const copy = networkRes.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return networkRes;
          })
          .catch(() => (req.mode === "navigate" ? caches.match("./index.html") : undefined))
    )
  );
});
