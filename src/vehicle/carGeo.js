import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeCanvas, canvasTexture, tubeBetween } from '../core/utils.js'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
function M(pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  const m = new THREE.Matrix4()
  m.compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])), V(...scale))
  return m
}
class Merger {
  constructor() { this.map = {} }
  add(key, geo, matrix) {
    // mergeGeometries requires every input to be either indexed or non-indexed.
    // RoundedBoxGeometry is non-indexed while boxes/cylinders/tori are indexed, so
    // normalize everything to non-indexed before merging.
    const g = geo.index ? geo.toNonIndexed() : geo.clone()
    if (matrix) g.applyMatrix4(matrix)
    ;(this.map[key] ||= []).push(g)
    return this
  }
  build() {
    const out = {}
    for (const [k, list] of Object.entries(this.map)) {
      const g = mergeGeometries(list, false)
      list.forEach((x) => x.dispose())
      if (g) out[k] = g
    }
    return out
  }
}

// Smooth lofted hull: stations = [z, halfWidth, yBottom, yTop]; p controls boxiness.
function stationLoft(stations, radial = 32, p = 0.56) {
  const pos = [], uv = [], idx = []
  for (let i = 0; i < stations.length; i++) {
    const [z, hw, yb, yt, customP] = stations[i]
    const cy = (yb + yt) / 2, ry = (yt - yb) / 2
    const pw = customP || p
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2
      const c = Math.cos(a), s = Math.sin(a)
      const x = hw * Math.sign(c) * Math.pow(Math.abs(c), pw)
      const y = cy + ry * Math.sign(s) * Math.pow(Math.abs(s), pw)
      pos.push(x, y, z)
      uv.push(j / radial, i / (stations.length - 1))
    }
  }
  const stride = radial + 1
  for (let i = 0; i < stations.length - 1; i++) for (let j = 0; j < radial; j++) {
    const a = i * stride + j, b = a + 1, c = a + stride, d = c + 1
    idx.push(a, b, c, b, d, c)
  }
  // caps
  const capStart = pos.length / 3
  pos.push(0, (stations[0][2] + stations[0][3]) / 2, stations[0][0]); uv.push(0.5, 0.5)
  for (let j = 0; j < radial; j++) idx.push(capStart, j + 1, j)
  const capEnd = pos.length / 3
  const last = stations[stations.length - 1]
  pos.push(0, (last[2] + last[3]) / 2, last[0]); uv.push(0.5, 0.5)
  const base = (stations.length - 1) * stride
  for (let j = 0; j < radial; j++) idx.push(capEnd, base + j, base + j + 1)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// Cabin/greenhouse with inward-leaning glasshouse sides.
function cabinLoft(stations, radial = 28) {
  const pos = [], uv = [], idx = []
  for (let i = 0; i < stations.length; i++) {
    const [z, wBot, wTop, yBot, yTop] = stations[i]
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2
      const c = Math.cos(a), s = Math.sin(a)
      const t = Math.pow(Math.abs(s), 0.6) * Math.sign(s) * 0.5 + 0.5 // 0 bottom -> 1 top
      const hw = wBot + (wTop - wBot) * Math.pow(t, 0.85)
      const x = hw * Math.sign(c) * Math.pow(Math.abs(c), 0.62)
      const y = yBot + (yTop - yBot) * t
      pos.push(x, y, z)
      uv.push(j / radial, i / (stations.length - 1))
    }
  }
  const stride = radial + 1
  for (let i = 0; i < stations.length - 1; i++) for (let j = 0; j < radial; j++) {
    const a = i * stride + j, b = a + 1, c = a + stride, d = c + 1
    idx.push(a, b, c, b, d, c)
  }
  const capS = pos.length / 3
  pos.push(0, (stations[0][3] + stations[0][4]) / 2, stations[0][0]); uv.push(0.5, 0.5)
  for (let j = 0; j < radial; j++) idx.push(capS, j + 1, j)
  const capE = pos.length / 3
  const lastStation = stations[stations.length - 1]
  pos.push(0, (lastStation[3] + lastStation[4]) / 2, lastStation[0]); uv.push(0.5, 0.5)
  const base = (stations.length - 1) * stride
  for (let j = 0; j < radial; j++) idx.push(capE, base + j, base + j + 1)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function makePlateTexture() {
  const c = makeCanvas(256, 96), ctx = c.getContext('2d')
  ctx.fillStyle = '#d7d1bb'; ctx.fillRect(0, 0, 256, 96)
  ctx.strokeStyle = '#1a1a1c'; ctx.lineWidth = 5; ctx.strokeRect(5, 5, 246, 86)
  ctx.fillStyle = '#15161a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.font = '700 22px Rajdhani, Arial'; ctx.fillText('ASHFALL', 128, 21)
  ctx.font = '42px "Bebas Neue", Impact'; ctx.fillText('7K · 204', 128, 58)
  return canvasTexture(c, { clamp: true })
}

