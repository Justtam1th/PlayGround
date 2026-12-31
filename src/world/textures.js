import * as THREE from 'three'
import { makeCanvas, canvasTexture, paintNoise, heightToNormal, mulberry32, lerp, clamp, roundRect } from '../core/utils.js'

const FONT_DISPLAY = '"Bebas Neue", Impact, sans-serif'
const FONT_UI = '"Rajdhani", "Arial Narrow", sans-serif'

function fbmCanvas(w, h, seed, { base = 0, cells = 4, octaves = 5, gain = 0.5 } = {}) {
  const c = makeCanvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = `rgb(${base},${base},${base})`
  ctx.fillRect(0, 0, w, h)
  let amp = 1
  let total = 0
  for (let o = 0; o < octaves; o++) {
    const n = makeCanvas(w, h)
    const nctx = n.getContext('2d')
    nctx.fillStyle = '#808080'
    nctx.fillRect(0, 0, w, h)
    paintNoise(nctx, w, h, { cells: cells * 2 ** o, seed: seed + o * 17, alpha: 1, contrast: 1.2 })
    ctx.globalAlpha = (amp / 2.2)
    ctx.globalCompositeOperation = 'lighter'
    ctx.drawImage(n, 0, 0)
    total += amp
    amp *= gain
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  // re-normalise around base
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const v = base + (d[i] - 95) * 1.35
    d[i] = d[i + 1] = d[i + 2] = clamp(v, 0, 255)
  }
  ctx.putImageData(img, 0, 0)
  return c
}

