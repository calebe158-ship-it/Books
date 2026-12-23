import { makeBook } from 'https://cdn.jsdelivr.net/gh/johnfactotum/foliate-js@78914ae/view.js'
const $ = s => document.querySelector(s)
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }

const dbp = new Promise((ok, no) => {
  const r = indexedDB.open('leitor', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('books', { keyPath: 'id' })
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
})
const db = async (mode, fn) => {
  const t = (await dbp).transaction('books', mode), r = fn(t.objectStore('books'))
  return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error) })
}
const save = b => db('readwrite', s => s.put(b))
const text = x => !x ? '' : typeof x === 'string' ? x : Object.values(x)[0]

async function library() {
  const books = (await db('readonly', s => s.getAll())).sort((a, b) => b.opened - a.opened)
  $('#empty').hidden = !!books.length
  $('#grid').replaceChildren(...books.map(b => {
    const cover = b.cover ? el('img', { className: 'cover', src: URL.createObjectURL(b.cover), alt: b.title })
      : el('div', { className: 'cover' }, b.title)
    if (b.cover) cover.onload = () => URL.revokeObjectURL(cover.src)
    const more = el('button', { textContent: '•••', ariaLabel: 'Opções de ' + b.title, onclick: () => bookMenu(b) })
    const pct = b.done || b.fraction > .99 ? 'Concluído' : Math.round((b.fraction || 0) * 100) + '%'
    return el('div', {}, el('button', { onclick: () => open(b), style: 'width:100%' }, cover),
      el('div', { className: 'meta' }, el('span', { textContent: pct }), more))
  }))
}

$('#add').onclick = () => $('#file').click()
$('#file').onchange = async e => {
  for (const file of e.target.files) try {
    const book = await makeBook(file)
    await save({ id: crypto.randomUUID(), file, title: text(book.metadata?.title) || file.name,
      cover: await book.getCover?.(), opened: Date.now() })
    navigator.storage?.persist?.()
  } catch (err) { console.error(err); alert(`Não consegui abrir ${file.name}. Ele é um EPUB sem DRM?`) }
  e.target.value = ''; library()
}

const themes = {
  Original: ['#ffffff', '#000000', '-apple-system, sans-serif', 400, 1.45], Silencioso: ['#4a4a4c', '#c7c7cc', 'ui-serif, serif', 400, 1.6],
  Papel: ['#ededed', '#1d1d1d', 'Charter, Georgia, serif', 400, 1.65], Negrito: ['#ffffff', '#000000', '-apple-system, sans-serif', 700, 1.55],
  Relaxante: ['#f1e2c8', '#33261a', 'ui-serif, serif', 400, 1.55], Foco: ['#fffcf2', '#14120a', "'Avenir Next', sans-serif", 400, 1.8],
}
let prefs = { theme: 'Relaxante', size: 19, turn: 'slide', light: 1 }
try { Object.assign(prefs, JSON.parse(localStorage.getItem('prefs'))) } catch {}
let view, current

function apply() {
  const [bg, fg, font, weight, lh] = themes[prefs.theme]
  $('#reader').style.setProperty('--bg', bg); $('#reader').style.setProperty('--fg', fg)
  $('#dim').style.opacity = 1 - prefs.light
  for (const b of $('#themes').children) b.classList.toggle('on', b.textContent === prefs.theme)
  try { localStorage.setItem('prefs', JSON.stringify(prefs)) } catch {}
  Object.assign($('#scroll').style, { fontFamily: font, fontWeight: weight, fontSize: prefs.size + 'px', lineHeight: lh })
  if (!view?.renderer) return
  const r = view.renderer
  r.setAttribute('flow', 'paginated')
  r.toggleAttribute('animated', prefs.turn === 'slide')
  r.setStyles?.(`html{color:${fg}!important;font-size:${prefs.size}px!important}
    html,body{background:transparent!important}
    body,body *{color:inherit!important;font-family:${font}!important;font-weight:${weight === 700 ? 700 : 'inherit'}}
    p,li,blockquote{line-height:${lh}!important;-webkit-hyphens:auto;hyphens:auto}
    img,svg{max-width:100%}`)
}
for (const [name, [bg, fg, font]] of Object.entries(themes))
  $('#themes').append(el('button', { textContent: name, style: `background:${bg};color:${fg};font-family:${font}`,
    onclick: () => { prefs.theme = name; apply() } }))

