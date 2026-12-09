// Service worker — Golf Resort Manager. Généré au build : ne pas modifier dist/sw.js à la main.
// Il ne touche jamais au IndexedDB : les sauvegardes survivent à toutes les mises à jour.
const BUILD = '0.11.0-202612091526';
// un cache par adresse d'installation (plusieurs copies du jeu peuvent coexister sur le même site)
const PREFIX = 'golf-resort-manager-' + self.registration.scope + '-';
const CACHE = PREFIX + BUILD;
const ASSETS = ["./","assets/fredoka-latin-500-normal-CLFjz-5F.woff","assets/fredoka-latin-500-normal-DjswcPAG.woff2","assets/fredoka-latin-600-normal-5ja5qWal.woff2","assets/fredoka-latin-600-normal-CYd7pOmh.woff","assets/index-CmtWc4iG.css","assets/index-DRlhImmF.js","assets/inter-cyrillic-400-normal-BLGc9T1a.woff2","assets/inter-cyrillic-400-normal-ZzOtrSSW.woff","assets/inter-cyrillic-600-normal-BGBWG807.woff2","assets/inter-cyrillic-600-normal-BuzJQFbW.woff","assets/inter-cyrillic-700-normal-Bc8_fv8J.woff","assets/inter-cyrillic-700-normal-bGtGjVdZ.woff2","assets/inter-cyrillic-ext-400-normal-BPnxn4xp.woff","assets/inter-cyrillic-ext-400-normal-Dc4VJyIJ.woff2","assets/inter-cyrillic-ext-600-normal-Bt9VVOA-.woff","assets/inter-cyrillic-ext-600-normal-CaqZN2hq.woff2","assets/inter-cyrillic-ext-700-normal-Ced3hgUT.woff","assets/inter-cyrillic-ext-700-normal-ClVoMEGq.woff2","assets/inter-greek-400-normal-BZzXV7-1.woff","assets/inter-greek-400-normal-DxZsaF_h.woff2","assets/inter-greek-600-normal-CwicyhtI.woff","assets/inter-greek-600-normal-Dhlb-90d.woff2","assets/inter-greek-700-normal-BRYTaFLL.woff","assets/inter-greek-700-normal-Cxpycf-U.woff2","assets/inter-greek-ext-400-normal-Bput3-QP.woff2","assets/inter-greek-ext-400-normal-DCpCPQOf.woff","assets/inter-greek-ext-600-normal-C9WLioJ8.woff","assets/inter-greek-ext-600-normal-Cnui8OiR.woff2","assets/inter-greek-ext-700-normal-DXvzx4Na.woff","assets/inter-greek-ext-700-normal-SzCdnevJ.woff2","assets/inter-latin-400-normal-BOOGhInR.woff2","assets/inter-latin-400-normal-gitzw0hO.woff","assets/inter-latin-600-normal-B5cFAncS.woff","assets/inter-latin-600-normal-D273HNI0.woff2","assets/inter-latin-700-normal-B8MtJ_2k.woff","assets/inter-latin-700-normal-Sckx8rpT.woff2","assets/inter-latin-ext-400-normal-C1t-h-pH.woff","assets/inter-latin-ext-400-normal-hnt3BR84.woff2","assets/inter-latin-ext-600-normal-BnYJhD27.woff2","assets/inter-latin-ext-600-normal-CAF0vJDd.woff","assets/inter-latin-ext-700-normal-6V9MnIL5.woff","assets/inter-latin-ext-700-normal-CzikT_rs.woff2","assets/inter-vietnamese-400-normal-BUNmGMP1.woff","assets/inter-vietnamese-400-normal-DMkecbls.woff2","assets/inter-vietnamese-600-normal-Cc8MFFhd.woff2","assets/inter-vietnamese-600-normal-Cm6aH8_k.woff","assets/inter-vietnamese-700-normal-CGpBpxLq.woff2","assets/inter-vietnamese-700-normal-dAnkLlTo.woff","assets/outfit-latin-300-normal-COH0-M0r.woff","assets/outfit-latin-300-normal-DOlZM42e.woff2","assets/outfit-latin-500-normal-CDNGX6wd.woff","assets/outfit-latin-500-normal-DwRFpDWQ.woff2","assets/outfit-latin-700-normal-BKcN8tbM.woff","assets/outfit-latin-700-normal-DH66iFdQ.woff2","assets/outfit-latin-ext-300-normal-BvDFOUSY.woff","assets/outfit-latin-ext-300-normal-CQHgn8xH.woff2","assets/outfit-latin-ext-500-normal-3Hh2igas.woff2","assets/outfit-latin-ext-500-normal-Cgg83hKa.woff","assets/outfit-latin-ext-700-normal-Ct1g9rab.woff","assets/outfit-latin-ext-700-normal-MkSlr6Bo.woff2","assets/react-Bt4lNSbZ.js","assets/three-DjChZ06q.js","assets/worker-BkTKoexC.js","icons/apple-touch-icon.png","icons/emblem.svg","icons/favicon-32.png","icons/favicon.svg","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","icons/icon-maskable.svg","icons/icon.svg","icons/logo-dark.svg","icons/logo-h-dark.svg","icons/logo-h-light.svg","icons/logo-light.svg","icons/preview-logo-dark.png","icons/preview-logo-h.png","icons/preview-logo-light.png","manifest.webmanifest","index.html"];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => (k.startsWith(PREFIX) || /^golf-resort-manager-\d/.test(k)) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith('/version.json')) {
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.match(req)));
    return;
  }
  // Navigation : réseau d'abord (nouvelle version dès qu'en ligne), cache hors ligne.
  if (req.mode === 'navigate') {
    // no-store : jamais de page d'accueil périmée venant du cache HTTP (GitHub Pages la garde 10 min)
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((resp) => {
      if (resp.ok && resp.type === 'basic') { const copy = resp.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return resp;
    })),
  );
});
