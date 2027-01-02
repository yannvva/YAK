/* YAK s'ouvre vite, et même sans réseau : les fichiers de l'application sont gardés, jamais les données. */
const C = 'yak-1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return
  // Fichiers au nom unique : une fois lus, ils ne changent plus
  if (u.pathname.startsWith('/assets/')) return e.respondWith(caches.open(C).then(async c => { const h = await c.match(e.request); if (h) return h; const r = await fetch(e.request); if (r.ok) { await c.put(e.request, r.clone()); trim(c) } return r }))
  // La page elle-même : le réseau d'abord, la copie si rien ne vient en 3 secondes
  // Une image ou un fichier ouvert seul ne remplace jamais la page gardée
  if (e.request.mode === 'navigate') { if (u.pathname === '/' || u.pathname === '/index.html') e.respondWith(caches.open(C).then(async c => { const net = fetch(e.request).then(r => { if (r.ok) c.put('/', r.clone()); return r }), kept = await c.match('/'); if (!kept) return net; return Promise.race([net, new Promise(ok => setTimeout(() => ok(kept), 3000))]).catch(() => kept) })) }
  else if (u.pathname === '/logo.webp') e.respondWith(caches.open(C).then(async c => await c.match(e.request) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r })))
})
/** Garde les 600 derniers fichiers : une version en compte plus de 150, et les premiers lus sont ceux du démarrage */
async function trim(c) { const l = (await c.keys()).filter(r => r.url.includes('/assets/')); for (const r of l.slice(0, Math.max(0, l.length - 600))) await c.delete(r) }
