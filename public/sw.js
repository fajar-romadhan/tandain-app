// Tandain Offline-Ready Service Worker (Safe Cache Policy)
// - Hanya menyimpan shell aplikasi & aset statis lokal agar Sortir RAW WA bisa jalan 100% OFFLINE di laptop.
// - DILARANG keras menyimpan /api/*, Supabase, atau Google Drive API agar data galeri & auth selalu segar.

const CACHE_NAME = 'tandain-shell-v1';
const SHELL_URLS = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS).catch(() => {})),
  );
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
  //    fallback ke cache /index.html saat laptop sedang OFFLINE.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy)).catch(() => {});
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
