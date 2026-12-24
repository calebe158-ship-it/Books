import { makeBook } from 'https://cdn.jsdelivr.net/gh/johnfactotum/foliate-js@78914ae/view.js'
const $ = s => document.querySelector(s)
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const dbp = new Promise((ok, no) => { const r = indexedDB.open('leitor', 1); r.onupgradeneeded = () => r.result.createObjectStore('books', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const db = async (mode, fn) => { const t = (await dbp).transaction('books', mode), r = fn(t.objectStore('books')); return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error) }) }
const save = b => db('readwrite', s => s.put(b))
const text = x => !x ? '' : typeof x === 'string' ? x : Object.values(x)[0]

const themes = {
  Original: ['#ffffff', '#000000', '-apple-system, sans-serif', 400, 1.45], Silencioso: ['#4a4a4c', '#c7c7cc', 'ui-serif, serif', 400, 1.6],
  Papel: ['#ededed', '#1d1d1d', 'Charter, Georgia, serif', 400, 1.65], Negrito: ['#ffffff', '#000000', '-apple-system, sans-serif', 700, 1.55],
  Relaxante: ['#f1e2c8', '#33261a', 'ui-serif, serif', 400, 1.55], Foco: ['#fffcf2', '#14120a', "'Avenir Next', sans-serif", 400, 1.8],
}
let prefs = { theme: 'Relaxante', size: 19, turn: 'curl', light: 1 }
try { Object.assign(prefs, JSON.parse(localStorage.getItem('prefs'))) } catch {}
const scrolling = () => prefs.turn === 'scroll'

// biblioteca
async function library() {
  const books = (await db('readonly', s => s.getAll())).sort((a, b) => b.opened - a.opened)
  $('#empty').hidden = !!books.length
  $('#grid').replaceChildren(...books.map(b => {
    const cover = b.cover ? el('img', { className: 'cover', src: URL.createObjectURL(b.cover), alt: b.title }) : el('div', { className: 'cover' }, b.title)
    if (b.cover) cover.onload = () => URL.revokeObjectURL(cover.src)
    const pct = b.done || b.fraction > .99 ? 'Concluído' : Math.round((b.fraction || 0) * 100) + '%'
    return el('div', {}, el('button', { onclick: () => openBook(b), style: 'width:100%' }, cover),
      el('div', { className: 'meta' }, el('span', { textContent: pct }), el('button', { textContent: '•••', ariaLabel: 'Opções', onclick: e => bookMenu(b, e.target) })))
  }))
}
function bookMenu(b, from) {
  const end = () => { hide(); library() }
  show($('#bookmenu'), from); $('#bname').textContent = b.title
  $('#done').textContent = b.done ? 'Marcar como não concluído' : 'Marcar como concluído'
  $('#done').onclick = async () => { b.done = !b.done; await save(b); end() }
  $('#rename').onclick = async () => { const t = prompt('Novo nome', b.title)?.trim(); if (t) { b.title = t; await save(b); end() } }
  $('#remove').onclick = async () => { if (confirm(`Remover “${b.title}”?`)) { await db('readwrite', s => s.delete(b.id)); end() } }
  $('#cancel').onclick = hide
}
$('#add').onclick = () => $('#file').click()
$('#file').onchange = async e => {
  for (const file of e.target.files) try {
    const bk = await makeBook(file)
    await save({ id: crypto.randomUUID(), file, title: text(bk.metadata?.title) || file.name, cover: await bk.getCover?.(), opened: Date.now() })
    navigator.storage?.persist?.()
  } catch (err) { console.error(err); alert(`Não consegui abrir ${file.name}. Ele é um EPUB sem DRM?`) }
  e.target.value = ''; library()
}

