import { makeBook } from 'https://cdn.jsdelivr.net/gh/johnfactotum/foliate-js@78914ae/view.js'

// =========================================================
// Utilitários base e persistência (IndexedDB + localStorage)
// =========================================================
const $ = s => document.querySelector(s)
const $$ = s => [...document.querySelectorAll(s)]
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null) continue
    if (k === 'style' && typeof v === 'string') e.style.cssText = v
    else if (k === 'className') e.className = v
    else if (k === 'dataset') Object.assign(e.dataset, v)
    else if (k.startsWith('on') && typeof v === 'function') e[k] = v
    else if (k === 'ariaLabel') e.setAttribute('aria-label', v)
    else if (k === 'role') e.setAttribute('role', v)
    else e[k] = v
  }
  e.append(...kids)
  return e
}
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const cubicOut = t => 1 - Math.pow(1 - t, 3)
const cubicBezierEase = (p1x, p1y, p2x, p2y) => t => {
  let u = t
  for (let i = 0; i < 5; i++) {
    const x = 3 * (1 - u) * (1 - u) * u * p1x + 3 * (1 - u) * u * u * p2x + u * u * u - t
    const dx = 3 * (1 - u) * (1 - u) * p1x + 6 * (1 - u) * u * (p2x - p1x) + 3 * u * u * (1 - p2x)
    if (Math.abs(dx) < 1e-5) break
    u = clamp(u - x / dx)
  }
  return 3 * (1 - u) * (1 - u) * u * p1y + 3 * (1 - u) * u * u * p2y + u * u * u
}
const easeCurlOut = cubicBezierEase(0.22, 1, 0.36, 1)
const easeFadeOut = cubicBezierEase(0.4, 0, 1, 1)
const easeFadeIn = cubicBezierEase(0, 0, 0.2, 1)

const textOf = x => !x ? '' : typeof x === 'string' ? x : Object.values(x).find(Boolean) || ''
const authorOf = meta => {
  const a = meta?.author
  if (!a) return ''
  const arr = Array.isArray(a) ? a : [a]
  return arr.map(x => typeof x === 'string' ? x : textOf(x?.name || x)).filter(Boolean).join(', ')
}
const hexToRgb = hex => {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16)
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`
}

const dbp = new Promise((ok, no) => {
  const r = indexedDB.open('leitor', 1)
  r.onupgradeneeded = () => {
    if (!r.result.objectStoreNames.contains('books')) {
      r.result.createObjectStore('books', { keyPath: 'id' })
    }
  }
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
const db = async (mode, fn) => {
  const t = (await dbp).transaction('books', mode)
  const r = fn(t.objectStore('books'))
  return new Promise((ok, no) => {
    t.oncomplete = () => ok(r?.result)
    t.onerror = t.onabort = () => no(t.error)
  })
}
// ArrayBuffer em vez de Blob: o Safari pode perder um Blob regravado no IndexedDB
let pendBook, pendT
const flushBook = () => { clearTimeout(pendT); if (pendBook) writeBook(pendBook); pendBook = null }
const saveBook = b => {
  if (!document.body.classList.contains('reading')) return writeBook(b)
  clearTimeout(pendT); pendBook = b; pendT = setTimeout(flushBook, 2000)
  return Promise.resolve()
}
const writeBook = async b => {
  if (b.file instanceof Blob) b.file = await b.file.arrayBuffer()
  return db('readwrite', s => s.put(b))
}
const deleteBook = id => db('readwrite', s => s.delete(id))
const getAllBooks = () => db('readonly', s => s.getAll())

// =========================================================
// Temas, fontes locais e preferências
// =========================================================
const LOCAL_FONTS = [
  ['Original', ''],
  ['Athelas', '"Athelas", Georgia, serif'],
  ['Avenir Next', '"Avenir Next", -apple-system, sans-serif'],
  ['Canela', '"Canela", "Iowan Old Style", Georgia, serif'],
  ['Charter', '"Charter", "Palatino", Georgia, serif'],
  ['Georgia', 'Georgia, serif'],
  ['Iowan Old Style', '"Iowan Old Style", Georgia, serif'],
  ['Palatino', '"Palatino", Georgia, serif'],
  ['San Francisco', '-apple-system, "SF Pro Text", sans-serif'],
  ['New York', '"New York", Georgia, serif'],
  ['Seravek', '"Seravek", -apple-system, sans-serif'],
  ['Times New Roman', '"Times New Roman", Times, serif'],
]

const THEMES = {
  Original: {
    font: '"New York", Georgia, serif', weight: 400, headingWeight: 700, lh: 1.48,
    margin: 24, ls: 0, ws: 0, forceDark: false,
    light: { bg: '#FFFFFF', fg: '#111111', curl: '#FAF9F6', card: '#FFFFFF', cardFg: '#111111' },
    dark:  { bg: '#000000', fg: '#E5E5E7', curl: '#2A2A2D', card: '#2C2C2E', cardFg: '#F2F2F7' },
  },
  Silencioso: {
    font: '"New York", "Iowan Old Style", Georgia, serif', weight: 400, headingWeight: 700, lh: 1.50,
    margin: 24, ls: 0, ws: 0, forceDark: true,
    light: { bg: '#4A4A4E', fg: '#DCDCE0', curl: '#2A2A2D', card: '#5E5E62', cardFg: 'rgba(255,255,255,0.72)', labelFg: 'rgba(255,255,255,0.85)' },
    dark:  { bg: '#1C1C1E', fg: '#B8B8BE', curl: '#2A2A2D', card: '#1C1C1E', cardFg: '#DCDCE0' },
  },
  Papel: {
    font: '"Charter", "Palatino", Georgia, serif', weight: 400, headingWeight: 700, lh: 1.48,
    margin: 24, ls: 0, ws: 0, forceDark: false,
    light: { bg: '#ECECEE', fg: '#1E1E20', curl: '#EFEFF1', card: '#ECECEE', cardFg: '#1E1E20' },
    dark:  { bg: '#232326', fg: '#DCDCE0', curl: '#2A2A2D', card: '#323236', cardFg: '#E5E5EA' },
  },
  Negrito: {
    font: '-apple-system, "SF Pro Text", "Avenir Next", sans-serif', weight: 600, headingWeight: 700, lh: 1.44,
    margin: 24, ls: -0.01, ws: 0, forceDark: false,
    light: { bg: '#FFFFFF', fg: '#000000', curl: '#FAF9F6', card: '#FFFFFF', cardFg: '#000000' },
    dark:  { bg: '#0A0A0A', fg: '#F2F2F4', curl: '#2A2A2D', card: '#262629', cardFg: '#FFFFFF' },
  },
  Relaxante: {
    font: '"Canela", "Iowan Old Style", "Palatino", Georgia, serif', weight: 400, headingWeight: 700, lh: 1.55,
    margin: 24, ls: 0, ws: 0, forceDark: false,
    light: { bg: '#F3EAD8', fg: '#382F24', curl: '#F5ECDA', card: '#F3EAD8', cardFg: '#382F24' },
    dark:  { bg: '#28241E', fg: '#D5CBB8', curl: '#2A2A2D', card: '#3A332A', cardFg: '#EFE6D5' },
  },
  Foco: {
    font: '"Athelas", "Avenir Next", Georgia, serif', weight: 400, headingWeight: 700, lh: 1.66,
    margin: 30, ls: 0, ws: 0.04, forceDark: false,
    light: { bg: '#FBF7EE', fg: '#1E1C18', curl: '#FCF8F0', card: '#FBF7EE', cardFg: '#1E1C18' },
    dark:  { bg: '#22201C', fg: '#DDD7CC', curl: '#2A2A2D', card: '#33302A', cardFg: '#EAE4D9' },
  },
}

const DEFAULT_PREFS = {
  theme: 'Relaxante',
  appearance: 'system', // light | dark | system | ambient
  size: 19,
  turn: 'curl', // slide | curl | fade | scroll
  light: 1,
  view: 'grid', // grid | list
  sort: 'recent', // recent | title | author | manual
  collections: ['Quero Ler'],
  recentSearches: [],
  guideEnabled: false,
  guideIntensity: 'medium', // high | medium | low | none
  guideY: 0.45,
  custom: {}, // per-theme overrides
}

let prefs = structuredClone(DEFAULT_PREFS)
try {
  const saved = JSON.parse(localStorage.getItem('prefs') || 'null')
  if (saved && typeof saved === 'object') {
    prefs = { ...structuredClone(DEFAULT_PREFS), ...saved }
    if (!THEMES[prefs.theme]) prefs.theme = 'Relaxante'
    if (!Array.isArray(prefs.collections)) prefs.collections = ['Quero Ler']
    if (!Array.isArray(prefs.recentSearches)) prefs.recentSearches = []
    if (!prefs.custom || typeof prefs.custom !== 'object') prefs.custom = {}
    if (!['slide', 'curl', 'fade', 'scroll'].includes(prefs.turn)) prefs.turn = 'curl'
    if (!['light', 'dark', 'system', 'ambient'].includes(prefs.appearance)) prefs.appearance = 'system'
    prefs.light = clamp(Number(prefs.light) || 1, 0.38, 1)
  }
} catch {}
const savePrefs = () => { try { localStorage.setItem('prefs', JSON.stringify(prefs)) } catch {} }

const sysDarkMQ = window.matchMedia?.('(prefers-color-scheme: dark)')
let ambientIsDark = null
function initAmbientSensor() {
  try {
    if ('AmbientLightSensor' in window) {
      const sensor = new window.AmbientLightSensor()
      sensor.addEventListener('reading', () => {
        ambientIsDark = sensor.illuminance < 40
        if (prefs.appearance === 'ambient') applyTheme(false)
      })
      sensor.start()
    }
  } catch {}
}
initAmbientSensor()
sysDarkMQ?.addEventListener?.('change', () => {
  if (prefs.appearance === 'system' || prefs.appearance === 'ambient') applyTheme(false)
})

function resolveAppearanceDark() {
  if (prefs.appearance === 'dark') return true
  if (prefs.appearance === 'light') return false
  if (prefs.appearance === 'ambient') {
    if (ambientIsDark !== null) return ambientIsDark
    const h = new Date().getHours()
    return h >= 19 || h < 6 || !!sysDarkMQ?.matches
  }
  return !!sysDarkMQ?.matches
}
function isDarkUI() {
  return THEMES[prefs.theme].forceDark || resolveAppearanceDark()
}
function activeThemeSpec(name = prefs.theme) {
  const base = THEMES[name] || THEMES.Relaxante
  const ov = prefs.custom[name] || {}
  const dark = base.forceDark || resolveAppearanceDark()
  const pal = dark ? base.dark : base.light
  const fontObj = ov.fontName ? LOCAL_FONTS.find(f => f[0] === ov.fontName) : null
  const font = (fontObj && fontObj[1]) ? fontObj[1] : base.font
  const weight = ov.bold ? Math.max(600, base.weight) : base.weight
  const access = !!ov.access
  const lh = access && typeof ov.lh === 'number' ? ov.lh : base.lh
  const cs = access && typeof ov.cs === 'number' ? ov.cs / 100 : base.ls // em
  const ws = access && typeof ov.ws === 'number' ? ov.ws / 100 : base.ws // em
  const mgPct = access && typeof ov.mg === 'number' ? ov.mg : 0
  const baseMargin = Math.max(12, Math.round(base.margin * (1 + mgPct / 100)))
  const cols = ov.cols || 'auto' // auto | '1' | '2'
  const justify = ov.justify !== undefined ? !!ov.justify : false
  return { name, base, pal, dark, font, weight, headingWeight: base.headingWeight, lh, cs, ws, baseMargin, mgPct, cols, justify }
}
const isScrolling = () => prefs.turn === 'scroll'

// =========================================================
// SVG helpers (ícones limpos, zero dependência externa)
// =========================================================
const iconCheck = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`
const iconShare = () => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>`
const iconWant = () => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`
const iconFolder = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`
const iconList = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>`
const iconGrid = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>`
const iconSearch = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`
const iconGuide = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M3 12h18M3 18h18"/><rect x="2" y="9" width="20" height="6" rx="1.5" fill="currentColor" opacity=".18"/></svg>`
const iconTrash = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`
const iconEdit = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`
const iconDownload = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>`
const iconDoneCircle = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>`
const iconChevron = () => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`
const iconPlus = () => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`

function popItem(label, opts = {}) {
  const b = el('button', {
    className: 'pop-item' + (opts.danger ? ' danger' : ''),
    type: 'button',
    role: 'menuitem',
    onclick: opts.onclick,
  })
  const left = el('span', { className: 'ico-left' })
  if (opts.icon) {
    const ic = document.createElement('span')
    ic.innerHTML = opts.icon
    ic.style.display = 'inline-flex'
    left.append(ic)
  }
  left.append(el('span', { textContent: label }))
  b.append(left)
  if (opts.checked) {
    const ck = document.createElement('span')
    ck.className = 'pop-check'
    ck.innerHTML = iconCheck()
    b.append(ck)
  }
  return b
}

// =========================================================
// Reação física ao toque (Liquid Glass + touch sem :hover grudado)
// =========================================================
let activePressEl = null
let activeTouchEl = null
let touchStartY = 0
function clearTouch() {
  if (activePressEl) { activePressEl.classList.remove('is-pressed'); activePressEl = null }
  if (activeTouchEl) { activeTouchEl.classList.remove('is-touching'); activeTouchEl = null }
}
document.addEventListener('pointerdown', e => {
  const g = e.target.closest?.('.glass-btn, .glass, .pressable, #tabbar button')
  if (g) {
    const r = g.getBoundingClientRect()
    g.style.setProperty('--tx', `${e.clientX - r.left}px`)
    g.style.setProperty('--ty', `${e.clientY - r.top}px`)
    g.classList.add('is-pressed')
    activePressEl = g
  }
  const t = e.target.closest?.('.pop-item, .pop-shortcut, .toc-row, .opt-cap button, .book-more, .solid-hdr-btn, .opt-customize, .search-row')
  if (t) {
    touchStartY = e.clientY
    t.classList.add('is-touching')
    activeTouchEl = t
  }
}, { passive: true })
document.addEventListener('pointermove', e => {
  if (activeTouchEl && Math.abs(e.clientY - touchStartY) > 8) {
    activeTouchEl.classList.remove('is-touching')
    activeTouchEl = null
  }
}, { passive: true })
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
  document.addEventListener(ev, clearTouch, { passive: true })
}
document.addEventListener('scroll', clearTouch, { capture: true, passive: true })

// Sliders: .is-dragging apenas enquanto o dedo está arrastando
function bindSliderDrag(input) {
  const syncFill = () => {
    const min = parseFloat(input.min) || 0
    const max = parseFloat(input.max) || 1
    const val = parseFloat(input.value) || 0
    input.style.setProperty('--p', `${clamp((val - min) / (max - min)) * 100}%`)
  }
  const onStart = () => input.classList.add('is-dragging')
  const onEnd = () => input.classList.remove('is-dragging')
  input.addEventListener('pointerdown', onStart, { passive: true })
  input.addEventListener('pointerup', onEnd, { passive: true })
  input.addEventListener('pointercancel', onEnd, { passive: true })
  input.addEventListener('blur', onEnd, { passive: true })
  input.addEventListener('input', syncFill)
  syncFill()
  return syncFill
}
const syncLightFill = bindSliderDrag($('#light'))
const syncBarFill = bindSliderDrag($('#bar'))
const syncCustLh = bindSliderDrag($('#custLh'))
const syncCustCs = bindSliderDrag($('#custCs'))
const syncCustWs = bindSliderDrag($('#custWs'))
const syncCustMg = bindSliderDrag($('#custMg'))

// =========================================================
// Toast Liquid Glass
// =========================================================
let toastTimer = null
function hideToast() {
  clearTimeout(toastTimer)
  toastTimer = null
  $('#toast').classList.remove('show')
}
function showToast(msg) {
  const t = $('#toast')
  t.textContent = msg
  t.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => t.classList.remove('show'), 1400)
}

