const CACHE = 'leitor-v5', CDN = 'https://cdn.jsdelivr.net/gh/johnfactotum/foliate-js@78914ae/'
const FILES = ['./', ...['view.js', 'epubcfi.js', 'progress.js', 'overlayer.js', 'text-walker.js', 'epub.js', 'vendor/zip.js'].map(f => CDN + f)]
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(async c => {
  await Promise.allSettled(FILES.map(f => c.add(new Request(f, { cache: 'reload' }))))
  await c.add('icon.png').catch(() => {})
  await self.skipWaiting()
})))
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('leitor-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url)
  const cdn = req.url.startsWith(CDN), own = url.origin === location.origin
  if (req.method !== 'GET' || !(cdn || own)) return
  const network = () => (own ? fetch(req.url, { cache: 'no-cache' }) : fetch(req)).then(async res => {
    if (res && (res.ok || res.type === 'opaque')) {
      try { await (await caches.open(CACHE)).put(req, res.clone()) } catch {}
    }
    return res
  })
  const cached = () => caches.match(req, { ignoreSearch: true })
  // biblioteca fixa (foliate-js via jsDelivr): cache primeiro com fallback para rede e cache em tempo de execução
  // arquivos do site: internet primeiro, para atualizar
  e.respondWith(cdn ? cached().then(r => r || network().catch(() => Response.error()))
    : network().catch(async () => await cached() || (req.mode === 'navigate' && await caches.match('./')) || Response.error()))
})