// painéis: nascem do botão tocado
const sheets = () => ['#pop', '#options', '#toc', '#bookmenu'].map($)
const spring = 'linear(0,.36 10%,.83 24%,1.04 38%,1.06 48%,1.01 70%,1)'
function hide() {
  for (const s of sheets()) if (!s.hidden && !s.closing) {
    s.closing = s.animate([{}, { transform: 'scale(.7)', opacity: 0 }], { duration: 170, easing: 'ease-in' })
    s.closing.onfinish = () => { s.hidden = true; s.closing = null }
  }
}
function show(s, from) {
  const a = from.getBoundingClientRect(); hide()
  s.closing?.cancel(); s.closing = null; s.hidden = false
  const b = s.getBoundingClientRect()
  s.animate([{ transform: `translate(${a.x + a.width / 2 - b.x - b.width / 2}px,${a.y + a.height / 2 - b.y - b.height / 2}px) scale(${a.width / b.width},${a.height / b.height})`, opacity: .3 }, { transform: 'none', opacity: 1 }], { duration: 480, easing: spring })
}
addEventListener('pointerdown', e => {
  const b = e.target.closest?.('button'); if (!b) return
  const r = b.getBoundingClientRect(); b.style.setProperty('--x', e.clientX - r.x + 'px'); b.style.setProperty('--y', e.clientY - r.y + 'px')
})