// =========================================================
// Modal Liquid Glass customizado (sem prompt/confirm nativos)
// =========================================================
let modalResolver = null
function closeModal(val = null) {
  const bd = $('#modalBackdrop')
  bd.classList.remove('open')
  setTimeout(() => { if (!bd.classList.contains('open')) bd.hidden = true }, 180)
  if (modalResolver) { const r = modalResolver; modalResolver = null; r(val) }
}
function openModalPrompt({ title, msg = '', placeholder = '', value = '', okLabel = 'Salvar', chips = [] }) {
  return new Promise(resolve => {
    modalResolver = resolve
    const bd = $('#modalBackdrop'), inp = $('#modalInput'), msgEl = $('#modalMsg'), chipsEl = $('#modalChips'), okBtn = $('#modalOk')
    $('#modalTitle').textContent = title
    msgEl.textContent = msg
    msgEl.hidden = !msg
    inp.hidden = false
    inp.value = value
    inp.placeholder = placeholder
    chipsEl.replaceChildren(...chips.map(c => el('button', { type: 'button', textContent: c, onclick: () => { inp.value = c; inp.focus() } })))
    chipsEl.hidden = !chips.length
    okBtn.className = 'primary'
    okBtn.textContent = okLabel
    bd.hidden = false
    void bd.offsetWidth
    bd.classList.add('open')
    setTimeout(() => { inp.focus(); inp.select() }, 80)
  })
}
function openModalConfirm({ title, msg = '', okLabel = 'Remover', danger = true }) {
  return new Promise(resolve => {
    modalResolver = resolve
    const bd = $('#modalBackdrop'), msgEl = $('#modalMsg'), okBtn = $('#modalOk')
    $('#modalTitle').textContent = title
    msgEl.textContent = msg
    msgEl.hidden = !msg
    $('#modalInput').hidden = true
    $('#modalChips').hidden = true
    okBtn.className = danger ? 'danger' : 'primary'
    okBtn.textContent = okLabel
    bd.hidden = false
    void bd.offsetWidth
    bd.classList.add('open')
  })
}
$('#modalCancel').onclick = () => closeModal(null)
$('#modalOk').onclick = () => {
  const inp = $('#modalInput')
  closeModal(inp.hidden ? true : inp.value.trim())
}
$('#modalInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); $('#modalOk').click() }
  else if (e.key === 'Escape') { e.preventDefault(); closeModal(null) }
})
$('#modalBackdrop').addEventListener('click', e => {
  if (e.target === $('#modalBackdrop')) closeModal(null)
})

// =========================================================
// Gerenciador de popovers Liquid Glass (sem bolha preta / ghosting)
// =========================================================
const ALL_POPS = ['#libMenuPop', '#collectionsPop', '#bookPop', '#readerPop', '#turnPop', '#appearPop', '#colsPop']
let openPopEl = null
let openPopAnchor = null

function closePopovers(instant = false) {
  for (const sel of ALL_POPS) {
    const p = $(sel)
    if (!p) continue
    if (instant) {
      p.classList.add('instant-hide')
      p.classList.remove('open')
      void p.offsetWidth
      p.classList.remove('instant-hide')
    } else {
      p.classList.remove('open')
    }
  }
  openPopEl = null
  openPopAnchor = null
}

function positionPopover(pop, anchor, preferAbove = false, alignRight = true) {
  const ar = anchor.getBoundingClientRect()
  pop.style.top = '0px'
  pop.style.left = '0px'
  pop.style.right = 'auto'
  pop.style.bottom = 'auto'
  const pr = pop.getBoundingClientRect()
  const vw = window.innerWidth, vh = window.innerHeight
  const pw = pop.offsetWidth || pr.width || 240, ph = pop.offsetHeight || pr.height || 180
  let left = alignRight ? ar.right - pw : ar.left
  left = clamp(left, 12, Math.max(12, vw - pw - 12))
  let top = preferAbove ? ar.top - ph - 8 : ar.bottom + 8
  let placedAbove = preferAbove
  if (!preferAbove && top + ph > vh - 16 && ar.top - ph - 8 > 16) {
    top = ar.top - ph - 8
    placedAbove = true
  } else if (preferAbove && top < 16) {
    top = ar.bottom + 8
    placedAbove = false
  }
  top = clamp(top, 12, Math.max(12, vh - ph - 12))
  pop.style.left = `${left}px`
  pop.style.top = `${top}px`
  const origY = placedAbove ? 'bottom' : 'top'
  const origX = alignRight ? 'right' : 'left'
  pop.style.transformOrigin = `${origY} ${origX}`
}

function openPopover(pop, anchor, opts = {}) {
  if (openPopEl === pop && openPopAnchor === anchor) {
    closePopovers()
    return
  }
  closePopovers()
  positionPopover(pop, anchor, !!opts.above, opts.alignRight !== false)
  // Força frame para transição limpa sem bolha preta
  void pop.offsetWidth
  pop.classList.add('open')
  openPopEl = pop
  openPopAnchor = anchor
}

document.addEventListener('click', e => {
  if (!openPopEl) return
  if (openPopEl.contains(e.target) || (openPopAnchor && openPopAnchor.contains(e.target))) return
  closePopovers()
})

// =========================================================
// Folha Temas e Ajustes + swipe-down 1:1
// =========================================================
const optSheet = $('#options')
const sheetBackdrop = $('#sheetBackdrop')
function openOptionsSheet() {
  closePopovers(true)
  hideToast()
  renderThemeCards()
  syncOptionsDark()
  sheetBackdrop.classList.add('open')
  optSheet.style.transition = ''
  optSheet.style.transform = ''
  optSheet.classList.add('open')
}
function closeOptionsSheet() {
  closePopovers(true)
  optSheet.classList.remove('open')
  optSheet.style.transition = ''
  optSheet.style.transform = ''
  sheetBackdrop.classList.remove('open')
}
sheetBackdrop.onclick = closeOptionsSheet
$('#optClose').onclick = closeOptionsSheet

let optDrag = null
$('#optDrag').addEventListener('pointerdown', e => {
  if (e.target.closest('button')) return
  optDrag = { y0: e.clientY, dy: 0 }
  optSheet.style.transition = 'none'
  $('#optDrag').setPointerCapture(e.pointerId)
})
$('#optDrag').addEventListener('pointermove', e => {
  if (!optDrag) return
  optDrag.dy = Math.max(0, e.clientY - optDrag.y0)
  optSheet.style.transform = `translate3d(0,${optDrag.dy}px,0)`
})
const endOptDrag = () => {
  if (!optDrag) return
  const dy = optDrag.dy
  optDrag = null
  optSheet.style.transition = ''
  optSheet.style.transform = ''
  if (dy > 72) closeOptionsSheet()
}
$('#optDrag').addEventListener('pointerup', endOptDrag)
$('#optDrag').addEventListener('pointercancel', endOptDrag)

function openSolid(sel) {
  closePopovers(true)
  hideToast()
  if (sel === '#toc' || sel === '#searchSheet' || sel === '#customize') closeOptionsSheet()
  $(sel).classList.add('open')
}
function closeSolid(sel) {
  closePopovers(true)
  $(sel).classList.remove('open')
}

// =========================================================
// Exportação limpa do código-fonte (NUNCA outerHTML, sem livros)
// =========================================================
function triggerDownload(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = el('a', { href: url, download: name, hidden: true })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function splitSource(src) {
  const openTag = '<script type="module" nonce="biblioteca">'
  const closeTag = '</scr' + 'ipt>'
  const start = src.indexOf(openTag)
  const end = src.lastIndexOf(closeTag)
  if (start === -1 || end <= start) throw new Error('Fonte inválida')
  return {
    html: src.slice(0, start) + '<script type="module" src="app.js" nonce="biblioteca"></scr' + 'ipt>' + src.slice(end + closeTag.length),
    js: src.slice(start + openTag.length, end).replace(/^\r?\n/, ''),
  }
}
async function fetchClean(path) {
  const res = await fetch(path, { cache: 'no-store' })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  return res.text()
}
let cleanCache = null
async function getCleanFiles() {
  if (cleanCache) return cleanCache
  const single = await fetchClean('export/leitor-completo.html')
  let html, js
  try {
    ;[html, js] = await Promise.all([fetchClean('export/index.html'), fetchClean('export/app.js')])
  } catch {
    ;({ html, js } = splitSource(single))
  }
  cleanCache = { single, html, js }
  return cleanCache
}
async function downloadSingleHtml() {
  closePopovers()
  try {
    const f = await getCleanFiles()
    triggerDownload('leitor-completo.html', f.single, 'text/html;charset=utf-8')
  } catch (err) {
    console.error(err)
    alert('Não foi possível baixar o código-fonte.')
  }
}
async function downloadSplitFiles() {
  closePopovers()
  try {
    const f = await getCleanFiles()
    triggerDownload('index.html', f.html, 'text/html;charset=utf-8')
    setTimeout(() => triggerDownload('app.js', f.js, 'text/javascript;charset=utf-8'), 300)
  } catch (err) {
    console.error(err)
    alert('Não foi possível baixar o código-fonte.')
  }
}

// =========================================================
// Compartilhar (navigator.share com fallback de cópia)
// =========================================================
async function shareText(title, text) {
  try {
    if (navigator.share) {
      await navigator.share({ title, text })
      return
    }
  } catch (err) {
    if (err?.name === 'AbortError') return
  }
  try {
    await navigator.clipboard.writeText(text ? `${title}\n\n${text}` : title)
    showToast('Copiado para a área de transferência')
  } catch {
    alert(title + (text ? `\n\n${text}` : ''))
  }
}

// =========================================================
// Biblioteca nível Apple Books
// =========================================================
let libTab = 'lib' // home | lib | search
let libFilter = 'all' // all | want | done | col:<name>
let selecting = false
const selectedIds = new Set()
let libBooksCache = []

function formatMonthYear(ts) {
  try {
    return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(ts || Date.now()))
  } catch {
    return 'Concluídos'
  }
}

function sortedBooks(books) {
  const arr = [...books]
  if (prefs.sort === 'title') arr.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'pt-BR'))
  else if (prefs.sort === 'author') arr.sort((a, b) => (a.author || '').localeCompare(b.author || '', 'pt-BR'))
  else if (prefs.sort === 'manual') arr.sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999) || (b.opened || 0) - (a.opened || 0))
  else arr.sort((a, b) => (b.opened || 0) - (a.opened || 0))
  return arr
}

const coverUrlCache = new Map() // bookId -> objectURL persistente (revogada apenas ao deletar o livro)
function getCoverUrl(b) {
  if (!b?.cover) return ''
  let url = coverUrlCache.get(b.id)
  if (!url) {
    url = URL.createObjectURL(b.cover)
    coverUrlCache.set(b.id, url)
  }
  return url
}
function revokeCoverUrl(id) {
  const url = coverUrlCache.get(id)
  if (url) {
    URL.revokeObjectURL(url)
    coverUrlCache.delete(id)
  }
}

function makeCoverFallback(b) {
  return el('div', { className: 'cover' }, el('span', { textContent: b.title || 'Sem título' }), el('small', { textContent: b.author || 'EPUB' }))
}

function makeCoverNode(b) {
  const wrap = el('div', { className: 'cover-wrap' })
  if (b.cover) {
    const img = el('img', { className: 'cover', src: getCoverUrl(b), alt: b.title || 'Capa' })
    let retried = false
    img.onerror = async () => {
      if (retried) {
        img.replaceWith(makeCoverFallback(b))
        return
      }
      retried = true
      try {
        revokeCoverUrl(b.id)
        const fresh = await db('readonly', s => s.get(b.id))
        if (fresh?.cover) {
          b.cover = fresh.cover
          img.src = getCoverUrl(fresh)
        } else {
          img.replaceWith(makeCoverFallback(b))
        }
      } catch {
        img.replaceWith(makeCoverFallback(b))
      }
    }
    wrap.append(img)
  } else {
    wrap.append(makeCoverFallback(b))
  }
  return wrap
}

function bookStatusText(b) {
  if (b.done || (b.fraction || 0) > 0.99) return 'Concluído'
  return `${Math.round((b.fraction || 0) * 100)}%`
}

function renderBookCard(b) {
  const card = el('div', { className: 'book-card' })
  const coverBtn = el('button', {
    className: 'cover-btn pressable',
    type: 'button',
    ariaLabel: `Abrir ${b.title}`,
    onclick: () => {
      if (selecting) {
        if (selectedIds.has(b.id)) selectedIds.delete(b.id)
        else selectedIds.add(b.id)
        renderLibrary()
      } else {
        openBook(b)
      }
    },
  }, makeCoverNode(b))
  if (selecting) {
    const badge = el('span', { className: 'sel-badge' + (selectedIds.has(b.id) ? ' on' : '') })
    if (selectedIds.has(b.id)) badge.innerHTML = iconCheck()
    coverBtn.append(badge)
  }
  const moreBtn = el('button', {
    className: 'book-more',
    type: 'button',
    ariaLabel: `Opções de ${b.title}`,
    onclick: e => { e.stopPropagation(); openBookPopover(b, e.currentTarget) },
  })
  moreBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>`
  const meta = el('div', { className: 'book-meta' }, el('span', { textContent: bookStatusText(b) }), moreBtn)
  card.append(coverBtn, meta)
  return card
}

function renderBookRow(b) {
  const row = el('div', { className: 'list-row' })
  const btn = el('button', {
    type: 'button',
    style: 'display:flex;align-items:center;gap:14px;flex:1;min-width:0',
    onclick: () => {
      if (selecting) {
        if (selectedIds.has(b.id)) selectedIds.delete(b.id)
        else selectedIds.add(b.id)
        renderLibrary()
      } else {
        openBook(b)
      }
    },
  }, makeCoverNode(b), el('div', { className: 'list-info' },
    el('strong', { textContent: b.title || 'Sem título' }),
    el('span', { textContent: `${b.author || 'Sem autoria'} · ${bookStatusText(b)}` }),
  ))
  const moreBtn = el('button', {
    className: 'book-more',
    type: 'button',
    ariaLabel: `Opções de ${b.title}`,
    onclick: e => { e.stopPropagation(); openBookPopover(b, e.currentTarget) },
  })
  moreBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>`
  row.append(btn, moreBtn)
  return row
}

function filterLabel() {
  if (libFilter === 'want') return 'Quero Ler'
  if (libFilter === 'done') return 'Concluídos'
  if (libFilter.startsWith('col:')) return libFilter.slice(4)
  return 'Coleções'
}

function renderHomeView(books) {
  const hv = $('#homeView')
  hv.replaceChildren()
  if (!books.length) {
    $('#empty').hidden = false
    return
  }
  $('#empty').hidden = true
  const current = books[0]
  if (current) {
    const pct = Math.round((current.fraction || 0) * 100)
    const hero = el('button', { className: 'home-hero pressable', type: 'button', onclick: () => openBook(current) },
      makeCoverNode(current),
      el('div', { className: 'home-hero-info' },
        el('strong', { textContent: current.title || 'Sem título' }),
        el('span', { textContent: `${current.author || 'EPUB'} · ${bookStatusText(current)}` }),
        el('div', { className: 'home-prog' }, el('i', { style: `width:${clamp(pct, 0, 100)}%` })),
      ),
    )
    hv.append(el('div', { className: 'home-sec' }, el('h2', { textContent: 'Lendo Agora' }), hero))
  }
  const want = books.filter(b => b.wantToRead || (b.collections || []).includes('Quero Ler'))
  if (want.length) {
    hv.append(el('div', { className: 'home-sec' },
      el('h2', { textContent: 'Quero Ler' }),
      el('div', { className: 'home-strip' }, ...want.slice(0, 6).map(renderBookCard)),
    ))
  }
  const recent = books.slice(1, 5)
  if (recent.length) {
    hv.append(el('div', { className: 'home-sec' },
      el('h2', { textContent: 'Recentes' }),
      el('div', { className: 'home-strip' }, ...recent.map(renderBookCard)),
    ))
  }
}

