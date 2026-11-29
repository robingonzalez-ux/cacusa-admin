// Panel admin en su propio origen (admin.cacusabytaitus.com).
const ADMIN_URL = 'https://admin.cacusabytaitus.com/';
// CACUSA Admin — Service Worker para Web Push notifications

// Misma clave pública VAPID que usa ui_kits/admin/index.html para suscribirse —
// duplicada acá porque el Service Worker corre en su propio contexto, sin acceso
// al scope de la página, y la necesita para volver a suscribirse solo en
// pushsubscriptionchange (ver más abajo).
const VAPID_PUB_KEY = 'BN4s4OMy37e_t9xSZv5LN70Y_oErfOlPir3F-uKRVTsUCbmm496DCJqoP7RrV68NEvFamXGt9B73PFo4wTmBBJQ';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

// Sin esto, un Service Worker nuevo (como el que trae este mismo archivo) se
// queda "esperando" mientras haya alguna pestaña del admin abierta — y Tita/Robin
// normalmente lo dejan abierto en background, así que un fix nunca llegaría a
// aplicarse en la práctica.
// Wave 3 — caché del "app shell" para abrir rápido y sin conexión:
//  - index.html: primero la red (siempre la versión publicada); sin red, la última guardada.
//  - app.compiled.js (?h=<hash>): se usa lo guardado y se actualiza en segundo plano; el arranque
//    igual verifica el hash, así que uno atrasado nunca corre código viejo (cae a Babel).
//  - /vendor/ y /models/ (archivos con versión en el nombre): lo guardado primero.
// Nunca se guarda nada de otro origen: las respuestas de los Workers (pedidos, clientas, costos)
// pasan directo a la red, igual que antes.
const SHELL_CACHE = 'cacusa-admin-shell-v1';
const SHELL_PRECACHE = ['/', '/vendor/react-18.3.1.production.min.js', '/vendor/react-dom-18.3.1.production.min.js'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(SHELL_PRECACHE)).catch(() => {}));
});
self.addEventListener('activate', e => {
  e.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('cacusa-admin-shell-') && k !== SHELL_CACHE).map(k => caches.delete(k)))),
  ]));
});
function cachePut(req, res) {
  if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(SHELL_CACHE).then(c => c.put(req, copy)).catch(() => {}); }
  return res;
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Workers, CDNs, Firebase: sin caché del SW
  const p = url.pathname;
  if (req.mode === 'navigate' || p === '/' || p === '/index.html') {
    e.respondWith(fetch(req).then(res => cachePut(new Request('/'), res)).catch(() => caches.match('/').then(r => r || Response.error())));
    return;
  }
  if (p === '/app.compiled.js') {
    e.respondWith(caches.match(req).then(hit => {
      const net = fetch(req).then(res => cachePut(req, res));
      return hit || net;
    }));
    return;
  }
  if (p.startsWith('/vendor/') || p.startsWith('/models/')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => cachePut(req, res))));
  }
});

self.addEventListener('push', e => {
  // tag por defecto 'cacusa' solo para el caso borde de un push sin payload
  // (o de una prueba vieja) — en la práctica el servidor siempre manda un tag
  // específico por tipo de evento (cacusa-order/cacusa-lovers/cacusa-backup/...)
  // para que dos avisos de tipos distintos no se tapen entre sí.
  let data = { title: 'CACUSA · Nuevo pedido', body: 'Tienes un nuevo pedido.', tag: 'cacusa' };
  if (e.data) {
    try { data = { ...data, ...e.data.json() }; } catch (_) { data.body = e.data.text(); }
  }
  e.waitUntil(
    self.registration.showNotification(data.title, {
      body:      data.body,
      icon:      '/favicon.ico',
      badge:     '/favicon.ico',
      tag:       data.tag || 'cacusa',
      renotify:  true,
      vibrate:   [200, 100, 200],
      data:      { url: data.url || ADMIN_URL }
    }).catch(err => console.error('showNotification falló:', err))
  );
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  // Solo abre URLs del propio panel, aunque el push traiga otra cosa.
  const raw = (e.notification.data && e.notification.data.url) || '';
  const target = raw.startsWith(ADMIN_URL) ? raw : ADMIN_URL;
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      const existing = list.find(c => c.url.startsWith(ADMIN_URL));
      if (existing) return existing.focus().then(c => (c && c.navigate) ? c.navigate(target).catch(() => c) : c);
      return clients.openWindow(target);
    })
  );
});

// El navegador puede invalidar/rotar la suscripción sola (limpieza de storage,
// rotación interna del push service) sin que nadie lo note hasta que un push
// falla en silencio. Acá nos re-suscribimos solos y avisamos a las pestañas
// abiertas para que ellas — que sí tienen el token de sesión — le manden la
// suscripción nueva a /push/subscribe (el Service Worker no tiene acceso a
// sessionStorage de la página).
self.addEventListener('pushsubscriptionchange', e => {
  e.waitUntil(
    self.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUB_KEY),
    }).then(sub => self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      list.forEach(c => c.postMessage({ type: 'cacusa-push-resubscribed', subscription: sub.toJSON() }));
    })).catch(err => console.error('pushsubscriptionchange: no se pudo re-suscribir:', err))
  );
});
