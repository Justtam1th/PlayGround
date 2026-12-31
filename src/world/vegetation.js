import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { mulberry32, tubeBetween, leafGeometry, transformGeometry } from '../core/utils.js'

// Bridson Poisson-disk sampling in a rectangle.
export function poissonDisk({ x0, x1, z0, z1, minDist, tries = 30, rng = Math.random, reject = null, maxPoints = 200 }) {
  const w = x1 - x0, h = z1 - z0
  const cell = minDist / Math.SQRT2
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell)
  const grid = new Int32Array(gw * gh).fill(-1)
  const pts = []
  const active = []
  const add = (x, z) => {
    const i = pts.length
    pts.push({ x, z })
    grid[Math.floor((z - z0) / cell) * gw + Math.floor((x - x0) / cell)] = i
    active.push(i)
  }
  let seedX = x0 + rng() * w, seedZ = z0 + rng() * h
  let guard = 0
  while (reject && reject(seedX, seedZ) && guard++ < 100) { seedX = x0 + rng() * w; seedZ = z0 + rng() * h }
  add(seedX, seedZ)
  while (active.length && pts.length < maxPoints) {
    const ai = Math.floor(rng() * active.length)
    const p = pts[active[ai]]
    let found = false
    for (let t = 0; t < tries; t++) {
      const a = rng() * Math.PI * 2
      const r = minDist * (1 + rng())
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r
      if (x < x0 || x > x1 || z < z0 || z > z1) continue
      if (reject && reject(x, z)) continue
      const cx = Math.floor((x - x0) / cell), cz = Math.floor((z - z0) / cell)
      let ok = true
      for (let dz = -2; dz <= 2 && ok; dz++) for (let dx = -2; dx <= 2; dx++) {
        const ix = cx + dx, iz = cz + dz
        if (ix < 0 || ix >= gw || iz < 0 || iz >= gh) continue
        const qi = grid[iz * gw + ix]
        if (qi !== -1) {
          const q = pts[qi]
          if ((q.x - x) ** 2 + (q.z - z) ** 2 < minDist * minDist) { ok = false; break }
        }
      }
      if (!ok) continue
      add(x, z); found = true; break
    }
    if (!found) active.splice(ai, 1)
  }
  return pts
}

// L-system rewrite: X -> F[+X][-X][&X] (stochastic branch variant), F -> FF.
// The resulting turtle path is converted into tapered bark tubes and terminal leaf nodes.
function generateLSystemTree(seed, { iterations = 4, baseLen = 1.25, baseRadius = 0.26, angle = 0.5, decay = 0.72 } = {}) {
  const rng = mulberry32(seed)
  let str = 'X'
  for (let it = 0; it < iterations; it++) {
    let out = ''
    for (const ch of str) {
      if (ch === 'X') {
        const r = rng()
        if (r < 0.36) out += 'F[+X][-X][&X]'
        else if (r < 0.68) out += 'F[+X][&X][/X]'
        else if (r < 0.9) out += 'F[-X][&X][+X]'
        else out += 'F[+X][\\X]' // occasional sparse branch
      } else if (ch === 'F') {
        out += 'FF'
      } else out += ch
    }
    str = out
  }

  const segments = []
  const tips = []
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const stack = []
  let pos = new THREE.Vector3(0, 0, 0)
  let dir = new THREE.Vector3(0, 1, 0)
  let depth = 0

  const rotateWorldY = (ang) => { dir.applyAxisAngle(up, ang) }
  const rotatePitch = (ang) => {
    // pitch around axis perpendicular to heading and world up
    const axis = new THREE.Vector3().crossVectors(dir, up)
    if (axis.lengthSq() < 1e-5) axis.set(1, 0, 0)
    axis.normalize()
    dir.applyAxisAngle(axis, ang)
  }
  const rotateRoll = (ang) => {
    const axis = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1)).normalize()
    dir.applyAxisAngle(axis, ang)
  }

  for (const ch of str) {
    switch (ch) {
      case 'F': {
        const len = baseLen * Math.pow(decay, depth) * (0.85 + rng() * 0.3)
        const newPos = pos.clone().addScaledVector(dir, len)
        const startR = Math.max(0.022, baseRadius * Math.pow(0.62, depth))
        const endR = Math.max(0.016, startR * 0.72)
        segments.push(tubeBetween(pos.clone(), newPos.clone(), startR, endR, 6, 1))
        pos = newPos
        break
      }
      case 'X': {
        if (depth >= iterations - 1 || stack.length >= iterations) {
          tips.push({ pos: pos.clone(), dir: dir.clone(), depth })
        }
        break
      }
      case '+': rotateWorldY(angle * (0.65 + rng() * 0.7)); break
      case '-': rotateWorldY(-angle * (0.65 + rng() * 0.7)); break
      case '&': rotatePitch(angle * (0.65 + rng() * 0.6)); break
      case '^': rotatePitch(-angle * (0.65 + rng() * 0.6)); break
      case '/': rotateRoll(angle * (0.6 + rng() * 0.5)); break
      case '\\': rotateRoll(-angle * (0.6 + rng() * 0.5)); break
      case '[':
        stack.push({ pos: pos.clone(), dir: dir.clone() })
        depth++
        break
      case ']': {
        const s = stack.pop()
        if (s) { pos = s.pos; dir = s.dir }
        depth = Math.max(0, depth - 1)
        break
      }
    }
  }
  // Make sure even a stub has leaves near crown
  if (!tips.length) tips.push({ pos: pos.clone(), dir: dir.clone(), depth })
  return { segments, tips }
}

