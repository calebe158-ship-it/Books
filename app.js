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
    const more = el('button', { textContent: '•••', ariaLabel: 'Apagar ' + b.title, onclick: async () => {
      if (confirm(`Apagar “${b.title}”?`)) { await db('readwrite', s => s.delete(b.id)); library() }
    } })
    const pct = b.fraction > .99 ? 'Concluído' : Math.round((b.fraction || 0) * 100) + '%'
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
  Original: ['#ffffff', '#000000', '-apple-system, sans-serif'], Silencioso: ['#4a4a4c', '#c7c7cc', 'ui-serif, serif'],
  Papel: ['#ededed', '#1d1d1d', 'ui-serif, serif'], Negrito: ['#ffffff', '#000000', '-apple-system, sans-serif', 700],
  Relaxante: ['#f1e2c8', '#33261a', 'ui-serif, serif'], Foco: ['#fffcf2', '#14120a', '-apple-system, sans-serif'],
}
let prefs = { theme: 'Relaxante', size: 19, turn: 'slide', light: 1 }
try { Object.assign(prefs, JSON.parse(localStorage.getItem('prefs'))) } catch {}
let view, current

function apply() {
  const [bg, fg, font, weight = 400] = themes[prefs.theme]
  $('#reader').style.setProperty('--bg', bg); $('#reader').style.setProperty('--fg', fg)
  $('#dim').style.opacity = 1 - prefs.light
  for (const b of $('#themes').children) b.classList.toggle('on', b.textContent === prefs.theme)
  try { localStorage.setItem('prefs', JSON.stringify(prefs)) } catch {}
  if (!view?.renderer) return
  const r = view.renderer
  r.setAttribute('flow', prefs.turn === 'scroll' ? 'scrolled' : 'paginated')
  r.toggleAttribute('animated', prefs.turn === 'slide')
  r.setStyles?.(`html{color:${fg}!important;font-size:${prefs.size}px!important}
    html,body{background:transparent!important}
    body,body *{color:inherit!important;font-family:${font}!important;font-weight:${weight === 700 ? 700 : 'inherit'}}
    p,li,blockquote{line-height:1.55!important;-webkit-hyphens:auto;hyphens:auto}
    img,svg{max-width:100%}`)
}
for (const [name, [bg, fg, font]] of Object.entries(themes))
  $('#themes').append(el('button', { textContent: name, style: `background:${bg};color:${fg};font-family:${font}`,
    onclick: () => { prefs.theme = name; apply() } }))

let busy
async function turn(dir) {
  if (busy || !view?.renderer) return
  busy = true
  if (prefs.turn === 'fade') view.style.opacity = 0
  await (dir < 0 ? view.prev() : view.next())
  view.style.opacity = 1; busy = false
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
    location_ = detail; label()
    Object.assign(current, { cfi: detail.cfi, fraction: detail.fraction }); save(current)
  })
  try {
    await view.open(new File([book.file], 'livro.epub', { type: 'application/epub+zip' }))
    view.renderer.setAttribute('max-column-count', '1')
    view.renderer.setAttribute('margin', '0px')
    apply()
    book.opened = Date.now()
    if (book.cfi) await view.init({ lastLocation: book.cfi })
    else await view.goTo(0)
  } catch (err) { console.error(err); alert('Não consegui abrir este livro.'); close() }
}
function close() {
  view?.close(); view?.remove(); view = null
  sheets().forEach(s => s.hidden = true)
  $('#reader').hidden = true; $('#lib').hidden = false; library()
}

function toc(items = [], depth = 0) {
  return items.flatMap(i => [el('button', { textContent: i.label.trim(),
    className: i.href === location_?.tocItem?.href ? 'on' : '', style: `padding-left:${10 + depth * 18}px`,
    onclick: () => { $('#toc').hidden = true; view.goTo(i.href) } }), ...toc(i.subitems || [], depth + 1)])
}
$('#close').onclick = close
$('#menu').onclick = () => { const show = sheets().every(s => s.hidden); sheets().forEach(s => s.hidden = true); $('#pop').hidden = !show }
$('#openOpt').onclick = () => { $('#pop').hidden = true; $('#options').hidden = false }
$('[data-close]').onclick = () => $('#options').hidden = true
$('#openToc').onclick = () => {
  $('#pop').hidden = true; const x = el('button', { className: 'round', textContent: '✕', style: 'width:44px', onclick: () => $('#toc').hidden = true })
  const page = el('small', { textContent: 'Página ' + $('#num').textContent })
  const cover = el('button', { textContent: 'Capa', onclick: () => { $('#toc').hidden = true; view.goTo(0) } })
  $('#toc').replaceChildren(el('div', { className: 'head' }, x, el('div', {}, current.title, page)), cover, ...toc(view.book.toc)); $('#toc').hidden = false
  $('#toc .on')?.scrollIntoView({ block: 'center' })
}
$('#smaller').onclick = () => { prefs.size = Math.max(13, prefs.size - 2); apply() }
$('#bigger').onclick = () => { prefs.size = Math.min(31, prefs.size + 2); apply() }
$('#turn').value = prefs.turn; $('#turn').onchange = e => { prefs.turn = e.target.value; apply() }
$('#light').value = prefs.light; $('#light').oninput = e => { prefs.light = +e.target.value; apply() }
$('#bar').onchange = e => view.goToFraction(+e.target.value)
const paint = () => $('#light').style.setProperty('--p', (prefs.light - .3) / .7 * 100 + '%')
$('#light').addEventListener('input', paint); paint()

let acc = 0, locked = false, idle, startY
const atEdge = d => d > 0 ? view.renderer.viewSize - view.renderer.end <= 2 : view.renderer.start <= 2
function wheel(e) {
  if (!view?.renderer || sheets().some(s => !s.hidden)) return
  clearTimeout(idle); idle = setTimeout(() => { acc = 0; locked = false }, 220)
  const scroll = prefs.turn === 'scroll'
  const d = !scroll && Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
  if (scroll && !atEdge(d)) return void (acc = 0)
  acc += d
  if (!locked && Math.abs(acc) > (scroll ? 150 : 50)) { locked = true; turn(Math.sign(acc)); acc = 0 }
}
function key(e) {
  if ($('#reader').hidden) return
  const d = ['ArrowRight', 'PageDown', ' '].includes(e.key) ? 1 : ['ArrowLeft', 'PageUp'].includes(e.key) ? -1 : 0
  if (d) { e.preventDefault(); turn(d) }
}
function listen(t) {
  t.addEventListener('wheel', wheel, { passive: true })
  t.addEventListener('keydown', key)
  t.addEventListener('touchstart', e => startY = e.touches[0].screenY, { passive: true })
  t.addEventListener('touchend', e => {
    const d = startY - e.changedTouches[0].screenY
    if (prefs.turn === 'scroll' && view?.renderer && Math.abs(d) > 60 && atEdge(d)) turn(Math.sign(d))
  })
}
listen(document)
$('#reader').addEventListener('click', e => { if (!e.target.closest('button,input,select,.sheet')) tap(e.clientX) })
apply(); library()
