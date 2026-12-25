// Tandain Offline-Ready Service Worker (Safe Cache Policy v2)
// - Menyimpan shell aplikasi (/index.html) + seluruh bundel /assets/*.js|css sejak kunjungan PERTAMA
//   agar Sortir RAW WA bisa langsung jalan 100% OFFLINE di laptop walau Wi-Fi langsung dimatikan.
// - DILARANG keras menyimpan /api/*, Supabase, atau Google Drive API agar data galeri & auth selalu segar.

const CACHE_NAME = 'tandain-shell-v2';
const SHELL_URLS = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];

/** Ekstrak jalur aset lokal (/assets/*.js dan /assets/*.css) dari isi index.html */
function extractLocalAssetUrls(html) {
  const urls = new Set();
  const regex = /(?:src|href)=["'](\/assets\/[^"']+\.(?:js|css))["']/g;
  let match;
  while ((match = regex.exec(html)) !== null) {
    if (match[1]) urls.add(match[1]);
  }
  return Array.from(urls);
}

/** Muat index.html terbaru lalu pre-cache bundel JS/CSS-nya sekaligus */
async function precacheShellAndAssets(cache) {
  await cache.addAll(SHELL_URLS).catch(() => {});
  try {
    const res = await fetch('/index.html', { cache: 'no-cache' });
    if (!res || !res.ok) return;
    const clone = res.clone();
    await cache.put('/index.html', clone);
    const html = await res.text();
    const assetUrls = extractLocalAssetUrls(html);
    if (assetUrls.length > 0) {
      await Promise.all(
        assetUrls.map((assetUrl) =>
          cache.add(assetUrl).catch(() => {
            // Abaikan bila satu aset gagal; tetap simpan aset lain yang berhasil
          }),
        ),
      );
    }
  } catch {
    // Tetap biarkan install sukses jika sedang offline sementara
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => precacheShellAndAssets(cache)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Abaikan domain luar (Supabase, Google Drive, Fonts, dll.) dan seluruh endpoint /api/*
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // 1. Navigasi HTML (termasuk /?tool=raw): Network-First agar deploy baru langsung masuk,
  //    sekaligus menghangatkan cache bundel /assets/* baru; fallback ke /index.html saat OFFLINE.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copyForCache = res.clone();
            const copyForScan = res.clone();
            caches
              .open(CACHE_NAME)
              .then(async (cache) => {
                await cache.put('/index.html', copyForCache);
                const html = await copyForScan.text();
                const assetUrls = extractLocalAssetUrls(html);
                await Promise.all(
                  assetUrls.map(async (assetUrl) => {
                    const existing = await cache.match(assetUrl);
                    if (!existing) {
                      await cache.add(assetUrl).catch(() => {});
                    }
                  }),
                );
              })
              .catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('/index.html').then((cached) => cached || caches.match('/'))),
    );
    return;
  }

  // 2. Aset build Vite (/assets/*) & gambar panduan (/guide/*): Cache-First
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/guide/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.webmanifest')
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        });
      }),
    );
  }
});