const LEAF_PALETTES = {
  autumn: [0xd27a25, 0xe3a534, 0xb65a1e, 0xc94525, 0xe8bf4d, 0x8f6a25, 0x9b4a1b],
  amber: [0xe0a032, 0xf0c04e, 0xc57a24, 0xa85a1e, 0xd9b24a, 0x7d6a2b],
  crimson: [0xb43225, 0xd0522a, 0x8f2c22, 0xdd7a2c, 0xc9983b, 0x6e3a23],
  mixed: [0xcf812c, 0xe0ac3e, 0xb75c22, 0xb93828, 0x5d6b2c, 0x7a7a2c],
}

export function buildVegetation(scene, textures, { parkCenter, parkHalf = 20.5, planterSpots = [] }) {
  const rng = mulberry32(20261031)
  const treeVariants = [
    generateLSystemTree(11, { iterations: 4, baseLen: 1.15, baseRadius: 0.27, angle: 0.52 }),
    generateLSystemTree(29, { iterations: 4, baseLen: 1.28, baseRadius: 0.24, angle: 0.46 }),
    generateLSystemTree(47, { iterations: 4, baseLen: 1.05, baseRadius: 0.3, angle: 0.58 }),
  ]
  const variantGeos = treeVariants.map((v) => mergeGeometries(v.segments, false))
  const leafGeo = leafGeometry()
  // shift so leaf pivot is center-ish
  transformGeometry(leafGeo, { pos: [-0.5, 0, 0], scale: [0.45, 1, 1] })

  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.bark.map, normalMap: textures.bark.normalMap, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.35, color: 0x9b8878,
  })
  const leafMat = new THREE.MeshStandardMaterial({
    map: textures.leaf, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72, metalness: 0.0,
    color: 0xffffff, envMapIntensity: 0.35, emissive: 0x2a1a08, emissiveIntensity: 0.25,
  })

  const baseY = 0.16
  // Park trees — placement by Poisson-disk sampling, excluding paths & fountain plaza.
  const parkTrees = poissonDisk({
    x0: parkCenter.x - parkHalf, x1: parkCenter.x + parkHalf,
    z0: parkCenter.z - parkHalf, z1: parkCenter.z + parkHalf,
    minDist: 6.2, rng, maxPoints: 14,
    reject: (x, z) => {
      const lx = x - parkCenter.x, lz = z - parkCenter.z
      if (Math.hypot(lx, lz) < 10.5) return true // plaza + paths cross
      if (Math.abs(lx) < 2.7 || Math.abs(lz) < 2.7) return true // walking paths
      return false
    },
  })
  const treeDefs = []
  parkTrees.forEach((p, i) => {
    treeDefs.push({ x: p.x, z: p.z, y: baseY, scale: 1.0 + rng() * 0.32, variant: i % 3, palette: i % 4 === 0 ? 'crimson' : i % 3 === 0 ? 'amber' : 'autumn', rot: rng() * 6.28, particles: Math.hypot(p.x - 0, p.z + 6) < 85 })
  })
  // Street planter trees in small square tree pits along the main avenue & cross street.
  planterSpots.forEach((p, i) => {
    treeDefs.push({ x: p.x, z: p.z, y: 0.17, scale: 0.62 + rng() * 0.14, variant: (i + 1) % 3, palette: i % 2 ? 'amber' : 'mixed', rot: rng() * 6.28, particles: true, pit: true })
  })

  // Instanced bark per variant
  const byVariant = [[], [], []]
  treeDefs.forEach((t) => byVariant[t.variant].push(t))
  const dummy = new THREE.Object3D()
  byVariant.forEach((list, vi) => {
    if (!list.length) return
    const inst = new THREE.InstancedMesh(variantGeos[vi], barkMat, list.length)
    list.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z)
      dummy.rotation.set(0, t.rot, 0)
      dummy.scale.setScalar(t.scale)
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
    })
    inst.instanceMatrix.needsUpdate = true
    inst.castShadow = true
    inst.receiveShadow = true
    inst.frustumCulled = false
    scene.add(inst)
  })

  // Build leaf-card transforms for every tree from tips of the matching L-system variant.
  const leafMatrices = []
  const leafColors = []
  const color = new THREE.Color()
  const tipLine = new THREE.Vector3()
  const addLeaf = (origin, tip, scale, paletteName, rnd) => {
    const palette = LEAF_PALETTES[paletteName]
    const count = 5 + Math.floor(rnd() * 4)
    for (let k = 0; k < count; k++) {
      const a = rnd() * Math.PI * 2, rr = 0.08 + rnd() * 0.37
      dummy.position.set(
        origin.x + (tip.pos.x + Math.cos(a) * rr) * origin.scale,
        origin.y + (tip.pos.y + (rnd() - 0.5) * 0.28) * origin.scale,
        origin.z + (tip.pos.z + Math.sin(a) * rr) * origin.scale
      )
      dummy.rotation.set(rnd() * 2.6 - 1.3 + 0.6, rnd() * 6.28, rnd() * 2.4 - 1.2)
      const s = (0.34 + rnd() * 0.36) * origin.scale
      dummy.scale.set(s * (0.75 + rnd() * 0.5), s, s)
      dummy.updateMatrix()
      leafMatrices.push(dummy.matrix.clone())
      color.setHex(palette[Math.floor(rnd() * palette.length)])
      color.offsetHSL((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.08)
      leafColors.push(color.clone())
    }
  }
  treeDefs.forEach((t, ti) => {
    const v = treeVariants[t.variant]
    const r = mulberry32(900 + ti * 31)
    v.tips.forEach((tip) => addLeaf(t, tip, t.scale, t.palette, r))
    // sparse interior fill cards
    for (let k = 0; k < 36; k++) {
      const tip = v.tips[Math.floor(r() * v.tips.length)]
      addLeaf(t, tip, t.scale, t.palette, r)
    }
  })

  // Ground leaf drifts (also Poisson-sampled clusters)
  const groundPiles = poissonDisk({
    x0: parkCenter.x - parkHalf + 1, x1: parkCenter.x + parkHalf - 1,
    z0: parkCenter.z - parkHalf + 1, z1: parkCenter.z + parkHalf - 1,
    minDist: 2.4, rng, maxPoints: 38,
    reject: (x, z) => Math.hypot(x - parkCenter.x, z - parkCenter.z) < 7,
  })
  const tempMat = new THREE.Matrix4()
  groundPiles.forEach((p) => {
    const n = 4 + Math.floor(rng() * 8)
    for (let k = 0; k < n; k++) {
      const x = p.x + (rng() - 0.5) * 2.1, z = p.z + (rng() - 0.5) * 2.1
      dummy.position.set(x, 0.172 + rng() * 0.007, z)
      dummy.rotation.set(-Math.PI / 2 + (rng() - 0.5) * 0.35, rng() * 6.28, 0)
      const s = 0.35 + rng() * 0.35
      dummy.scale.set(s, s, s)
      dummy.updateMatrix()
      leafMatrices.push(dummy.matrix.clone())
      color.setHex(LEAF_PALETTES.autumn[Math.floor(rng() * 7)]).offsetHSL(0, -0.05, -0.08 + rng() * 0.12)
      leafColors.push(color.clone())
    }
  })
  // Wind-strewn leaves on the wet road around start and along the central avenue.
  for (let k = 0; k < 170; k++) {
    const lane = rng()
    let x, z
    if (lane < 0.55) { x = -9 + rng() * 18; z = 70 - rng() * 250 } // central avenue x = 0
    else if (lane < 0.82) { x = -140 + rng() * 280; z = -9 + rng() * 18 } // central cross street z = 0
    else { x = parkCenter.x - 24 + rng() * 48; z = parkCenter.z + 22 + rng() * 5 }
    dummy.position.set(x, 0.028 + rng() * 0.006, z)
    dummy.rotation.set(-Math.PI / 2 + (rng() - 0.5) * 0.25, rng() * 6.28, 0)
    const s = 0.3 + rng() * 0.32
    dummy.scale.set(s, s, s)
    dummy.updateMatrix()
    leafMatrices.push(dummy.matrix.clone())
    color.setHex(LEAF_PALETTES.mixed[Math.floor(rng() * 6)]).offsetHSL(0, 0, -0.06 + rng() * 0.14)
    leafColors.push(color.clone())
  }

  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, leafMatrices.length)
  leafMatrices.forEach((m, i) => {
    leaves.setMatrixAt(i, m)
    leaves.setColorAt(i, leafColors[i])
  })
  leaves.instanceMatrix.needsUpdate = true
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true
  leaves.frustumCulled = false
  leaves.receiveShadow = true
  scene.add(leaves)

  // Tree pits: dark soil squares + iron grate ring for street trees
  if (planterSpots.length) {
    const pitGeo = new THREE.BoxGeometry(1.35, 0.035, 1.35)
    const pitMat = new THREE.MeshStandardMaterial({ color: 0x15120f, roughness: 0.95, metalness: 0.1 })
    const pits = new THREE.InstancedMesh(pitGeo, pitMat, planterSpots.length)
    planterSpots.forEach((p, i) => {
      dummy.position.set(p.x, 0.158, p.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix()
      pits.setMatrixAt(i, dummy.matrix)
    })
    pits.receiveShadow = true
    scene.add(pits)
  }

  // Animated leaf particle anchors: subset of park + street trees near the action.
  const particleAnchors = treeDefs.filter((t) => t.particles).map((t) => {
    const v = treeVariants[t.variant]
    // rough crown centroid
    const c = v.tips.reduce((a, tip) => { a.x += tip.pos.x; a.y += tip.pos.y; a.z += tip.pos.z; return a }, { x: 0, y: 0, z: 0 })
    const n = v.tips.length
    return {
      x: t.x, y: t.y + (c.y / n) * t.scale, z: t.z,
      radius: 2.3 * t.scale + 0.7, top: t.y + (c.y / n + 1.2) * t.scale, scale: t.scale,
    }
  })

  return { leaves, trees: treeDefs, particleAnchors, leafGeo, barkMat, leafMat }
}
