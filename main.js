// The page's tabs, code colors and dithered pictures. No dependencies, no build step.
'use strict'

const $ = (s, el = document) => el.querySelector(s)
const $$ = (s, el = document) => [...el.querySelectorAll(s)]
const still = matchMedia('(prefers-reduced-motion: reduce)')
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

// ---------------------------------------------------------------- code colors

const TOKEN = /(\/\/.*)|("(?:[^"\\]|\\.)*")|\b(let|mut|move|pub|fn|for|in|if|else|while|is|needs|fails|provide|return|test|assert|struct|priv)\b|\b(\d[\w.]*)|(\.?\b[A-Z]\w*)|(\w+)(?=\()|([^\w\s"]+)/g
const KINDS = ['c', 's', 'k', 'n', 't', 'f', 'p']

function colorText(node) {
  const out = document.createDocumentFragment()
  let last = 0
  for (const m of node.data.matchAll(TOKEN)) {
    out.append(node.data.slice(last, m.index))
    const span = document.createElement('span')
    span.className = KINDS[m.slice(1).findIndex(g => g !== undefined)]
    span.textContent = m[0]
    out.append(span)
    last = m.index + m[0].length
  }
  out.append(node.data.slice(last))
  node.replaceWith(out)
}

/** Colors a `pre`, and gives each line a hanging indent for when it wraps. */
function colorCode(pre) {
  pre.innerHTML = pre.innerHTML.split('\n').map(line => {
    const indent = line.match(/^ */)[0].length
    return `<span class="l" style="--in:${indent}ch">${line}</span>`
  }).join('')
  const walk = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT)
  const texts = []
  while (walk.nextNode()) texts.push(walk.currentNode)
  texts.forEach(colorText)
}
$$('.code').forEach(colorCode)

// ---------------------------------------------------------------- tabs

/** Shows the chosen tab's panels (each group of `.panel` siblings) and calls `onPick(index, byUser)`. */
function setupTabs(root, onPick = () => {}) {
  const list = $('.tabs', root)
  if (!list) return
  const buttons = $$('button', list)
  const groups = new Map()
  for (const p of $$('.panel', root)) {
    if (!groups.has(p.parentElement)) groups.set(p.parentElement, [])
    groups.get(p.parentElement).push(p)
  }
  const pick = (i, byUser) => {
    buttons.forEach((b, j) => { b.setAttribute('aria-selected', j === i); b.tabIndex = j === i ? 0 : -1 })
    for (const panels of groups.values()) panels.forEach((p, j) => { p.hidden = j !== i })
    onPick(i, byUser)
  }
  buttons.forEach((b, i) => {
    b.onclick = () => pick(i, true)
    b.onkeydown = e => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: buttons.length - 1 }[e.key]
      if (to === undefined) return
      e.preventDefault()
      const j = (to + buttons.length) % buttons.length
      buttons[j].focus()
      pick(j, true)
    }
  })
  pick(0, false)
  return pick
}

// ---------------------------------------------------------------- dithered pictures

const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21].map(v => (v + .5) / 64)
const DOT = Math.max(1, Math.floor(1.5 * devicePixelRatio) / devicePixelRatio) // CSS pixels per dot: whole screen pixels, about 1.5

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b
}

