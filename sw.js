// Service worker da versão estável.
// - index.html (e a navegação): REDE PRIMEIRO, com cache:"no-store"; a cache só serve sem internet.
// - Restantes ficheiros (ícones, manifest): cache primeiro.
// - Ao instalar, descarrega tudo com cache:"reload" para não guardar cópias antigas do browser.
// Ao publicar uma versão nova, mude VERSION (e o número em "Versão" no Avançado do index.html).
// Só apaga caches antigas da versão estável ("mod-ble-…"); as do /dev/ ("mod-ble-dev-…") ficam.
// v1.1.1: só trata a própria página e os ficheiros da lista. O /dev/ (que tem o seu service worker)
// e qualquer outra página do site não são intercetados, para não ficarem guardados no lugar do index.html.
// As predefinições e preferências estão no localStorage, que o service worker não toca.
const VERSION = "mod-ble-1.1.1";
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
      .then(keys => Promise.all(keys
        .filter(k => k.startsWith("mod-ble-") && !k.startsWith("mod-ble-dev-") && k !== VERSION)
        .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Caminho relativo ao âmbito do service worker ("" = a página), ou null se estiver fora dele.
function relPath(url) {
  const base = new URL(self.registration.scope).pathname;
  return url.pathname.startsWith(base) ? url.pathname.slice(base.length) : null;
}

self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  const rel = relPath(url);
  if (rel === null || rel.startsWith("dev/")) return;        // o /dev/ não é desta versão

  if (rel === "" || rel === "index.html") {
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

  // Outras páginas e ficheiros fora da lista: direto à rede, sem guardar.
  if (req.mode === "navigate" || !FILES.includes("./" + rel)) return;

  // Ficheiros da lista (ícones, manifest): cache primeiro; se faltar, rede.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }))
  );
});