// motor de páginas
const stage = $('#stage'), box = $('#scroll')
let book, rec, sizes, starts, total, cache, ver = 0, W, H, M, cur, nxt, busy, cpp, saver
const sheet = () => { const d = el('div'); d.attachShadow({ mode: 'open' }); d.lang = [].concat(book.metadata?.language)[0] || ''; return d }
const curl = el('div', { className: 'curl', hidden: true }, el('i')), shade = el('div', { className: 'shade', hidden: true })
function css() {
  const [, fg, font, weight, lh] = themes[prefs.theme]
  return el('style', { textContent: `:host{display:block;color:${fg}}
.flow{width:${W - 2 * M}px;height:${H}px;margin:0 ${M}px;column-width:${W - 2 * M}px;column-gap:${2 * M}px;column-fill:auto;--h:${H}px}
.c{font:${weight} ${prefs.size}px/${lh} ${font};overflow-wrap:break-word;-webkit-hyphens:auto;hyphens:auto}
.c *{color:inherit!important;background:transparent!important;font-family:inherit!important;line-height:inherit!important}
p{margin:0;text-indent:1.3em;text-align:justify}h1,h2,h3{text-align:center;text-indent:0}a{text-decoration:none}
img,svg{max-width:100%;max-height:var(--h,80vh);break-inside:avoid}svg:has(image){width:100%;height:var(--h,80vh)}` })
}
function chapter(i) {
  if (!cache.has(i)) cache.set(i, (async () => {
    const blob = await (await fetch(await book.sections[i].load())).blob()
    const doc = new DOMParser().parseFromString(await blob.text(), blob.type.includes('xhtml') ? 'application/xhtml+xml' : 'text/html')
    const out = el('div')
    for (const n of doc.querySelectorAll('link[rel~=stylesheet],style')) {
      const t = n.localName === 'style' ? n.textContent : await fetch(n.getAttribute('href')).then(r => r.text()).catch(() => '')
      out.append(el('style', { textContent: t }))
    }
    const body = el('div', { className: 'c' })
    body.append(...[...doc.querySelector('body').childNodes].map(n => document.importNode(n, true)))
    body.querySelectorAll('script,link,style').forEach(n => n.remove())
    out.append(body); return out
  })())
  return cache.get(i)
}
async function render(s, i, p) {
  if (s.key !== i + ':' + ver) {
    const flow = el('div', { className: 'flow' }, (await chapter(i)).cloneNode(true))
    s.shadowRoot.replaceChildren(flow, css()); s.flow = flow
    await Promise.all([...flow.querySelectorAll('img')].map(x => x.decode().catch(() => {})))
    s.n = Math.max(1, Math.round((flow.scrollWidth + 2 * M) / W)); s.key = i + ':' + ver
  }
  s.i = i; s.p = p < 0 ? s.n - 1 : Math.min(p, s.n - 1); s.flow.style.transform = `translateX(${-s.p * W}px)`
}
function reset() {
  for (const s of [cur, nxt]) Object.assign(s.style, { transform: '', opacity: '', clipPath: '', zIndex: 0 })
  curl.hidden = shade.hidden = true
}
function paint(d, t) {
  reset(); nxt.style.visibility = 'visible'
  if (prefs.turn === 'slide') { cur.style.transform = `translateX(${-d * t * W}px)`; nxt.style.transform = `translateX(${d * (1 - t) * W}px)` }
  else if (prefs.turn === 'fade') { nxt.style.zIndex = 2; nxt.style.opacity = t }
  else {
    const top = d > 0 ? cur : nxt, u = d > 0 ? t : 1 - t, x = W * (1 - u), k = 40 * Math.sin(Math.PI * u), w = W - x
    top.style.zIndex = 2; top.style.clipPath = `polygon(0 0,${x + k}px 0,${x - k}px 100%,0 100%)`
    curl.hidden = shade.hidden = false
    curl.firstChild.style.clipPath = `polygon(${x + k}px 0,${x - k}px 100%,${x - k - w}px 100%,${x + k - w * .7}px 0)`
    curl.firstChild.style.background = `linear-gradient(90deg,var(--bg) ${x - w}px,color-mix(in srgb,var(--bg) 70%,#fff) ${x - w * .3}px,color-mix(in srgb,var(--bg) 82%,#000) ${x}px)`
    shade.style.left = x + 'px'; shade.style.opacity = Math.sin(Math.PI * u)
  }
}
const run = (d, a, b) => new Promise(ok => {
  const t0 = performance.now(), ms = prefs.turn === 'curl' ? 450 : 320
  const f = now => { const k = clamp((now - t0) / ms); paint(d, a + (b - a) * (1 - (1 - k) ** 3)); k < 1 ? requestAnimationFrame(f) : ok() }
  requestAnimationFrame(f)
})
async function begin(d) {
  let i = cur.i, p = cur.p + d
  if (p < 0 || p >= cur.n) {
    do i += d; while (book.sections[i]?.linear === 'no')
    if (!book.sections[i]) return false
    p = d > 0 ? 0 : -1
  }
  await render(nxt, i, p); return true
}
function finish(ok) {
  if (ok) [cur, nxt] = [nxt, cur]
  reset(); cur.style.zIndex = 1; cur.style.visibility = 'visible'; nxt.style.visibility = 'hidden'; busy = false
  if (ok) update()
}
async function turn(d) {
  if (scrolling()) return box.scrollBy({ top: d * box.clientHeight * .9, behavior: 'smooth' })
  if (busy || !cur) return
  busy = true
  if (!await begin(d)) return void (busy = false)
  await run(d, 0, 1); finish(true)
}
function position(fraction, i, n) {
  if (!cpp && n > 3) cpp = sizes[i] / n
  const per = cpp || 1500
  Object.assign(rec, { fraction })
  $('#num').textContent = `${Math.floor(fraction * total / per) + 1} de ${Math.max(1, Math.ceil(total / per))}`
  $('#bar').value = fraction; $('#bar').style.setProperty('--p', fraction * 100 + '%')
  clearTimeout(saver); const r = rec; saver = setTimeout(() => save(r), 300)
}
function title() {
  const left = cur ? cur.n - 1 - cur.p : 0
  $('#title').textContent = !$('#reader').classList.contains('show') || scrolling() ? rec.title : left === 1 ? '1 página restante no capítulo' : `${left} páginas restantes no capítulo`
}
function update() { position((starts[cur.i] + sizes[cur.i] * (cur.p + .5) / cur.n) / total, cur.i, cur.n); title() }
const locate = f => Math.max(0, sizes.findLastIndex((s, k) => s && starts[k] <= f * total))

