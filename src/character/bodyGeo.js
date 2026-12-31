import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { loftGeometry, smoothstep, clamp } from '../core/utils.js'
import { GeoBuilder, BI } from './defs.js'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
function mat4(pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], order = 'XYZ') {
  const m = new THREE.Matrix4()
  m.compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], order)), V(...scale))
  return m
}
const sphere = (rx, ry, rz, ws = 16, hs = 12, thetaLen = Math.PI) => new THREE.SphereGeometry(1, ws, hs, 0, Math.PI * 2, 0, thetaLen)
const addSphere = (builder, rx, ry, rz, pos, rot, bone, ws = 16, hs = 12) => {
  builder.add(sphere(1, 1, 1, ws, hs), mat4(pos, rot || [0, 0, 0], [rx, ry, rz]), bone)
}
const addRounded = (builder, w, h, d, radius, pos, rot, bone, seg = 3) => {
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(radius, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001))
  builder.add(g, mat4(pos, rot || [0, 0, 0]), bone)
}

function torsoWeight(y) {
  if (y < 1.115) return [[BI.hips, 1]]
  if (y < 1.29) return [[BI.spine, 1]]
  if (y < 1.42) {
    const t = smoothstep(1.29, 1.42, y)
    return [[BI.spine, 1 - t], [BI.chest, t]]
  }
  return [[BI.chest, 1]]
}

function interpFrontZ(rings, y) {
  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i], b = rings[i + 1]
    if (y >= a[0] && y <= b[0]) {
      const t = (y - a[0]) / (b[0] - a[0])
      return (a[2] + (b[2] - a[2]) * t) + ((a[4] || 0) + ((b[4] || 0) - (a[4] || 0)) * t)
    }
  }
  return 0.15
}

function extrudeShape(points, depth, bevel = 0.006) {
  const shape = new THREE.Shape()
  shape.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1])
  shape.closePath()
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 3 })
}

// Parametric hair cap. The lower edge dips at the temples and nape.
function hairCapGeometry({ rx = 0.106, ry = 0.13, rz = 0.115, cy = 1.756, cz = -0.002, front = 0.56, side = 0.62, back = 0.3, puffs = 1 } = {}) {
  const cols = 40, rows = 13
  const pos = [], uv = [], idx = []
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const phi = (c / cols) * Math.PI * 2
      const ap = Math.abs(((phi + Math.PI) % (Math.PI * 2)) - Math.PI)
      const thetaMax = front + side * smoothstep(0.35, 1.5, ap) + back * smoothstep(1.75, 2.9, ap)
      const theta = (r / rows) * thetaMax
      const wobble = 1 + Math.sin(phi * 5 + 1.3) * 0.018 * puffs * Math.sin(theta)
      const x = Math.sin(phi) * Math.sin(theta) * rx * wobble
      const y = cy + Math.cos(theta) * ry * wobble
      const z = cz + Math.cos(phi) * Math.sin(theta) * rz * wobble
      pos.push(x, y, z)
      uv.push(c / cols, r / rows)
    }
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1
    idx.push(a, d, b, b, d, e)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function addHairStrands(builder, hairStyle, bone) {
  const addStrand = (pts, radius = 0.015, radial = 5, segs = 10) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => V(p[0], p[1], p[2])))
    builder.add(new THREE.TubeGeometry(curve, segs, radius, radial, false), null, bone)
  }
  if (hairStyle === 'swept' || hairStyle === 'slick') {
    const n = hairStyle === 'slick' ? 9 : 13
    for (let i = 0; i < n; i++) {
      const u = (i / (n - 1)) * 2 - 1
      const x0 = u * 0.078, x1 = u * 0.088
      const lift = (1 - Math.abs(u)) * 0.014
      addStrand([
        [x0, 1.868 - Math.abs(u) * 0.02, 0.062],
        [x1 * 1.06, 1.902 + lift - Math.abs(u) * 0.02, 0.018],
        [x1 * 1.08, 1.885 - Math.abs(u) * 0.012, -0.05],
        [x1 * 0.96, 1.80, -0.108 + Math.abs(u) * 0.03],
        [x1 * 0.75, 1.70 + Math.abs(u) * 0.03, -0.08 + Math.abs(u) * 0.06],
      ], 0.0145 - Math.abs(u) * 0.002, 5, 12)
    }
    // side sweep
    for (const s of [-1, 1]) {
      addStrand([[s * 0.092, 1.832, 0.025], [s * 0.104, 1.80, -0.025], [s * 0.096, 1.75, -0.065]], 0.013, 5, 8)
    }
  } else if (hairStyle === 'short' || hairStyle === 'buzz') {
    const n = hairStyle === 'short' ? 8 : 5
    for (let i = 0; i < n; i++) {
      const u = (i / Math.max(n - 1, 1)) * 2 - 1
      addStrand([
        [u * 0.06, 1.865, 0.055],
        [u * 0.07, 1.9 + (1 - Math.abs(u)) * 0.01, 0.0],
        [u * 0.07, 1.86, -0.07],
      ], hairStyle === 'short' ? 0.017 : 0.014, 5, 7)
    }
  } else if (hairStyle === 'bun') {
    for (let i = 0; i < 8; i++) {
      const u = (i / 7) * 2 - 1
      addStrand([[u * 0.06, 1.87, 0.04], [u * 0.075, 1.9, -0.01], [u * 0.062, 1.862, -0.075], [u * 0.02, 1.815, -0.12]], 0.017, 5, 8)
    }
    addSphere(builder, 0.052, 0.055, 0.05, [0, 1.83, -0.135], null, bone, 12, 8)
  } else if (hairStyle === 'long') {
    for (let i = 0; i < 11; i++) {
      const u = (i / 10) * 2 - 1
      addStrand([[u * 0.075, 1.875, 0.04], [u * 0.102, 1.86, -0.04], [u * 0.106, 1.77, -0.1], [u * 0.095, 1.62, -0.118], [u * 0.085, 1.47, -0.092]], 0.022, 5, 12)
    }
  }
}

