import * as THREE from 'three'

// Verlet cloth tailored to trench coat tails. Top rows are pinned to the character's
// waist; the lower cloth is driven by gravity, wind, body velocity, and collides with
// the animated leg/torso capsules. Runs in world space and writes a dynamic mesh.
export class ClothCoat {
  constructor(char, panels, mats, scene) {
    this.char = char
    this.panels = panels || []
    this.mesh = null
    this.active = true
    this.wasActive = false
    this.time = Math.random() * 10
    this.scale = char.def.heightScale || 1
    if (!this.panels.length) return

    this.pins = []
    this.edges = []
    let total = 0
    for (const p of this.panels) p.offset = total, total += (p.cols + 1) * (p.rows + 1)
    this.count = total
    this.restLocal = new Float32Array(total * 3)
    this.pos = new Float32Array(total * 3)
    this.prev = new Float32Array(total * 3)
    this.pinIndices = []
    const indices = [], uvs = []

    for (const p of this.panels) {
      const { cols, rows, offset } = p
      this.restLocal.set(p.local, offset * 3)
      const stride = cols + 1
      const vid = (r, c) => offset + r * stride + c
      for (let c = 0; c <= cols; c++) this.pinIndices.push(offset + c)
      for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
        uvs.push(c / cols, 1 - r / rows)
        if (c < cols) this.addEdge(vid(r, c), vid(r, c + 1), 1.0, p)
        if (r < rows) this.addEdge(vid(r, c), vid(r + 1, c), 1.0, p)
        if (c < cols && r < rows) this.addEdge(vid(r, c), vid(r + 1, c + 1), 0.45, p)
        if (c > 0 && r < rows) this.addEdge(vid(r, c), vid(r + 1, c - 1), 0.45, p)
        if (c < cols && r < rows) {
          if ((r + c) % 2 === 0) indices.push(vid(r, c), vid(r + 1, c), vid(r, c + 1), vid(r, c + 1), vid(r + 1, c), vid(r + 1, c + 1))
          else indices.push(vid(r, c), vid(r + 1, c), vid(r + 1, c + 1), vid(r, c), vid(r + 1, c + 1), vid(r, c + 1))
        }
        if (c < cols && r < rows) {
          // second triangle is already emitted in the paired pattern above
        }
      }
    }
    // Ensure every quad has both triangles: rebuild indices robustly.
    indices.length = 0
    for (const p of this.panels) {
      const { cols, rows, offset } = p
      const stride = cols + 1
      const vid = (r, c) => offset + r * stride + c
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        indices.push(vid(r, c), vid(r + 1, c), vid(r, c + 1))
        indices.push(vid(r, c + 1), vid(r + 1, c), vid(r + 1, c + 1))
      }
    }
    this.geometry = new THREE.BufferGeometry()
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    this.geometry.setIndex(indices)
    this.mesh = new THREE.Mesh(this.geometry, mats.coat)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    this.mesh.matrixAutoUpdate = false
    if (scene) scene.add(this.mesh)
    this._m = new THREE.Matrix4()
    this._v = new THREE.Vector3()
    this._caps = [
      { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.115 },
      { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.11 },
      { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.105 },
      { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.105 },
      { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.175 },
    ]
  }

  addEdge(i, j, stiffness, panel) {
    const R = this.restLocal
    const dx = R[i * 3] - R[j * 3], dy = R[i * 3 + 1] - R[j * 3 + 1], dz = R[i * 3 + 2] - R[j * 3 + 2]
    this.edges.push({ i, j, rest: Math.hypot(dx, dy, dz) * this.scale, k: stiffness })
  }

  pinTop() {
    const m = this.char.group.matrixWorld
    const R = this.restLocal, P = this.pos, Q = this.prev
    for (const i of this.pinIndices) {
      this._v.set(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]).applyMatrix4(m)
      P[i * 3] = this._v.x; P[i * 3 + 1] = this._v.y; P[i * 3 + 2] = this._v.z
      Q[i * 3] = this._v.x; Q[i * 3 + 1] = this._v.y; Q[i * 3 + 2] = this._v.z
    }
  }

  reset() {
    if (!this.mesh) return
    this.char.group.updateMatrixWorld(true)
    this.pinTop()
    const m = this.char.group.matrixWorld
    const R = this.restLocal, P = this.pos, Q = this.prev
    for (let i = 0; i < this.count; i++) {
      this._v.set(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]).applyMatrix4(m)
      P[i * 3] = Q[i * 3] = this._v.x
      P[i * 3 + 1] = Q[i * 3 + 1] = this._v.y
      P[i * 3 + 2] = Q[i * 3 + 2] = this._v.z
    }
    for (let it = 0; it < 4; it++) this.satisfy(0.95, 0.4)
    this.writeGeometry()
    this.wasActive = this.active
  }

  setActive(v) {
    this.active = v
    if (this.mesh) this.mesh.visible = v
  }

  updateCapsules() {
    const bm = this.char.boneMap, s = this.scale
    const c = this._caps
    bm.thighL.getWorldPosition(c[0].a); bm.shinL.getWorldPosition(c[0].b); c[0].r = 0.11 * s
    bm.shinL.getWorldPosition(c[1].a); bm.footL.getWorldPosition(c[1].b); c[1].r = 0.105 * s
    bm.thighR.getWorldPosition(c[2].a); bm.shinR.getWorldPosition(c[2].b); c[2].r = 0.11 * s
    bm.shinR.getWorldPosition(c[3].a); bm.footR.getWorldPosition(c[3].b); c[3].r = 0.105 * s
    bm.hips.getWorldPosition(c[4].a); bm.neck.getWorldPosition(c[4].b); c[4].r = 0.165 * s
  }

  collide() {
    const P = this.pos, c = this._caps
    for (let n = 0; n < this.count; n++) {
      if (n < 0) continue
      let i = n * 3
      // ground
      if (P[i + 1] < 0.04) P[i + 1] = 0.04
      for (let k = 0; k < 5; k++) {
        const cap = c[k]
        const ax = cap.a.x, ay = cap.a.y, az = cap.a.z
        const bx = cap.b.x - ax, by = cap.b.y - ay, bz = cap.b.z - az
        const len2 = bx * bx + by * by + bz * bz || 1e-5
        let t = ((P[i] - ax) * bx + (P[i + 1] - ay) * by + (P[i + 2] - az) * bz) / len2
        t = t < 0 ? 0 : t > 1 ? 1 : t
        const cx = ax + bx * t, cy = ay + by * t, cz = az + bz * t
        let dx = P[i] - cx, dy = P[i + 1] - cy, dz = P[i + 2] - cz
        const d2 = dx * dx + dy * dy + dz * dz
        const r = cap.r
        if (d2 < r * r) {
          const d = Math.sqrt(d2) || 1e-4
          // allow cloth to slide over shoulders; push out of the capsule
          const push = (r - d) / d
          P[i] += dx * push; P[i + 1] += dy * push; P[i + 2] += dz * push
        }
      }
    }
  }

  satisfy(globalK = 1, bendK = 1) {
    const P = this.pos
    for (const e of this.edges) {
      const i = e.i * 3, j = e.j * 3
      const dx = P[j] - P[i], dy = P[j + 1] - P[i + 1], dz = P[j + 2] - P[i + 2]
      const d = Math.hypot(dx, dy, dz) || 1e-5
      const k = e.k * (e.k < 0.99 ? bendK : globalK)
      const diff = ((d - e.rest) / d) * 0.5 * k
      P[i] += dx * diff; P[i + 1] += dy * diff; P[i + 2] += dz * diff
      P[j] -= dx * diff; P[j + 1] -= dy * diff; P[j + 2] -= dz * diff
    }
  }

  writeGeometry() {
    this.geometry.attributes.position.needsUpdate = true
    this.geometry.computeVertexNormals()
    this.geometry.computeBoundingSphere()
  }

  // wind: THREE.Vector3 (m/s), bodyVel: THREE.Vector3 (m/s), hidden by game for driving
  update(dt, wind, bodyVel, turbulence = 1) {
    if (!this.mesh) return
    if (!this.active) { this.mesh.visible = false; this.wasActive = false; return }
    this.mesh.visible = true
    if (!this.wasActive) { this.reset(); return }
    this.wasActive = true
    this.time += dt
    const step = Math.min(dt, 0.12)
    const subs = Math.max(1, Math.min(3, Math.ceil(step / 0.033)))
    const h = step / subs
    const h2 = h * h
    const R = this.restLocal, P = this.pos, Q = this.prev
    const wx = wind ? wind.x : 0, wy = wind ? wind.y : 0, wz = wind ? wind.z : 0
    const vx = bodyVel ? bodyVel.x : 0, vy = bodyVel ? bodyVel.y : 0, vz = bodyVel ? bodyVel.z : 0
    for (let s = 0; s < subs; s++) {
      this.pinTop()
      this.updateCapsules()
      for (let n = 0; n < this.count; n++) {
        let i = n * 3
        const px = P[i], py = P[i + 1], pz = P[i + 2]
        const ox = Q[i], oy = Q[i + 1], oz = Q[i + 2]
        const velX = (px - ox) / h, velY = (py - oy) / h, velZ = (pz - oz) / h
        // Soft turbulence so the coat feels alive in still air
        const drift = Math.sin(this.time * 3.1 + n * 1.7) * 0.55 * turbulence + Math.sin(this.time * 5.7 + n * 0.63) * 0.25 * turbulence
        // Drag from the air relative to body velocity (trails behind when sprinting)
        const ax = (wx - vx) * 2.3 * turbulence + drift * 1.35
        const az = (wz - vz) * 2.3 * turbulence + drift * 1.15 + 0.22 * turbulence
        const ay = -9.81 + (wy - vy) * 0.45 * turbulence
        Q[i] = px; Q[i + 1] = py; Q[i + 2] = pz
        // Verlet: x' = x + (x - prev) * damping + a * h^2
        P[i] = px + (px - ox) * 0.985 + ax * h2
        P[i + 1] = py + (py - oy) * 0.985 + ay * h2
        P[i + 2] = pz + (pz - oz) * 0.985 + az * h2
      }
      this.satisfy(1.0, 0.55)
      this.collide()
      this.pinTop()
      this.satisfy(0.7, 0.35)
    }
    this.writeGeometry()
  }
  isPinned(n) {
    // top row of every panel is static; precompute quickly
    if (!this._pinSet) {
      this._pinSet = new Set(this.pinIndices)
    }
    return this._pinSet.has(n)
  }
}