async function goPage(i, f = 0, id) {
  await render(cur, i, 0)
  let p = Math.floor(f * cur.n)
  const target = id && cur.shadowRoot.getElementById(id)
  if (target) p = Math.floor((target.getBoundingClientRect().left - cur.flow.getBoundingClientRect().left) / W)
  await render(cur, i, Math.max(0, p)); finish(false); update()
}
// rolagem contínua
let lo, hi, loading, gen = 0
async function article(i) { const s = sheet(); s.dataset.i = i; s.style.paddingBottom = '48px'; s.shadowRoot.append((await chapter(i)).cloneNode(true), css()); return s }
async function startScroll(i, f = 0) {
  const g = ++gen; loading = true
  const a = await article(i); if (g !== gen) return
  box.hidden = false; box.replaceChildren(a); lo = hi = i; box.scrollTop = f * a.offsetHeight
  loading = false; track(); fill()
}
async function fill() {
  if (loading || box.hidden) return
  const g = gen; loading = true
  while (hi < sizes.length - 1 && box.scrollHeight - box.scrollTop < box.clientHeight * 3) { const a = await article(hi + 1); if (g !== gen) return; box.append(a); hi++ }
  if (lo > 0 && box.scrollTop < box.clientHeight) { const a = await article(lo - 1); if (g !== gen) return; const h = box.scrollHeight; box.prepend(a); box.scrollTop += box.scrollHeight - h; lo-- }
  loading = false
}
function track() {
  const top = box.scrollTop, a = [...box.children].findLast(a => a.offsetTop <= top + 1) || box.firstChild
  if (!a) return
  const i = +a.dataset.i
  cur.i = i; position((starts[i] + sizes[i] * clamp((top - a.offsetTop) / a.offsetHeight)) / total, i, 0); title()
}
box.onscroll = () => { track(); fill() }

function jump(i, f = 0, id) { if (!scrolling()) return goPage(i, f, id); return startScroll(i, f) }
function jumpTo(fraction) { const i = locate(fraction); return jump(i, sizes[i] ? clamp((fraction * total - starts[i]) / sizes[i], 0, .999) : 0) }
function layout() {
  gen++; loading = false; box.hidden = true; box.replaceChildren()
  W = stage.clientWidth; H = stage.clientHeight; M = Math.max(28, (W - 640) / 2); ver++; cpp = 0
}
async function openBook(b) {
  rec = b; busy = true; hide()
  $('#lib').hidden = true; $('#reader').hidden = false; $('#reader').classList.remove('show')
  $('#title').textContent = b.title; $('#num').textContent = 'Abrindo…'
  try {
    book = await makeBook(new File([b.file], 'livro.epub', { type: 'application/epub+zip' }))
    cache = new Map(); sizes = book.sections.map(s => s.linear === 'no' ? 0 : s.size); total = 0; starts = sizes.map(s => (total += s) - s)
    cur = sheet(); nxt = sheet(); stage.replaceChildren(cur, nxt, shade, curl); apply(false); layout()
    b.opened = Date.now()
    await (b.fraction ? jumpTo(b.fraction) : jump(0))
    busy = false
  } catch (err) { console.error(err); alert('Não consegui abrir este livro.'); close() }
}
function close() {
  hide(); gen++; box.hidden = true; box.replaceChildren(); stage.replaceChildren(); cur = nxt = null; busy = false
  $('#reader').hidden = true; $('#lib').hidden = false; save(rec).then(library)
}

// gestos
function tap(x) {
  if (sheets().some(s => !s.hidden)) return hide()
  if (!scrolling() && x < innerWidth * .3) turn(-1)
  else if (!scrolling() && x > innerWidth * .7) turn(1)
  else { $('#reader').classList.toggle('show'); title() }
}
let g
stage.onpointerdown = e => { if (!busy && cur) { g = { x: e.clientX, last: e.clientX, time: e.timeStamp, v: 0, t: 0 }; stage.setPointerCapture(e.pointerId) } }
stage.onpointermove = e => {
  if (!g) return
  const dx = e.clientX - g.x
  g.v = (e.clientX - g.last) / Math.max(1, e.timeStamp - g.time); g.last = e.clientX; g.time = e.timeStamp
  if (!g.d) {
    if (Math.abs(dx) < 8) return
    const G = g; G.d = dx < 0 ? 1 : -1; busy = true
    G.ready = begin(G.d).then(ok => { G.ok = ok; if (ok && g === G) paint(G.d, G.t); return ok })
  }
  g.t = clamp(-g.d * dx / W); if (g.ok) paint(g.d, g.t)
}
async function release(e) {
  const G = g; g = null
  if (!G) return
  if (!G.d) return e.type === 'pointerup' && tap(e.clientX)
  if (!await G.ready) return void (busy = false)
  const speed = -G.d * G.v, go = e.type === 'pointerup' && (speed > .3 || (G.t > .35 && speed > -.3))
  await run(G.d, G.t, go ? 1 : 0); finish(go)
}
stage.onpointerup = stage.onpointercancel = release
let acc = 0, locked, idle
addEventListener('wheel', e => {
  if ($('#reader').hidden || scrolling() || sheets().some(s => !s.hidden)) return
  clearTimeout(idle); idle = setTimeout(() => { acc = 0; locked = false }, 250)
  acc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
  if (!locked && Math.abs(acc) > 40) { locked = true; turn(Math.sign(acc)) }
}, { passive: true })
addEventListener('keydown', e => {
  if ($('#reader').hidden) return
  const d = ['ArrowRight', 'PageDown', ' '].includes(e.key) ? 1 : ['ArrowLeft', 'PageUp'].includes(e.key) ? -1 : 0
  if (d) { e.preventDefault(); turn(d) }
})
let resizing
addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => { if (cur) { const f = rec.fraction; layout(); jumpTo(f) } }, 250) })
$('#reader').addEventListener('click', e => { if (!e.target.closest('button,input,select,.sheet,#stage')) tap(e.clientX) })

