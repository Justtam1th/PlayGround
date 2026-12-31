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

// Recursive branching tree generator. A tapered, gently leaning trunk carries
// tiers of primary branches (golden-angle phyllotaxis) that fork into secondary
// branches and terminal twigs. The resulting bark tubes and leaf cluster tips
// are shared across instanced trees.
export function generateLSystemTree(seed, { height = 4.6, baseRadius = 0.3, tiers = 8, crown = 1.0 } = {}) {
  const rng = mulberry32(seed)
  const segments = []
  const tips = []
  const up = new THREE.Vector3(0, 1, 0)
  const addSeg = (a, b, r0, r1, radial) => {
    segments.push(tubeBetween(a.clone(), b.clone(), r0, r1, radial, 1))
  }

  // ── Trunk: stacked slightly bent sections with a flared base ──
  const trunkH = height * (1.24 + rng() * 0.14)
  const sections = 5
  let p = new THREE.Vector3(0, 0, 0)
  const leanAz = rng() * Math.PI * 2
  const lean = 0.035 + rng() * 0.05
  const trunkPts = [p.clone()]
  for (let i = 0; i < sections; i++) {
    const t = (i + 1) / sections
    const d = new THREE.Vector3(
      Math.cos(leanAz) * lean + Math.sin(t * 3.1 + seed) * 0.035,
      1,
      Math.sin(leanAz) * lean + Math.cos(t * 2.7 + seed) * 0.035
    ).normalize()
    const np = p.clone().addScaledVector(d, trunkH / sections)
    const r0 = baseRadius * (1.38 - 0.68 * (i / sections)) * (i === 0 ? 1.16 : 1)
    const r1 = baseRadius * (1.38 - 0.68 * ((i + 1) / sections))
    addSeg(p, np, r0, r1, 8)
    trunkPts.push(np.clone())
    p = np
  }
  tips.push({ pos: p.clone().add(new THREE.Vector3(0, 0.22, 0)), dir: up.clone(), depth: 2 })

  // ── Recursive branch growth ──
  const growBranch = (start, dir, len, rad, depth, maxDepth) => {
    const pieces = depth <= 1 ? 2 : 1
    let pos = start.clone()
    let d = dir.clone().normalize()
    let r = rad
    for (let s = 0; s < pieces; s++) {
      const bend = new THREE.Vector3(
        (rng() - 0.5) * 0.45,
        depth >= 2 ? -0.08 : 0.02 + (rng() - 0.5) * 0.18,
        (rng() - 0.5) * 0.45
      )
      d.add(bend).normalize()
      if (d.y < 0.02) d.y = 0.02
      const np = pos.clone().addScaledVector(d, len / pieces)
      const nr = r * (s === pieces - 1 ? 0.78 : 0.9)
      addSeg(pos, np, r, nr, depth === 1 ? 6 : 5)
      pos = np; r = nr
    }
    if (depth >= maxDepth) {
      tips.push({ pos: pos.clone(), dir: d.clone(), depth })
      // Terminal twigs fan out around each tip to fill the canopy.
      const twigN = 2 + (rng() < 0.35 ? 1 : 0)
      for (let k = 0; k < twigN; k++) {
        const td = new THREE.Vector3(
          d.x + (rng() - 0.5) * 1.2,
          d.y + 0.25 + rng() * 0.4,
          d.z + (rng() - 0.5) * 1.2
        ).normalize()
        const tp = pos.clone().addScaledVector(td, 0.3 + rng() * 0.34)
        addSeg(pos, tp, Math.max(0.014, r * 0.65), 0.012, 4)
        tips.push({ pos: tp, dir: td, depth: depth + 1 })
      }
      return
    }
    const forks = (depth === 1 ? rng() < 0.5 : rng() < 0.28) ? 3 : 2
    const az0 = rng() * Math.PI * 2
    for (let k = 0; k < forks; k++) {
      const az = az0 + (k / forks) * Math.PI * 2 + (rng() - 0.5) * 0.8
      const side = new THREE.Vector3(Math.cos(az), 0, Math.sin(az))
      const out = (0.55 + rng() * 0.4) * (depth === 1 ? 0.78 : 1.0)
      const cd = d.clone().multiplyScalar(0.5).addScaledVector(side, out)
      cd.y += 0.22 + rng() * 0.32
      if (cd.y < 0.06) cd.y = 0.06
      cd.normalize()
      growBranch(pos, cd, len * (0.58 + rng() * 0.16), r * (0.6 + rng() * 0.1), depth + 1, maxDepth)
    }
    // Occasional side tip partway along the branch for inner-crown volume.
    if (rng() < 0.45) tips.push({ pos: pos.clone(), dir: d.clone(), depth })
  }

  // ── Primary branch tiers along the upper ~62% of the trunk ──
  const branchStart = 0.38
  for (let i = 0; i < tiers; i++) {
    const t = branchStart + (1 - branchStart) * (i / Math.max(1, tiers - 1))
    const sampleTrunk = (tt) => {
      const f = Math.min(sections, tt * sections)
      const idx = Math.floor(f)
      return trunkPts[idx].clone().lerp(trunkPts[Math.min(sections, idx + 1)], f - idx)
    }
    const az = i * 2.39996 + rng() * 0.5
    const upness = 0.32 + t * 0.55
    const horiz = 1.05 - upness * 0.55
    const dir = new THREE.Vector3(Math.cos(az) * horiz, upness, Math.sin(az) * horiz).normalize()
    const len = (1.55 + (1 - t) * 1.45 + rng() * 0.45) * crown
    const rad = baseRadius * (0.46 - 0.2 * t) * (0.9 + rng() * 0.2)
    growBranch(sampleTrunk(t), dir, len, rad, 1, 3)
    // Secondary, shorter branch lower on the same tier for extra fullness.
    if (i % 2 === 0 || rng() < 0.45) {
      const az2 = az + 2.0 + rng() * 0.9
      const t2 = Math.min(0.98, t + 0.07)
      const h2 = 0.7 - t2 * 0.32
      const dir2 = new THREE.Vector3(Math.cos(az2) * h2, 0.5 + t2 * 0.45, Math.sin(az2) * h2).normalize()
      growBranch(sampleTrunk(t2), dir2, len * (0.62 + rng() * 0.16), rad * 0.7, 2, 3)
    }
  }
  return { segments, tips }
}