async function renderLibrary() {
  libBooksCache = sortedBooks(await getAllBooks())
  $('#collectionsLbl').textContent = libTab === 'lib' ? filterLabel() : 'Coleções'
  $('#tabHome').classList.toggle('active', libTab === 'home')
  $('#tabLib').classList.toggle('active', libTab === 'lib')
  $('#tabSearch').classList.toggle('active', libTab === 'search')
  $('#libSearchWrap').hidden = libTab !== 'search'
  $('#libSelBar').hidden = !selecting
  $('#libSelCount').textContent = `${selectedIds.size} selecionado${selectedIds.size === 1 ? '' : 's'}`

  const titleEl = $('#libTitle'), subEl = $('#libSub'), grid = $('#grid'), hv = $('#homeView')
  if (libTab === 'home') {
    titleEl.textContent = 'Início'
    subEl.hidden = true
    grid.hidden = true
    hv.hidden = false
    renderHomeView(libBooksCache)
    return
  }

  hv.hidden = true
  grid.hidden = false
  grid.classList.toggle('list-view', prefs.view === 'list')

  let filtered = libBooksCache
  if (libTab === 'search') {
    titleEl.textContent = 'Buscar'
    const q = $('#libSearchInput').value.trim().toLowerCase()
    subEl.hidden = true
    filtered = q ? libBooksCache.filter(b => (b.title || '').toLowerCase().includes(q) || (b.author || '').toLowerCase().includes(q)) : libBooksCache
  } else {
    if (libFilter === 'want') {
      titleEl.textContent = 'Quero Ler'
      filtered = libBooksCache.filter(b => b.wantToRead || (b.collections || []).includes('Quero Ler'))
    } else if (libFilter === 'done') {
      titleEl.textContent = 'Concluídos'
      filtered = libBooksCache.filter(b => b.done || (b.fraction || 0) > 0.99)
    } else if (libFilter.startsWith('col:')) {
      const col = libFilter.slice(4)
      titleEl.textContent = col
      filtered = libBooksCache.filter(b => (b.collections || []).includes(col))
    } else {
      titleEl.textContent = 'Biblioteca'
    }
    subEl.hidden = true
  }

  $('#empty').hidden = !!filtered.length
  if (!filtered.length) {
    $('#empty').textContent = libTab === 'search' ? 'Nenhum livro encontrado.' : 'Toque em + para adicionar um EPUB.'
    grid.replaceChildren()
    return
  }

  if (libTab === 'lib' && libFilter === 'done') {
    const groups = new Map()
    for (const b of filtered) {
      const key = formatMonthYear(b.doneAt || b.opened || Date.now())
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(b)
    }
    const nodes = []
    for (const [label, items] of groups) {
      nodes.push(el('div', { className: 'group-hdr', textContent: label }))
      nodes.push(...items.map(prefs.view === 'list' ? renderBookRow : renderBookCard))
    }
    grid.replaceChildren(...nodes)
    return
  }

  grid.replaceChildren(...filtered.map(prefs.view === 'list' ? renderBookRow : renderBookCard))
}

function openBookPopover(b, anchor) {
  const pop = $('#bookPop')
  const isWant = !!(b.wantToRead || (b.collections || []).includes('Quero Ler'))
  const isDone = !!(b.done || (b.fraction || 0) > 0.99)

  const shareBtn = el('button', {
    className: 'pop-shortcut', type: 'button',
    onclick: () => { closePopovers(); shareText(b.title || 'Livro', b.author || '') },
  })
  shareBtn.innerHTML = `${iconShare()}<span>Compartilhar</span>`

  const wantBtn = el('button', {
    className: 'pop-shortcut' + (isWant ? ' active' : ''), type: 'button',
    onclick: async () => {
      closePopovers()
      b.wantToRead = !isWant
      const cols = new Set(b.collections || [])
      if (b.wantToRead) cols.add('Quero Ler')
      else cols.delete('Quero Ler')
      b.collections = [...cols]
      await saveBook(b)
      showToast(b.wantToRead ? 'Adicionado a Quero Ler' : 'Removido de Quero Ler')
      renderLibrary()
    },
  })
  wantBtn.innerHTML = `${iconWant()}<span>Quero Ler</span>`

  pop.replaceChildren(
    el('div', { className: 'pop-shortcuts' }, shareBtn, wantBtn),
    el('div', { className: 'popover-sep' }),
    popItem('Adicionar à Coleção', {
      icon: iconFolder(),
      onclick: async () => {
        closePopovers(true)
        const name = await openModalPrompt({
          title: 'Adicionar à Coleção',
          msg: 'Escolha uma coleção existente ou digite um novo nome.',
          placeholder: 'Ex.: Favoritos',
          okLabel: 'Adicionar',
          chips: prefs.collections,
        })
        if (!name) return
        if (!prefs.collections.includes(name)) { prefs.collections.push(name); savePrefs() }
        const cols = new Set(b.collections || [])
        cols.add(name)
        b.collections = [...cols]
        if (name === 'Quero Ler') b.wantToRead = true
        await saveBook(b)
        showToast(`Adicionado a “${name}”`)
        renderLibrary()
      },
    }),
    popItem(isDone ? 'Marcar como Não Concluído' : 'Marcar como Concluído', {
      icon: iconDoneCircle(),
      onclick: async () => {
        closePopovers(true)
        b.done = !isDone
        if (b.done) b.doneAt = Date.now()
        else if ((b.fraction || 0) > 0.99) b.fraction = 0.98
        await saveBook(b)
        showToast(b.done ? 'Marcado como concluído' : 'Marcado como não concluído')
        renderLibrary()
      },
    }),
    popItem('Renomear…', {
      icon: iconEdit(),
      onclick: async () => {
        closePopovers(true)
        const t = await openModalPrompt({
          title: 'Renomear Livro',
          value: b.title || '',
          placeholder: 'Novo nome',
          okLabel: 'Salvar',
        })
        if (!t) return
        b.title = t
        await saveBook(b)
        showToast('Título atualizado')
        renderLibrary()
      },
    }),
    el('div', { className: 'popover-sep' }),
    popItem('Remover…', {
      icon: iconTrash(),
      danger: true,
      onclick: async () => {
        closePopovers(true)
        const ok = await openModalConfirm({
          title: 'Remover livro?',
          msg: `“${b.title}” será removido permanentemente deste dispositivo.`,
          okLabel: 'Remover',
          danger: true,
        })
        if (ok) {
          await deleteBook(b.id)
          revokeCoverUrl(b.id)
          showToast('Livro removido')
          renderLibrary()
        }
      },
    }),
  )
  openPopover(pop, anchor, { alignRight: true })
}

let colEditing = false
function countBooksForFilter(f) {
  if (f === 'all') return libBooksCache.length
  if (f === 'want') return libBooksCache.filter(b => b.wantToRead || (b.collections || []).includes('Quero Ler')).length
  if (f === 'done') return libBooksCache.filter(b => b.done || (b.fraction || 0) > 0.99).length
  if (f.startsWith('col:')) {
    const col = f.slice(4)
    return libBooksCache.filter(b => (b.collections || []).includes(col)).length
  }
  return 0
}
function makeColRow(label, filterKey, iconHtml, isCustom = false, customName = '') {
  const row = el('div', { className: 'col-row' })
  const left = el('button', {
    type: 'button',
    className: 'col-row-l',
    onclick: () => {
      if (colEditing) return
      libFilter = filterKey
      libTab = 'lib'
      closeSolid('#collectionsSheet')
      renderLibrary()
    },
  })
  const ic = document.createElement('span')
  ic.innerHTML = iconHtml
  ic.style.display = 'inline-flex'
  left.append(ic, el('span', { textContent: label }))

  const right = el('div', { className: 'col-row-r' })
  if (colEditing && isCustom) {
    const acts = el('div', { className: 'col-edit-actions' },
      el('button', {
        type: 'button', textContent: 'Renomear',
        onclick: async () => {
          const next = await openModalPrompt({ title: 'Renomear Coleção', value: customName, placeholder: 'Nome da coleção', okLabel: 'Salvar' })
          if (!next || next === customName) return
          if (!prefs.collections.includes(next)) {
            prefs.collections = prefs.collections.map(c => c === customName ? next : c)
            savePrefs()
          }
          for (const b of libBooksCache) {
            if ((b.collections || []).includes(customName)) {
              b.collections = [...new Set(b.collections.map(c => c === customName ? next : c))]
              await saveBook(b)
            }
          }
          if (libFilter === `col:${customName}`) libFilter = `col:${next}`
          renderCollectionsSheet()
          renderLibrary()
        },
      }),
      el('button', {
        type: 'button', className: 'danger', textContent: 'Apagar',
        onclick: async () => {
          const ok = await openModalConfirm({ title: 'Apagar coleção?', msg: `A coleção “${customName}” será removida (os livros serão mantidos).`, okLabel: 'Apagar', danger: true })
          if (!ok) return
          prefs.collections = prefs.collections.filter(c => c !== customName)
          savePrefs()
          for (const b of libBooksCache) {
            if ((b.collections || []).includes(customName)) {
              b.collections = b.collections.filter(c => c !== customName)
              await saveBook(b)
            }
          }
          if (libFilter === `col:${customName}`) libFilter = 'all'
          renderCollectionsSheet()
          renderLibrary()
        },
      }),
    )
    right.append(acts)
  } else {
    right.append(el('span', { textContent: String(countBooksForFilter(filterKey)) }))
    if (libFilter === filterKey) {
      const ck = document.createElement('span')
      ck.innerHTML = iconCheck()
      ck.style.color = '#0A84FF'
      ck.style.display = 'inline-flex'
      right.append(ck)
    } else {
      const ch = document.createElement('span')
      ch.innerHTML = iconChevron()
      ch.style.display = 'inline-flex'
      right.append(ch)
    }
  }
  row.append(left, right)
  return row
}
function renderCollectionsSheet() {
  $('#colEditBtn').textContent = colEditing ? 'OK' : 'Editar'
  const body = $('#colBody')
  const baseGroup = el('div', { className: 'col-group' },
    makeColRow('Livros', 'all', iconFolder()),
    makeColRow('Quero Ler', 'want', iconWant()),
    makeColRow('Concluídos', 'done', iconDoneCircle()),
  )
  const nodes = [baseGroup]
  const customCols = prefs.collections.filter(c => c !== 'Quero Ler')
  if (customCols.length) {
    nodes.push(el('div', { className: 'col-group' }, ...customCols.map(c => makeColRow(c, `col:${c}`, iconFolder(), true, c))))
  }
  const addBtn = el('button', {
    className: 'col-new-btn',
    type: 'button',
    onclick: async () => {
      const name = await openModalPrompt({
        title: 'Nova Coleção',
        placeholder: 'Ex.: Ficção Científica',
        okLabel: 'Criar',
      })
      if (!name) return
      if (!prefs.collections.includes(name)) { prefs.collections.push(name); savePrefs() }
      libFilter = `col:${name}`
      libTab = 'lib'
      renderCollectionsSheet()
      renderLibrary()
      showToast(`Coleção “${name}” criada`)
    },
  })
  const ic = document.createElement('span')
  ic.innerHTML = iconPlus()
  ic.style.display = 'inline-flex'
  addBtn.append(ic, el('span', { textContent: 'Nova Coleção…' }))
  nodes.push(addBtn)
  body.replaceChildren(...nodes)
}
function openCollectionsSheet() {
  colEditing = false
  renderCollectionsSheet()
  openSolid('#collectionsSheet')
}
$('#colCloseBtn').onclick = () => closeSolid('#collectionsSheet')
$('#colEditBtn').onclick = () => { colEditing = !colEditing; renderCollectionsSheet() }

function openLibMenuPopover(anchor) {
  const pop = $('#libMenuPop')
  pop.replaceChildren(
    popItem(selecting ? 'Concluir Seleção' : 'Selecionar', {
      icon: iconCheck(),
      onclick: () => { selecting = !selecting; if (!selecting) selectedIds.clear(); closePopovers(true); renderLibrary() },
    }),
    el('div', { className: 'popover-sep' }),
    popItem('Grade', {
      icon: iconGrid(),
      checked: prefs.view === 'grid',
      onclick: () => { prefs.view = 'grid'; savePrefs(); closePopovers(true); renderLibrary() },
    }),
    popItem('Lista', {
      icon: iconList(),
      checked: prefs.view === 'list',
      onclick: () => { prefs.view = 'list'; savePrefs(); closePopovers(true); renderLibrary() },
    }),
    el('div', { className: 'popover-sep' }),
    el('div', { className: 'popover-head', textContent: 'Ordenar por…' }),
    popItem('Recentes', { checked: prefs.sort === 'recent', onclick: () => { prefs.sort = 'recent'; savePrefs(); closePopovers(true); renderLibrary() } }),
    popItem('Título', { checked: prefs.sort === 'title', onclick: () => { prefs.sort = 'title'; savePrefs(); closePopovers(true); renderLibrary() } }),
    popItem('Autoria', { checked: prefs.sort === 'author', onclick: () => { prefs.sort = 'author'; savePrefs(); closePopovers(true); renderLibrary() } }),
    popItem('Manual', { checked: prefs.sort === 'manual', onclick: () => { prefs.sort = 'manual'; savePrefs(); closePopovers(true); renderLibrary() } }),
    el('div', { className: 'popover-sep' }),
    el('div', { className: 'popover-head', textContent: 'Exportar App' }),
    popItem('Baixar HTML único', { icon: iconDownload(), onclick: downloadSingleHtml }),
    popItem('Baixar HTML + JS', { icon: iconDownload(), onclick: downloadSplitFiles }),
  )
  openPopover(pop, anchor, { alignRight: true })
}

$('#collectionsBtn').onclick = () => openCollectionsSheet()
$('#libMenuBtn').onclick = e => openLibMenuPopover(e.currentTarget)
$('#add').onclick = () => $('#file').click()
$('#tabHome').onclick = () => { hideToast(); libTab = 'home'; renderLibrary() }
$('#tabLib').onclick = () => { hideToast(); libTab = 'lib'; renderLibrary() }
$('#tabSearch').onclick = () => { hideToast(); libTab = 'search'; renderLibrary(); setTimeout(() => $('#libSearchInput').focus(), 40) }
$('#libSearchInput').oninput = () => renderLibrary()
$('#libSelDone').onclick = () => { selecting = false; selectedIds.clear(); renderLibrary() }
$('#libSelDelete').onclick = async () => {
  if (!selectedIds.size) return
  const ok = await openModalConfirm({
    title: 'Remover selecionados?',
    msg: `Remover ${selectedIds.size} ${selectedIds.size === 1 ? 'livro' : 'livros'} deste dispositivo?`,
    okLabel: 'Remover',
    danger: true,
  })
  if (!ok) return
  for (const id of selectedIds) {
    await deleteBook(id)
    revokeCoverUrl(id)
  }
  selectedIds.clear()
  selecting = false
  showToast('Livros removidos')
  renderLibrary()
}

$('#file').onchange = async e => {
  for (const file of e.target.files) {
    try {
      const bk = await makeBook(file)
      const name = textOf(bk.metadata?.title) || file.name.replace(/\.epub$/i, '')
      const same = (await db('readonly', s => s.getAll())).some(b => b.title === name && JSON.stringify(b.author) === JSON.stringify(authorOf(bk.metadata)))
      if (same && !confirm(`“${name}” já está na biblioteca. Adicionar outra cópia?`)) continue
      await saveBook({
        id: crypto.randomUUID(),
        file,
        title: textOf(bk.metadata?.title) || file.name.replace(/\.epub$/i, ''),
        author: authorOf(bk.metadata),
        cover: await bk.getCover?.(),
        opened: Date.now(),
        fraction: 0,
        bookmarks: [],
        highlights: [],
        collections: [],
      })
      navigator.storage?.persist?.()
    } catch (err) {
      console.error(err)
      alert(`Não consegui abrir ${file.name}. Ele é um EPUB sem DRM?`)
    }
  }
  e.target.value = ''
  renderLibrary()
}

// =========================================================
// Motor de leitura unificado (Folhear 2D, Deslizar, Fade, Rolar)
// =========================================================
const readerEl = $('#reader')
const stage = $('#stage')
const scrollBox = $('#scroll')
const vscroll = $('#vscroll')
const vthumb = $('#vthumb')
const vpill = $('#vpill')

let book = null
let rec = null
let sizes = []
let starts = []
let totalChars = 1
let chapCache = new Map()
let chapTextCache = new Map()
let pageCache = new Map() // layoutKey -> { counts: [], measured: Set, cpp }
let layoutKey = ''
let layoutVer = 0
let W = 390, H = 844, hostH = 776, textW = 342, marginX = 24
let anchor = { chapterIndex: 0, charOffsetInChapter: 0, globalCharOffset: 0 }
let curLayer = null, nxtLayer = null
let curlNodes = null
let animRaf = 0, busy = false, saverTimer = 0
let scrollLo = 0, scrollHi = 0, scrollLoading = false, scrollGen = 0
let vscrollHideTimer = 0, vscrollRaf = 0, vDragging = false
let guideDragging = false

let lastJumpOrigin = null

function showReturnBtn(fromAnchor) {
  if (!fromAnchor) return
  lastJumpOrigin = { chapterIndex: fromAnchor.chapterIndex, charOffsetInChapter: fromAnchor.charOffsetInChapter, globalCharOffset: fromAnchor.globalCharOffset }
  $('#returnBtn').hidden = false
  $('#returnBtn').classList.remove('faded')
  clearTimeout(showReturnBtn.t)
  showReturnBtn.t = setTimeout(() => $('#returnBtn').classList.add('faded'), 5000)
}
function hideReturnBtn() {
  lastJumpOrigin = null
  $('#returnBtn').hidden = true
}