function buildSidewalkMaps() {
  const S = 512
  const col = makeCanvas(S, S), ctx = col.getContext('2d')
  const hgt = makeCanvas(S, S), hctx = hgt.getContext('2d')
  const rgh = makeCanvas(S, S), rctx = rgh.getContext('2d')
  const rnd = mulberry32(991)
  ctx.fillStyle = '#5d5e60'
  ctx.fillRect(0, 0, S, S)
  hctx.fillStyle = '#a0a0a0'; hctx.fillRect(0, 0, S, S)
  rctx.fillStyle = '#b4b4b4'; rctx.fillRect(0, 0, S, S)
  // speckle aggregate
  for (let i = 0; i < 16000; i++) {
    const x = rnd() * S, y = rnd() * S, r = rnd() * 1.6 + 0.3
    const v = 70 + rnd() * 70
    ctx.fillStyle = `rgba(${v},${v},${v + 4},${0.25 + rnd() * 0.3})`
    ctx.fillRect(x, y, r, r)
    const hv = 120 + rnd() * 90
    hctx.fillStyle = `rgba(${hv},${hv},${hv},0.5)`
    hctx.fillRect(x, y, r, r)
  }
  // stains and wet patches
  for (let i = 0; i < 26; i++) {
    const x = rnd() * S, y = rnd() * S, r = 18 + rnd() * 70
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(18,20,25,${0.10 + rnd() * 0.16})`)
    g.addColorStop(1, 'rgba(18,20,25,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
    const gr = rctx.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, `rgba(70,70,70,${0.35 + rnd() * 0.3})`)
    gr.addColorStop(1, 'rgba(70,70,70,0)')
    rctx.fillStyle = gr
    rctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // 4x4 paving slabs with beveled joints
  const step = S / 4
  for (let i = 0; i <= 4; i++) {
    const p = i * step
    for (const [c2, style, lw] of [[ctx, '#16181c', 5], [hctx, '#202020', 6], [rctx, '#f0f0f0', 6]]) {
      c2.strokeStyle = style
      c2.lineWidth = lw
      c2.beginPath(); c2.moveTo(p, 0); c2.lineTo(p, S); c2.stroke()
      c2.beginPath(); c2.moveTo(0, p); c2.lineTo(S, p); c2.stroke()
    }
    // beveled highlight
    ctx.strokeStyle = 'rgba(190,188,180,0.09)'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(p + 4, 0); ctx.lineTo(p + 4, S); ctx.stroke()
    hctx.strokeStyle = 'rgba(225,225,225,0.5)'; hctx.lineWidth = 2
    hctx.beginPath(); hctx.moveTo(p + 5, 0); hctx.lineTo(p + 5, S); hctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, p + 4); ctx.lineTo(S, p + 4); ctx.stroke()
  }
  // cracks
  for (let k = 0; k < 5; k++) {
    let x = rnd() * S, y = rnd() * S
    ctx.strokeStyle = 'rgba(10,12,15,0.55)'; ctx.lineWidth = 1.3
    hctx.strokeStyle = 'rgba(20,20,20,0.8)'; hctx.lineWidth = 2
    for (const cx of [ctx, hctx]) {
      cx.beginPath(); cx.moveTo(x, y)
      for (let s = 0; s < 9; s++) { x += (rnd() - 0.5) * 28; y += 10 + rnd() * 14; cx.lineTo(x, y) }
      cx.stroke()
    }
  }
  // gum spots
  for (let k = 0; k < 16; k++) {
    const x = rnd() * S, y = rnd() * S, r = 1.5 + rnd() * 2.5
    ctx.fillStyle = 'rgba(8,9,11,0.65)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill()
  }
  return {
    map: canvasTexture(col, { anisotropy: 12 }),
    normalMap: canvasTexture(heightToNormal(hgt, 2.0), { srgb: false, anisotropy: 8 }),
    roughnessMap: canvasTexture(rgh, { srgb: false, anisotropy: 8 }),
  }
}

function buildRoofMaps() {
  const S = 256
  const col = makeCanvas(S, S), ctx = col.getContext('2d')
  const hgt = makeCanvas(S, S), hctx = hgt.getContext('2d')
  ctx.fillStyle = '#3d3b3c'; ctx.fillRect(0, 0, S, S)
  hctx.fillStyle = '#909090'; hctx.fillRect(0, 0, S, S)
  paintNoise(ctx, S, S, { cells: 8, seed: 31, alpha: 0.35, contrast: 1.5, bias: -0.12 })
  paintNoise(hctx, S, S, { cells: 16, seed: 33, alpha: 0.65, contrast: 1.8 })
  for (let i = 0; i < 14; i++) {
    const x = (i % 4) * 64 + 8, y = Math.floor(i / 4) * 64 + 10
    ctx.strokeStyle = 'rgba(12,12,14,0.4)'; ctx.lineWidth = 2
    ctx.strokeRect(x, y, 48, 46)
  }
  return {
    map: canvasTexture(col),
    normalMap: canvasTexture(heightToNormal(hgt, 2.2), { srgb: false }),
  }
}

function buildGrassMaps() {
  const S = 256
  const col = makeCanvas(S, S), ctx = col.getContext('2d')
  const rnd = mulberry32(4242)
  ctx.fillStyle = '#23301c'; ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 14000; i++) {
    const x = rnd() * S, y = rnd() * S
    const g = 40 + rnd() * 55, r = 18 + rnd() * 30
    ctx.strokeStyle = `rgba(${r},${g},${16 + rnd() * 18},${0.35 + rnd() * 0.4})`
    ctx.lineWidth = 0.8
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 3, y - 3 - rnd() * 5); ctx.stroke()
  }
  for (let i = 0; i < 12; i++) {
    const x = rnd() * S, y = rnd() * S, r = 22 + rnd() * 50
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, 'rgba(38,28,14,0.42)'); gr.addColorStop(1, 'rgba(38,28,14,0)')
    ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const hgt = fbmCanvas(S, S, 77, { base: 128, cells: 16, octaves: 3 })
  return {
    map: canvasTexture(col, { anisotropy: 8 }),
    normalMap: canvasTexture(heightToNormal(hgt, 1.8), { srgb: false }),
  }
}

function buildStoneMaps() {
  // Dark polished stone / concrete for building podiums.
  const S = 256
  const col = makeCanvas(S, S), ctx = col.getContext('2d')
  ctx.fillStyle = '#26282d'; ctx.fillRect(0, 0, S, S)
  paintNoise(ctx, S, S, { cells: 8, seed: 17, alpha: 0.28, contrast: 1.6, bias: -0.08 })
  ctx.strokeStyle = 'rgba(8,9,12,0.7)'; ctx.lineWidth = 2
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, S); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(S, i * 64); ctx.stroke()
  }
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = `rgba(255,220,180,${0.025 + Math.random() * 0.035})`
    ctx.fillRect((i % 4) * 64 + 4, Math.floor(i / 4) * 128 + 4, 56, 120)
  }
  const hgt = fbmCanvas(S, S, 27, { base: 128, cells: 16, octaves: 3 })
  const hctx = hgt.getContext('2d')
  hctx.strokeStyle = '#151515'; hctx.lineWidth = 4
  for (let i = 0; i <= 4; i++) {
    hctx.beginPath(); hctx.moveTo(i * 64, 0); hctx.lineTo(i * 64, S); hctx.stroke()
    hctx.beginPath(); hctx.moveTo(0, i * 64); hctx.lineTo(S, i * 64); hctx.stroke()
  }
  return {
    map: canvasTexture(col, { anisotropy: 8 }),
    normalMap: canvasTexture(heightToNormal(hgt, 1.5), { srgb: false }),
  }
}

function buildBarkMaps() {
  const W = 128, H = 256
  const col = makeCanvas(W, H), ctx = col.getContext('2d')
  const hgt = makeCanvas(W, H), hctx = hgt.getContext('2d')
  ctx.fillStyle = '#2b211b'; ctx.fillRect(0, 0, W, H)
  hctx.fillStyle = '#808080'; hctx.fillRect(0, 0, W, H)
  const rnd = mulberry32(718)
  for (let i = 0; i < 90; i++) {
    const x = rnd() * W, w = 1 + rnd() * 5, y0 = rnd() * H, len = 30 + rnd() * 150
    ctx.strokeStyle = `rgba(${18 + rnd() * 25},${15 + rnd() * 18},${12 + rnd() * 12},${0.35 + rnd() * 0.4})`
    ctx.lineWidth = w
    ctx.beginPath(); ctx.moveTo(x, y0)
    for (let y = y0; y < y0 + len; y += 12) ctx.lineTo(x + Math.sin(y * 0.1 + i) * 3, y)
    ctx.stroke()
    hctx.strokeStyle = `rgba(${rnd() > 0.5 ? 30 : 220},${rnd() > 0.5 ? 30 : 220},${rnd() > 0.5 ? 30 : 220},0.5)`
    hctx.lineWidth = w
    hctx.beginPath(); hctx.moveTo(x, y0); hctx.lineTo(x + 2, y0 + len); hctx.stroke()
  }
  return {
    map: canvasTexture(col),
    normalMap: canvasTexture(heightToNormal(hgt, 2.4), { srgb: false }),
  }
}

function buildFabricMaps() {
  const S = 128
  const col = makeCanvas(S, S), ctx = col.getContext('2d')
  const hgt = makeCanvas(S, S), hctx = hgt.getContext('2d')
  ctx.fillStyle = '#c8c8c8'; ctx.fillRect(0, 0, S, S)
  hctx.fillStyle = '#808080'; hctx.fillRect(0, 0, S, S)
  // fine twill weave
  for (let y = 0; y < S; y += 2) {
    for (let x = 0; x < S; x += 2) {
      const on = ((x / 2 + y / 2) % 4) < 2
      const v = on ? 200 + (x % 4 === 0 ? 14 : 0) : 160
      ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.fillRect(x, y, 2, 2)
      const hv = on ? 150 : 105
      hctx.fillStyle = `rgb(${hv},${hv},${hv})`; hctx.fillRect(x, y, 2, 2)
    }
  }
  return {
    map: canvasTexture(col, { srgb: false }),
    normalMap: canvasTexture(heightToNormal(hgt, 1.8), { srgb: false }),
  }
}

function buildSkinMaps() {
  const S = 256
  const col = makeCanvas(S, S), ctx = col.getContext('2d')
  const hgt = makeCanvas(S, S), hctx = hgt.getContext('2d')
  ctx.fillStyle = '#d8b29b'; ctx.fillRect(0, 0, S, S)
  hctx.fillStyle = '#808080'; hctx.fillRect(0, 0, S, S)
  paintNoise(ctx, S, S, { cells: 8, seed: 41, alpha: 0.12, contrast: 1.8 })
  paintNoise(hctx, S, S, { cells: 64, seed: 43, alpha: 0.65, contrast: 1.7 })
  return {
    map: canvasTexture(col, { anisotropy: 4 }),
    normalMap: canvasTexture(heightToNormal(hgt, 0.8), { srgb: false }),
  }
}

// ── Facade texture sets ─────────────────────────────────────────────────
const WINDOW_LIT = [
  ['#ffd9a0', '#ffae5c'],
  ['#ffe9c4', '#ffc177'],
  ['#b8dcff', '#6aa9e8'],
  ['#c9f4ff', '#70c7e6'],
  ['#ffc2dd', '#ff6aa8'],
  ['#ffe7a8', '#ffbf5e'],
]

function drawWindowGlow(e, x, y, w, h, pal, rnd, bright = 1) {
  const [c1, c2] = pal
  const g = e.createLinearGradient(x, y, x, y + h)
  g.addColorStop(0, c1)
  g.addColorStop(1, c2)
  e.globalAlpha = bright
  e.fillStyle = g
  e.fillRect(x, y, w, h)
  // blinds
  e.globalAlpha = 0.22 * bright
  e.fillStyle = '#120b08'
  const blinds = 3 + Math.floor(rnd() * 6)
  for (let i = 0; i < blinds; i++) e.fillRect(x, y + i * (h / 14), w, 2)
  // silhouettes / furniture
  if (rnd() < 0.45) {
    e.globalAlpha = 0.5
    e.fillStyle = '#150d0a'
    const sw = w * (0.14 + rnd() * 0.2)
    e.fillRect(x + rnd() * (w - sw), y + h * (0.45 + rnd() * 0.2), sw, h)
  }
  e.globalAlpha = 1
}

function makeFacade(style, seed, opts = {}) {
  const S = 512
  const N = 4
  const cell = S / N
  const rnd = mulberry32(seed)
  const col = makeCanvas(S, S), ctx = col.getContext('2d')
  const emi = makeCanvas(S, S), e = emi.getContext('2d')
  const rgh = makeCanvas(S, S), r = rgh.getContext('2d')
  const hgt = makeCanvas(S, S), h = hgt.getContext('2d')
  e.fillStyle = '#000'; e.fillRect(0, 0, S, S)
  r.fillStyle = '#e0e0e0'; r.fillRect(0, 0, S, S)
  h.fillStyle = '#b0b0b0'; h.fillRect(0, 0, S, S)

  const wall = opts.wall || '#2a2c34'
  ctx.fillStyle = wall; ctx.fillRect(0, 0, S, S)

  if (style === 'glass') {
    const tint = opts.tint || ['#0a141d', '#16364c', '#081019']
    const grd = ctx.createLinearGradient(0, 0, S, S)
    grd.addColorStop(0, tint[1]); grd.addColorStop(0.5, tint[0]); grd.addColorStop(1, tint[2])
    ctx.fillStyle = grd; ctx.fillRect(0, 0, S, S)
    paintNoise(ctx, S, S, { cells: 8, seed, alpha: 0.12, contrast: 1.4 })
    // curtain wall mullions
    for (let bx = 0; bx < N; bx++) for (let by = 0; by < N; by++) {
      const x = bx * cell, y = by * cell
      // glass pane with sky-ish diagonal reflection
      const g = ctx.createLinearGradient(x, y, x + cell, y + cell)
      const t = 0.5 + rnd() * 0.5
      g.addColorStop(0, `rgba(${40 * t | 0},${84 * t | 0},${112 * t | 0},0.9)`)
      g.addColorStop(0.45, `rgba(10,20,32,0.94)`)
      g.addColorStop(1, `rgba(20,24,38,0.94)`)
      ctx.fillStyle = g
      ctx.fillRect(x + 5, y + 5, cell - 10, cell - 10)
      r.fillStyle = '#1c1c1c'; r.fillRect(x + 5, y + 5, cell - 10, cell - 10)
      h.fillStyle = '#4a4a4a'; h.fillRect(x + 5, y + 5, cell - 10, cell - 10)
      // reflections streaks
      ctx.save(); ctx.beginPath(); ctx.rect(x + 5, y + 5, cell - 10, cell - 10); ctx.clip()
      ctx.globalAlpha = 0.10 + rnd() * 0.08
      ctx.fillStyle = '#cfe8ff'
      ctx.beginPath(); ctx.moveTo(x + 10, y + cell - 5); ctx.lineTo(x + cell * 0.55, y + 5); ctx.lineTo(x + cell * 0.82, y + 5); ctx.lineTo(x + cell * 0.35, y + cell - 5); ctx.fill()
      ctx.restore()
      const lit = rnd() < (opts.litChance ?? 0.34)
      if (lit) {
        const pal = WINDOW_LIT[Math.floor(rnd() * WINDOW_LIT.length)]
        drawWindowGlow(e, x + 8, y + 8, cell - 16, cell - 16, pal, rnd, 0.75 + rnd() * 0.5)
        // subtle reflected interior wash in albedo
        ctx.globalAlpha = 0.18; ctx.fillStyle = pal[0]; ctx.fillRect(x + 5, y + 5, cell - 10, cell - 10); ctx.globalAlpha = 1
      }
      // mullion
      ctx.fillStyle = '#1d2832'; ctx.fillRect(x, y, 5, cell); ctx.fillRect(x, y, cell, 5)
      ctx.fillStyle = 'rgba(150,190,210,0.22)'; ctx.fillRect(x + 5, y, 1.5, cell); ctx.fillRect(x, y + 5, cell, 1.5)
      h.fillStyle = '#e0e0e0'; h.fillRect(x, y, 5, cell); h.fillRect(x, y, cell, 5)
      r.fillStyle = '#a0a0a0'; r.fillRect(x, y, 5, cell); r.fillRect(x, y, cell, 5)
    }
  } else if (style === 'brick' || style === 'deco' || style === 'modern') {
    const isBrick = style === 'brick'
    const isDeco = style === 'deco'
    if (isBrick) {
      const bricks = ['#4b2d24', '#56342a', '#3e261f', '#61392c', '#472a22']
      for (let y = 0; y < S; y += 8) {
        const off = (y / 8) % 2 ? 12 : 0
        for (let x = -12; x < S; x += 24) {
          ctx.fillStyle = bricks[Math.floor(rnd() * bricks.length)]
          ctx.fillRect(x + off, y, 23, 7)
        }
      }
      ctx.fillStyle = 'rgba(20,14,12,0.14)'; ctx.fillRect(0, 0, S, S)
    } else if (isDeco) {
      const g = ctx.createLinearGradient(0, 0, 0, S)
      g.addColorStop(0, '#6f6253'); g.addColorStop(1, '#51473d')
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S)
      paintNoise(ctx, S, S, { cells: 12, seed, alpha: 0.14, contrast: 1.5 })
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = 'rgba(20,16,13,0.25)'; ctx.fillRect(i * cell, 0, 2, S)
        ctx.fillStyle = 'rgba(210,190,160,0.08)'; ctx.fillRect(i * cell + 2, 0, 4, S)
      }
    } else {
      ctx.fillStyle = '#17191e'; ctx.fillRect(0, 0, S, S)
      paintNoise(ctx, S, S, { cells: 6, seed, alpha: 0.2, contrast: 1.6 })
    }
    paintNoise(h, S, S, { cells: 32, seed: seed + 7, alpha: isBrick ? 0.5 : 0.25, contrast: 1.8 })
    for (let bx = 0; bx < N; bx++) for (let by = 0; by < N; by++) {
      const x = bx * cell, y = by * cell
      let wx, wy, ww, wh
      if (isBrick) { wx = x + 24; wy = y + 22; ww = cell - 48; wh = cell - 44 }
      else if (isDeco) { wx = x + 16; wy = y + 12; ww = cell - 32; wh = cell - 30 }
      else { wx = x + 3; wy = y + 30; ww = cell - 6; wh = cell - 52 }
      // stone surround
      ctx.fillStyle = isBrick ? '#7a6a5c' : isDeco ? '#8a7c6a' : '#30343c'
      ctx.fillRect(wx - 5, wy - 5, ww + 10, wh + 10)
      r.fillStyle = '#bdbdbd'; r.fillRect(wx - 5, wy - 5, ww + 10, wh + 10)
      h.fillStyle = '#e3e3e3'; h.fillRect(wx - 5, wy - 5, ww + 10, wh + 10)
      // glass
      const g = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh)
      g.addColorStop(0, '#162632'); g.addColorStop(0.45, '#0b1119'); g.addColorStop(1, '#1b1f2e')
      ctx.fillStyle = g; ctx.fillRect(wx, wy, ww, wh)
      r.fillStyle = '#262626'; r.fillRect(wx, wy, ww, wh)
      h.fillStyle = '#3c3c3c'; h.fillRect(wx, wy, ww, wh)
      // sash / mullions
      ctx.fillStyle = isBrick ? '#8c7b69' : isDeco ? '#a49680' : '#5a6470'
      ctx.fillRect(wx, wy + wh * 0.48, ww, 4)
      ctx.fillRect(wx + ww / 2 - 1.5, wy, 3, wh)
      r.fillStyle = '#d0d0d0'; r.fillRect(wx, wy + wh * 0.48, ww, 4); r.fillRect(wx + ww / 2 - 1.5, wy, 3, wh)
      h.fillStyle = '#f0f0f0'; h.fillRect(wx, wy + wh * 0.48, ww, 4); h.fillRect(wx + ww / 2 - 1.5, wy, 3, wh)
      // sill
      ctx.fillStyle = 'rgba(225,210,185,0.35)'; ctx.fillRect(wx - 8, wy + wh + 4, ww + 16, 5)
      h.fillStyle = '#ffffff'; h.fillRect(wx - 8, wy + wh + 4, ww + 16, 5)
      const lit = rnd() < (opts.litChance ?? 0.3)
      if (lit) {
        const pal = WINDOW_LIT[Math.floor(rnd() * WINDOW_LIT.length)]
        drawWindowGlow(e, wx + 2, wy + 2, ww - 4, wh - 4, pal, rnd, 0.65 + rnd() * 0.5)
        // mullion silhouettes on top
        e.fillStyle = '#000'; e.fillRect(wx, wy + wh * 0.48, ww, 5); e.fillRect(wx + ww / 2 - 2, wy, 4, wh)
      }
      // occasional AC unit under window
      if (rnd() < 0.18) {
        ctx.fillStyle = '#3e3f42'; ctx.fillRect(wx + ww * 0.3, wy + wh + 10, ww * 0.42, 15)
        ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(wx + ww * 0.33, wy + wh + 14, ww * 0.36, 3)
        ctx.fillRect(wx + ww * 0.33, wy + wh + 19, ww * 0.36, 2)
        r.fillStyle = '#707070'; r.fillRect(wx + ww * 0.3, wy + wh + 10, ww * 0.42, 15)
      }
    }
    // floor band
    ctx.fillStyle = isDeco ? 'rgba(190,170,140,0.16)' : 'rgba(10,10,12,0.4)'
    for (let i = 0; i < N; i++) ctx.fillRect(0, i * cell, S, isDeco ? 5 : 3)
  }

  return {
    map: canvasTexture(col, { anisotropy: 12 }),
    emissiveMap: canvasTexture(emi, { anisotropy: 8 }),
    roughnessMap: canvasTexture(rgh, { srgb: false, anisotropy: 8 }),
    normalMap: canvasTexture(heightToNormal(hgt, style === 'glass' ? 1.8 : 2.2), { srgb: false, anisotropy: 8 }),
  }
}

// ── Neon signs ──────────────────────────────────────────────────────────
function rgb(hex) {
  const c = new THREE.Color(hex)
  return `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`
}

function makeNeonSign(text, color, { vertical = false, small = '', w = 512, h = 256, accent = '#ffffff', border = true } = {}) {
  const c = makeCanvas(w, h), ctx = c.getContext('2d')
  ctx.fillStyle = '#06070c'; ctx.fillRect(0, 0, w, h)
  // subtle backing panel gradient
  const g = ctx.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, '#111118'); g.addColorStop(0.5, '#07080d'); g.addColorStop(1, '#121016')
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)
  const rgbc = rgb(color)
  if (border) {
    ctx.shadowColor = color; ctx.shadowBlur = 26
    ctx.strokeStyle = color; ctx.lineWidth = 7
    roundRect(ctx, 12, 12, w - 24, h - 24, 16); ctx.stroke()
    ctx.shadowBlur = 0
    ctx.strokeStyle = `rgba(${rgbc},0.28)`; ctx.lineWidth = 2
    roundRect(ctx, 24, 24, w - 48, h - 48, 10); ctx.stroke()
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  const drawText = (str) => {
    ctx.shadowColor = color
    for (const [blur, lw, col, alpha] of [[48, 9, color, 0.85], [22, 5, '#ffffff', 0.95], [8, 2, accent, 1]]) {
      ctx.shadowBlur = blur; ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.globalAlpha = alpha
      ctx.strokeText(str, w / 2, h / 2)
    }
    ctx.globalAlpha = 1
    ctx.shadowColor = color; ctx.shadowBlur = 16
    ctx.fillStyle = '#ffffff'; ctx.fillText(str, w / 2, h / 2)
    ctx.shadowBlur = 0
  }
  if (vertical) {
    const chars = [...text]
    const fs = Math.min((w * 0.72), (h - 70) / chars.length * 0.92)
    ctx.font = `${fs}px ${FONT_DISPLAY}`
    const startY = (h - fs * chars.length * 0.86) / 2 + fs * 0.46
    ctx.shadowColor = color
    for (const [blur, lw, col, alpha] of [[46, 8, color, 0.85], [20, 4, '#ffffff', 0.95], [5, 1.5, accent, 1]]) {
      ctx.shadowBlur = blur; ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.globalAlpha = alpha
      chars.forEach((ch, i) => ctx.strokeText(ch, w / 2, startY + i * fs * 0.86))
    }
    ctx.globalAlpha = 1; ctx.shadowColor = color; ctx.shadowBlur = 14; ctx.fillStyle = '#fff'
    chars.forEach((ch, i) => ctx.fillText(ch, w / 2, startY + i * fs * 0.86))
    ctx.shadowBlur = 0
  } else {
    const fs = Math.min(h * (small ? 0.56 : 0.68), (w * 1.65) / Math.max(text.length, 1))
    ctx.font = `${fs}px ${FONT_DISPLAY}`
    drawText(text)
    if (small) {
      ctx.font = `600 ${Math.round(h * 0.115)}px ${FONT_UI}`
      ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.fillStyle = accent
      const spaced = small.split('').join(' ')
      ctx.fillText(spaced, w / 2, h - 44)
      ctx.shadowBlur = 0
    }
  }
  return canvasTexture(c, { clamp: true, anisotropy: 8 })
}

function makeBillboard(kind) {
  const W = 1024, H = 512
  const c = makeCanvas(W, H), ctx = c.getContext('2d')
  if (kind === 0) {
    // KAIRO MOTORS / VESPER GT
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, '#090a10'); g.addColorStop(0.55, '#30101b'); g.addColorStop(1, '#0c0c12')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    // speed lines
    ctx.globalAlpha = 0.35
    for (let i = 0; i < 26; i++) {
      const y = 250 + Math.random() * 180, len = 180 + Math.random() * 500
      ctx.fillStyle = i % 3 === 0 ? '#ffcf6a' : '#ff3b5c'
      ctx.fillRect(W - len - Math.random() * 80, y, len, 2)
    }
    ctx.globalAlpha = 1
    // car silhouette (wedge)
    ctx.save(); ctx.translate(470, 372)
    ctx.shadowColor = '#ff2748'; ctx.shadowBlur = 30
    ctx.fillStyle = '#b20f24'
    ctx.beginPath(); ctx.moveTo(-320, 30); ctx.lineTo(-285, -12); ctx.lineTo(-130, -22); ctx.lineTo(-45, -72); ctx.lineTo(100, -76); ctx.lineTo(210, -22); ctx.lineTo(328, -4); ctx.lineTo(338, 30); ctx.closePath(); ctx.fill()
    ctx.shadowBlur = 0
    ctx.fillStyle = '#12141b'
    for (const wx of [-195, 190]) { ctx.beginPath(); ctx.arc(wx, 28, 46, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#aeb5c0'
    for (const wx of [-195, 190]) { ctx.beginPath(); ctx.arc(wx, 28, 22, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#ffd9a0'
    ctx.beginPath(); ctx.moveTo(328, -2); ctx.lineTo(338, 22); ctx.lineTo(300, 20); ctx.fill()
    ctx.restore()
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'
    ctx.font = `150px ${FONT_DISPLAY}`
    ctx.shadowColor = '#ff3658'; ctx.shadowBlur = 18
    ctx.fillText('VESPER GT', 48, 150)
    ctx.shadowBlur = 0
    ctx.font = `700 34px ${FONT_UI}`; ctx.fillStyle = '#ffbd66'
    ctx.fillText('K A I R O   M O T O R S   ·   A S H F A L L', 54, 200)
    ctx.font = `500 25px ${FONT_UI}`; ctx.fillStyle = 'rgba(255,255,255,0.55)'
    ctx.fillText('THE CITY IS YOURS AFTER DARK', 54, 470)
  } else if (kind === 1) {
    // MIDNIGHT FM
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, '#190b3d'); g.addColorStop(0.5, '#44115a'); g.addColorStop(1, '#ff3e6c')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    // retro sun
    const sg = ctx.createLinearGradient(0, 90, 0, 470)
    sg.addColorStop(0, '#ffe17a'); sg.addColorStop(0.55, '#ff7a59'); sg.addColorStop(1, '#ff2e73')
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(790, 300, 170, 0, 7); ctx.fill()
    ctx.fillStyle = '#3d1654'
    for (let i = 0; i < 7; i++) ctx.fillRect(600, 270 + i * 22, 400, 4 + i * 2.4)
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'
    ctx.font = `190px ${FONT_DISPLAY}`; ctx.shadowColor = '#ff4dd2'; ctx.shadowBlur = 26
    ctx.fillText('MIDNIGHT', 44, 190)
    ctx.shadowColor = '#2ee6ff'; ctx.fillStyle = '#c9fbff'
    ctx.fillText('98.7 FM', 60, 370)
    ctx.shadowBlur = 0; ctx.font = `600 30px ${FONT_UI}`; ctx.fillStyle = '#ffe9a8'
    ctx.fillText('THE CITY NEVER SLEEPS', 64, 440)
  } else {
    // NOCTURNE COLD BREW
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, '#042126'); g.addColorStop(0.6, '#0a4952'); g.addColorStop(1, '#031316')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    // can shape
    ctx.save(); ctx.translate(820, 256)
    ctx.shadowColor = '#36f2ff'; ctx.shadowBlur = 40
    roundRect(ctx, -86, -190, 172, 380, 34); ctx.fillStyle = '#e9f7f8'; ctx.fill()
    ctx.shadowBlur = 0
    ctx.fillStyle = '#0a3d46'; ctx.fillRect(-86, -70, 172, 160)
    ctx.fillStyle = '#23d5e8'; ctx.fillRect(-86, -82, 172, 10); ctx.fillRect(-86, 90, 172, 8)
    ctx.fillStyle = '#ff7b54'; ctx.beginPath(); ctx.arc(0, 10, 46, 0, 7); ctx.fill()
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 10, 26, 0, 7); ctx.fill()
    ctx.fillStyle = '#082a31'; ctx.font = `76px ${FONT_DISPLAY}`; ctx.textAlign = 'center'
    ctx.fillText('N', -42, -110); ctx.fillText('°', 42, -110)
    ctx.restore()
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff'; ctx.font = `195px ${FONT_DISPLAY}`
    ctx.shadowColor = '#22e0ff'; ctx.shadowBlur = 24
    ctx.fillText('NOCTURNE', 42, 200)
    ctx.shadowBlur = 0; ctx.font = `700 40px ${FONT_UI}`; ctx.fillStyle = '#ffb56b'
    ctx.fillText('C O L D   B R E W   ·   S T A Y   W I R E D', 50, 265)
    ctx.font = `500 28px ${FONT_UI}`; ctx.fillStyle = 'rgba(255,255,255,0.65)'
    ctx.fillText('OPEN ALL NIGHT — 5TH & HARBOR', 50, 460)
  }
  // scanline / vignette print feel
  ctx.globalAlpha = 0.06; ctx.fillStyle = '#000'
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1)
  ctx.globalAlpha = 1
  return canvasTexture(c, { clamp: true, anisotropy: 8 })
}

// Storefront strip (1024 x 256): three bays of shop fronts. Tiled horizontally.
function makeStorefrontTexture(theme) {
  const W = 1024, H = 256
  const c = makeCanvas(W, H), ctx = c.getContext('2d')
  const rnd = mulberry32(theme.seed)
  ctx.fillStyle = theme.wall || '#1c1e24'; ctx.fillRect(0, 0, W, H)
  const bay = W / 3
  for (let b = 0; b < 3; b++) {
    const x0 = b * bay
    // sign band
    const sg = ctx.createLinearGradient(x0, 0, x0 + bay, 0)
    sg.addColorStop(0, theme.signA); sg.addColorStop(1, theme.signB)
    ctx.fillStyle = '#0c0d12'; ctx.fillRect(x0 + 8, 10, bay - 16, 52)
    ctx.fillStyle = sg; ctx.globalAlpha = 0.92; ctx.fillRect(x0 + 12, 14, bay - 24, 5); ctx.fillRect(x0 + 12, 53, bay - 24, 5); ctx.globalAlpha = 1
    ctx.font = `42px ${FONT_DISPLAY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.shadowColor = theme.signA; ctx.shadowBlur = 16; ctx.fillStyle = '#fffaf0'
    const name = theme.shops[(b + theme.seed) % theme.shops.length]
    ctx.fillText(name, x0 + bay / 2, 39)
    ctx.shadowBlur = 0
    // window / door
    const wy = 76, wh = H - wy - 24
    const glass = ctx.createLinearGradient(x0, wy, x0, wy + wh)
    glass.addColorStop(0, theme.glassA || '#ffd18a'); glass.addColorStop(0.55, theme.glassB || '#b9642f'); glass.addColorStop(1, '#1a1410')
    ctx.fillStyle = '#0b0c10'; ctx.fillRect(x0 + 10, wy, bay - 20, wh)
    ctx.fillStyle = glass; ctx.fillRect(x0 + 18, wy + 8, bay - 36, wh - 16)
    // interior silhouettes / shelves
    ctx.fillStyle = 'rgba(12,9,8,0.5)'
    for (let s = 0; s < 4; s++) {
      const sy = wy + 22 + s * 34
      ctx.fillRect(x0 + 22, sy, bay - 44, 4)
      for (let k = 0; k < 7; k++) {
        const bw = 12 + rnd() * 20, bh = 12 + rnd() * 16
        ctx.fillStyle = `rgba(${10 + rnd() * 30},${8 + rnd() * 20},${6 + rnd() * 18},0.7)`
        ctx.fillRect(x0 + 30 + k * ((bay - 70) / 7) + rnd() * 10, sy - bh, bw, bh)
      }
    }
    // door + mullions
    ctx.fillStyle = '#121116'; ctx.fillRect(x0 + bay - 86, wy + 2, 66, wh - 2)
    ctx.fillStyle = '#352e2b'; ctx.fillRect(x0 + bay - 84, wy + 6, 62, wh - 12)
    ctx.fillStyle = 'rgba(255,205,140,0.22)'; ctx.fillRect(x0 + bay - 80, wy + 10, 54, wh - 40)
    ctx.fillStyle = '#c9b48a'; ctx.fillRect(x0 + bay - 60, wy + wh * 0.55, 5, 18)
    ctx.fillStyle = '#0c0d11'
    ctx.fillRect(x0 + 10 + (bay - 20) / 2 - 3, wy, 6, wh)
    ctx.fillRect(x0 + 10, wy, bay - 20, 7)
    // awning shadow
    const ag = ctx.createLinearGradient(0, 64, 0, 84)
    ag.addColorStop(0, 'rgba(0,0,0,0.55)'); ag.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = ag; ctx.fillRect(x0, 64, bay, 20)
  }
  return canvasTexture(c, { anisotropy: 8 })
}

// Painted road marking wear alpha doesn't matter since geometry is solid; make a small speckled white texture.
function makeMarkingTexture() {
  const S = 128
  const c = makeCanvas(S, S), ctx = c.getContext('2d')
  ctx.fillStyle = '#d9d4c5'; ctx.fillRect(0, 0, S, S)
  paintNoise(ctx, S, S, { cells: 16, seed: 8, alpha: 0.3, contrast: 1.8, bias: -0.05 })
  const tex = canvasTexture(c, { anisotropy: 8 })
  return tex
}

function makeGlowTexture() {
  const S = 128
  const c = makeCanvas(S, S), ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.18, 'rgba(255,255,255,0.75)')
  g.addColorStop(0.5, 'rgba(255,255,255,0.2)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S)
  return canvasTexture(c, { clamp: true })
}

function makeSmokeTexture() {
  const S = 128
  const c = makeCanvas(S, S), ctx = c.getContext('2d')
  const rnd = mulberry32(555)
  for (let i = 0; i < 12; i++) {
    const x = S / 2 + (rnd() - 0.5) * 44, y = S / 2 + (rnd() - 0.5) * 44, r = 18 + rnd() * 26
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  return canvasTexture(c, { clamp: true })
}

function makeLeafTexture() {
  const S = 64
  const c = makeCanvas(S, S), ctx = c.getContext('2d')
  ctx.clearRect(0, 0, S, S)
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.moveTo(32, 3)
  ctx.bezierCurveTo(54, 14, 58, 36, 32, 61)
  ctx.bezierCurveTo(6, 36, 10, 14, 32, 3)
  ctx.fill()
  ctx.strokeStyle = 'rgba(80,40,10,0.55)'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(32, 8); ctx.lineTo(32, 58); ctx.stroke()
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(32, 18 + i * 9); ctx.lineTo(18 - i, 10 + i * 10); ctx.moveTo(32, 18 + i * 9); ctx.lineTo(46 + i, 10 + i * 10); ctx.stroke()
  }
  return canvasTexture(c, { clamp: true })
}

export async function createTextureLibrary() {
  const loader = new THREE.TextureLoader()
  const base = import.meta.env.BASE_URL || '/'
  const asphaltURLs = {
    map: `${base}textures/asphalt_diff.jpg`,
    normalMap: `${base}textures/asphalt_nor_gl.jpg`,
    roughnessMap: `${base}textures/asphalt_rough.jpg`,
    aoMap: `${base}textures/asphalt_ao.jpg`,
  }
  let asphalt = {}
  try {
    const entries = await Promise.all(Object.entries(asphaltURLs).map(async ([k, u]) => [k, await loader.loadAsync(u)]))
    asphalt = Object.fromEntries(entries)
    for (const [k, t] of Object.entries(asphalt)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      if (k === 'map') t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 16
    }
  } catch (err) {
    console.warn('Asphalt textures failed to load, falling back to generated maps', err)
    asphalt = { map: canvasTexture(fbmCanvas(512, 512, 3, { base: 60, cells: 32, octaves: 4 })), roughnessMap: null, normalMap: null }
  }

  const sidewalk = buildSidewalkMaps()
  const roof = buildRoofMaps()
  const grass = buildGrassMaps()
  const stone = buildStoneMaps()
  const bark = buildBarkMaps()
  const fabric = buildFabricMaps()
  const skin = buildSkinMaps()

  const facadeDefs = {
    glassBlue: { style: 'glass', seed: 101, tint: ['#07131f', '#17405c', '#0b1626'], litChance: 0.34 },
    glassTeal: { style: 'glass', seed: 202, tint: ['#061a1d', '#14525a', '#081418'], litChance: 0.3 },
    glassViolet: { style: 'glass', seed: 303, tint: ['#130f2a', '#3b2a72', '#0b0b18'], litChance: 0.36 },
    brickRed: { style: 'brick', seed: 404, litChance: 0.3 },
    brickBrown: { style: 'brick', seed: 505, litChance: 0.26, wall: '#3c2a22' },
    decoSand: { style: 'deco', seed: 606, litChance: 0.28 },
    decoGrey: { style: 'deco', seed: 707, litChance: 0.25 },
    modernDark: { style: 'modern', seed: 808, litChance: 0.38 },
  }
  const facades = {}
  for (const [name, def] of Object.entries(facadeDefs)) {
    const maps = makeFacade(def.style, def.seed, def)
    facades[name] = { ...maps, style: def.style, name }
  }

  const signs = {}
  const addSign = (key, text, color, o = {}) => { signs[key] = makeNeonSign(text, color, o) }
  addSign('hotel', 'HOTEL', '#ff3b6b', { small: 'VACANCY · NO QUESTIONS', vertical: true, w: 192, h: 640 })
  addSign('ramen', 'RAMEN', '#ffb347', { small: 'OPEN LATE · 24H', accent: '#fff1c9' })
  addSign('bar', 'THE VAULT', '#31e8ff', { small: 'COCKTAILS · LIVE JAZZ', accent: '#d9fbff' })
  addSign('club', 'CLUB', '#ff4fd8', { small: 'NEON NIGHTS · 21+', vertical: true, w: 256, h: 512 })
  addSign('pizza', 'PIZZA', '#ffcf3d', { small: 'BY THE SLICE', accent: '#fff5c0' })
  addSign('arcade', 'ARCADE', '#70ff8a', { small: 'INSERT COIN', accent: '#d8ffe2' })
  addSign('motel', 'MOTEL', '#ff5a3c', { small: 'ROOMS BY THE HOUR', vertical: true, w: 192, h: 600 })
  addSign('noodle', 'NOODLE', '#ff9d2e', { small: 'HAND PULLED · HOT BROTH', accent: '#ffe6bd' })
  addSign('pawn', 'PAWN', '#ffd24a', { small: 'CASH FOR GOLD', accent: '#fff4cd' })
  addSign('liquor', 'LIQUOR', '#ff446a', { small: 'OPEN · 9AM — 4AM', accent: '#ffd6de' })
  addSign('tattoo', 'TATTOO', '#b07cff', { small: 'INK WITH A PAST', accent: '#e9dcff' })
  addSign('cinema', 'CINEMA', '#ff3cff', { small: 'MIDNIGHT SHOWS', accent: '#ffd2ff' })
  addSign('ashfall', 'ASHFALL', '#ff5c3d', { small: 'THE CITY NEVER FORGETS', accent: '#ffe0d7', w: 768, h: 256 })
  addSign('open', 'OPEN', '#ff3860', { border: true, w: 256, h: 160 })
  addSign('parking', 'P', '#4db8ff', { w: 160, h: 160 })
  addSign('dojo', 'KARATE', '#ff6a3d', { small: 'DOJO · SINCE 1987', vertical: false })
  addSign('exchange', 'EXCHANGE', '#54ffd0', { small: 'CURRENCY · GOLD · WIRES', vertical: true, w: 192, h: 640 })

  const billboards = [makeBillboard(0), makeBillboard(1), makeBillboard(2)]
  const storefronts = [
    makeStorefrontTexture({ seed: 1, shops: ['NOODLE HOUSE', 'LAUNDRY', 'SMOKE SHOP'], signA: '#ffb347', signB: '#ff6b35', glassA: '#ffd18a', glassB: '#9a4a20', wall: '#241f1e' }),
    makeStorefrontTexture({ seed: 2, shops: ['PAWN & LOAN', '24H DELI', 'TATTOO CO.'], signA: '#ff4b6e', signB: '#7de0ff', glassA: '#eafaff', glassB: '#4d7c9c', wall: '#1a1d25' }),
    makeStorefrontTexture({ seed: 3, shops: ['THE RECORD STORE', 'ESPRESSO', 'GUNSMITH'], signA: '#ffd24a', signB: '#ff8a3d', glassA: '#ffe3a8', glassB: '#8d5b2c', wall: '#201c18' }),
    makeStorefrontTexture({ seed: 4, shops: ['NIGHT OWL BOOKS', 'VINYL CAFE', 'BOUTIQUE'], signA: '#76e6ff', signB: '#c08bff', glassA: '#d5e8ff', glassB: '#46548e', wall: '#171920' }),
  ]

  return {
    asphalt, sidewalk, roof, grass, stone, bark, fabric, skin, facades, signs, billboards, storefronts,
    marking: makeMarkingTexture(), glow: makeGlowTexture(), smoke: makeSmokeTexture(), leaf: makeLeafTexture(),
  }
}
