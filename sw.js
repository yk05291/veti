// =========================================================
// VETi 서비스 워커 (PWA 오프라인/빠른 로딩)
// - 내 사이트 파일(html/js/css)은 "네트워크 먼저" → 수정하면 바로 반영, 오프라인이면 저장본 사용
// - 그림(assets, icons)은 "저장본 먼저" → 빠르게 뜸
// - Supabase, 카카오, AI 호출 등 다른 사이트 요청과 POST는 건드리지 않음
// 파일 구조를 크게 바꾸면 CACHE_VERSION 숫자를 올려 주세요.
// =========================================================
const CACHE_VERSION = 'veti-v6';
const APP_SHELL = [
  './',
  './index.html',
  './pre-care.js',
  './post-care.js',
  './triage.js',
  './care-plus.js',
  './care-extras.js',
  './care-extras.css',
  './owner-guide.js',
  './owner-guide.css',
  './i18n.js',
  './i18n/keys.js',
  './i18n/en.js',
  './i18n/zh.js',
  './i18n/ja.js',
  './manifest.json',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './assets/logo-wordmark.png',
  './assets/mascot-happy.png',
  './assets/mascot-smile.png',
  './assets/mascot-worried.png',
  './assets/mascot-neutral.png',
  './assets/mascot-run.png',
  // 흰 배경을 지운 그림 (다크 모드·회색 배경용)
  './assets/clear/logo-wordmark.png',
  './assets/clear/mascot-happy.png',
  './assets/clear/mascot-smile.png',
  './assets/clear/mascot-worried.png',
  './assets/clear/mascot-neutral.png',
  './assets/clear/mascot-run.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // 다른 사이트(Supabase, 카카오, CDN)와 GET이 아닌 요청은 그대로 통과
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  const isImage = /\.(png|jpg|jpeg|webp|svg|ico)$/.test(url.pathname);

  if (isImage) {
    // 그림: 저장본 먼저
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
        return res;
      }))
    );
    return;
  }

  // 페이지·코드: 네트워크 먼저, 실패하면 저장본
  event.respondWith(
    fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
  );
});

// 케어 알림을 누르면 VETi 를 열고 알림 화면으로 이동
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './index.html#reminders';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(self.registration.scope) && 'focus' in c) {
          if ('navigate' in c) c.navigate(target).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});