let busy, last = 0
const scrolling = () => prefs.turn === 'scroll'
async function turn(dir) {
  if (scrolling()) return box.scrollBy({ top: dir * box.clientHeight * .9, behavior: 'smooth' })
  if (busy || !view?.renderer || Date.now() - last < 350) return
  busy = true
  const go = () => dir < 0 ? view.prev() : view.next()
  try {
    if (prefs.turn !== 'slide' && document.startViewTransition) {
      const c = document.documentElement.classList
      c.remove('flip', 'back'); if (prefs.turn === 'curl') c.add(dir > 0 ? 'flip' : 'back')
      await document.startViewTransition(go).finished
    } else await go()
  } finally { busy = false; last = Date.now() }
}
const sheets = () => [$('#pop'), $('#options'), $('#toc')]
function tap(x) {
  if (sheets().some(s => !s.hidden)) return sheets().forEach(s => s.hidden = true)
  if (x < innerWidth * .33) turn(-1)
  else if (x > innerWidth * .67) turn(1)
  else { $('#reader').classList.toggle('show'); label() }
}
let location_
function label() {
  if (!location_) return
  const { fraction, location, cfi } = location_
  $('#num').textContent = `${location.current + 1} de ${location.total}`
  $('#bar').value = fraction; $('#bar').style.setProperty('--p', fraction * 100 + '%')
  const r = view.renderer, left = Math.max(0, r.pages - 2 - r.page)
  $('#title').textContent = !$('#reader').classList.contains('show') || prefs.turn === 'scroll' ? current.title
    : left === 1 ? '1 página restante no capítulo' : `${left} páginas restantes no capítulo`
}

async function open(book) {
  current = book; location_ = null
  $('#lib').hidden = true; $('#reader').hidden = false
  $('#reader').classList.remove('show'); $('#title').textContent = book.title; $('#num').textContent = 'Abrindo…'
  view = document.createElement('foliate-view')
  $('#stage').replaceChildren(view)
  view.addEventListener('load', ({ detail: { doc } }) => { listen(doc); doc.addEventListener('click', e => {
    if (e.target.closest('a[href]')) return
    const left = doc.defaultView.frameElement?.getBoundingClientRect().left || 0
    tap(((left + e.clientX) % innerWidth + innerWidth) % innerWidth)
  }) })
  view.addEventListener('relocate', ({ detail }) => {
    if (scrolling()) return
    location_ = detail; label()
    Object.assign(current, { cfi: detail.cfi, fraction: detail.fraction }); save(current)
  })
  try {
    await view.open(new File([book.file], 'livro.epub', { type: 'application/epub+zip' }))
    view.renderer.setAttribute('max-column-count', '1')
    view.renderer.setAttribute('margin', '0px')
    apply()
    book.opened = Date.now()
    measure()
    if (book.cfi) await view.init({ lastLocation: book.cfi })
    else if (book.fraction) await view.goToFraction(book.fraction)
    else await view.goTo(0)
    if (scrolling()) await (book.fraction ? startScroll(book.fraction) : startScroll(0, 0))
  } catch (err) { console.error(err); alert('Não consegui abrir este livro.'); close() }
}
function close() {
  stopScroll(); view?.close(); view?.remove(); view = null
  sheets().forEach(s => s.hidden = true)
  $('#reader').hidden = true; $('#lib').hidden = false; library()
}

function toc(items = [], depth = 0) {
  return items.flatMap(i => [el('button', { textContent: i.label.trim(),
    className: i.href === location_?.tocItem?.href ? 'on' : '', style: `padding-left:${10 + depth * 18}px`,
    onclick: () => { $('#toc').hidden = true; go(i.href) } }), ...toc(i.subitems || [], depth + 1)])
}
$('#close').onclick = close
$('#menu').onclick = () => { const show = sheets().every(s => s.hidden); sheets().forEach(s => s.hidden = true); $('#pop').hidden = !show }
$('#openOpt').onclick = () => { $('#pop').hidden = true; $('#options').hidden = false }
$('[data-close]').onclick = () => $('#options').hidden = true
$('#openToc').onclick = () => {
  $('#pop').hidden = true; const x = el('button', { className: 'round', textContent: '✕', style: 'width:44px', onclick: () => $('#toc').hidden = true })
  const page = el('small', { textContent: 'Página ' + $('#num').textContent })
  const cover = el('button', { textContent: 'Capa', onclick: () => { $('#toc').hidden = true; scrolling() ? startScroll(0, 0) : view.goTo(0) } })
  $('#toc').replaceChildren(el('div', { className: 'head' }, x, el('div', {}, current.title, page)), ...(view.book.toc?.some(i => /capa|cover/i.test(i.label)) ? [] : [cover]), ...toc(view.book.toc)); $('#toc').hidden = false
  $('#toc .on')?.scrollIntoView({ block: 'center' })
}
$('#smaller').onclick = () => { prefs.size = Math.max(13, prefs.size - 2); apply() }
$('#bigger').onclick = () => { prefs.size = Math.min(31, prefs.size + 2); apply() }
$('#turn').value = prefs.turn; $('#turn').onchange = e => {
  const was = scrolling(); prefs.turn = e.target.value; apply()
  if (view?.renderer && was !== scrolling()) {
    const f = location_?.fraction || 0
    if (scrolling()) startScroll(f); else { stopScroll(); view.goToFraction(f) }
  }
}
$('#light').value = prefs.light; $('#light').oninput = e => { prefs.light = +e.target.value; apply() }
$('#bar').onchange = e => scrolling() ? startScroll(+e.target.value) : view.goToFraction(+e.target.value)
const paint = () => $('#light').style.setProperty('--p', (prefs.light - .3) / .7 * 100 + '%')
$('#light').addEventListener('input', paint); paint()

