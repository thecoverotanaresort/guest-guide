// Offline support for the guest guide.
// Everything is fetched from the network first so guests always see the latest sheet data
// and brochure; a copy is kept so the guide still works when there is no connection.
// Change the version when the list below changes, so old copies are cleared.
const CACHE = 'cove-guest-guide-v3';
const SHELL = [
  './', './index.html', './manifest.json', './icon-192.png', './icon-512.png',
  './logo.webp', './logo.png', './resort-map.webp',
  './fonts/rotana-light.woff2', './fonts/minerva-modern-bold.woff2', './fonts/minerva-modern-regular.woff2'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (cache) { return cache.addAll(SHELL); }));
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

// Google Sheet requests carry a changing "_cb" value; store them without it so the
// offline copy is found again next time.
function sheetKey(url) {
  const u = new URL(url);
  u.searchParams.delete('_cb');
  return u.toString();
}

function isSheet(url) {
  return url.hostname === 'docs.google.com' && url.pathname.indexOf('/gviz/') !== -1;
}

async function networkFirst(e, key, isGood, fallbackKey) {
  try {
    const res = await fetch(e.request);
    if (res.status === 200 && isGood(res)) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(key, copy); }));
    }
    return res;
  } catch (err) {
    const cached = (await caches.match(key)) || (fallbackKey && (await caches.match(fallbackKey)));
    return cached || Response.error();
  }
}

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);

  // Live data from the Google Sheet: keep only real CSV, never a sign-in or error page
  if (isSheet(url)) {
    e.respondWith(networkFirst(e, sheetKey(req.url), function (res) {
      return (res.headers.get('content-type') || '').indexOf('csv') !== -1;
    }));
    return;
  }

  // The guide itself, its images, fonts and PDFs
  if (url.origin === self.location.origin) {
    const fallback = req.mode === 'navigate' ? './index.html' : null;
    e.respondWith(networkFirst(e, req, function () { return true; }, fallback));
  }
  // Anything else (Google Fonts, Google Translate) is left to the browser
});
