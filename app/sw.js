// Cache do app para abrir sem internet. Ao mudar arquivos, troque a versão.
const VERSAO = 'g7p-v7';
const ARQUIVOS = ['./', 'index.html', 'styles.css', 'app.js', 'logic.js', 'seed.js', 'storage.js', 'decisoes.js', 'tela-decisoes.js', 'nuvem.js', 'caixa.js', 'tela-caixa.js',
  'manifest.webmanifest', 'icons/icone.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// arquivos do app: rede primeiro (pega atualizações), cache se estiver offline; fontes: cache primeiro
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) {
    e.respondWith(fetch(e.request).then((r) => {
      const copia = r.clone();
      caches.open(VERSAO).then((c) => c.put(e.request, copia));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
      const copia = r.clone();
      caches.open(VERSAO).then((c) => c.put(e.request, copia));
      return r;
    })));
  }
});