let acc = 0, locked = false, idle
function wheel(e) {
  if (scrolling() || !view?.renderer || sheets().some(s => !s.hidden)) return
  clearTimeout(idle); idle = setTimeout(() => { acc = 0; locked = false }, 350)
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
  acc += d
  if (!locked && Math.abs(acc) > 50) { locked = true; turn(Math.sign(acc)); acc = 0 }
}
function key(e) {
  if ($('#reader').hidden) return
  const d = ['ArrowRight', 'PageDown', ' '].includes(e.key) ? 1 : ['ArrowLeft', 'PageUp'].includes(e.key) ? -1 : 0
  if (d) { e.preventDefault(); turn(d) }
}
function listen(t) {
  t.addEventListener('wheel', wheel, { passive: true })
  t.addEventListener('keydown', key)

}
listen(document)
$('#reader').addEventListener('click', e => { if (!e.target.closest('button,input,select,.sheet')) tap(e.clientX) })
const box = $('#scroll')
let sizes, starts, total, lo, hi, loading, gen = 0, saver
function measure() {
  sizes = view.book.sections.map(s => s.linear === 'no' ? 0 : s.size)
  total = 0; starts = sizes.map(s => (total += s) - s)
}
async function chapter(i) {
  const blob = await (await fetch(await view.book.sections[i].load())).blob()
  const doc = new DOMParser().parseFromString(await blob.text(), blob.type.includes('xhtml') ? 'application/xhtml+xml' : 'text/html')
  const a = el('article'); a.dataset.i = i
  a.append(...[...doc.querySelector('body').childNodes].map(n => document.importNode(n, true)))
  a.querySelectorAll('script,style,link').forEach(n => n.remove())
  return a
}
async function startScroll(f, index) {
  const g = ++gen, i = index ?? Math.max(0, sizes.findLastIndex((s, k) => s && starts[k] <= f * total))
  loading = true
  const a = await chapter(i); if (g !== gen) return
  box.hidden = false; box.replaceChildren(a); lo = hi = i
  box.scrollTop = index == null && sizes[i] ? (f * total - starts[i]) / sizes[i] * a.offsetHeight : 0
  loading = false; track(); fill()
}
async function fill() {
  if (loading || box.hidden) return
  const g = gen; loading = true
  while (hi < sizes.length - 1 && box.scrollHeight - box.scrollTop < box.clientHeight * 3) {
    const a = await chapter(hi + 1); if (g !== gen) return
    box.append(a); hi++
  }
  if (lo > 0 && box.scrollTop < box.clientHeight) {
    const a = await chapter(lo - 1); if (g !== gen) return
    const h = box.scrollHeight; box.prepend(a); box.scrollTop += box.scrollHeight - h; lo--
  }
  loading = false
}
function track() {
  const top = box.scrollTop, a = [...box.children].findLast(a => a.offsetTop <= top + 1) || box.firstChild
  if (!a) return
  const i = +a.dataset.i, fraction = (starts[i] + sizes[i] * Math.min(1, Math.max(0, (top - a.offsetTop) / a.offsetHeight))) / total
  location_ = { fraction, location: { current: Math.floor(fraction * total / 1500), total: Math.ceil(total / 1500) } }
  label(); Object.assign(current, { fraction, cfi: null })
  clearTimeout(saver); const b = current; saver = setTimeout(() => save(b), 400)
}
function stopScroll() { gen++; loading = false; box.hidden = true; box.replaceChildren() }
function go(href) { scrolling() ? startScroll(0, view.book.resolveHref(href).index) : view.goTo(href) }
box.onscroll = () => { track(); fill() }
box.onclick = e => { if (e.target.closest('a')) e.preventDefault() }

function bookMenu(b) {
  const m = $('#bookmenu'), end = () => { m.hidden = true; library() }
  m.hidden = false; $('#bname').textContent = b.title
  $('#done').textContent = b.done ? 'Marcar como não concluído' : 'Marcar como concluído'
  $('#done').onclick = async () => { b.done = !b.done; await save(b); end() }
  $('#rename').onclick = async () => { const t = prompt('Novo nome', b.title)?.trim(); if (t) { b.title = t; await save(b); end() } }
  $('#remove').onclick = async () => { if (confirm(`Remover “${b.title}”?`)) { await db('readwrite', s => s.delete(b.id)); end() } }
  $('#cancel').onclick = end
}
apply(); library()
