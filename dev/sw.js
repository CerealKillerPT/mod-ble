// Service worker da versão dev.
// - index.html (e a navegação): REDE PRIMEIRO, com cache:"no-store"; a cache só serve sem internet.
// - Restantes ficheiros (ícones, manifest): cache primeiro.
// - Ao instalar, descarrega tudo com cache:"reload" para não guardar cópias antigas do browser.
// Ao publicar, mude VERSION (e APP_VERSION no index.html, que é o que aparece no topo).
// /dev/look/ (propostas de visual) fica fora: nem é guardada nem substitui o index.html em cache.
// Cache própria da versão dev: o prefixo não coincide com o da v1.0 ("mod-ble-1…").
const VERSION = "mod-ble-dev-modos-6-look";
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(VERSION)
      .then(cache => Promise.all(FILES.map(f =>
        fetch(new Request(f, { cache: "reload" })).then(res => {
          if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
          return cache.put(f, res);
        }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("mod-ble-dev-") && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isPage(req, url) {
  if (req.mode === "navigate") return true;
  const scope = new URL(self.registration.scope);
  return url.pathname === scope.pathname || url.pathname === scope.pathname + "index.html";
}

self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.includes("/dev/look/")) return;

  if (isPage(req, url)) {
    // Rede primeiro: a página publicada mais recente ganha sempre que há internet.
    event.respondWith(
      fetch(url.href, { cache: "no-store", credentials: "same-origin" })
        .then(res => {
          if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put("./index.html", copy)); }
          return res;
        })
        .catch(() => caches.match("./index.html").then(hit => hit || caches.match("./")))
    );
    return;
  }

  // Outros ficheiros: cache primeiro; se faltar, rede.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }))
  );
});