let staticAssets = null
const paintCache = new Map()

export function getCarStaticAssets() {
  if (staticAssets) return staticAssets
  // ── body ──────────────────────────────────────────────────────────────
  const body = new Merger()
  const hull = stationLoft([
    [-2.42, 0.78, 0.40, 0.79], [-2.31, 0.92, 0.33, 0.92], [-1.98, 0.99, 0.30, 0.965], [-1.55, 1.02, 0.28, 0.975],
    [-1.10, 0.985, 0.27, 0.94], [-0.45, 0.945, 0.26, 0.91], [0.25, 0.95, 0.26, 0.9], [0.9, 0.995, 0.27, 0.915],
    [1.5, 1.025, 0.28, 0.935], [1.95, 0.975, 0.29, 0.865], [2.25, 0.89, 0.32, 0.77], [2.42, 0.77, 0.38, 0.69],
  ], 36, 0.58)
  body.add('paint', hull)
  // Glasshouse
  const cabin = cabinLoft([
    [-1.48, 0.84, 0.72, 0.9, 0.96], [-1.14, 0.855, 0.64, 0.9, 1.17], [-0.66, 0.84, 0.62, 0.9, 1.345],
    [0.12, 0.83, 0.62, 0.9, 1.36], [0.62, 0.835, 0.66, 0.9, 1.2], [0.99, 0.85, 0.76, 0.9, 0.935],
  ], 32)
  body.add('glass', cabin)
  // Roof skin
  body.add('paint', new RoundedBoxGeometry(1.22, 0.055, 1.0, 4, 0.045), M([0, 1.356, -0.24], [-0.015, 0, 0]))
  // Roof rails / drip rails
  for (const s of [-1, 1]) {
    body.add('paint', tubeBetween(V(s * 0.655, 1.33, 0.24), V(s * 0.63, 1.33, -0.78), 0.028, 0.028, 7))
    // A pillar
    body.add('paint', tubeBetween(V(s * 0.81, 0.91, 0.97), V(s * 0.645, 1.33, 0.25), 0.036, 0.032, 7))
    // C pillar
    body.add('paint', tubeBetween(V(s * 0.635, 1.335, -0.8), V(s * 0.78, 0.9, -1.44), 0.04, 0.062, 7))
    // B pillar
    body.add('carbon', tubeBetween(V(s * 0.84, 0.905, -0.13), V(s * 0.645, 1.33, -0.13), 0.026, 0.024, 6))
    // window beltline trim
    body.add('chrome', tubeBetween(V(s * 0.855, 0.925, 0.93), V(s * 0.83, 0.93, -1.44), 0.013, 0.013, 6))
  }
  // Hood scoop
  body.add('carbon', new RoundedBoxGeometry(0.58, 0.11, 0.94, 4, 0.045), M([0, 0.93, 1.08], [-0.035, 0, 0]))
  body.add('black', new RoundedBoxGeometry(0.42, 0.045, 0.05, 2, 0.015), M([0, 0.955, 1.53], [-0.1, 0, 0]))
  // Cowl vents
  for (const s of [-1, 1]) body.add('black', new RoundedBoxGeometry(0.28, 0.018, 0.06, 2, 0.008), M([s * 0.38, 0.918, 0.72], [-0.12, 0, 0]))
  // Front chin spoiler, grille, bumper
  body.add('carbon', new RoundedBoxGeometry(1.86, 0.055, 0.34, 4, 0.02), M([0, 0.255, 2.23]))
  body.add('chrome', new RoundedBoxGeometry(1.6, 0.115, 0.11, 4, 0.05), M([0, 0.45, 2.41]))
  for (const s of [-1, 1]) body.add('chrome', new RoundedBoxGeometry(0.075, 0.2, 0.1, 3, 0.03), M([s * 0.52, 0.45, 2.44]))
  body.add('black', new RoundedBoxGeometry(0.78, 0.25, 0.07, 4, 0.03), M([0, 0.625, 2.395]))
  for (let i = 0; i < 7; i++) body.add('chrome', new RoundedBoxGeometry(0.018, 0.2, 0.03, 2, 0.006), M([-0.33 + i * 0.11, 0.625, 2.435]))
  // Headlights: quad round lamps in chrome bezels
  for (const s of [-1, 1]) for (const o of [0.57, 0.78]) {
    body.add('chrome', new THREE.TorusGeometry(0.108, 0.022, 10, 22), M([s * o, 0.675, 2.405]))
    body.add('headlight', new THREE.CircleGeometry(0.095, 24), M([s * o, 0.675, 2.415]))
    body.add('amber', new THREE.CircleGeometry(0.04, 16), M([s * (o + 0.0), 0.555, 2.43]))
  }
  // Rear: bumper, panel, tail lights, spoiler, exhausts
  body.add('chrome', new RoundedBoxGeometry(1.56, 0.115, 0.1, 4, 0.05), M([0, 0.43, -2.405]))
  body.add('black', new RoundedBoxGeometry(1.5, 0.21, 0.07, 4, 0.035), M([0, 0.68, -2.395]))
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    body.add('taillight', new RoundedBoxGeometry(0.2, 0.105, 0.035, 3, 0.028), M([s * (0.18 + k * 0.24), 0.68, -2.435]))
  }
  body.add('carbon', new RoundedBoxGeometry(1.62, 0.06, 0.36, 4, 0.025), M([0, 1.085, -2.2], [0.1, 0, 0]))
  for (const s of [-1, 1]) {
    body.add('carbon', new RoundedBoxGeometry(0.055, 0.16, 0.44, 3, 0.02), M([s * 0.83, 1.085, -2.2], [0.1, 0, 0]))
    body.add('carbon', new RoundedBoxGeometry(0.11, 0.17, 0.18, 3, 0.025), M([s * 0.6, 1.0, -2.13]))
  }
  body.add('carbon', new RoundedBoxGeometry(1.62, 0.12, 0.25, 3, 0.03), M([0, 0.325, -2.31]))
  for (const s of [-1, 1]) for (const o of [0.53, 0.66]) {
    body.add('chrome', new THREE.CylinderGeometry(0.056, 0.056, 0.28, 14), M([s * o, 0.335, -2.42], [Math.PI / 2, 0, 0]))
    body.add('black', new THREE.CircleGeometry(0.042, 14), M([s * o, 0.335, -2.565], [0, Math.PI, 0]))
  }
  // Side rocker panels, vents, mirrors, handles, wheel well discs & flares
  for (const s of [-1, 1]) {
    body.add('carbon', new RoundedBoxGeometry(0.055, 0.13, 3.35, 3, 0.02), M([s * 0.948, 0.295, 0]))
    for (let k = 0; k < 3; k++) body.add('black', new RoundedBoxGeometry(0.03, 0.045, 0.2, 2, 0.012), M([s * 0.96, 0.68, 0.9 + k * 0.09], [0, 0, s * -0.15]))
    // mirror
    body.add('paint', new THREE.SphereGeometry(1, 14, 10).scale(0.105, 0.06, 0.075), M([s * 1.0, 0.98, 0.55]))
    body.add('carbon', new RoundedBoxGeometry(0.16, 0.03, 0.05, 2, 0.012), M([s * 0.92, 0.955, 0.54]))
    body.add('chrome', new RoundedBoxGeometry(0.03, 0.032, 0.18, 3, 0.014), M([s * 0.972, 0.815, -0.16]))
    body.add('chrome', new RoundedBoxGeometry(0.03, 0.032, 0.18, 3, 0.014), M([s * 0.972, 0.815, -0.98]))
    for (const z of [-1.49, 1.47]) {
      // black wheel-well disc and body-color fender flare
      body.add('black', new THREE.CircleGeometry(0.465, 36), M([s * 1.018, 0.39, z], [0, s * Math.PI / 2, 0]))
      body.add('paint', new THREE.TorusGeometry(0.46, 0.062, 10, 30), M([s * 1.042, 0.39, z], [0, Math.PI / 2, 0], [1.25, 1, 1]))
    }
  }
  // license plate
  body.add('plateRear', new THREE.PlaneGeometry(0.56, 0.21), M([0, 0.565, -2.415], [0, Math.PI, 0]))

  // ── wheel (outboard +X) ───────────────────────────────────────────────
  const wheel = new Merger()
  const tire = new THREE.TorusGeometry(0.265, 0.10, 14, 34)
  tire.rotateY(Math.PI / 2)
  wheel.add('tire', tire, M([0, 0, 0], [0, 0, 0], [1.38, 1, 1]))
  // sidewall shoulders
  wheel.add('tire', new THREE.TorusGeometry(0.343, 0.026, 8, 32), M([0.07, 0, 0], [0, Math.PI / 2, 0]))
  wheel.add('tire', new THREE.TorusGeometry(0.343, 0.026, 8, 32), M([-0.07, 0, 0], [0, Math.PI / 2, 0]))
  wheel.add('rimDark', new THREE.CylinderGeometry(0.265, 0.265, 0.25, 30), M([0, 0, 0], [0, 0, Math.PI / 2]))
  wheel.add('chrome', new THREE.TorusGeometry(0.25, 0.021, 8, 32), M([0.125, 0, 0], [0, Math.PI / 2, 0]))
  wheel.add('chrome', new THREE.CylinderGeometry(0.07, 0.075, 0.055, 18), M([0.14, 0, 0], [0, 0, Math.PI / 2]))
  wheel.add('black', new THREE.CylinderGeometry(0.035, 0.035, 0.06, 14), M([0.15, 0, 0], [0, 0, Math.PI / 2]))
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    const spoke = new RoundedBoxGeometry(0.03, 0.034, 0.225, 2, 0.012)
    // rotate around X: local Z points outward from center
    const m = new THREE.Matrix4().makeRotationX(a)
    m.multiply(M([0, 0, 0.128]))
    m.premultiply(M([0.128, 0, 0]))
    wheel.add('chrome', spoke, m)
  }
  // red brake caliper peeking through
  wheel.add('caliper', new RoundedBoxGeometry(0.035, 0.15, 0.08, 3, 0.02), M([0.075, 0.12, 0.13]))

  const geos = {}
  Object.assign(geos, prefix(body.build(), 'body_'))
  Object.assign(geos, prefix(wheel.build(), 'wheel_'))

  staticAssets = {
    geos,
    mats: {
      glass: new THREE.MeshPhysicalMaterial({ color: 0x060b13, roughness: 0.055, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.45 }),
      chrome: new THREE.MeshStandardMaterial({ color: 0xdbe0e8, roughness: 0.12, metalness: 1.0, envMapIntensity: 1.35 }),
      carbon: new THREE.MeshPhysicalMaterial({ color: 0x0b0c10, roughness: 0.36, metalness: 0.35, clearcoat: 0.65, clearcoatRoughness: 0.2, envMapIntensity: 0.9 }),
      black: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.7, metalness: 0.25, envMapIntensity: 0.3 }),
      tire: new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.28 }),
      rimDark: new THREE.MeshStandardMaterial({ color: 0x2d3138, roughness: 0.26, metalness: 0.96, envMapIntensity: 1.25 }),
      caliper: new THREE.MeshStandardMaterial({ color: 0xb01a26, roughness: 0.35, metalness: 0.5, envMapIntensity: 0.8 }),
      headlight: new THREE.MeshBasicMaterial({ color: 0xffeecc, toneMapped: false }),
      amber: new THREE.MeshBasicMaterial({ color: 0xff8c2a, toneMapped: false }),
      taillight: new THREE.MeshBasicMaterial({ color: 0xff1a28, toneMapped: false }),
      plateRear: new THREE.MeshBasicMaterial({ map: makePlateTexture(), toneMapped: false }),
    },
  }
  return staticAssets
}

function prefix(obj, p) {
  const o = {}
  for (const [k, v] of Object.entries(obj)) o[p + k] = v
  return o
}

export function getPaintMaterial(hex) {
  if (paintCache.has(hex)) return paintCache.get(hex)
  const col = new THREE.Color(hex)
  const mat = new THREE.MeshPhysicalMaterial({
    color: col, metalness: 0.72, roughness: 0.24, clearcoat: 1.0, clearcoatRoughness: 0.045, envMapIntensity: 1.45,
    sheen: 0.35, sheenColor: col.clone().offsetHSL(0, 0.1, 0.18), sheenRoughness: 0.3,
  })
  paintCache.set(hex, mat)
  return mat
}
