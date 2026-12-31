import * as THREE from 'three'

// ── Deterministic random ────────────────────────────────────────────────
export function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hash2(x, y, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2147483647)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt))
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}
export function dampAngle(current, target, lambda, dt) {
  return current + angleDelta(current, target) * (1 - Math.exp(-lambda * dt))
}

// ── Canvas helpers ──────────────────────────────────────────────────────
export function makeCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

export function canvasTexture(canvas, opts = {}) {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1])
  tex.anisotropy = opts.anisotropy || 8
  tex.needsUpdate = true
  return tex
}

// Hash-based tileable value noise painted into a canvas (fast, no dependencies).
export function paintNoise(ctx, w, h, opts = {}) {
  const { cells = 32, seed = 1, alpha = 1, monochrome = true, colors = null, contrast = 1, bias = 0 } = opts
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  const gx = w / cells
  const gy = h / cells
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const fx = x / gx
      const fy = y / gy
      const x0 = Math.floor(fx)
      const y0 = Math.floor(fy)
      const tx = fx - x0
      const ty = fy - y0
      const sx = tx * tx * (3 - 2 * tx)
      const sy = ty * ty * (3 - 2 * ty)
      const a = hash2(x0, y0, seed)
      const b = hash2(x0 + 1, y0, seed)
      const c = hash2(x0, y0 + 1, seed)
      const dd = hash2(x0 + 1, y0 + 1, seed)
      let n = lerp(lerp(a, b, sx), lerp(c, dd, sx), sy)
      n = clamp((n - 0.5) * contrast + 0.5 + bias, 0, 1)
      const i = (y * w + x) * 4
      if (monochrome) {
        const v = Math.round(n * 255)
        d[i] = lerp(d[i], v, alpha)
        d[i + 1] = lerp(d[i + 1], v, alpha)
        d[i + 2] = lerp(d[i + 2], v, alpha)
      } else {
        const col = colors[Math.floor(n * (colors.length - 1) + 0.001)]
        d[i] = lerp(d[i], col[0], alpha)
        d[i + 1] = lerp(d[i + 1], col[1], alpha)
        d[i + 2] = lerp(d[i + 2], col[2], alpha)
      }
    }
  }
  ctx.putImageData(img, 0, 0)
}

// Turn a grayscale height canvas into a tangent-space normal map.
export function heightToNormal(source, strength = 2.5) {
  const w = source.width || source.videoWidth
  const h = source.height || source.videoHeight
  const srcCtx = source.getContext('2d')
  const src = srcCtx.getImageData(0, 0, w, h).data
  const out = makeCanvas(w, h)
  const octx = out.getContext('2d')
  const img = octx.createImageData(w, h)
  const d = img.data
  const H = (x, y) => {
    const xx = (x + w) % w
    const yy = (y + h) % h
    return src[(yy * w + xx) * 4] / 255
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength
      let nx = -dx
      let ny = dy
      let nz = 1
      const l = Math.hypot(nx, ny, nz)
      nx /= l; ny /= l; nz /= l
      const i = (y * w + x) * 4
      d[i] = (nx * 0.5 + 0.5) * 255
      d[i + 1] = (ny * 0.5 + 0.5) * 255
      d[i + 2] = (nz * 0.5 + 0.5) * 255
      d[i + 3] = 255
    }
  }
  octx.putImageData(img, 0, 0)
  return out
}

// Rounded rectangle path helper.
export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

// ── Geometry helpers ────────────────────────────────────────────────────
export function transformGeometry(geo, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], order = 'XYZ' } = {}) {
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], order))
  m.compose(new THREE.Vector3(...pos), q, new THREE.Vector3(...(Array.isArray(scale) ? scale : [scale, scale, scale])))
  geo.applyMatrix4(m)
  return geo
}