/** Brightness from 0 to 1 at every dot, drawn as white or red dots through a Bayer pattern. All coordinates are CSS pixels. */
class Plate {
  constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext('2d') }
  size(w, h) {
    this.w = Math.max(1, Math.round(w / DOT)); this.h = Math.max(1, Math.round(h / DOT))
    this.canvas.width = this.w; this.canvas.height = this.h
    this.white = new Float32Array(this.w * this.h); this.red = new Float32Array(this.w * this.h)
    this.image = this.ctx.createImageData(this.w, this.h)
  }
  clear() { this.white.fill(0); this.red.fill(0) }
  /** Calls `f(x, y)` for each dot in a box and adds its result. */
  add(x0, y0, x1, y1, red, f) {
    const to = red ? this.red : this.white
    const a = clamp(Math.floor(x0 / DOT), 0, this.w), b = clamp(Math.ceil(x1 / DOT), 0, this.w)
    const c = clamp(Math.floor(y0 / DOT), 0, this.h), d = clamp(Math.ceil(y1 / DOT), 0, this.h)
    for (let j = c; j < d; j++) for (let i = a; i < b; i++) to[j * this.w + i] += f((i + .5) * DOT, (j + .5) * DOT)
  }
  stars(seed, count) {
    for (let i = 0; i < count; i++) {
      const at = Math.floor(hash(i, seed) * this.h) * this.w + Math.floor(hash(seed, i) * this.w)
      this.white[at] = .25 + .75 * hash(i, i + seed)
    }
  }
  /** A cratered moon lit from the upper left. */
  moon(cx, cy, r, { red = false, light = 1, seed = 1 } = {}) {
    this.add(cx - r, cy - r, cx + r, cy + r, red, (x, y) => {
      const u = (x - cx) / r, v = (y - cy) / r, d = u * u + v * v
      if (d > 1) return 0
      const n = Math.sqrt(1 - d)
      const ground = noise(u * 3 + seed * 9, v * 3 + seed * 5) * .6 + noise(u * 8 + seed, v * 8) * .4
      return clamp((-.55 * u - .62 * v + .56 * n) * (.45 + .95 * ground) + .05, .035, 1) * light
    })
  }
  glow(x0, y0, r, light, red) {
    this.add(x0 - r, y0 - r, x0 + r, y0 + r, red, (x, y) => light * Math.max(0, 1 - Math.hypot(x - x0, y - y0) / r) ** 2)
  }
  /** A bright head at `at` (0 to 1) of a curve, with a fading tail. */
  comet(curve, at, red) {
    for (let i = 0; i < 26; i++) {
      const s = at - i * .012
      if (s < 0 || s > 1) continue
      const [x, y] = curve(s)
      this.glow(x, y, 9 - i * .22, (1 - i / 26) * .5, red)
    }
    if (at <= 1) { const [x, y] = curve(at); this.glow(x, y, 6, 1, false) }
  }
  show() {
    const px = this.image.data
    for (let j = 0, k = 0; j < this.h; j++) for (let i = 0; i < this.w; i++, k++) {
      const t = BAYER[(j & 7) * 8 + (i & 7)], p = k * 4
      if (this.white[k] > t) { px[p] = 233; px[p + 1] = 230; px[p + 2] = 222; px[p + 3] = 255 }
      else if (this.red[k] > t) { px[p] = 226; px[p + 1] = 34; px[p + 2] = 62; px[p + 3] = 255 }
      else px[p + 3] = 0
    }
    this.ctx.putImageData(this.image, 0, 0)
  }
}