// ajustes e índice
function apply(redraw = true) {
  const [bg, fg] = themes[prefs.theme]
  $('#reader').style.setProperty('--bg', bg); $('#reader').style.setProperty('--fg', fg)
  $('#dim').style.opacity = 1 - prefs.light; $('#light').style.setProperty('--p', (prefs.light - .3) / .7 * 100 + '%')
  for (const b of $('#themes').children) b.classList.toggle('on', b.textContent === prefs.theme)
  try { localStorage.setItem('prefs', JSON.stringify(prefs)) } catch {}
  if (redraw && cur) { const f = rec.fraction; layout(); jumpTo(f) }
}
for (const [name, [bg, fg, font]] of Object.entries(themes))
  $('#themes').append(el('button', { textContent: name, style: `background:${bg};color:${fg};font-family:${font}`, onclick: () => { prefs.theme = name; apply() } }))
function toc(items = [], depth = 0) {
  return items.flatMap(it => {
    const r = book.resolveHref(it.href), here = r?.index === cur.i
    return [el('button', { className: here ? 'on' : '', style: `display:flex;justify-content:space-between;padding-left:${10 + depth * 18}px`, onclick: () => {
      hide(); jump(r.index, 0, it.href.split('#')[1])
    } }, el('span', { textContent: it.label.trim() }), el('span', { textContent: r ? Math.floor(starts[r.index] / (cpp || 1500)) + 1 : '', style: 'opacity:.5;font-weight:400' })), ...toc(it.subitems || [], depth + 1)]
  })
}
$('#openToc').onclick = e => {
  const x = el('button', { className: 'round', textContent: '✕', style: 'width:44px', onclick: hide })
  const cover = el('button', { textContent: 'Capa', onclick: () => { hide(); jump(0) } })
  const has = book.toc?.some(i => /capa|cover/i.test(i.label))
  $('#toc').replaceChildren(el('div', { className: 'head' }, x, el('div', {}, rec.title, el('small', { textContent: 'Página ' + $('#num').textContent }))), ...(has ? [] : [cover]), ...toc(book.toc))
  show($('#toc'), $('#menu'))
}
$('#menu').onclick = () => sheets().every(s => s.hidden) ? show($('#pop'), $('#menu')) : hide()
$('#openOpt').onclick = () => show($('#options'), $('#menu'))
$('[data-close]').onclick = hide
$('#close').onclick = close
$('#smaller').onclick = () => { prefs.size = Math.max(13, prefs.size - 2); apply() }
$('#bigger').onclick = () => { prefs.size = Math.min(31, prefs.size + 2); apply() }
$('#turn').value = prefs.turn; $('#turn').onchange = e => { prefs.turn = e.target.value; apply() }
$('#light').value = prefs.light; $('#light').oninput = e => { prefs.light = +e.target.value; apply(false) }
$('#bar').onchange = e => jumpTo(+e.target.value)
apply(false); library()
for (const t of [stage, box]) t.addEventListener('click', e => { if (e.composedPath().some(n => n.localName === 'a')) e.preventDefault() })