function makeLayoutKey(spec) {
  return `${rec?.id || ''}|${spec.font}|${prefs.size}|${spec.lh}|${spec.cs}|${spec.ws}|${spec.mgPct}|${spec.cols}|${spec.justify}|${W}x${hostH}`
}

function getPageState() {
  if (!pageCache.has(layoutKey)) {
    const baseCpp = clamp(1850 * (342 / Math.max(200, textW)) * (hostH / 760) * Math.pow(19 / prefs.size, 1.55) * (1.5 / Math.max(1, activeThemeSpec().lh)), 450, 5000)
    pageCache.set(layoutKey, { counts: sizes.map((s, idx) => s ? (idx === 0 && chapCache.has(0) ? 1 : Math.max(1, Math.round(s / baseCpp))) : 0), measured: new Set(), baseCpp, cpp: baseCpp })
  }
  return pageCache.get(layoutKey)
}

function recalibratePageState(chapterIndex, realPages) {
  // o total não muda durante a leitura
  if (sizes[chapterIndex] && realPages) getPageState().measured.add(chapterIndex)
}

function totalPagesAll() {
  const st = getPageState()
  let t = 0
  for (let i = 0; i < st.counts.length; i++) t += st.counts[i] || 0
  return Math.max(1, t)
}
function pageBeforeChapter(ci) {
  const st = getPageState()
  let p = 0
  for (let i = 0; i < ci; i++) p += st.counts[i] || 0
  return p
}
function globalPageFromAnchor(a = anchor) {
  const st = getPageState()
  const ci = clamp(a.chapterIndex, 0, Math.max(0, sizes.length - 1))
  const cPages = Math.max(1, st.counts[ci] || 1)
  const f = sizes[ci] ? clamp(a.charOffsetInChapter / sizes[ci], 0, 0.9999) : 0
  const pageInChap = Math.min(cPages - 1, Math.floor(f * cPages))
  return {
    pageInChap,
    cPages,
    globalPage: pageBeforeChapter(ci) + pageInChap + 1,
    totalPages: totalPagesAll(),
  }
}
function remainingText(pageInChap, cPages, ci) {
  const left = Math.max(0, cPages - 1 - pageInChap)
  if (left === 1) return '1 página restante no capítulo'
  if (left === 0) return ci === 0 ? '' : 'Última página do capítulo'
  return `${left} páginas restantes no capítulo`
}
function chapterTitleFor(ci) {
  if (!book?.toc) return rec?.title || ''
  let found = ''
  const walk = items => {
    for (const it of items || []) {
      const r = book.resolveHref?.(it.href)
      if (r && r.index <= ci) found = it.label.trim()
      if (it.subitems) walk(it.subitems)
    }
  }
  walk(book.toc)
  return found || rec?.title || ''
}

function makeAnchor(ci, charOffset) {
  const safeCi = clamp(ci, 0, Math.max(0, sizes.length - 1))
  const off = clamp(Math.round(charOffset || 0), 0, sizes[safeCi] || 0)
  return { chapterIndex: safeCi, charOffsetInChapter: off, globalCharOffset: (starts[safeCi] || 0) + off }
}
function anchorFromFraction(f) {
  const gf = clamp(f || 0, 0, 0.9999) * totalChars
  let ci = 0
  for (let i = sizes.length - 1; i >= 0; i--) {
    if (sizes[i] && starts[i] <= gf) { ci = i; break }
  }
  return makeAnchor(ci, gf - (starts[ci] || 0))
}
function anchorFromGlobalPage(pageNum) {
  const st = getPageState()
  let rem = clamp(pageNum - 1, 0, totalPagesAll() - 1)
  for (let i = 0; i < st.counts.length; i++) {
    const c = st.counts[i] || 0
    if (!c) continue
    if (rem < c) return makeAnchor(i, (rem / c) * (sizes[i] || 0))
    rem -= c
  }
  return makeAnchor(0, 0)
}

function isWatermarkText(txt) {
  const t = (txt || '').trim().replace(/\s+/g, ' ')
  return /^oceanofpdf(\.com)?$/i.test(t)
}

function stripStandaloneWatermark(body) {
  for (const node of [...body.querySelectorAll('p, div, span, a, h6')]) {
    if (node.querySelector('img, svg, picture')) continue
    if (isWatermarkText(node.textContent)) node.remove()
  }
}

function isCoverChapter(body, ci) {
  if (ci !== 0) return false
  const hasImg = !!body.querySelector('img, svg image, image')
  const txt = (body.textContent || '').trim()
  return hasImg && txt.length < 120
}

function chapterContent(i) {
  if (!chapCache.has(i)) {
    chapCache.set(i, (async () => {
      const url = await book.sections[i].load()
      const blob = await (await fetch(url)).blob()
      const raw = await blob.text()
      const doc = new DOMParser().parseFromString(raw, blob.type.includes('xhtml') ? 'application/xhtml+xml' : 'text/html')
      const out = el('div')
      for (const n of doc.querySelectorAll('link[rel~=stylesheet], style')) {
        const cssText = n.localName === 'style' ? n.textContent : await fetch(n.getAttribute('href')).then(r => r.text()).catch(() => '')
        out.append(el('style', { textContent: cssText }))
      }
      const body = el('div', { className: 'c' })
      const srcBody = doc.querySelector('body')
      if (srcBody) {
        body.append(...[...srcBody.childNodes].map(n => document.importNode(n, true)))
      }
      // Sanitização estrita APENAS no HTML interno do EPUB (preserva estrutura foliate-js)
      body.querySelectorAll('script, link, style, iframe').forEach(n => n.remove())
      stripStandaloneWatermark(body)
      if (isCoverChapter(body, i)) body.classList.add('is-cover')
      out.append(body)
      chapTextCache.set(i, (body.textContent || '').replace(/\s+/g, ' ').trim())
      return out
    })())
  }
  return chapCache.get(i)
}

function getColMetrics() {
  const sp = activeThemeSpec()
  const useTwo = sp.cols === '2' || (sp.cols === 'auto' && textW >= 680)
  const colGap = useTwo ? (W < 520 ? 24 : 36) : 2 * marginX
  const colWidth = useTwo ? Math.max(120, Math.floor((textW - colGap) / 2)) : textW
  const shift = useTwo ? 2 * (colWidth + colGap) : textW + 2 * marginX
  return { useTwo, colGap, colWidth, shift }
}

function buildChapterCss(isScrollMode = false) {
  const sp = activeThemeSpec()
  const { useTwo, colGap, colWidth } = getColMetrics()
  const hostRule = isScrollMode
    ? `:host{display:block!important;position:relative!important;color:${sp.pal.fg};width:100%;height:auto!important;max-height:none!important;overflow:visible!important;transform:none!important;clip-path:none!important}`
    : `:host{display:block;color:${sp.pal.fg}}`
  const flowRule = isScrollMode
    ? `.flow{position:relative!important;display:block!important;width:${textW}px;height:auto!important;max-height:none!important;margin:0 auto;padding:0 0 28px;column-count:auto!important;column-width:auto!important;column-gap:0!important;transform:none!important;clip-path:none!important;overflow:visible!important}`
    : `.flow{width:${textW}px;height:${hostH}px;margin:0 ${marginX}px;column-width:${colWidth}px;column-gap:${colGap}px;column-fill:auto;--h:${hostH}px}`
  const imgMaxH = isScrollMode ? '72vh' : 'var(--h,78vh)'
  const colFontScale = !isScrollMode && useTwo && W < 520 ? Math.max(11, Math.round(prefs.size * 0.80)) : prefs.size
  return el('style', {
    textContent: `*,*::before,*::after{box-sizing:border-box}
${hostRule}
${flowRule}
.c{
  font:${sp.weight} ${colFontScale}px/${sp.lh} ${sp.font};
  letter-spacing:${sp.cs}em;
  word-spacing:${sp.ws}em;
  overflow-wrap:break-word;
  -webkit-hyphens:auto;hyphens:auto;
}
.c *{color:inherit!important;background:transparent!important;font-family:inherit!important;line-height:inherit!important;letter-spacing:inherit!important;word-spacing:inherit!important}
.c p{margin:0 0 .32em;text-indent:${sp.justify ? '1.3em' : '0'};text-align:${sp.justify ? 'justify' : 'left'}}
.c h1,.c h2,.c h3,.c h4{text-align:center;text-indent:0;font-weight:${sp.headingWeight}!important;line-height:1.25!important;margin:.6em 0 .5em}
.c a{text-decoration:none}
.c img,.c svg{max-width:100%;max-height:${imgMaxH};object-fit:contain;break-inside:avoid}
.c svg:has(image){width:100%;height:${imgMaxH}}
.c.is-cover{height:${isScrollMode ? 'auto' : 'var(--h,100%)'};display:flex!important;align-items:center;justify-content:center;overflow:hidden;${isScrollMode ? 'padding:12px 0 32px' : 'column-span:all'}}
.c.is-cover p,.c.is-cover div{margin:0!important;text-indent:0!important;display:flex;align-items:center;justify-content:center;height:${isScrollMode ? 'auto' : '100%'};width:100%}
.c.is-cover img,.c.is-cover svg{max-width:100%;max-height:${isScrollMode ? '70vh' : '100%'};width:auto;height:auto;object-fit:contain}`,
  })
}

function createPageLayer() {
  const layer = el('div', { className: 'page-layer' })
  const topChrome = el('div', { className: 'page-chrome-top', textContent: rec?.title || '' })
  const host = el('div', { className: 'page-host' })
  const sr = host.attachShadow({ mode: 'open' })
  const botChrome = el('div', { className: 'page-chrome-bot tnum', textContent: '' })
  layer.append(topChrome, host, botChrome)
  layer._top = topChrome
  layer._host = host
  layer._sr = sr
  layer._bot = botChrome
  return layer
}

function ensureCurlNodes() {
  if (curlNodes) return curlNodes
  const shadowBase = el('div', { id: 'curlShadowBase', hidden: true })
  const shadowFront = el('div', { id: 'curlShadowFront', hidden: true })
  const backWrap = el('div', { id: 'curlBackWrap', hidden: true })
  const backSheet = el('div', { id: 'curlBackSheet' })
  const backBleed = el('div', { id: 'curlBackBleed' })
  const backTint = el('div', { id: 'curlBackTint' })
  const backCrease = el('div', { id: 'curlBackCrease' })
  const backEdge = el('div', { id: 'curlBackEdge' })
  backSheet.append(backBleed, backTint, backCrease, backEdge)
  backWrap.append(backSheet)
  curlNodes = { shadowBase, shadowFront, backWrap, backSheet, backBleed, backTint, backCrease, backEdge }
  return curlNodes
}

function syncBackBleed(fromLayer) {
  if (!curlNodes || !fromLayer) return
  const host = el('div', { className: 'page-host' })
  const sr = host.attachShadow({ mode: 'open' })
  if (fromLayer._flow) {
    const clonedFlow = fromLayer._flow.cloneNode(true)
    sr.replaceChildren(clonedFlow, buildChapterCss(false))
  }
  const topC = el('div', { className: 'page-chrome-top', textContent: fromLayer._top.textContent })
  const botC = el('div', { className: 'page-chrome-bot tnum', textContent: fromLayer._bot.textContent })
  curlNodes.backBleed.replaceChildren(topC, host, botC)
}

function calcLayoutDims() {
  const sp = activeThemeSpec()
  W = stage.clientWidth || window.innerWidth
  H = stage.clientHeight || window.innerHeight
  const sat = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0
  const sab = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0
  const tmpHostH = curLayer?._host?.clientHeight
  hostH = tmpHostH && tmpHostH > 100 ? tmpHostH : Math.max(200, H - sat - sab - 116)
  const useTwo = sp.cols === '2' || (sp.cols === 'auto' && W >= 720)
  const maxMeasure = useTwo ? 920 : 680
  const effBase = useTwo && W < 520 ? Math.min(sp.baseMargin, 16) : sp.baseMargin
  marginX = Math.max(effBase, Math.round((W - maxMeasure) / 2))
  textW = Math.max(220, W - 2 * marginX)
  layoutKey = makeLayoutKey(sp)
  layoutVer++
}

async function renderLayer(layer, ci, pageIndex) {
  const real = layer._host.clientHeight
  if (real > 100 && real !== hostH) { hostH = real; layoutKey = makeLayoutKey(activeThemeSpec()); layoutVer++ }
  if (ci < 0 || ci >= book.sections.length) return false
  const { shift } = getColMetrics()
  if (layer._key !== `${ci}:${layoutVer}`) {
    const content = (await chapterContent(ci)).cloneNode(true)
    const isCover = !!content.querySelector('.c.is-cover')
    const flow = el('div', { className: 'flow' }, content)
    layer._sr.replaceChildren(flow, buildChapterCss(false))
    layer._flow = flow
    await Promise.all([...flow.querySelectorAll('img')].map(img => img.decode ? img.decode().catch(() => {}) : Promise.resolve()))
    const nPages = isCover ? 1 : Math.max(1, Math.ceil((flow.scrollWidth - 4) / Math.max(1, shift)))
    layer._n = nPages
    layer._key = `${ci}:${layoutVer}`
    recalibratePageState(ci, nPages)
  }
  layer._i = ci
  layer._p = pageIndex < 0 ? layer._n - 1 : Math.min(pageIndex, layer._n - 1)
  layer._flow.style.transform = `translate3d(${-layer._p * shift}px,0,0)`
  layer._top.textContent = rec?.title || ''
  const pgInfo = globalPageFromAnchor(makeAnchor(ci, ((layer._p + 0.01) / layer._n) * (sizes[ci] || 0)))
  layer._bot.textContent = `${pgInfo.globalPage}`
  return true
}

function updateUIReadout(a = anchor) {
  if (!rec) return
  const { pageInChap, cPages, globalPage, totalPages } = globalPageFromAnchor(a)
  const rem = remainingText(pageInChap, cPages, a.chapterIndex)
  $('#remPill').textContent = rem || rec.title
  $('#remPill').hidden = !rem && !rec.title
  $('#scrollHeader').textContent = rec.title || ''
  $('#scrollFooter').textContent = `${globalPage} de ${totalPages}`
  const frac = clamp(totalChars ? a.globalCharOffset / totalChars : 0, 0, 1)
  rec.fraction = frac
  rec.anchor = a
  $('#bar').value = String(frac)
  syncBarFill()
  $('#scrubberInfo').textContent = `${globalPage} de ${totalPages}`
  syncBookmarkBtn(globalPage)
  clearTimeout(saverTimer)
  const snapshot = rec
  saverTimer = setTimeout(() => saveBook(snapshot), 300)
}

function isPageBookmarked(globalPage) {
  if (!rec?.bookmarks) return false
  return rec.bookmarks.some(bm => bm.page === globalPage)
}
function syncBookmarkBtn(globalPage) {
  const on = isPageBookmarked(globalPage)
  $('#bookmarkBtn').classList.toggle('saved', on)
  $('#bookmarkIcon').setAttribute('fill', on ? 'currentColor' : 'none')
}

// =========================================================
// Geometria matemática real do Page Curl 2D (4 camadas)
// =========================================================
function clipPolyHalfPlane(poly, mx, my, nx, ny, keepNegative) {
  if (!poly.length) return []
  const out = []
  const dist = p => ((p.x - mx) * nx + (p.y - my) * ny) * (keepNegative ? -1 : 1)
  for (let i = 0; i < poly.length; i++) {
    const A = poly[i]
    const B = poly[(i + 1) % poly.length]
    const dA = dist(A), dB = dist(B)
    const inA = dA >= -1e-4, inB = dB >= -1e-4
    if (inA && inB) out.push(B)
    else if (inA && !inB) {
      const t = dA / (dA - dB)
      out.push({ x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y) })
    } else if (!inA && inB) {
      const t = dA / (dA - dB)
      out.push({ x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y) })
      out.push(B)
    }
  }
  return out
}