// Box geometry whose UVs are scaled in metres for facade tiling.
export function facadeBoxGeometry(w, h, d, tileW = 10.4, tileH = 12.8) {
  const g = new THREE.BoxGeometry(w, h, d)
  const uv = g.attributes.uv
  const nor = g.attributes.normal
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nor.getX(i))
    const ny = Math.abs(nor.getY(i))
    const px = g.attributes.position.getX(i)
    const py = g.attributes.position.getY(i)
    const pz = g.attributes.position.getZ(i)
    if (ny > 0.5) {
      uv.setXY(i, px / 10 + 0.5, pz / 10 + 0.5)
    } else if (nx > 0.5) {
      uv.setXY(i, pz / tileW + 0.5, (py + h / 2) / tileH)
    } else {
      uv.setXY(i, px / tileW + 0.5, (py + h / 2) / tileH)
    }
  }
  uv.needsUpdate = true
  return g
}

// A smooth lathe-ish tube along a list of [y, rx, rz] rings. Face +Z is depth radius.
export function loftGeometry(rings, radial = 20, { capTop = true, capBottom = true, uvScale = 1 } = {}) {
  const pos = []
  const uvs = []
  const idx = []
  const n = rings.length
  for (let i = 0; i < n; i++) {
    const [y, rx, rz, ox = 0, oz = 0] = rings[i]
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2
      pos.push(ox + Math.cos(a) * rx, y, oz + Math.sin(a) * rz)
      uvs.push((j / radial) * uvScale, (i / (n - 1)) * uvScale)
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j
      const b = a + 1
      const c = a + radial + 1
      const d = c + 1
      idx.push(a, c, b, b, c, d)
    }
  }
  // caps (fan)
  if (capBottom) {
    const cidx = pos.length / 3
    pos.push(rings[0][3] || 0, rings[0][0], rings[0][4] || 0)
    uvs.push(0.5, 0)
    for (let j = 0; j < radial; j++) idx.push(cidx, j, j + 1)
  }
  if (capTop) {
    const cidx = pos.length / 3
    const last = rings[n - 1]
    pos.push(last[3] || 0, last[0], last[4] || 0)
    uvs.push(0.5, 1)
    const base = (n - 1) * (radial + 1)
    for (let j = 0; j < radial; j++) idx.push(cidx, base + j + 1, base + j)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  // fix seams: average normals at wrap columns
  return mergeSeamNormals(g, radial, n)
}

// Smooth normals across the uv seam on the wrapped column.
function mergeSeamNormals(g, radial, rings) {
  const nor = g.attributes.normal
  const step = radial + 1
  for (let i = 0; i < rings; i++) {
    const a = i * step
    const b = i * step + radial
    const nx = nor.getX(a) + nor.getX(b)
    const ny = nor.getY(a) + nor.getY(b)
    const nz = nor.getZ(a) + nor.getZ(b)
    const l = Math.hypot(nx, ny, nz) || 1
    nor.setXYZ(a, nx / l, ny / l, nz / l)
    nor.setXYZ(b, nx / l, ny / l, nz / l)
  }
  nor.needsUpdate = true
  return g
}

// Tube between two points, varying radius via optional profile callback.
export function tubeBetween(a, b, r0, r1, radial = 8, heightSegments = 1) {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = dir.length()
  const geo = new THREE.CylinderGeometry(r1, r0, len, radial, heightSegments, false)
  geo.translate(0, len / 2, 0)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  geo.applyQuaternion(q)
  geo.translate(a.x, a.y, a.z)
  return geo
}

// A horizontal ribbon/card for leaves.
export function leafGeometry() {
  const g = new THREE.BufferGeometry()
  const p = [
    0, 0, 0, 0.5, 0, 0.12, 1, 0, 0, 0.5, 0, -0.12,
  ]
  // two triangles forming a pointed leaf (visible from both sides)
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 0, 1, 0.5, 0.5, 1, 0, 0.5], 2))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.computeVertexNormals()
  return g
}

export function disposeObject(obj) {
  obj.traverse?.((o) => {
    if (o.geometry) o.geometry.dispose()
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      for (const m of mats) {
        for (const k of Object.keys(m)) {
          const v = m[k]
          if (v && v.isTexture) v.dispose()
        }
        m.dispose()
      }
    }
  })
}

export function formatMoney(n) {
  return '$' + Math.round(n).toLocaleString('en-US')
}