const LEAF_PALETTES = {
  autumn: [0xe08a30, 0xf2b544, 0xc96a24, 0xd8542c, 0xf5cf62, 0xa87d32, 0xb85a24],
  amber: [0xedb244, 0xf8d266, 0xd98a30, 0xbd6a26, 0xecc45c, 0x9a8236],
  crimson: [0xc94432, 0xe06232, 0xa63628, 0xe88a35, 0xd9aa45, 0x8a4a2a],
  mixed: [0xdd9434, 0xedbd4c, 0xc96a26, 0xcb4430, 0x74833a, 0x91923a],
}

export function buildVegetation(scene, textures, { parkCenter, parkHalf = 20.5, planterSpots = [] }) {
  const rng = mulberry32(20261031)
  const treeVariants = [
    generateLSystemTree(11, { height: 4.4, baseRadius: 0.3, tiers: 8, crown: 1.02 }),
    generateLSystemTree(29, { height: 4.9, baseRadius: 0.28, tiers: 8, crown: 1.1 }),
    generateLSystemTree(47, { height: 4.0, baseRadius: 0.33, tiers: 7, crown: 0.96 }),
  ]
  const variantGeos = treeVariants.map((v) => mergeGeometries(v.segments, false))
  const leafGeo = leafGeometry()
  // shift so leaf pivot is center-ish
  transformGeometry(leafGeo, { pos: [-0.5, 0, 0], scale: [0.6, 1, 1] })

  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.bark.map, normalMap: textures.bark.normalMap, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.35, color: 0x9b8878,
  })
  const leafMat = new THREE.MeshStandardMaterial({
    map: textures.leaf, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72, metalness: 0.0,
    color: 0xffffff, envMapIntensity: 0.75, emissive: 0x6b3a10, emissiveIntensity: 0.6,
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
    treeDefs.push({ x: p.x, z: p.z, y: 0.17, scale: 0.54 + rng() * 0.12, variant: (i + 1) % 3, palette: i % 2 ? 'amber' : 'mixed', rot: rng() * 6.28, particles: true, pit: true })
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
    const count = 5 + Math.floor(rnd() * 3)
    for (let k = 0; k < count; k++) {
      const a = rnd() * Math.PI * 2, rr = 0.08 + rnd() * 0.48
      dummy.position.set(
        origin.x + (tip.pos.x + Math.cos(a) * rr) * origin.scale,
        origin.y + (tip.pos.y + (rnd() - 0.5) * 0.62) * origin.scale,
        origin.z + (tip.pos.z + Math.sin(a) * rr) * origin.scale
      )
      dummy.rotation.set(rnd() * 2.4 - 1.2 + 0.85, rnd() * 6.28, rnd() * 2.4 - 1.2)
      const s = (0.52 + rnd() * 0.5) * origin.scale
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
    // sparse interior fill cards (also fills gaps along branches)
    const fill = Math.min(70, Math.round(v.tips.length * 0.45))
    for (let k = 0; k < fill; k++) {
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
