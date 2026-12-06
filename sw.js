// Service worker di 🩷: rende l'app installabile, la fa partire anche offline e mostra le notifiche.
importScripts('config.js?v=4');
var CACHE = 'noi-v7';
var FILE = ['./', 'index.html', 'config.js?v=4', 'app.js?v=7', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/apple-touch-icon.png', 'icons/favicon-32.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILE); }));
  self.skipWaiting();
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) {
    return Promise.all(k.filter(function (n) { return n.indexOf('noi-') === 0 && n !== CACHE; }).map(function (n) { return caches.delete(n); }));
  }));
  self.clients.claim();
});
// Prima la rete (aggiornamenti subito), poi la cache se offline.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Mai dalla cache HTTP del telefono: così gli aggiornamenti arrivano subito.
  var rete = e.request.mode === 'navigate' ? fetch(e.request, {cache: 'no-store'}) : fetch(e.request.url, {cache: 'no-store'});
  e.respondWith(rete.then(function (r) {
    var copia = r.clone();
    caches.open(CACHE).then(function (c) { c.put(e.request, copia); });
    return r;
  }).catch(function () { return caches.match(e.request, {ignoreSearch: true}); }));
});

if (self.NOI && self.NOI.FIREBASE) {
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
  firebase.initializeApp(self.NOI.FIREBASE);
  firebase.messaging().onBackgroundMessage(function (p) {
    var d = p.data || {};
    return self.registration.showNotification(d.titolo || '🩷', {
      body: d.testo || '', icon: 'icons/icon-192.png', badge: 'icons/favicon-32.png', data: {link: d.link || './'}
    });
  });
}

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var link = (e.notification.data && e.notification.data.link) || './';
  e.waitUntil(clients.matchAll({type: 'window', includeUncontrolled: true}).then(function (l) {
    for (var i = 0; i < l.length; i++) {
      if (l[i].url.indexOf(self.registration.scope) === 0 && 'focus' in l[i]) { l[i].navigate(link).catch(function () {}); return l[i].focus(); }
    }
    return clients.openWindow(link);
  }));
});