function polyCss(poly) {
  if (poly.length < 3) return 'polygon(0 0,0 0,0 0)'
  return `polygon(${poly.map(p => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`).join(',')})`
}

function clampToSpine(px, py, cy, w, h) {
  // Lombada à esquerda em x = 0:
  // 1) dist(P, (0, cy)) <= w
  let dx = px, dy = py - cy
  let dist = Math.hypot(dx, dy)
  if (dist > w) { px = (dx / dist) * w; py = cy + (dy / dist) * w }
  // 2) dist(P, (0, h - cy)) <= hypot(w, h)
  const oppY = h - cy
  const maxOpp = Math.hypot(w, h)
  dx = px
  dy = py - oppY
  dist = Math.hypot(dx, dy)
  if (dist > maxOpp) { px = (dx / dist) * maxOpp; py = oppY + (dy / dist) * maxOpp }
  return { x: px, y: py }
}

function computeCurl(rawX, rawY, startY, w, h, allowOffscreen = false) {
  let cy = startY
  if (startY < h * 0.33) cy = 0
  else if (startY > h * 0.67) cy = h
  else cy = clamp(startY, 24, h - 24)
  const cx = w
  const P = allowOffscreen ? { x: rawX, y: rawY } : clampToSpine(rawX, rawY, cy, w, h)
  const nx = P.x - cx, ny = P.y - cy
  const len = Math.hypot(nx, ny)
  const mx = (cx + P.x) / 2, my = (cy + P.y) / 2
  const theta = Math.atan2(ny, nx)
  const progress = clamp((w - P.x) / (2 * w), 0, 1)
  if (len < 0.8) {
    return { active: false, cx, cy, P, mx, my, nx, ny, theta, progress: 0, frontPoly: [], backPoly: [] }
  }
  const ux = nx / len, uy = ny / len
  const rect = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }]
  const frontPoly = clipPolyHalfPlane(rect, mx, my, ux, uy, false)
  const backPoly = clipPolyHalfPlane(rect, mx, my, ux, uy, true)
  // Matriz de reflexão 2D exata sobre a mediatriz (mx, my) com normal unitária (ux, uy)
  const a = 1 - 2 * ux * ux
  const b = -2 * ux * uy
  const c = -2 * ux * uy
  const d = 1 - 2 * uy * uy
  const dotM = mx * ux + my * uy
  const tx = 2 * dotM * ux
  const ty = 2 * dotM * uy
  return {
    active: true, cx, cy, P, mx, my, nx, ny, ux, uy, theta, progress,
    frontPoly, backPoly,
    matrix: `matrix(${a.toFixed(5)},${b.toFixed(5)},${c.toFixed(5)},${d.toFixed(5)},${tx.toFixed(2)},${ty.toFixed(2)})`,
  }
}

function resetStageStyles() {
  for (const l of [curLayer, nxtLayer]) {
    if (!l) continue
    l.style.transform = ''
    l.style.opacity = ''
    l.style.clipPath = ''
    l.style.webkitClipPath = ''
    l.style.zIndex = ''
    l.style.willChange = ''
  }
  if (curlNodes) {
    curlNodes.shadowBase.hidden = true
    curlNodes.shadowFront.hidden = true
    curlNodes.backWrap.hidden = true
    curlNodes.backSheet.style.willChange = ''
    curlNodes.backSheet.style.transform = ''
    curlNodes.backSheet.style.clipPath = ''
    curlNodes.backSheet.style.webkitClipPath = ''
  }
}

function applyCurlFrame(topLayer, baseLayer, rawX, rawY, startY, allowOffscreen = false) {
  const cn = ensureCurlNodes()
  const g = computeCurl(rawX, rawY, startY, W, H, allowOffscreen)
  const dark = activeThemeSpec().dark

  baseLayer.style.zIndex = '1'
  baseLayer.style.visibility = 'visible'
  baseLayer.style.clipPath = ''
  baseLayer.style.webkitClipPath = ''
  baseLayer.style.transform = ''
  baseLayer.style.opacity = '1'

  topLayer.style.zIndex = '3'
  topLayer.style.visibility = 'visible'
  topLayer.style.transform = ''
  topLayer.style.opacity = '1'
  topLayer.style.willChange = 'clip-path'

  if (!g.active || g.progress <= 0.01 || g.progress >= 0.99) {
    topLayer.style.clipPath = ''
    topLayer.style.webkitClipPath = ''
    cn.shadowBase.hidden = true
    cn.shadowFront.hidden = true
    cn.backWrap.hidden = true
    return g
  }

  const fp = polyCss(g.frontPoly)
  const bp = polyCss(g.backPoly)
  topLayer.style.clipPath = fp
  topLayer.style.webkitClipPath = fp

  const sinP = Math.sin(g.progress * Math.PI)
  const deg = (g.theta * 180) / Math.PI
  const baseHalfH = window.innerHeight * 1.5

  // Camada 2: sombra projetada sobre a próxima página (lado revelado, direção -u)
  cn.shadowBase.hidden = false
  cn.shadowBase.style.transform = `translate3d(${g.mx.toFixed(1)}px,${(g.my - baseHalfH).toFixed(1)}px,0) rotate(${(deg + 180).toFixed(2)}deg)`
  cn.shadowBase.style.opacity = String(clamp(sinP * (dark ? 0.72 : 1)))
  cn.shadowBase.style.background = `linear-gradient(90deg, rgba(0,0,0,${dark ? 0.28 : 0.18}) 0px, rgba(0,0,0,${dark ? 0.10 : 0.06}) 24px, rgba(0,0,0,0) 64px)`

  // Camada 3.5: sombra projetada pela folha elevada sobre a página atual (direção +u)
  cn.shadowFront.hidden = false
  cn.shadowFront.style.transform = `translate3d(${(g.mx - 64).toFixed(1)}px,${(g.my - baseHalfH).toFixed(1)}px,0) rotate(${(deg + 180).toFixed(2)}deg)`
  cn.shadowFront.style.opacity = String(clamp(sinP * (dark ? 0.50 : 0.68)))
  cn.shadowFront.style.background = `linear-gradient(270deg, rgba(0,0,0,0.14) 0px, rgba(0,0,0,0.04) 20px, rgba(0,0,0,0) 64px)`

  // Camada 4: verso espelhado da folha dobrada com papel do tema + brilho especular
  cn.backWrap.hidden = false
  cn.backSheet.style.willChange = 'transform, clip-path'
  cn.backSheet.style.clipPath = bp
  cn.backSheet.style.webkitClipPath = bp
  cn.backSheet.style.transform = g.matrix
  cn.backCrease.style.transform = `translate3d(${g.mx.toFixed(1)}px,${(g.my - baseHalfH).toFixed(1)}px,0) rotate(${(deg + 180).toFixed(2)}deg)`
  cn.backCrease.style.background = `linear-gradient(90deg, rgba(0,0,0,0.08) 0px, rgba(255,255,255,${dark ? 0.14 : 0.34}) 12px, rgba(0,0,0,0.05) 48px, rgba(0,0,0,0) 96px)`
  return g
}

function paintSlide(d, t) {
  resetStageStyles()
  curLayer.style.visibility = 'visible'
  nxtLayer.style.visibility = 'visible'
  curLayer.style.willChange = 'transform'
  nxtLayer.style.willChange = 'transform'
  curLayer.style.transform = `translate3d(${(-d * t * W).toFixed(1)}px,0,0)`
  nxtLayer.style.transform = `translate3d(${(d * (1 - t) * W).toFixed(1)}px,0,0)`
  curLayer.style.zIndex = '2'
  nxtLayer.style.zIndex = '1'
}

function cancelAnim() {
  if (animRaf) { cancelAnimationFrame(animRaf); animRaf = 0 }
}

function runFadeTurn(d) {
  cancelAnim()
  busy = true
  resetStageStyles()
  curLayer.style.visibility = 'visible'
  curLayer.style.zIndex = '2'
  nxtLayer.style.visibility = 'visible'
  nxtLayer.style.zIndex = '1'
  nxtLayer.style.opacity = '0'
  let midSwapped = false
  const t0 = performance.now()
  const step = now => {
    const dt = now - t0
    // 0->85ms: atual fade-out; 80->190ms: próxima fade-in (10-15ms fundo limpo)
    const outK = clamp(dt / 85)
    const inK = clamp((dt - 80) / 110)
    curLayer.style.opacity = String(1 - easeFadeOut(outK))
    nxtLayer.style.opacity = String(easeFadeIn(inK))
    if (!midSwapped && dt >= 95) {
      midSwapped = true
      commitAnchorFromLayer(nxtLayer)
    }
    if (dt < 190) animRaf = requestAnimationFrame(step)
    else { animRaf = 0; finishTurn(true) }
  }
  animRaf = requestAnimationFrame(step)
}

function runSlideAnim(d, fromT, toT, ms) {
  return new Promise(ok => {
    cancelAnim()
    const t0 = performance.now()
    let crossed = fromT >= 0.5
    const step = now => {
      const k = clamp((now - t0) / ms)
      const val = fromT + (toT - fromT) * easeCurlOut(k)
      paintSlide(d, val)
      if (!crossed && toT === 1 && val >= 0.5) { crossed = true; commitAnchorFromLayer(nxtLayer) }
      if (k < 1) animRaf = requestAnimationFrame(step)
      else { animRaf = 0; ok() }
    }
    animRaf = requestAnimationFrame(step)
  })
}

function runCurlAnim(topLayer, baseLayer, fromP, toP, startY, ms, onCross) {
  return new Promise(ok => {
    cancelAnim()
    const t0 = performance.now()
    let crossed = false
    const step = now => {
      const k = clamp((now - t0) / ms)
      const e = easeCurlOut(k)
      const px = fromP.x + (toP.x - fromP.x) * e
      const py = fromP.y + (toP.y - fromP.y) * e
      const g = applyCurlFrame(topLayer, baseLayer, px, py, startY, true)
      if (k < 1) animRaf = requestAnimationFrame(step)
      else { animRaf = 0; ok() }
    }
    animRaf = requestAnimationFrame(step)
  })
}

function commitAnchorFromLayer(layer) {
  if (!layer || layer._i === undefined) return
  const f = (layer._p + 0.01) / Math.max(1, layer._n)
  anchor = makeAnchor(layer._i, f * (sizes[layer._i] || 0))
  updateUIReadout(anchor)
}

async function isEmptySection(ci) {
  try {
    const content = await chapterContent(ci)
    const txt = (content.querySelector('.c')?.textContent || '').trim()
    const hasMedia = !!content.querySelector('img, svg, picture, image')
    if (ci > 0 && ci < 3 && hasMedia && txt.length < 120) {
      const srcs = c => [...c.querySelectorAll('img, image')].map(n => n.getAttribute('src') || n.getAttribute('xlink:href') || n.getAttribute('href')).join()
      if (srcs(content) && srcs(content) === srcs(await chapterContent(0))) return true
    }
    return !txt && !hasMedia
  } catch {
    return false
  }
}

async function prepareAdjacent(d) {
  let ci = curLayer._i
  let pi = curLayer._p + d
  if (pi < 0 || pi >= curLayer._n) {
    do {
      ci += d
      if (!book.sections[ci]) return false
      if (book.sections[ci]?.linear === 'no') continue
      if (await isEmptySection(ci)) continue
      break
    } while (true)
    pi = d > 0 ? 0 : -1
  }
  await renderLayer(nxtLayer, ci, pi)
  return true
}

function finishTurn(swap) {
  if (swap) [curLayer, nxtLayer] = [nxtLayer, curLayer]
  resetStageStyles()
  curLayer.style.zIndex = '2'
  curLayer.style.visibility = 'visible'
  nxtLayer.style.zIndex = '1'
  nxtLayer.style.visibility = 'hidden'
  busy = false
  if (swap) commitAnchorFromLayer(curLayer)
  else updateUIReadout(anchor)
}

async function turnPage(d, tapY = H * 0.72) {
  if (isScrolling()) {
    scrollBox.scrollBy({ top: d * scrollBox.clientHeight * 0.88, behavior: 'smooth' })
    return
  }
  if (busy || !curLayer || !book) return
  busy = true
  if (!await prepareAdjacent(d)) { busy = false; return }
  if (prefs.turn === 'fade') {
    runFadeTurn(d)
    return
  }
  if (prefs.turn === 'slide') {
    await runSlideAnim(d, 0, 1, 290)
    finishTurn(true)
    return
  }
  // Folhear (2D curl)
  if (d > 0) {
    syncBackBleed(curLayer)
    await runCurlAnim(curLayer, nxtLayer, { x: W, y: tapY }, { x: -W, y: tapY < H * 0.33 ? 0 : tapY > H * 0.67 ? H : tapY }, tapY, 320, () => commitAnchorFromLayer(nxtLayer))
    finishTurn(true)
  } else {
    syncBackBleed(nxtLayer)
    const cy = tapY < H * 0.33 ? 0 : tapY > H * 0.67 ? H : tapY
    await runCurlAnim(nxtLayer, curLayer, { x: -W, y: cy }, { x: W, y: cy }, tapY, 320, () => commitAnchorFromLayer(nxtLayer))
    finishTurn(true)
  }
}

// =========================================================
// Rolagem contínua ("Rolar") + barra vertical direita + edge fades
// =========================================================
async function makeScrollChapter(ci) {
  const wrap = el('div', { className: 'scroll-chap', dataset: { i: String(ci) } })
  const sr = wrap.attachShadow({ mode: 'open' })
  const content = (await chapterContent(ci)).cloneNode(true)
  const flow = el('div', { className: 'flow' }, content)
  sr.replaceChildren(flow, buildChapterCss(true))
  await Promise.all([...flow.querySelectorAll('img')].map(img => img.decode ? img.decode().catch(() => {}) : Promise.resolve()))
  return wrap
}

async function startScrollAt(a) {
  const g = ++scrollGen
  scrollLoading = true
  cancelAnim()
  resetStageStyles()
  stage.hidden = true
  scrollBox.hidden = false
  scrollBox.replaceChildren()
  $('#scrollFadeTop').hidden = false
  $('#scrollFadeBot').hidden = false
  $('#scrollHeader').hidden = false
  $('#scrollFooter').hidden = false
  $('#scrubberBubble').classList.remove('show')
  readerEl.classList.add('is-scroll')

  let ci = clamp(a.chapterIndex, 0, Math.max(0, sizes.length - 1))
  const ch = await makeScrollChapter(ci)
  if (g !== scrollGen) return
  scrollBox.replaceChildren(ch)
  scrollLo = scrollHi = ci
  const f = sizes[ci] ? clamp(a.charOffsetInChapter / sizes[ci], 0, 0.999) : 0
  scrollBox.scrollTop = Math.max(0, ch.offsetTop - 64 + f * ch.offsetHeight)
  scrollLoading = false
  await fillScroll()
  updateScrollPosition()
  updateVThumb()
  showVScroll()
}

async function fillScroll() {
  if (scrollLoading || scrollBox.hidden) return
  const g = scrollGen
  scrollLoading = true
  while (scrollHi < sizes.length - 1 && scrollBox.scrollHeight - scrollBox.scrollTop < scrollBox.clientHeight * 2.5) {
    let nxt = scrollHi + 1
    if (book.sections[nxt]?.linear === 'no') { scrollHi = nxt; continue }
    const ch = await makeScrollChapter(nxt)
    if (g !== scrollGen) return
    scrollBox.append(ch)
    scrollHi = nxt
  }
  if (scrollLo > 0 && scrollBox.scrollTop < scrollBox.clientHeight && Date.now() - (lastScroll || 0) > 400) {
    let prv = scrollLo - 1
    if (book.sections[prv]?.linear === 'no') { scrollLo = prv }
    else {
      const ch = await makeScrollChapter(prv)
      if (g !== scrollGen) return
      if (Date.now() - (lastScroll || 0) <= 400) { scrollLoading = false; return }
      const prevH = scrollBox.scrollHeight
      scrollBox.prepend(ch)
      scrollBox.scrollTop += scrollBox.scrollHeight - prevH
      scrollLo = prv
    }
  }
  scrollLoading = false
}

function updateScrollPosition() {
  if (scrollBox.hidden || !scrollBox.children.length) return
  const top = scrollBox.scrollTop + 40
  const children = [...scrollBox.children]
  const active = children.findLast(c => c.offsetTop <= top) || children[0]
  if (!active) return
  const ci = +active.dataset.i
  const fracInCh = clamp((top - active.offsetTop) / Math.max(1, active.offsetHeight), 0, 0.9999)
  anchor = makeAnchor(ci, fracInCh * (sizes[ci] || 0))
  updateUIReadout(anchor)
  updateVThumb()
}

function updateVThumb() {
  if (!isScrolling() || scrollBox.hidden) return
  const trackH = vscroll.clientHeight || 400
  const viewH = Math.max(1, scrollBox.clientHeight)
  const totalH = Math.max(viewH, scrollBox.scrollHeight)
  const thumbH = Math.max(36, trackH * (viewH / totalH))
  const maxScroll = Math.max(1, totalH - viewH)
  const y = clamp(scrollBox.scrollTop / maxScroll) * Math.max(0, trackH - thumbH)
  vthumb.style.height = `${thumbH.toFixed(1)}px`
  vthumb.style.transform = `translate3d(0,${y.toFixed(1)}px,0)`
  return { trackH, thumbH, y }
}

function showVScroll() {
  vscroll.classList.add('visible')
  clearTimeout(vscrollHideTimer)
  if (!vDragging) {
    vscrollHideTimer = setTimeout(() => vscroll.classList.remove('visible'), 900)
  }
}

scrollBox.addEventListener('scroll', () => {
  if (scrollBox.hidden) return
  if (!vscrollRaf) {
    vscrollRaf = requestAnimationFrame(() => {
      vscrollRaf = 0
      updateScrollPosition()
      fillScroll()
      showVScroll()
    })
  }
}, { passive: true })

// Arraste interativo na barra vertical direita
vscroll.addEventListener('pointerdown', e => {
  if (!isScrolling()) return
  e.stopPropagation()
  vDragging = true
  clearTimeout(vscrollHideTimer)
  vscroll.classList.add('visible', 'dragging')
  vpill.classList.add('show')
  vscroll.setPointerCapture(e.pointerId)
  scrubVScroll(e.clientY)
})
vscroll.addEventListener('pointermove', e => {
  if (!vDragging) return
  scrubVScroll(e.clientY)
})
const endVDrag = () => {
  if (!vDragging) return
  vDragging = false
  vscroll.classList.remove('dragging')
  vpill.classList.remove('show')
  vscrollHideTimer = setTimeout(() => vscroll.classList.remove('visible'), 900)
}
vscroll.addEventListener('pointerup', endVDrag)
vscroll.addEventListener('pointercancel', endVDrag)

function scrubVScroll(clientY) {
  const vr = vscroll.getBoundingClientRect()
  const frac = clamp((clientY - vr.top) / Math.max(1, vr.height))
  // Mapeia suavemente ao livro inteiro pelo cache unificado
  const targetPage = Math.max(1, Math.round(frac * totalPagesAll()))
  const targetA = anchorFromGlobalPage(targetPage)
  const chTitle = chapterTitleFor(targetA.chapterIndex)
  vpill.textContent = chTitle ? `Pág. ${targetPage} · ${chTitle}` : `Pág. ${targetPage}`
  vpill.style.transform = `translate3d(0,${clamp(clientY - 16, 48, window.innerHeight - 64)}px,0)`
  scrollBox.scrollTop = frac * Math.max(0, scrollBox.scrollHeight - scrollBox.clientHeight)
  updateVThumb()
}

// =========================================================
// Salto unificado preservando âncora exata
// =========================================================
async function jumpToAnchor(targetA) {
  anchor = makeAnchor(targetA.chapterIndex, targetA.charOffsetInChapter)
  if (isScrolling()) {
    await startScrollAt(anchor)
    return
  }
  stage.hidden = false
  scrollBox.hidden = true
  scrollBox.replaceChildren()
  $('#scrollFadeTop').hidden = true
  $('#scrollFadeBot').hidden = true
  $('#scrollHeader').hidden = true
  $('#scrollFooter').hidden = true
  vscroll.classList.remove('visible', 'dragging')
  readerEl.classList.remove('is-scroll')

  const ci = anchor.chapterIndex
  await renderLayer(curLayer, ci, 0)
  const f = sizes[ci] ? clamp(anchor.charOffsetInChapter / sizes[ci], 0, 0.9999) : 0
  const p = Math.min(curLayer._n - 1, Math.floor(f * curLayer._n))
  await renderLayer(curLayer, ci, Math.max(0, p))
  finishTurn(false)
}

async function jumpToHref(ci, id) {
  if (isScrolling()) {
    await startScrollAt(makeAnchor(ci, 0))
    if (id) {
      const ch = [...scrollBox.children].find(c => +c.dataset.i === ci)
      const node = ch?.shadowRoot?.getElementById(id)
      if (node) node.scrollIntoView({ behavior: 'instant' })
    }
    return
  }
  await renderLayer(curLayer, ci, 0)
  let p = 0
  if (id) {
    const node = curLayer._sr.getElementById(id)
    if (node && curLayer._flow) {
      const { shift } = getColMetrics()
      p = Math.max(0, Math.floor((node.getBoundingClientRect().left - curLayer._flow.getBoundingClientRect().left) / shift))
    }
  }
  await renderLayer(curLayer, ci, p)
  finishTurn(false)
  commitAnchorFromLayer(curLayer)
}

// =========================================================
// Abrir / Fechar livro
// =========================================================
async function openBook(b) {
  rec = b
  rec.bookmarks = Array.isArray(rec.bookmarks) ? rec.bookmarks : []
  rec.highlights = Array.isArray(rec.highlights) ? rec.highlights : []
  busy = true
  hideToast()
  hideReturnBtn()
  closePopovers(true)
  closeOptionsSheet()
  $('#lib').hidden = true
  $('#tabbar').hidden = true
  document.body.classList.add('reading')
  readerEl.classList.remove('hidden-view', 'show-ui')
  $('#remPill').textContent = 'Abrindo…'
  try {
    book = await makeBook(new File([b.file], 'livro.epub', { type: 'application/epub+zip' }))
    chapCache = new Map()
    chapTextCache = new Map()
    pageCache = new Map()
    sizes = book.sections.map(s => s.linear === 'no' ? 0 : (s.size || 0))
    totalChars = 0
    starts = sizes.map(s => { const st = totalChars; totalChars += s; return st })
    totalChars = Math.max(1, totalChars)

    curLayer = createPageLayer()
    nxtLayer = createPageLayer()
    const cn = ensureCurlNodes()
    stage.replaceChildren(nxtLayer, cn.shadowBase, curLayer, cn.shadowFront, cn.backWrap)
    applyTheme(false)
    calcLayoutDims()
    b.opened = Date.now()
    const startA = b.anchor ? makeAnchor(b.anchor.chapterIndex, b.anchor.charOffsetInChapter) : anchorFromFraction(b.fraction || 0)
    await jumpToAnchor(startA)
    applyGuide()
    busy = false
  } catch (err) {
    console.error(err)
    await openModalConfirm({ title: 'Erro ao abrir livro', msg: 'Não consegui abrir este EPUB. Verifique se ele não possui DRM.', okLabel: 'OK', danger: false })
    closeReader()
  }
}

function closeReader() {
  cancelAnim()
  scrollGen++
  hideToast()
  hideReturnBtn()
  closePopovers(true)
  closeOptionsSheet()
  closeSolid('#toc')
  closeSolid('#customize')
  closeSolid('#fontSheet')
  closeSolid('#searchSheet')
  scrollBox.hidden = true
  scrollBox.replaceChildren()
  stage.replaceChildren()
  curLayer = nxtLayer = null
  curlNodes = null
  busy = false
  readerEl.classList.add('hidden-view')
  readerEl.classList.remove('show-ui', 'is-scroll')
  document.body.classList.remove('reading')
  $('#lib').hidden = false
  $('#tabbar').hidden = false
  if (rec) saveBook(rec).then(renderLibrary)
  else renderLibrary()
}

// =========================================================
// Gestos (tap rápido / arraste curl 2D / slide / fade)
// =========================================================
function followLink(a, ci) {
  const href = a.getAttribute('href')
  if (/^(https?|mailto):/i.test(href)) { if (confirm('Abrir link externo?\n' + href)) window.open(href, '_blank', 'noopener'); return }
  const full = book.sections[ci]?.resolveHref?.(href) ?? href
  const r = book.resolveHref(full)
  if (!r) return
  showReturnBtn(anchor)
  jumpToHref(r.index, decodeURIComponent(href.split('#')[1] || ''))
}
function handleTap(x, y) {
  if (!tradBox.hidden) return hideTrad()
  if (!openPopEl && !optSheet.classList.contains('open')) {
    let n = document.elementFromPoint(x, y)
    while (n?.shadowRoot) { const m = n.shadowRoot.elementFromPoint(x, y); if (!m || m === n) break; n = m }
    const a = n?.closest?.('a[href]')
    if (a) return followLink(a, anchor.chapterIndex)
    const w = wordAt(x, y)
    if (w) return translate(w, w)
  }
  if (openPopEl) { closePopovers(); return }
  if (optSheet.classList.contains('open')) { closeOptionsSheet(); return }
  if (!isScrolling()) {
    if (x < W * 0.25) { turnPage(-1, y); return }
    if (x > W * 0.75) { turnPage(1, y); return }
  }
  readerEl.classList.toggle('show-ui')
  updateUIReadout(anchor)
}

let gesture = null
stage.addEventListener('pointerdown', e => {
  if (!book || !curLayer || isScrolling()) return
  if (e.target.closest('button, input, .popover')) return
  // Permite interromper animação em andamento e assumir o dedo!
  if (animRaf) {
    cancelAnim()
    finishTurn(false)
  }
  if (busy) return
  gesture = {
    id: e.pointerId,
    startX: e.clientX, startY: e.clientY,
    x: e.clientX, y: e.clientY,
    lastX: e.clientX, lastT: e.timeStamp, vx: 0,
    dir: 0, ready: null, ok: false,
  }
  stage.setPointerCapture(e.pointerId)
})

stage.addEventListener('pointermove', e => {
  if (!gesture || e.pointerId !== gesture.id) return
  const g = gesture
  const dt = Math.max(1, e.timeStamp - g.lastT)
  g.vx = (e.clientX - g.lastX) / dt
  g.lastX = e.clientX
  g.lastT = e.timeStamp
  const mid = g.startY > H * 0.33 && g.startY < H * 0.67
  g.x += (e.clientX - g.x) * 0.65
  g.y += (g.startY + (e.clientY - g.startY) * (mid ? 0.55 : 1) - g.y) * 0.65
  const dx = e.clientX - g.startX
  if (!g.dir) {
    if (Math.hypot(dx, e.clientY - g.startY) < 10) return
    if (prefs.turn === 'fade') {
      g.dir = dx < 0 ? 1 : -1
      return
    }
    // Direção baseada no arraste ou borda inicial
    g.dir = dx < 0 ? 1 : -1
    busy = true
    g.ready = prepareAdjacent(g.dir).then(ok => {
      g.ok = ok
      if (ok && gesture === g && prefs.turn === 'curl') {
        syncBackBleed(g.dir > 0 ? curLayer : nxtLayer)
      }
      return ok
    })
  }
  if (prefs.turn === 'fade' || !g.ok) return
  if (prefs.turn === 'slide') {
    paintSlide(g.dir, clamp(-g.dir * dx / W))
  } else {
    if (g.dir > 0) {
      applyCurlFrame(curLayer, nxtLayer, g.x, g.y, g.startY, false)
    } else {
      applyCurlFrame(nxtLayer, curLayer, g.x * 2 - W, g.y, g.startY, false)
    }
  }
})

async function endGesture(e) {
  const g = gesture
  if (!g || e.pointerId !== g.id) return
  gesture = null
  const dx = e.clientX - g.startX
  const totalMove = Math.hypot(dx, e.clientY - g.startY)
  if (!g.dir || totalMove < 10) {
    if (g.dir && g.ready) {
      await g.ready.catch(() => false)
      finishTurn(false)
    } else {
      busy = false
    }
    if (e.type === 'pointerup') handleTap(e.clientX, e.clientY)
    return
  }
  if (prefs.turn === 'fade') {
    if (Math.abs(dx) > 40) turnPage(dx < 0 ? 1 : -1)
    return
  }
  if (!await g.ready) { busy = false; return }
  const speedInDir = -g.dir * g.vx
  if (prefs.turn === 'slide') {
    const prog = clamp(-g.dir * dx / W)
    const commit = e.type === 'pointerup' && (prog > 0.35 || speedInDir > 0.45)
    await runSlideAnim(g.dir, prog, commit ? 1 : 0, commit ? 280 : 220)
    finishTurn(commit)
  } else {
    const cy = g.startY < H * 0.33 ? 0 : g.startY > H * 0.67 ? H : g.startY
    const prog = g.dir > 0 ? clamp((W - g.x) / (1.2 * W)) : clamp(g.x / (1.2 * W))
    const commit = e.type === 'pointerup' && (prog > 0.35 || speedInDir > 0.45)
    if (g.dir > 0) {
      const dest = commit ? { x: -W, y: cy } : { x: W, y: cy }
      await runCurlAnim(curLayer, nxtLayer, { x: g.x, y: g.y }, dest, g.startY, commit ? 320 : 240, commit ? () => commitAnchorFromLayer(nxtLayer) : null)
      finishTurn(commit)
    } else {
      const dest = commit ? { x: W, y: cy } : { x: -W, y: cy }
      await runCurlAnim(nxtLayer, curLayer, { x: g.x * 2 - W, y: g.y }, dest, g.startY, commit ? 320 : 240, commit ? () => commitAnchorFromLayer(nxtLayer) : null)
      finishTurn(commit)
    }
  }
}
stage.addEventListener('pointerup', endGesture)
stage.addEventListener('pointercancel', endGesture)

scrollBox.addEventListener('click', e => {
  if (e.target.closest('button, a, #vscroll')) return
  const sel = window.getSelection?.()?.toString?.()
  if (sel) return
  if (openPopEl) { closePopovers(); return }
  readerEl.classList.toggle('show-ui')
  updateUIReadout(anchor)
})

let wheelAcc = 0, wheelLock = false, wheelIdle = 0
addEventListener('wheel', e => {
  if (readerEl.classList.contains('hidden-view') || isScrolling() || openPopEl || optSheet.classList.contains('open')) return
  if ($('#toc').classList.contains('open') || $('#customize').classList.contains('open') || $('#fontSheet').classList.contains('open') || $('#searchSheet').classList.contains('open') || $('#collectionsSheet').classList.contains('open') || !$('#modalBackdrop').hidden) return
  clearTimeout(wheelIdle)
  wheelIdle = setTimeout(() => { wheelAcc = 0; wheelLock = false }, 220)
  wheelAcc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
  if (!wheelLock && Math.abs(wheelAcc) > 40) { wheelLock = true; turnPage(Math.sign(wheelAcc)) }
}, { passive: true })

addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!$('#modalBackdrop').hidden) closeModal(null)
    else if (openPopEl) closePopovers()
    else if ($('#fontSheet').classList.contains('open')) closeSolid('#fontSheet')
    else if ($('#collectionsSheet').classList.contains('open')) closeSolid('#collectionsSheet')
    else if (optSheet.classList.contains('open')) closeOptionsSheet()
    else if ($('#customize').classList.contains('open')) closeSolid('#customize')
    else if ($('#searchSheet').classList.contains('open')) closeSolid('#searchSheet')
    else if ($('#toc').classList.contains('open')) closeSolid('#toc')
    return
  }
  if (readerEl.classList.contains('hidden-view')) return
  if ($('#searchSheet').classList.contains('open') || $('#toc').classList.contains('open') || $('#customize').classList.contains('open') || $('#fontSheet').classList.contains('open') || !$('#modalBackdrop').hidden) return
  const d = ['ArrowRight', 'PageDown', ' '].includes(e.key) ? 1 : ['ArrowLeft', 'PageUp'].includes(e.key) ? -1 : 0
  if (d) { e.preventDefault(); turnPage(d) }
})

let resizeTimer = 0
addEventListener('resize', () => {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => {
    if (book && curLayer) {
      const savedA = anchor
      calcLayoutDims()
      jumpToAnchor(savedA)
    }
  }, 220)
})

// Links internos nos capítulos
for (const target of [stage, scrollBox]) {
  target.addEventListener('click', e => {
    if (e.composedPath().some(n => n.localName === 'a')) e.preventDefault()
  })
}

// =========================================================
// Guia de Leitura (faixa translúcida arrastável)
// =========================================================
function applyGuide() {
  const g = $('#guide')
  if (!prefs.guideEnabled || prefs.guideIntensity === 'none') {
    g.hidden = true
    return
  }
  g.hidden = false
  const ops = { high: 0.68, medium: 0.48, low: 0.28, none: 0 }
  const op = ops[prefs.guideIntensity] ?? 0.34
  $('#guideTop').style.background = `rgba(0,0,0,${op})`
  $('#guideBot').style.background = `rgba(0,0,0,${op})`
  const bandH = 92
  const cy = clamp(prefs.guideY * window.innerHeight, bandH / 2 + 24, window.innerHeight - bandH / 2 - 24)
  $('#guideBand').style.top = `${cy - bandH / 2}px`
  $('#guideTop').style.height = `${cy - bandH / 2}px`
  $('#guideBot').style.top = `${cy + bandH / 2}px`
}
$('#guideBand').addEventListener('pointerdown', e => {
  guideDragging = true
  $('#guideBand').setPointerCapture(e.pointerId)
})
$('#guideBand').addEventListener('pointermove', e => {
  if (!guideDragging) return
  prefs.guideY = clamp(e.clientY / window.innerHeight, 0.08, 0.92)
  applyGuide()
})
const endGuide = () => { if (guideDragging) { guideDragging = false; savePrefs() } }
$('#guideBand').addEventListener('pointerup', endGuide)
$('#guideBand').addEventListener('pointercancel', endGuide)

// =========================================================
// Tema / Aparência / Brilho (0ms troca de fundo, 95ms fade texto)
// =========================================================
function syncOptionsDark() {
  const dark = isDarkUI()
  document.documentElement.dataset.ui = dark ? 'dark' : 'light'
  // Atualiza miniaturas dos 6 temas para modo claro ou escuro
  for (const card of $('#themes').children) {
    const tName = card.dataset.theme
    const spec = THEMES[tName]
    const sw = dark ? spec.dark : spec.light
    card.style.background = sw.card
    card.style.color = sw.cardFg
    const lbl = card.querySelector('span')
    if (lbl) lbl.style.color = sw.labelFg || ''
    card.classList.toggle('on', tName === prefs.theme)
  }
  syncLightFill()
}

function applyTheme(redraw = true, swapFade = false) {
  const sp = activeThemeSpec()
  const root = document.documentElement
  root.dataset.ui = sp.dark ? 'dark' : 'light'
  root.style.setProperty('--bg', sp.pal.bg)
  root.style.setProperty('--bg-rgb', hexToRgb(sp.pal.bg))
  root.style.setProperty('--fg', sp.pal.fg)
  root.style.setProperty('--curl-back', sp.pal.curl)
  root.style.setProperty('--curl-back-rgb', hexToRgb(sp.pal.curl))
  root.style.setProperty('--ui-sheet-solid', sp.dark ? '#1C1C1E' : '#FAF9F6')
  $('#dim').style.opacity = String(clamp(1 - prefs.light, 0, 0.62))
  $('#light').value = String(prefs.light)
  syncOptionsDark()
  savePrefs()
  if (redraw && book && curLayer) {
    const savedA = anchor
    if (swapFade) {
      readerEl.classList.add('text-swap')
      setTimeout(async () => {
        calcLayoutDims()
        await jumpToAnchor(savedA)
        requestAnimationFrame(() => readerEl.classList.remove('text-swap'))
      }, 65)
    } else {
      calcLayoutDims()
      jumpToAnchor(savedA)
    }
  }
}

function renderThemeCards() {
  const box = $('#themes')
  if (box.children.length) { syncOptionsDark(); return }
  for (const [name, t] of Object.entries(THEMES)) {
    const btn = el('button', {
      className: 'theme-card pressable',
      type: 'button',
      dataset: { theme: name },
      onclick: () => { prefs.theme = name; applyTheme(true, true) },
    },
      el('b', { textContent: 'Aa', style: `font-family:${t.font};font-weight:${t.weight};letter-spacing:${t.ls}em` }),
      el('span', { textContent: name }),
    )
    box.append(btn)
  }
  syncOptionsDark()
}

// =========================================================
// Popovers dentro do leitor & Temas e Ajustes
// =========================================================
$('#close').onclick = closeReader

let lastMark = 0
$('#bookmarkBtn').onclick = async () => {
  if (!rec || Date.now() - lastMark < 400) return
  lastMark = Date.now()
  const info = globalPageFromAnchor(anchor)
  rec.bookmarks = Array.isArray(rec.bookmarks) ? rec.bookmarks : []
  const idx = rec.bookmarks.findIndex(b => b.page === info.globalPage)
  if (idx >= 0) {
    rec.bookmarks.splice(idx, 1)
    showToast('Marcador: Removido')
  } else {
    rec.bookmarks.push({
      id: crypto.randomUUID(),
      page: info.globalPage,
      chapterIndex: anchor.chapterIndex,
      charOffsetInChapter: anchor.charOffsetInChapter,
      chapter: chapterTitleFor(anchor.chapterIndex),
      createdAt: Date.now(),
    })
    rec.bookmarks.sort((a, b) => a.page - b.page)
    showToast('Marcador: Adicionado')
  }
  syncBookmarkBtn(info.globalPage)
  await saveBook(rec)
}

$('#menu').onclick = e => {
  const pop = $('#readerPop')
  const guideOn = !!(prefs.guideEnabled && prefs.guideIntensity !== 'none')
  const guideBtn = el('button', {
    className: 'pop-shortcut' + (guideOn ? ' active' : ''),
    type: 'button',
    onclick: ev => {
      if (guideOn) {
        ev.stopPropagation()
        const set = (k, lbl) => { prefs.guideIntensity = k; prefs.guideEnabled = k !== 'none'; savePrefs(); applyGuide(); closePopovers(true); showToast(prefs.guideEnabled ? `Guia de Leitura: ${lbl}` : 'Guia de Leitura: Desativado') }
        pop.replaceChildren(
          el('div', { className: 'popover-head', textContent: 'Escurecimento do Fundo' }),
          ...[['high', 'Alto'], ['medium', 'Médio'], ['low', 'Baixo'], ['none', 'Nenhum']].map(([k, lbl]) => popItem(lbl, { checked: prefs.guideIntensity === k, onclick: () => set(k, lbl) })),
          el('div', { className: 'popover-sep' }),
          popItem('Desativar Guia de Leitura', { onclick: () => set('none', '') }),
        )
        return
      }
      prefs.guideEnabled = true
      if (prefs.guideEnabled && prefs.guideIntensity === 'none') prefs.guideIntensity = 'medium'
      savePrefs()
      applyGuide()
      showToast(prefs.guideEnabled ? 'Guia de Leitura: Ativado' : 'Guia de Leitura: Desativado')
      closePopovers(true)
    },
  })
  guideBtn.innerHTML = `${iconGuide()}<span>Guia de Leitura</span>`

  const shareBtn = el('button', {
    className: 'pop-shortcut',
    type: 'button',
    onclick: () => {
      closePopovers(true)
      const sel = window.getSelection?.()?.toString?.()?.trim() || ''
      shareText(rec?.title || 'Livro', sel)
    },
  })
  shareBtn.innerHTML = `${iconShare()}<span>Compartilhar</span>`

  pop.replaceChildren(
    el('div', { className: 'pop-shortcuts' }, guideBtn, shareBtn),
    el('div', { className: 'popover-sep' }),
    popItem('Índice', { icon: iconList(), onclick: openTocSheet }),
    popItem('Buscar no Livro', { icon: iconSearch(), onclick: openSearchSheet }),
    el('div', { className: 'popover-sep' }),
    popItem('AA  Temas e Ajustes', { onclick: openOptionsSheet }),
  )
  openPopover(pop, e.currentTarget, { above: true, alignRight: true })
}

$('#smaller').onclick = () => { prefs.size = Math.max(13, prefs.size - 2); applyTheme(true) }
$('#bigger').onclick = () => { prefs.size = Math.min(31, prefs.size + 2); applyTheme(true) }
$('#light').oninput = e => { prefs.light = clamp(parseFloat(e.target.value), 0.38, 1); applyTheme(false) }

$('#turnBtn').onclick = e => {
  const pop = $('#turnPop')
  const curTurn = prefs.turn
  const modes = [
    ['slide', 'Deslizar'],
    ['curl', 'Folhear'],
    ['fade', 'Esmaecimento Rápido'],
    ['scroll', 'Rolar'],
  ]
  const ico = d => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
  const icons = {
    slide: ico('<rect x="3" y="5" width="7" height="14" rx="1"/><rect x="14" y="5" width="7" height="14" rx="1"/><path d="M8 22h8m-2-2 2 2-2 2"/>'),
    curl: ico('<path d="M5 3h14v12l-6 6H5zM13 21v-6h6"/>'),
    fade: ico('<rect x="5" y="3" width="14" height="18" rx="2" stroke-dasharray="3 3"/><path d="M9 12h6"/>'),
    scroll: ico('<rect x="4" y="3" width="12" height="18" rx="2"/><path d="M20 7v10m-2-8 2-2 2 2m-4 6 2 2 2-2"/>'),
  }
  pop.replaceChildren(...modes.map(([k, lbl]) => popItem(lbl, {
    icon: icons[k],
    checked: curTurn === k,
    onclick: () => {
      prefs.turn = k
      savePrefs()
      closePopovers(true)
      if (book) {
        calcLayoutDims()
        jumpToAnchor(anchor)
      }
    },
  })))
  openPopover(pop, e.currentTarget, { above: true, alignRight: true })
}

$('#appearBtn').onclick = e => {
  const pop = $('#appearPop')
  const modes = [
    ['light', 'Clara'],
    ['dark', 'Escura'],
    ['system', 'Igual à do Dispositivo'],
    ['ambient', 'Igual à do Ambiente'],
  ]
  pop.replaceChildren(...modes.map(([k, lbl]) => popItem(lbl, {
    checked: prefs.appearance === k,
    onclick: () => { prefs.appearance = k; closePopovers(true); applyTheme(true, true) },
  })))
  openPopover(pop, e.currentTarget, { above: true, alignRight: true })
}

// Botão discreto de retorno após salto (Índice / Buscar / scrubber)
$('#returnBtn').onclick = async () => {
  if (!lastJumpOrigin || !book) return
  const dest = lastJumpOrigin
  hideReturnBtn()
  await jumpToAnchor(dest)
}

// Scrubber inferior (apenas modos paginados — lê e escreve o mesmo mapa unificado)
const bar = $('#bar')
const scrubberBubble = $('#scrubberBubble')
bar.addEventListener('input', e => {
  if (!book || isScrolling()) return
  const f = clamp(parseFloat(e.target.value), 0, 1)
  const targetPage = clamp(Math.round(1 + f * (totalPagesAll() - 1)), 1, totalPagesAll())
  const targetA = anchorFromGlobalPage(targetPage)
  const ch = chapterTitleFor(targetA.chapterIndex)
  scrubberBubble.textContent = ch ? `Pág. ${targetPage} · ${ch}` : `Pág. ${targetPage}`
  scrubberBubble.classList.add('show')
})
bar.addEventListener('change', e => {
  scrubberBubble.classList.remove('show')
  if (!book || isScrolling()) return
  const f = clamp(parseFloat(e.target.value), 0, 1)
  const targetPage = clamp(Math.round(1 + f * (totalPagesAll() - 1)), 1, totalPagesAll())
  showReturnBtn(anchor)
  jumpToAnchor(anchorFromGlobalPage(targetPage))
})
for (const ev of ['pointerup', 'pointercancel']) {
  bar.addEventListener(ev, () => scrubberBubble.classList.remove('show'), { passive: true })
}

// =========================================================
// Índice opaco com 3 abas deslizantes (Capítulos | Marcadores | Destaques)
// =========================================================
let tocTab = 'chapters'
function setTocTab(tab) {
  tocTab = tab
  const idx = tab === 'chapters' ? 0 : tab === 'bookmarks' ? 1 : 2
  $('#tocSegInd').style.transform = `translate3d(${idx * 100}%,0,0)`
  renderTocList()
}
$$('#tocSeg button').forEach(btn => { btn.onclick = () => setTocTab(btn.dataset.tab) })
$('#tocClose').onclick = () => closeSolid('#toc')

function renderTocList() {
  const list = $('#tocList')
  list.replaceChildren()
  if (tocTab === 'chapters') {
    const hasCover = book?.toc?.some(i => /^(capa|cover)$/i.test((i.label || '').trim()))
    const rows = []
    if (!hasCover) {
      rows.push(el('button', {
        className: 'toc-row' + (anchor.chapterIndex === 0 ? ' on' : ''),
        type: 'button',
        onclick: () => { showReturnBtn(anchor); closeSolid('#toc'); jumpToAnchor(makeAnchor(0, 0)) },
      }, el('span', { textContent: 'Capa' }), el('span', { className: 'pg', textContent: '1' })))
    }
    let activeMarked = anchor.chapterIndex === 0 && !hasCover
    const flatten = (items = [], depth = 0) => items.flatMap(it => {
      const r = book?.resolveHref?.(it.href)
      const isHere = !activeMarked && r?.index === anchor.chapterIndex
      if (isHere) activeMarked = true
      const pg = r ? pageBeforeChapter(r.index) + 1 : ''
      return [
        el('button', {
          className: 'toc-row' + (isHere ? ' on' : ''),
          type: 'button',
          style: `padding-left:${12 + depth * 16}px`,
          onclick: () => {
            showReturnBtn(anchor)
            closeSolid('#toc')
            if (r) jumpToHref(r.index, it.href.split('#')[1])
          },
        }, el('span', { textContent: (it.label || '').trim() }), el('span', { className: 'pg', textContent: String(pg) })),
        ...flatten(it.subitems || [], depth + 1),
      ]
    })
    rows.push(...flatten(book?.toc))
    list.append(...rows)
    return
  }

  if (tocTab === 'bookmarks') {
    const bms = rec?.bookmarks || []
    if (!bms.length) {
      list.append(el('div', { className: 'empty-tab', textContent: 'Nenhum marcador ainda. Toque no ícone de marcador no topo da página para salvar.' }))
      return
    }
    for (const bm of bms) {
      const row = el('div', { className: 'toc-sub-row' },
        el('button', {
          type: 'button',
          onclick: () => { closeSolid('#toc'); jumpToAnchor(makeAnchor(bm.chapterIndex, bm.charOffsetInChapter)) },
        }, el('strong', { textContent: bm.chapter || `Página ${bm.page}` }), el('small', { textContent: `Página ${bm.page}` })),
        el('button', {
          className: 'toc-del', type: 'button', textContent: 'Remover',
          onclick: async () => {
            rec.bookmarks = rec.bookmarks.filter(x => x.id !== bm.id)
            await saveBook(rec)
            syncBookmarkBtn(globalPageFromAnchor(anchor).globalPage)
            renderTocList()
          },
        }),
      )
      list.append(row)
    }
    return
  }

  // Destaques
  const hls = rec?.highlights || []
  if (!hls.length) {
    list.append(el('div', { className: 'empty-tab', textContent: 'Nenhum destaque salvo neste livro ainda.' }))
    return
  }
  for (const hl of hls) {
    list.append(el('div', { className: 'toc-sub-row' },
      el('button', {
        type: 'button',
        onclick: () => { closeSolid('#toc'); jumpToAnchor(makeAnchor(hl.chapterIndex, hl.charOffsetInChapter)) },
      }, el('strong', { textContent: `Página ${hl.page}` }), el('small', { textContent: hl.text || '' })),
      el('button', {
        className: 'toc-del', type: 'button', textContent: 'Remover',
        onclick: async () => {
          rec.highlights = rec.highlights.filter(x => x.id !== hl.id)
          await saveBook(rec)
          renderTocList()
        },
      }),
    ))
  }
}

function openTocSheet() {
  const info = globalPageFromAnchor(anchor)
  $('#tocTitle').textContent = rec?.title || 'Livro'
  $('#tocPageLbl').textContent = `Página ${info.globalPage} de ${info.totalPages}`
  setTocTab('chapters')
  openSolid('#toc')
}

// =========================================================
// Folha "Personalizar Tema" (prévia ao vivo -> confirma em ✓)
// =========================================================
let draftCust = null
const COLS_LABELS = { auto: 'Definir Automaticamente', '1': '1', '2': '2' }
function getPreviewParagraph() {
  const txt = chapTextCache.get(anchor.chapterIndex) || ''
  if (txt.length > 90) {
    const start = Math.min(txt.length - 200, Math.max(0, anchor.charOffsetInChapter))
    const slice = txt.slice(start, start + 280).trim()
    return slice || 'A leitura ganha fluidez quando a tipografia respeita o ritmo natural dos olhos em cada página.'
  }
  return 'A leitura ganha fluidez quando a tipografia, a entrelinha e as margens respeitam o ritmo natural dos olhos em cada página.'
}
function renderFontSheet() {
  const body = $('#fontListBody')
  const list = el('div', { className: 'font-list' },
    ...LOCAL_FONTS.map(([name, css]) => {
      const row = el('button', {
        type: 'button',
        className: 'font-row',
        style: css ? `font-family:${css}` : '',
        onclick: () => {
          draftCust.fontName = name
          renderCustPreview()
          closeSolid('#fontSheet')
        },
      }, el('span', { textContent: name }))
      if ((draftCust.fontName || 'Original') === name) {
        const ck = document.createElement('span')
        ck.innerHTML = iconCheck()
        ck.style.color = '#0A84FF'
        ck.style.display = 'inline-flex'
        row.append(ck)
      }
      return row
    }),
  )
  body.replaceChildren(list)
}
function renderCustPreview() {
  const base = THEMES[prefs.theme]
  const dark = base.forceDark || resolveAppearanceDark()
  const pal = dark ? base.dark : base.light
  $('#customize').style.setProperty('--cust-bg', pal.bg)
  $('#customize').style.setProperty('--cust-fg', pal.fg)
  $('#customize').style.setProperty('--cust-card', dark ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.04)')
  const fontObj = draftCust.fontName ? LOCAL_FONTS.find(f => f[0] === draftCust.fontName) : null
  const font = (fontObj && fontObj[1]) ? fontObj[1] : base.font
  const weight = draftCust.bold ? Math.max(600, base.weight) : base.weight
  const lh = draftCust.access ? draftCust.lh : base.lh
  const cs = draftCust.access ? draftCust.cs / 100 : base.ls
  const ws = draftCust.access ? draftCust.ws / 100 : base.ws
  const prev = $('#custPreview')
  prev.style.fontFamily = font
  prev.style.fontWeight = String(weight)
  prev.style.lineHeight = String(lh)
  prev.style.letterSpacing = `${cs}em`
  prev.style.wordSpacing = `${ws}em`
  $('#custPreviewP').style.textAlign = draftCust.justify ? 'justify' : 'left'

  $('#custBold').classList.toggle('on', !!draftCust.bold)
  $('#custBold').setAttribute('aria-checked', String(!!draftCust.bold))
  $('#custAccessToggle').classList.toggle('on', !!draftCust.access)
  $('#custAccessToggle').setAttribute('aria-checked', String(!!draftCust.access))
  $('#custSliders').hidden = !draftCust.access
  $('#custJustify').classList.toggle('on', !!draftCust.justify)
  $('#custJustify').setAttribute('aria-checked', String(!!draftCust.justify))
  $('#custLh').value = String(draftCust.lh)
  $('#custLhVal').textContent = Number(draftCust.lh).toFixed(2)
  $('#custCs').value = String(draftCust.cs)
  $('#custCsVal').textContent = `${draftCust.cs > 0 ? '+' : ''}${draftCust.cs}%`
  $('#custWs').value = String(draftCust.ws)
  $('#custWsVal').textContent = `${draftCust.ws > 0 ? '+' : ''}${draftCust.ws}%`
  $('#custMg').value = String(draftCust.mg)
  $('#custMgVal').textContent = `${draftCust.mg > 0 ? '+' : ''}${draftCust.mg}%`
  $('#custColsVal').textContent = COLS_LABELS[draftCust.cols || 'auto'] || 'Definir Automaticamente'
  $('#custFontVal').textContent = draftCust.fontName || 'Original'
  syncCustLh(); syncCustCs(); syncCustWs(); syncCustMg()
}

$('#customizeBtn').onclick = () => {
  const base = THEMES[prefs.theme]
  const cur = prefs.custom[prefs.theme] || {}
  draftCust = {
    fontName: cur.fontName || 'Original',
    bold: !!cur.bold,
    access: !!cur.access,
    lh: typeof cur.lh === 'number' ? cur.lh : base.lh,
    cs: typeof cur.cs === 'number' ? cur.cs : Math.round(base.ls * 100),
    ws: typeof cur.ws === 'number' ? cur.ws : Math.round(base.ws * 100),
    mg: typeof cur.mg === 'number' ? cur.mg : 0,
    cols: cur.cols || 'auto',
    justify: cur.justify !== undefined ? !!cur.justify : false,
  }
  $('#custPreviewP').textContent = getPreviewParagraph()
  renderCustPreview()
  closeOptionsSheet()
  openSolid('#customize')
}
$('#custClose').onclick = () => { closeSolid('#customize'); closePopovers(true); openOptionsSheet() }
$('#custFontBtn').onclick = () => { renderFontSheet(); openSolid('#fontSheet') }
$('#fontCloseBtn').onclick = () => closeSolid('#fontSheet')
$('#custColsBtn').onclick = e => {
  const pop = $('#colsPop')
  const opts = [['auto', 'Definir Automaticamente'], ['1', '1'], ['2', '2']]
  pop.replaceChildren(...opts.map(([k, lbl]) => popItem(lbl, {
    checked: (draftCust.cols || 'auto') === k,
    onclick: () => {
      draftCust.cols = k
      renderCustPreview()
      closePopovers(true)
    },
  })))
  openPopover(pop, e.currentTarget, { above: true, alignRight: true })
}
$('#custBold').onclick = () => { draftCust.bold = !draftCust.bold; renderCustPreview() }
$('#custAccessToggle').onclick = () => { draftCust.access = !draftCust.access; renderCustPreview() }
$('#custLh').oninput = e => { draftCust.lh = parseFloat(e.target.value); renderCustPreview() }
$('#custCs').oninput = e => { draftCust.cs = parseInt(e.target.value, 10); renderCustPreview() }
$('#custWs').oninput = e => { draftCust.ws = parseInt(e.target.value, 10); renderCustPreview() }
$('#custMg').oninput = e => { draftCust.mg = parseInt(e.target.value, 10); renderCustPreview() }
$('#custJustify').onclick = () => { draftCust.justify = !draftCust.justify; renderCustPreview() }
$('#custReset').onclick = () => {
  const base = THEMES[prefs.theme]
  draftCust = { fontName: 'Original', bold: false, access: false, lh: base.lh, cs: Math.round(base.ls * 100), ws: Math.round(base.ws * 100), mg: 0, cols: 'auto', justify: false }
  renderCustPreview()
}
$('#custApply').onclick = () => {
  prefs.custom[prefs.theme] = { ...draftCust }
  closeSolid('#customize')
  applyTheme(true, true)
}

// =========================================================
// Buscar no Livro (tela cheia opaca + visualViewport dock)
// =========================================================
let searchGen = 0
function syncSearchClear() {
  $('#searchClearBtn').hidden = !$('#searchInput').value.length
}
function openSearchSheet() {
  openSolid('#searchSheet')
  syncSearchClear()
  if ($('#searchInput').value.trim()) runBookSearch($('#searchInput').value)
  else {
    renderRecentSearches()
    $('#searchSheet .search-results')?.append(el('p', { className: 'search-peek', textContent: getPreviewParagraph() }))
  }
  setTimeout(() => $('#searchInput').focus(), 200)
}
$('#searchClose').onclick = () => closeSolid('#searchSheet')
$('#searchClearBtn').onclick = () => {
  $('#searchInput').value = ''
  syncSearchClear()
  renderRecentSearches()
  $('#searchInput').focus()
}

function renderRecentSearches() {
  const box = $('#searchResults')
  box.replaceChildren()
  box.append(el('div', { className: 'search-sec-hdr' },
    el('span', { textContent: 'Buscas Recentes' }),
    el('button', { type: 'button', textContent: 'Limpar', onclick: () => { prefs.recentSearches = []; savePrefs(); renderRecentSearches() } }),
  ))
  if (!prefs.recentSearches.length) {
    box.append(el('div', { className: 'empty-tab', textContent: 'Nenhuma busca recente. Digite uma palavra ou frase para buscar neste livro.' }))
    return
  }
  for (const term of prefs.recentSearches) {
    box.append(el('button', {
      className: 'search-row', type: 'button',
      onclick: () => { $('#searchInput').value = term; syncSearchClear(); runBookSearch(term) },
    }, el('div', { className: 'sr-txt', textContent: term })))
  }
}

async function runBookSearch(rawQ) {
  const q = (rawQ || '').trim()
  const box = $('#searchResults')
  syncSearchClear()
  if (!q) { renderRecentSearches(); return }
  const g = ++searchGen
  const ql = q.toLowerCase()
  box.replaceChildren(el('div', { className: 'search-loading' }, el('span', { className: 'spinner' }), el('span', { textContent: 'Buscando…' })))
  const hits = []
  for (let i = 0; i < book.sections.length; i++) {
    if (book.sections[i]?.linear === 'no') continue
    if (!chapTextCache.has(i)) await chapterContent(i).catch(() => {})
    if (g !== searchGen) return
    const txt = chapTextCache.get(i) || ''
    const low = txt.toLowerCase()
    let pos = 0
    while ((pos = low.indexOf(ql, pos)) !== -1 && hits.length < 80) {
      const start = Math.max(0, pos - 42)
      const end = Math.min(txt.length, pos + q.length + 58)
      hits.push({ ci: i, offset: pos, snippet: txt.slice(start, end), matchStart: pos - start, matchLen: q.length })
      pos += q.length
    }
    if (hits.length >= 80) break
  }
  if (g !== searchGen) return
  if (!prefs.recentSearches.includes(q)) {
    prefs.recentSearches = [q, ...prefs.recentSearches].slice(0, 8)
    savePrefs()
  }
  box.replaceChildren()
  if (!hits.length) {
    box.append(el('div', { className: 'empty-tab', textContent: `Nenhum resultado para '${q}'.` }))
    return
  }
  for (const h of hits) {
    const pg = globalPageFromAnchor(makeAnchor(h.ci, h.offset)).globalPage
    const txtEl = el('div', { className: 'sr-txt' })
    txtEl.append(
      document.createTextNode((h.offset > 42 ? '…' : '') + h.snippet.slice(0, h.matchStart)),
      el('mark', { textContent: h.snippet.slice(h.matchStart, h.matchStart + h.matchLen) }),
      document.createTextNode(h.snippet.slice(h.matchStart + h.matchLen) + '…'),
    )
    box.append(el('button', {
      className: 'search-row', type: 'button',
      onclick: () => { showReturnBtn(anchor); closeSolid('#searchSheet'); jumpToAnchor(makeAnchor(h.ci, h.offset)) },
    }, el('div', { className: 'sr-top' }, el('span', { textContent: chapterTitleFor(h.ci) }), el('span', { textContent: `Pág. ${pg}` })), txtEl))
  }
}

let searchDebounce = 0
$('#searchInput').addEventListener('input', e => {
  syncSearchClear()
  clearTimeout(searchDebounce)
  searchDebounce = setTimeout(() => runBookSearch(e.target.value), 180)
})
$('#searchInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') { clearTimeout(searchDebounce); runBookSearch(e.target.value) }
})

// Mantém a cápsula de busca acima do teclado no iOS Safari via visualViewport
function syncSearchDock() {
  if (!window.visualViewport) return
  const vv = window.visualViewport
  const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
  $('#searchDock').style.transform = `translate3d(0,${-kb}px,0)`
}
window.visualViewport?.addEventListener('resize', syncSearchDock)
window.visualViewport?.addEventListener('scroll', syncSearchDock)

// =========================================================
// Inicialização
// =========================================================
renderThemeCards()
applyTheme(false)
renderLibrary()

stage.addEventListener('click', e => { if (e.composedPath().some(n => n.localName === 'a')) e.preventDefault() })
scrollBox.addEventListener('click', e => {
  const path = e.composedPath(), a = path.find(n => n.localName === 'a' && n.getAttribute('href'))
  if (!a) return
  e.preventDefault(); e.stopPropagation()
  followLink(a, +path.find(n => n.dataset?.i !== undefined)?.dataset.i)
})
navigator.serviceWorker?.register('sw.js').catch(console.error)
var lastScroll, idleFill
scrollBox.addEventListener('scroll', () => { lastScroll = Date.now(); clearTimeout(idleFill); idleFill = setTimeout(fillScroll, 450) }, { passive: true })

// atualização automática
const stamp = () => Promise.all(['app.js', 'index.html'].map(f => fetch(f, { cache: 'no-cache' }).then(r => r.text()))).then(t => t.join('')).catch(() => null)
const firstStamp = stamp()
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return flushBook()
  if (document.body.classList.contains('reading')) return
  const a = await firstStamp, b = await stamp()
  if (a && b && a !== b) location.reload()
})

// tradução: toque numa palavra, ou segure e arraste para uma frase
const tradBox = el('div', { id: 'trad', className: 'glass', hidden: true })
const marks = el('div', { id: 'marks' })
document.body.append(marks, tradBox)
function hideTrad() { tradBox.hidden = true; marks.replaceChildren() }
function wordAt(x, y) {
  let n = document.elementFromPoint(x, y)
  while (n?.shadowRoot) { const m = n.shadowRoot.elementFromPoint(x, y); if (!m || m === n) break; n = m }
  const block = n?.closest?.('p,li,h1,h2,h3,h4,blockquote,div')
  if (!block || block.classList.contains('c') || !block.closest('.c')) return
  const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT), r = document.createRange()
  for (let t; (t = walk.nextNode());) for (const m of t.data.matchAll(/[\p{L}\p{N}’'-]+/gu)) {
    r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length)
    if ([...r.getClientRects()].some(c => x >= c.left && x <= c.right && y >= c.top - 3 && y <= c.bottom + 3)) return { t, s: m.index, e: m.index + m[0].length, block }
  }
}
function rangeOf(a, b) {
  const one = w => { const r = document.createRange(); r.setStart(w.t, w.s); r.setEnd(w.t, w.e); return r }
  const ra = one(a), rb = one(b)
  if (ra.compareBoundaryPoints(Range.START_TO_START, rb) > 0) [a, b] = [b, a]
  const r = document.createRange(); r.setStart(a.t, a.s); r.setEnd(b.t, b.e)
  return r
}
function mark(r) {
  marks.replaceChildren(...[...r.getClientRects()].map(c => el('i', { style: `left:${c.left}px;top:${c.top}px;width:${c.width}px;height:${c.height}px` })))
}
const tradCache = new Map()
let tradSeq = 0
async function translate(a, b) {
  const r = rangeOf(a, b), text = r.toString().trim(), context = a.block.textContent.trim().slice(0, 600)
  mark(r)
  const c = r.getBoundingClientRect()
  tradBox.hidden = false
  tradBox.style.top = c.top > 170 ? '' : `${c.bottom + 10}px`
  tradBox.style.bottom = c.top > 170 ? `${innerHeight - c.top + 10}px` : ''
  tradBox.textContent = '…'
  const seq = ++tradSeq, id = text + '|' + context
  const out = t => { if (seq === tradSeq) tradBox.textContent = t }
  if (tradCache.has(id)) return out(tradCache.get(id))
  let key = localStorage.getItem('gemKey')
  if (!key) {
    key = (await openModalPrompt({ title: 'Chave do Gemini', msg: 'Cole sua chave do Google AI Studio. Ela fica só neste aparelho.', placeholder: 'Chave', okLabel: 'Salvar' }))?.trim()
    if (!key) return hideTrad()
    localStorage.setItem('gemKey', key)
  }
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ text: `Traduza para o português do Brasil somente o trecho "${text}", no sentido que ele tem neste contexto: "${context}". Se for parte de uma expressão, traduza a expressão. Responda só com a tradução.` }] }] }),
    })
    if (res.status === 429) return out('Limite grátis atingido. Tente daqui a pouco.')
    if (res.status === 400 || res.status === 403) { localStorage.removeItem('gemKey'); return out('A chave foi recusada. Toque na palavra de novo para colar outra.') }
    const t = (await res.json()).candidates?.[0]?.content?.parts?.map(p => p.text).join('').trim()
    if (!t) return out('Não consegui traduzir.')
    tradCache.set(id, t); out(t)
  } catch { out('Sem internet para traduzir.') }
}
let hold, from, to, downAt
addEventListener('pointerdown', e => {
  if (!book || !document.body.classList.contains('reading') || !e.composedPath().some(n => n === stage || n === scrollBox)) return
  downAt = { x: e.clientX, y: e.clientY }
  hold = setTimeout(() => {
    from = to = wordAt(downAt.x, downAt.y)
    if (from) { gesture = null; mark(rangeOf(from, to)) }
  }, 350)
}, true)
addEventListener('pointermove', e => {
  if (from) {
    e.stopPropagation()
    const w = wordAt(e.clientX, e.clientY)
    if (w && w.block === from.block) { to = w; mark(rangeOf(from, to)) }
  } else if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 8) clearTimeout(hold)
}, true)
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => {
  clearTimeout(hold); downAt = null
  if (!from) return
  e.stopPropagation()
  const a = from, b = to
  from = to = null
  if (type === 'pointerup') { translate(a, b); skipClick = Date.now() } else hideTrad()
}, true)
let skipClick = 0
addEventListener('click', e => { if (Date.now() - skipClick < 400) { e.stopPropagation(); e.preventDefault() } }, true)
addEventListener('touchmove', e => { if (from) e.preventDefault() }, { passive: false, capture: true })
scrollBox.addEventListener('click', e => {
  if (e.composedPath().some(n => n.localName === 'a')) return
  if (!tradBox.hidden) { e.stopPropagation(); return hideTrad() }
  const w = wordAt(e.clientX, e.clientY)
  if (w) { e.stopPropagation(); translate(w, w) }
})
scrollBox.addEventListener('scroll', () => { if (!from) hideTrad() }, { passive: true })