const bezier = (x0, y0, x1, y1) => s => {
  const m = (x0 + x1) / 2, r = 1 - s
  return [r * r * r * x0 + 3 * r * r * s * m + 3 * r * s * s * m + s * s * s * x1, r * r * r * y0 + 3 * r * r * s * y0 + 3 * r * s * s * y1 + s * s * s * y1]
}
const wire = (x0, y0, x1, y1, color, width = 1) => {
  const m = (x0 + x1) / 2
  return `<path d="M${x0} ${y0}C${m} ${y0} ${m} ${y1} ${x1} ${y1}" fill="none" stroke="${color}" stroke-width="${width}"/>`
}
const text = (x, y, s, cls = '', anchor = 'middle') => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${s}</text>`

/**
 * A picture `height(width)` tall: `draw(plate, w, h, ms)` paints the dots, where `ms` counts from the last `play()`.
 * It animates for `length` ms after `play()`, and only while on screen.
 */
function scene(el, height, draw, onSize = () => {}) {
  const canvas = document.createElement('canvas'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  canvas.setAttribute('aria-hidden', 'true'); svg.setAttribute('aria-hidden', 'true')
  el.prepend(canvas, svg)
  const plate = new Plate(canvas)
  const s = { el, svg, w: 0, h: 0, start: -1e9, length: 0, visible: false, queued: false }
  const frame = now => {
    s.queued = false
    const ms = still.matches ? 1e9 : now - s.start
    plate.clear(); draw(plate, s.w, s.h, Math.max(0, ms)); plate.show()
    if (ms < s.length) s.redraw()
  }
  s.redraw = () => { if (!s.queued && s.visible && s.w) { s.queued = true; requestAnimationFrame(frame) } }
  s.play = length => { s.start = performance.now(); s.length = length; s.redraw() }
  new ResizeObserver(() => {
    const w = el.clientWidth
    if (!w || w === s.w) return
    s.w = w; s.h = height(w); el.style.height = s.h + 'px'
    plate.size(s.w, s.h); onSize(s); s.redraw()
  }).observe(el)
  new IntersectionObserver(([e]) => { s.visible = e.isIntersecting; s.redraw() }, { rootMargin: '100px' }).observe(el)
  return s
}

const show = (x, digits = 2) => Math.abs(x) < .5 * 10 ** -digits ? '0' : String(+x.toFixed(digits))

// ---------------------------------------------------------------- start

setupTabs($('#start'))
for (const b of $$('.cmd')) {
  b.onclick = async () => {
    const label = $('em', b)
    const lines = $$(':scope > span > span', b).map(l => l.textContent).join('\n')
    try { await navigator.clipboard.writeText(lines); label.textContent = 'copied' } catch { label.textContent = 'copying is blocked' }
    setTimeout(() => { label.textContent = 'copy' }, 1500)
  }
}

// ---------------------------------------------------------------- autograd

{
  const root = $('#autograd'), status = $('.status', root), X = [3, 4]
  let w, moment, square, steps, mode = 0, before = null
  const reset = () => { w = [.5, -1]; moment = [0, 0]; square = [0, 0]; steps = 0; before = null }
  reset()
  const y = () => X[0] * w[0] + X[1] * w[1]
  const grads = () => X.map(x => 2 * y() * x)
  // What torch.optim.Adam does with its defaults and a learning rate of 0.1.
  const adam = () => {
    const g = grads(); steps++
    w = w.map((v, i) => {
      moment[i] = .9 * moment[i] + .1 * g[i]; square[i] = .999 * square[i] + .001 * g[i] * g[i]
      return v - .1 * (moment[i] / (1 - .9 ** steps)) / (Math.sqrt(square[i] / (1 - .999 ** steps)) + 1e-8)
    })
  }
  const place = s => {
    const narrow = s.w < 560, r = narrow ? 24 : 36
    return { r, narrow, w: [narrow ? 34 : 70, 56], x: [narrow ? 34 : 70, 204], y: [s.w * .4, 130], q: [s.w * .65, 130], l: [s.w - (narrow ? 30 : 64), 130] }
  }
  const wires = p => [['w', 'y'], ['x', 'y'], ['y', 'q'], ['q', 'l']].map(([a, b]) => [p[a][0] + p.r + 4, p[a][1], p[b][0] - p.r - 4, p[b][1]])
  const LENGTH = 1500
  const s = scene($('.scene', root), () => 272, (d, W, H, ms) => {
    const p = place(s), t = ms / LENGTH, loss = clamp(y() ** 2 / 6.25, 0, 1), back = mode > 0
    d.stars(3, 70)
    d.moon(...p.w, p.r, { red: back, seed: 1 }); d.moon(...p.x, p.r, { seed: 2, light: .8 })
    d.moon(...p.y, p.r, { seed: 3 }); d.moon(...p.q, p.r, { seed: 4 })
    d.moon(...p.l, p.r, { red: true, seed: 5, light: .35 + .9 * loss })
    const ws = wires(p).map(c => bezier(...c))
    if (t < 1) for (const [i, from] of [[0, 0], [1, 0], [2, .33], [3, .66]]) {
      const start = back ? .66 - from : from, at = (t - start) / .33
      if (at > 0 && at < 1.3) d.comet(back ? v => ws[i](1 - v) : ws[i], at, back)
    }
  }, () => label())
  const label = () => {
    if (!s.w) return
    const p = place(s), g = grads(), back = mode === 1, below = p.r + 21
    const pairOf = v => `[${v.map(n => show(n)).join(', ')}]`
    const at = (n, name, value, grad) => text(p[n][0], p[n][1] - p.r - 9, name, 'dim') + text(p[n][0], p[n][1] + below, value) + (back && grad ? text(p[n][0], p[n][1] + below + 20, grad, 'red') : '')
    // On a narrow screen the left column's labels start at its edge.
    s.svg.innerHTML = wires(p).map(c => wire(...c, back ? '#a01a30' : '#55524c', 1.2)).join('')
      + (p.narrow
        ? text(0, p.w[1] - p.r - 9, 'w', 'dim', 'start') + text(0, p.w[1] + below, back ? pairOf(g) : pairOf(w), back ? 'red' : '', 'start')
          + text(0, p.x[1] - p.r - 9, 'x', 'dim', 'start') + text(0, p.x[1] + below - 2, '[3, 4]', '', 'start')
        : at('w', 'w', pairOf(w), pairOf(g)) + at('x', 'x', '[3, 4]'))
      + at('y', 'x · w', show(y()), show(2 * y())) + at('q', 'squared', show(y() ** 2), '1')
      + (p.narrow ? text(s.w, p.l[1] - p.r - 9, 'loss', 'dim', 'end') + text(s.w, p.l[1] + below, show(y() ** 2), '', 'end') : at('l', 'loss', show(y() ** 2), '1'))
    const stamp = v => `<span class="stamp">loss ${v}</span> `
    status.innerHTML = mode === 0 ? stamp(show(y() ** 2)) + 'values run from left to right.'
      : mode === 1 ? stamp(show(y() ** 2)) + `gradients run back: ${pairOf(g)} is how fast the loss changes with each weight.`
      : stamp(show(y() ** 2)) + `it was ${show(before)}. ${steps} Adam step${steps === 1 ? '' : 's'} at a rate of 0.1.`
    for (const m of $$('mark[data-when]', root)) m.toggleAttribute('data-lit', +m.dataset.when === mode)
  }
  const pick = setupTabs(root, (i, byUser) => {
    mode = i
    if (i === 2 && byUser) { before = y() ** 2; adam() }
    label(); s.play(LENGTH)
  })
  $('.act', root).onclick = () => { reset(); pick(0, true) }
}

// ---------------------------------------------------------------- models

{
  const root = $('#models'), status = $('.status', root)
  const all = ['the', 'torch', 'is', 'lit', 'and', 'it', 'keeps', 'burning']
  let mode = 0, token = 4, words = all, buttons = []
  const r = () => Math.min(30, s.w / words.length * .36), cx = i => (i + .5) * s.w / words.length, cy = () => s.h - 66
  const arc = (a, b) => v => { const h = Math.min(120, 26 + 15 * Math.abs(b - a)); return [cx(a) + (cx(b) - cx(a)) * v, cy() - r() - 6 - 4 * h * v * (1 - v)] }
  const hop = (a, b) => bezier(cx(a) + r(), cy(), cx(b) - r(), cy())
  const LENGTH = 1100
  const s = scene($('.scene', root), () => 236, (d, W, H, ms) => {
    d.stars(8, 60)
    const t = ms / LENGTH
    words.forEach((_, i) => d.moon(cx(i), cy(), r(), { seed: i + 2, light: i > token ? .22 : 1, red: i === token }))
    if (t >= 1.3) return
    if (mode === 0) for (let i = 0; i < token; i++) d.comet(arc(i, token), t, true)
    else for (let i = 0; i < token; i++) { const at = t * token - i; if (at > 0 && at < 1.3) d.comet(hop(i, i + 1), at, true) }
  }, () => {
    words = s.w < 560 ? all.slice(0, 5) : all
    token = Math.min(token, words.length - 1)
    buttons.forEach(b => b.remove())
    buttons = words.map((word, i) => {
      const b = document.createElement('button')
      b.type = 'button'; b.setAttribute('aria-label', `token ${i + 1}: ${word}`)
      Object.assign(b.style, { left: `${cx(i) - r() - 4}px`, top: `${cy() - r() - 4}px`, width: `${2 * r() + 8}px`, height: `${2 * r() + 42}px` })
      b.onclick = () => { token = i; label(); s.play(LENGTH * 1.4) }
      s.el.append(b)
      return b
    })
    label()
  })
  const label = () => {
    if (!s.w) return
    let out = ''
    if (mode === 0) for (let i = 0; i < token; i++) {
      out += `<path fill="none" stroke="#a01a30" stroke-width="1.2" d="M${Array.from({ length: 25 }, (_, k) => arc(i, token)(k / 24).map(v => v.toFixed(1)).join(' ')).join('L')}"/>`
    } else for (let i = 0; i < words.length - 1; i++) out += wire(cx(i) + r(), cy(), cx(i + 1) - r(), cy(), i < token ? '#c01c36' : '#35332f', 1.5)
    s.svg.innerHTML = out + words.map((word, i) => text(cx(i), cy() + r() + 27, word, i === token ? 'red' : i > token ? 'dim' : '')).join('')
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', i === token))
    const word = `“${words[token]}”`, n = token
    status.textContent = n === 0 ? `${word} is first, so it only has itself.`
      : mode === 0 ? `${word} looks straight at itself and ${n === 1 ? 'the token' : `all ${n} tokens`} before it. later ones are hidden.`
      : `${word} gets one state, passed along through ${n} token${n === 1 ? '' : 's'}${mode === 1 ? '. gates choose what it keeps.' : '.'}`
  }
  setupTabs(root, i => { mode = i; label(); s.play(LENGTH * 1.4) })
}

for (const id of ['port', 'hub']) setupTabs($('#' + id))

// ---------------------------------------------------------------- NaN

{
  const root = $('#nan'), grid = $('.cells', root), status = $('.status', root)
  const choices = [1, 2, -1, NaN, -Infinity], row = [1, NaN, 2, -1, 1]
  let mode = 0
  const name = v => Number.isNaN(v) ? 'NaN' : Math.abs(v) === Infinity ? (v < 0 ? '−∞' : '∞') : show(v).replace('-', '−')
  // Math.max gives NaN if any number is NaN, and a row of nothing but −∞ gives −∞ − −∞, also NaN.
  const exps = v => { const top = Math.max(...v), e = v.map(x => Math.exp(x - top)); return [e, e.reduce((a, b) => a + b), top] }
  const run = [
    v => v.map(x => Math.max(x, 0)),
    v => { const [e, sum] = exps(v); return e.map(x => x / sum) },
    v => { const [, sum, top] = exps(v); return [Math.log(sum) + top - v[0]] },
  ]
  const make = (tag, i) => {
    const el = document.createElement(tag), canvas = document.createElement('canvas'), span = document.createElement('span')
    el.className = 'cell'; canvas.setAttribute('aria-hidden', 'true'); el.append(canvas, span)
    const plate = new Plate(canvas)
    return { el, set(v, scale) {
      const nan = Number.isNaN(v)
      span.textContent = name(v); el.toggleAttribute('data-nan', nan)
      if (tag === 'button') el.setAttribute('aria-label', `input ${i + 1}: ${name(v)}`)
      const w = el.clientWidth || 100, h = el.clientHeight || 60
      const light = Number.isFinite(v) ? clamp(Math.abs(v) / scale, 0, 1) * .62 : 0
      plate.size(w, h)
      plate.add(0, 0, w, h, nan, (x, y) => nan ? hash(Math.floor(x / 3), Math.floor(y / 3) + i) * .9 : light * (.55 + .6 * noise(x / 16 + i * 7, y / 16)))
      plate.show()
    } }
  }
  const [inputs, outputs] = ['input', 'output'].map((label, r) => {
    const p = document.createElement('p'); p.textContent = label; grid.append(p)
    return row.map((_, i) => { const c = make(r ? 'div' : 'button', i); grid.append(c.el); return c })
  })
  inputs.forEach((c, i) => {
    c.el.type = 'button'
    c.el.onclick = () => { row[i] = choices[(choices.findIndex(v => Object.is(v, row[i])) + 1) % choices.length]; update() }
  })
  const update = () => {
    const out = run[mode](row), broke = out.some(Number.isNaN), given = row.some(Number.isNaN)
    outputs.forEach((c, i) => { c.el.hidden = i >= out.length })
    outputs[0].el.classList.toggle('wide', out.length === 1)
    inputs.forEach((c, i) => c.set(row[i], 2)); out.forEach((v, i) => outputs[i].set(v, mode === 1 ? 1 : 2))
    status.innerHTML = !broke ? 'no NaN here. click an input until it says NaN.'
      : '<span class="stamp" style="text-transform:none">NaN</span> ' + (!given ? 'every input is −∞, so there is no answer to give.'
        : mode === 0 ? 'it stays where it was. the other numbers are fine.'
        : mode === 1 ? 'one is enough: every output depends on the whole row.' : 'it reached the loss, so you can see that something broke.')
  }
  setupTabs(root, i => { mode = i; update() })
  let width = 0
  new ResizeObserver(() => { if (grid.clientWidth !== width) { width = grid.clientWidth; update() } }).observe(grid)
}

// ---------------------------------------------------------------- parity

{
  const root = $('#parity'), buttons = $$('.drops button', root), status = $('.status', root)
  const pick = i => {
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', i === j))
    const b = buttons[i], done = b.hasAttribute('data-done')
    status.innerHTML = (done ? '<span class="stamp">done</span> ' : `<span class="tag">${b.dataset.stage ? 'stage ' + b.dataset.stage : 'gap'}</span> `) + b.dataset.text + '.'
  }
  buttons.forEach((b, i) => { b.onclick = () => pick(i) })
  pick(0)
}

// ---------------------------------------------------------------- stored weights

{
  const root = $('#storage'), stats = $('.stats', root), N = 32
  let mode = 0, weights = [], round = 0
  const fresh = () => { round++; weights = Array.from({ length: N }, (_, i) => clamp(Math.sqrt(-2 * Math.log(hash(i, round) + 1e-9)) * Math.cos(6.283 * hash(round, i + 50)) * .32, -1, 1)) }
  fresh()
  const evenRound = x => { const f = Math.floor(x), d = x - f; return d > .5 || (d === .5 && f % 2) ? f + 1 : f }
  const keepBits = (x, bits) => { if (!x) return 0; const step = 2 ** (Math.floor(Math.log2(Math.abs(x))) - bits); return evenRound(x / step) * step }
  const awayRound = x => Math.sign(x) * Math.floor(Math.abs(x) + .5)
  // The encodings of torch/dtype.blood. A block's scale is kept as f16.
  const encode = [
    v => v,
    v => v.map(x => keepBits(x, 7)),
    v => { const d = Math.max(...v.map(Math.abs)) / 127; return v.map(x => d ? awayRound(x / d) * keepBits(d, 10) : 0) },
    v => { const top = v.reduce((a, x) => Math.abs(x) > Math.abs(a) ? x : a, 0), d = top / -8; return v.map(x => d ? (Math.min(15, Math.trunc(x / d + 8.5)) - 8) * keepBits(d, 10) : 0) },
  ]
  const BYTES = [128, 64, 34, 18]
  const X = i => (i + .5) * s.w / N, Y = v => s.h / 2 - v * (s.h / 2 - 12)
  const s = scene($('.scene', root), () => 230, (d, W) => {
    const kept = encode[mode](weights), half = Math.max(2, W / N * .34)
    d.add(0, Y(0) - .7, W, Y(0) + .7, false, () => .5)
    weights.forEach((v, i) => {
      const a = Y(v), b = Y(kept[i]), zero = Y(0)
      d.add(X(i) - half, Math.min(b, zero), X(i) + half, Math.max(b, zero), false, x => .2 + .5 * (1 - Math.abs(x - X(i) + half * .4) / half / 1.6))
      if (Math.abs(a - b) > .4) d.add(X(i) - half, Math.min(a, b) - .8, X(i) + half, Math.max(a, b) + .8, true, () => 1)
      d.add(X(i) - half, b - 1.5, X(i) + half, b + 1.5, false, () => 1)
    })
  })
  const update = () => {
    const kept = encode[mode](weights), error = Math.max(...weights.map((v, i) => Math.abs(v - kept[i])))
    stats.innerHTML = `<span><b>${BYTES[mode]} bytes</b> for 32 weights</span><span>${mode ? `<b>${(128 / BYTES[mode]).toFixed(1).replace('.0', '')}× smaller</b> than f32` : 'full size'}</span><span>largest error <b class="${mode ? 'red' : ''}">${error ? error.toPrecision(2) : '0'}</b></span>`
    s.redraw()
  }
  const drag = e => {
    const box = s.el.getBoundingClientRect(), i = clamp(Math.floor((e.clientX - box.left) / s.w * N), 0, N - 1)
    weights[i] = clamp((s.h / 2 - (e.clientY - box.top)) / (s.h / 2 - 12), -1, 1); update()
  }
  s.el.style.touchAction = 'pan-y'; s.el.style.cursor = 'ns-resize'
  s.el.onpointerdown = e => { s.el.setPointerCapture(e.pointerId); drag(e) }
  s.el.onpointermove = e => { if (s.el.hasPointerCapture(e.pointerId)) drag(e) }
  $('.act', root).onclick = () => { fresh(); update() }
  setupTabs(root, i => { mode = i; update() })
}

// ---------------------------------------------------------------- packages and access

{
  const root = $('#caps'), status = $('.status', root), code = $('#caps-code')
  const PACKAGES = [
    ['torch', 'tensors, autograd and parameters.'], ['torch.optim', 'Adam and gradient clipping.'], ['torch.nn', 'PyTorch\'s layers, recurrent networks and Transformer.'], ['torch.models', 'GPT-style decoders and language models.'],
    ['torch.data', 'shuffled batches, optionally prepared by other tasks.', 1], ['torch.io', 'checkpoints and weight files.', 0], ['torch.text', 'the GPT-2 style tokenizer.', 0],
    ['torch.hub', 'trained GPT-2 and Llama models.', 0], ['torch.threads', 'training and generation on several CPU threads.', 1], ['torch.cuda', 'training and generation on an NVIDIA GPU.', 2]]
  const DEVICES = [['files', '.Fs', ' --caps Fs'], ['tasks', '.Scheduler', ' --caps Scheduler'], ['GPU driver', 'allow_ffi', ' --allow-ffi']]
  let chosen = 4
  const ROW = 36, dy = i => 52 + i * 112, dx = () => s.w - (s.w < 560 ? 46 : 120), R = () => s.w < 560 ? 30 : 38
  const left = () => s.w < 560 ? 112 : 150
  const path = (i, k) => [left(), i * ROW + 30, dx() - R() - 8, dy(k)]
  const LENGTH = 800
  const s = scene($('.scene', root), () => 386, (d, W, H, ms) => {
    const on = PACKAGES[chosen][2], r = R(), x0 = dx()
    // A disk platter, a bundle of tasks and a chip.
    d.add(x0 - r, dy(0) - r, x0 + r, dy(0) + r, false, (x, y) => {
      const u = x - x0, v = y - dy(0), q = Math.hypot(u, v) / r
      if (q > 1 || q < .1) return 0
      return (q < .3 ? .9 : .2 + .65 * Math.abs(Math.cos(Math.atan2(v, u) - .7)) ** 5 + (q > .93 ? .5 : 0)) * (on === 0 ? 1 : .4)
    })
    for (let k = 0; k < 4; k++) d.moon(x0 + (k - 1.5) * r * .56, dy(1) + (k % 2 ? 1 : -1) * r * .34, r * .42, { seed: k + 3, light: on === 1 ? 1 : .4 })
    d.add(x0 - r, dy(2) - r, x0 + r, dy(2) + r, false, (x, y) => {
      const u = Math.abs(x - x0) / r, v = Math.abs(y - dy(2)) / r, q = Math.max(u, v), light = on === 2 ? 1 : .4
      if (q > .78) return Math.min(u, v) < .68 && (Math.min(u, v) * r) % 9 < 4 ? .8 * light : 0
      return (q > .7 ? .9 : q < .4 ? .75 - .5 * (u + v) : .16) * light
    })
    if (on !== undefined && ms < LENGTH * 1.3) d.comet(bezier(...path(chosen, on)), ms / LENGTH, true)
  }, () => label())
  const buttons = PACKAGES.map(([name], i) => {
    const b = document.createElement('button')
    b.type = 'button'; b.className = 'pkg'; b.textContent = name; b.style.top = `${i * ROW + 14}px`
    b.onclick = () => { chosen = i; label(); s.play(LENGTH * 1.3) }
    s.el.append(b)
    return b
  })
  const label = () => {
    if (!s.w) return
    const [name, about, on] = PACKAGES[chosen]
    let out = PACKAGES.map(([, , k], i) => k === undefined || i === chosen ? '' : wire(...path(i, k), '#3b3935')).join('')
    if (on !== undefined) { const p = path(chosen, on); out += wire(...p, '#dc1f3a', 1.8) + `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="#dc1f3a"/><circle cx="${p[2]}" cy="${p[3]}" r="4" fill="#dc1f3a" stroke="#eceae4" stroke-width="1.5"/>` }
    s.svg.innerHTML = out + DEVICES.map(([n], k) => text(dx(), dy(k) + R() + 19, n, on === k ? '' : 'dim')).join('')
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', i === chosen))
    status.innerHTML = `${about} ` + (on === undefined ? '<span class="stamp">no access</span>' : `needs <span class="stamp" style="text-transform:none">${DEVICES[on][1]}</span>`)
    const folder = name.replace('.', '/')
    code.textContent = `blood pkg add $REPO --branch main --path ${folder}${name === 'torch' ? '' : ` --name ${name}`}`
    if (on !== undefined) { const m = document.createElement('mark'); m.dataset.lit = ''; m.textContent = DEVICES[on][2].trim(); code.append(' ', m) }
  }
}