export function buildBodyGeometries(def) {
  const builders = {}
  const b = (key) => (builders[key] ||= new GeoBuilder())
  const T = torsoWeight

  // ── Coat / jacket torso ───────────────────────────────────────────────
  const torsoRings = def.style === 'trench'
    ? [[0.955, 0.222, 0.152], [1.02, 0.208, 0.146], [1.12, 0.19, 0.133], [1.23, 0.205, 0.143], [1.33, 0.232, 0.158], [1.41, 0.252, 0.167], [1.475, 0.252, 0.166], [1.52, 0.205, 0.14], [1.545, 0.086, 0.096]]
    : def.style === 'bomber'
      ? [[0.955, 0.215, 0.15], [1.02, 0.222, 0.155], [1.14, 0.202, 0.145], [1.27, 0.222, 0.156], [1.39, 0.25, 0.17], [1.475, 0.25, 0.166], [1.522, 0.20, 0.14], [1.545, 0.086, 0.096]]
      : [[0.895, 0.208, 0.15], [0.96, 0.215, 0.152], [1.08, 0.197, 0.142], [1.22, 0.214, 0.152], [1.36, 0.243, 0.166], [1.465, 0.248, 0.165], [1.52, 0.20, 0.14], [1.545, 0.086, 0.096]]
  b('coat').add(loftGeometry(torsoRings, 26), null, T)
  // Ribbed hem band on short jackets
  if (def.style !== 'trench') {
    const hy = torsoRings[0][0]
    b('coatTrim').add(loftGeometry([[hy - 0.025, 0.213, 0.153], [hy + 0.04, 0.218, 0.157]], 26, { capTop: false, capBottom: false }), null, BI.hips)
    b('coatTrim').add(loftGeometry([[hy - 0.03, 0.211, 0.151], [hy - 0.02, 0.216, 0.155]], 26, { capTop: false, capBottom: false }), null, BI.hips)
  }
  // Shoulder caps
  for (const s of [-1, 1]) {
    addSphere(b('coat'), 0.108, 0.078, 0.112, [s * 0.207, 1.488, -0.004], [0, 0, s * -0.18], BI.chest, 18, 12)
  }
  // Sleeves, cuffs, hands
  for (const s of [-1, 1]) {
    const tag = s > 0 ? 'L' : 'R'
    const upper = BI['upperArm' + tag], fore = BI['forearm' + tag], hand = BI['hand' + tag]
    b('coat').add(loftGeometry([
      [1.19, 0.056, 0.061, s * 0.233, 0], [1.26, 0.066, 0.071, s * 0.233, 0], [1.36, 0.074, 0.079, s * 0.23, 0.002],
      [1.45, 0.08, 0.085, s * 0.224, 0.0], [1.51, 0.068, 0.074, s * 0.218, -0.002],
    ], 14), null, upper)
    b('coat').add(loftGeometry([
      [0.935, 0.052, 0.056, s * 0.238, 0.005], [0.99, 0.059, 0.063, s * 0.237, 0.002], [1.08, 0.068, 0.072, s * 0.235, 0.0],
      [1.16, 0.065, 0.069, s * 0.234, 0.0], [1.205, 0.058, 0.062, s * 0.233, 0.0],
    ], 14), null, fore)
    b('coatTrim').add(loftGeometry([[0.932, 0.058, 0.062, s * 0.238, 0.004], [0.985, 0.064, 0.068, s * 0.238, 0.002]], 14, { capTop: false, capBottom: false }), null, fore)
    const ha = def.gloves !== null ? 'gloves' : 'skin'
    addSphere(b(ha), 0.042, 0.064, 0.052, [s * 0.239, 0.878, 0.008], [0.12, 0, s * 0.06], hand, 14, 10)
    addSphere(b(ha), 0.037, 0.036, 0.046, [s * 0.237, 0.842, 0.028], [0.5, 0, 0], hand, 12, 8)
    addSphere(b(ha), 0.018, 0.036, 0.022, [s * 0.204, 0.878, 0.036], [0.25, 0, s * -0.5], hand, 10, 8)
  }

  // ── Trousers & boots ──────────────────────────────────────────────────
  addSphere(b('pants'), 0.178, 0.125, 0.128, [0, 0.995, 0], null, BI.hips, 18, 12)
  for (const s of [-1, 1]) {
    const tag = s > 0 ? 'L' : 'R'
    const thigh = BI['thigh' + tag], shin = BI['shin' + tag], foot = BI['foot' + tag]
    const cx = s * 0.105
    b('pants').add(loftGeometry([
      [0.49, 0.064, 0.07, cx, -0.004], [0.56, 0.074, 0.082, cx, 0.0], [0.69, 0.086, 0.094, cx * 0.985, 0.002],
      [0.82, 0.094, 0.103, cx * 0.96, 0.0], [0.94, 0.097, 0.108, cx * 0.94, 0.0],
    ], 16), null, thigh)
    b('pants').add(loftGeometry([
      [0.11, 0.051, 0.056, cx, -0.002], [0.19, 0.055, 0.061, cx, -0.004], [0.28, 0.062, 0.07, cx, -0.007],
      [0.37, 0.071, 0.079, cx, -0.008], [0.45, 0.064, 0.071, cx, -0.002], [0.5, 0.061, 0.067, cx, 0.0],
    ], 16), null, shin)
    // boot shaft
    b('boots').add(loftGeometry([
      [0.06, 0.063, 0.068, cx, 0.0], [0.13, 0.061, 0.065, cx, -0.003], [0.21, 0.06, 0.064, cx, -0.005],
    ], 14), null, foot)
    addRounded(b('boots'), 0.104, 0.095, 0.285, 0.036, [cx, 0.056, 0.07], null, foot)
    addSphere(b('boots'), 0.056, 0.052, 0.085, [cx, 0.058, 0.195], null, foot, 14, 10)
    addRounded(b('boots'), 0.117, 0.034, 0.325, 0.014, [cx, 0.018, 0.07], null, foot)
    for (let k = 0; k < 3; k++) addRounded(b('boots'), 0.05, 0.01, 0.014, 0.004, [cx, 0.108 + k * 0.006, 0.085 + k * 0.035], null, foot, 2)
  }

  // ── Trench & jacket detailing ─────────────────────────────────────────
  if (def.belt) {
    b('belt').add(loftGeometry([[1.118, 0.207, 0.147], [1.172, 0.202, 0.143]], 26, { capTop: false, capBottom: false }), null, T)
    addRounded(b('metalGold'), 0.082, 0.064, 0.026, 0.012, [0.0, 1.145, 0.148], null, BI.spine)
    addRounded(b('belt'), 0.048, 0.032, 0.012, 0.006, [0.0, 1.145, 0.162], null, BI.spine, 2)
  }
  if (def.buttons) {
    for (const x of [-0.064, 0.064]) for (const y of [1.078, 1.205, 1.335, 1.447]) {
      const z = interpFrontZ(torsoRings, y) + 0.008
      addSphere(b('metalGold'), 0.0145, 0.0145, 0.006, [x, y, z], null, (px, py) => T(py), 12, 8)
    }
    for (const x of [-0.19, 0.19]) addSphere(b('metalGold'), 0.012, 0.012, 0.006, [x, 1.548, 0.025], null, BI.chest, 10, 6)
  }
  if (def.lapels) {
    const left = [[0.018, 1.528], [0.112, 1.478], [0.148, 1.432], [0.07, 1.275], [0.026, 1.4]]
    const right = left.map(([x, y]) => [-x, y]).reverse()
    b('coatTrim').add(extrudeShape(left, 0.03), mat4([0, 0, 0.148]), BI.chest)
    b('coatTrim').add(extrudeShape(right, 0.03), mat4([0, 0, 0.148]), BI.chest)
    // shirt + tie
    b('shirt').add(extrudeShape([[-0.055, 1.537], [0.055, 1.537], [0.0, 1.385]], 0.016, 0.003), mat4([0, 0, 0.154]), BI.chest)
    if (def.tie !== null) {
      b('tie').add(extrudeShape([[-0.016, 1.512], [0.016, 1.512], [0.026, 1.365], [0.0, 1.318], [-0.026, 1.365]], 0.012, 0.003), mat4([0, 0, 0.17]), BI.chest)
      addRounded(b('tie'), 0.052, 0.048, 0.03, 0.012, [0, 1.517, 0.178], null, BI.chest)
    }
    // epaulettes
    for (const s of [-1, 1]) addRounded(b('coatTrim'), 0.115, 0.024, 0.062, 0.01, [s * 0.203, 1.534, 0.006], [0, 0, s * -0.16], BI.chest)
  } else {
    // short jacket front placket + pocket welts
    addRounded(b('coatTrim'), 0.022, 0.46, 0.018, 0.006, [0.0, 1.25, interpFrontZ(torsoRings, 1.25) + 0.004], null, BI.chest)
    for (const s of [-1, 1]) addRounded(b('coatTrim'), 0.1, 0.02, 0.014, 0.005, [s * 0.115, 1.055, 0.118], [0.12, 0, s * 0.25], BI.spine)
  }
  // Upright collar arc (open at front)
  {
    const collar = new THREE.CylinderGeometry(0.1, 0.086, 0.145, 20, 1, true, Math.PI * 0.33, Math.PI * 1.34)
    b('coatTrim').add(collar, mat4([0, 1.566, -0.002], [0, 0, 0], [1, 1, 0.94]), BI.chest)
  }
  if (def.scarf !== null) {
    const scarf = new THREE.TorusGeometry(0.088, 0.037, 10, 24)
    b('scarf').add(scarf, mat4([0, 1.54, 0.008], [Math.PI / 2 + 0.06, 0, 0], [1.02, 1, 0.98]), BI.chest)
    addSphere(b('scarf'), 0.042, 0.05, 0.04, [-0.045, 1.49, 0.105], [0.2, 0, 0.25], BI.chest, 12, 8)
    addRounded(b('scarf'), 0.07, 0.22, 0.03, 0.012, [-0.068, 1.37, 0.126], [0.08, 0, 0.09], BI.chest)
  }

  // ── Head & neck ───────────────────────────────────────────────────────
  const headBone = BI.head, neckBone = BI.neck
  b('skin').add(loftGeometry([
    [1.49, 0.068, 0.07, 0, 0.0], [1.56, 0.058, 0.061, 0, 0.003], [1.605, 0.054, 0.058, 0, 0.007], [1.66, 0.056, 0.06, 0, 0.01],
  ], 18), null, (x, y) => [[y > 1.6 ? headBone : neckBone, 1]])
  b('skin').add(loftGeometry([
    [1.605, 0.03, 0.04, 0, 0.042], [1.628, 0.054, 0.068, 0, 0.03], [1.662, 0.076, 0.086, 0, 0.019],
    [1.698, 0.089, 0.097, 0, 0.012], [1.735, 0.097, 0.104, 0, 0.006], [1.772, 0.099, 0.103, 0, 0.004],
    [1.81, 0.094, 0.099, 0, 0.0], [1.846, 0.08, 0.087, 0, -0.004], [1.874, 0.052, 0.062, 0, -0.008],
  ], 30), null, headBone)
  // nose
  addSphere(b('skin'), 0.019, 0.037, 0.027, [0, 1.738, 0.107], [-0.2, 0, 0], headBone, 16, 12)
  addSphere(b('skin'), 0.022, 0.021, 0.027, [0, 1.708, 0.135], null, headBone, 18, 12)
  for (const s of [-1, 1]) addSphere(b('skin'), 0.0135, 0.011, 0.015, [s * 0.0165, 1.701, 0.12], [0, 0, s * 0.2], headBone, 12, 8)
  // brow ridge, cheekbones, chin, jaw, ears
  for (const s of [-1, 1]) {
    addSphere(b('skin'), 0.034, 0.011, 0.018, [s * 0.036, 1.768, 0.094], [-0.15, 0, s * -0.08], headBone, 16, 8)
    addSphere(b('skin'), 0.03, 0.023, 0.026, [s * 0.055, 1.713, 0.076], null, headBone, 14, 10)
    addSphere(b('skin'), 0.03, 0.038, 0.041, [s * 0.06, 1.662, 0.044], [0, 0, s * 0.12], headBone, 14, 10)
    addSphere(b('skin'), 0.013, 0.028, 0.02, [s * 0.102, 1.735, 0.004], [0, s * 0.25, 0], headBone, 12, 8)
    addSphere(b('skin'), 0.006, 0.017, 0.011, [s * 0.11, 1.735, 0.009], [0, s * 0.25, 0], headBone, 8, 6)
  }
  addSphere(b('skin'), 0.04, 0.026, 0.034, [0, 1.642, 0.072], null, headBone, 16, 10)

  // ── Hair ──────────────────────────────────────────────────────────────
  const hs = def.hairStyle
  const capOpts = hs === 'buzz' ? { rx: 0.102, ry: 0.124, rz: 0.109, cy: 1.754, front: 0.62, side: 0.56, back: 0.26, puffs: 0.3 }
    : hs === 'short' ? { rx: 0.107, ry: 0.132, rz: 0.116, cy: 1.756, front: 0.56, side: 0.64, back: 0.32, puffs: 0.7 }
      : hs === 'long' ? { rx: 0.109, ry: 0.132, rz: 0.118, cy: 1.755, front: 0.57, side: 0.7, back: 0.64, puffs: 0.5 }
        : { rx: 0.107, ry: 0.134, rz: 0.118, cy: 1.757, front: 0.55, side: 0.63, back: 0.34, puffs: 1 }
  b('hair').add(hairCapGeometry(capOpts), null, headBone)
  addHairStrands(b('hair'), hs, headBone)
  for (const s of [-1, 1]) addRounded(b('hair'), 0.016, 0.06, 0.032, 0.007, [s * 0.098, 1.77, 0.034], [0.05, 0, s * 0.08], headBone, 2)

  // ── Cloth panel definitions (world rest coordinates in character space) ─
  const panels = []
  const makePanel = (name, x0, x1, cols, rows, topY, rowH, zTop, zSlope) => {
    const local = new Float32Array((cols + 1) * (rows + 1) * 3)
    let k = 0
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const u = c / cols
      const y = topY - r * rowH
      const x = x0 + (x1 - x0) * u
      // subtle A-line flare and back panel wrap
      const flare = 1 + r * 0.022
      const z = zTop + zSlope * r + Math.sin(u * Math.PI) * (zTop < 0 ? -0.018 : 0.012) * (r / rows)
      local[k++] = x * flare; local[k++] = y; local[k++] = z
    }
    panels.push({ name, cols, rows, local, materialKey: 'coat' })
  }
  if (def.clothPanels === 'trench') {
    const rows = def.clothRows, rowH = 0.073, topY = 1.072
    makePanel('backL', 0.012, 0.272, 4, rows, topY, rowH, -0.148, -0.0075)
    makePanel('backR', -0.272, -0.012, 4, rows, topY, rowH, -0.148, -0.0075)
    makePanel('frontL', 0.026, 0.186, 3, rows, topY - 0.004, rowH, 0.135, 0.0022)
    makePanel('frontR', -0.186, -0.026, 3, rows, topY - 0.004, rowH, 0.135, 0.0022)
  } else if (def.clothPanels === 'back') {
    const rows = def.clothRows
    makePanel('back', -0.205, 0.205, 4, rows, 0.986, 0.061, -0.14, -0.007)
  }

  const geos = {}
  for (const [k, builder] of Object.entries(builders)) {
    const g = builder.build()
    if (g) geos[k] = g
  }
  return { geos, panels, torsoRings }
}

