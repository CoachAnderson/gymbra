// Service worker do Gymbra: guarda o aplicativo para abrir rápido e avisar quando a internet cai.
const CACHE = 'gymbra-v2';
const BASICO = ['/', '/index.html', '/manifest.webmanifest', '/icone-192.png', '/icone-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASICO)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((chaves) => Promise.all(chaves.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // nunca guarda dados: pagamento, treino e grade têm que vir do servidor
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/rest/') || url.pathname.startsWith('/auth/') || url.pathname.startsWith('/functions/')) return;

  // navegação: tenta a rede e, sem internet, abre o que está guardado
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('/index.html')));
    return;
  }
  e.respondWith(
    caches.match(e.request).then((guardado) =>
      guardado ||
      fetch(e.request).then((r) => {
        const copia = r.clone();
        if (r.ok) caches.open(CACHE).then((c) => c.put(e.request, copia));
        return r;
      }),
    ),
  );
});

// --- Avisos (push) -----------------------------------------------------------
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { titulo: 'Gymbra', texto: e.data ? e.data.text() : '' };
  }
  const titulo = d.titulo || 'Gymbra';
  e.waitUntil(
    self.registration.showNotification(titulo, {
      body: d.texto || '',
      icon: '/icone-192.png',
      badge: '/icone-192.png',
      tag: d.tipo || 'gymbra',
      renotify: false,
      data: { url: d.url || '/meu' },
      vibrate: [60, 40, 60],
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const destino = (e.notification.data && e.notification.data.url) || '/meu';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((abas) => {
      // se o aplicativo já está aberto, leva a aba para a tela certa
      for (const aba of abas) {
        if (aba.url.includes(self.location.origin)) {
          aba.navigate(destino);
          return aba.focus();
        }
      }
      return self.clients.openWindow(destino);
    }),
  );
});
