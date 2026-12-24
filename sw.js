const CACHE = 'leitor-v2', CDN = 'https://cdn.jsdelivr.net/gh/johnfactotum/foliate-js@78914ae/'
const FILES = ['./', 'index.html', 'app.js', ...['view.js', 'epubcfi.js', 'progress.js', 'overlayer.js', 'text-walker.js', 'epub.js', 'vendor/zip.js'].map(f => CDN + f)]
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(async c => {
  await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))
  await c.add('icon.png').catch(() => {})
  await self.skipWaiting()
})))
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url)
  const cdn = req.url.startsWith(CDN), own = url.origin === location.origin
  if (req.method !== 'GET' || !(cdn || own)) return
  const network = () => (own ? fetch(req.url, { cache: 'no-cache' }) : fetch(req)).then(async res => {
    if (res.ok) await (await caches.open(CACHE)).put(req, res.clone())
    return res
  })
  const cached = () => caches.match(req, { ignoreSearch: true })
  // biblioteca fixa: cache primeiro; arquivos do site: internet primeiro, para atualizar
  e.respondWith(cdn ? cached().then(r => r || network())
    : network().catch(async () => await cached() || (req.mode === 'navigate' && await caches.match('index.html')) || Response.error()))
})