// Attachable sidearm. Model is built barrel-down along -Y so raising the arm aims it forward.
export function createPistol() {
  const g = new THREE.Group()
  const steel = new THREE.MeshStandardMaterial({ color: 0x22262e, metalness: 0.95, roughness: 0.28, envMapIntensity: 1.3 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x0c0d10, metalness: 0.6, roughness: 0.5 })
  const accent = new THREE.MeshStandardMaterial({ color: 0xb8893e, metalness: 1, roughness: 0.25 })
  const add = (geo, mat, pos, rot) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(...pos)
    if (rot) m.rotation.set(...rot)
    m.castShadow = true
    g.add(m)
    return m
  }
  add(new RoundedBoxGeometry(0.032, 0.2, 0.058, 3, 0.008), steel, [0, -0.145, 0.0]) // slide
  add(new RoundedBoxGeometry(0.028, 0.17, 0.03, 2, 0.005), dark, [0, -0.15, -0.032]) // frame under slide
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 10), steel, [0, -0.245, 0.012]) // barrel
  add(new RoundedBoxGeometry(0.036, 0.112, 0.056, 3, 0.012), dark, [0, -0.03, 0.042], [-0.26, 0, 0]) // grip
  add(new RoundedBoxGeometry(0.038, 0.022, 0.06, 2, 0.008), accent, [0, -0.088, 0.051], [-0.26, 0, 0]) // grip base
  add(new THREE.TorusGeometry(0.026, 0.005, 6, 14, Math.PI * 1.5), steel, [0, -0.085, -0.006], [0.2, Math.PI / 2, 0]) // trigger guard
  add(new RoundedBoxGeometry(0.008, 0.028, 0.012, 1, 0.003), steel, [0, -0.08, -0.002], [0.3, 0, 0]) // trigger
  add(new RoundedBoxGeometry(0.018, 0.028, 0.018, 1, 0.004), steel, [0, -0.044, -0.03], [-0.3, 0, 0]) // hammer
  for (const sx of [-1, 1]) add(new RoundedBoxGeometry(0.006, 0.03, 0.02, 1, 0.002), accent, [sx * 0.017, -0.12, -0.012])
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, -0.28, 0.012)
  g.add(muzzle)
  g.userData.muzzle = muzzle
  return g
}
