import * as THREE from 'three'

// Weather + combat visual effects: rain streaks, drifting leaves, sparks, smoke, bullet tracers,
// muzzle flash light and occasional sheet lightning.
export class FX {
  constructor(scene, camera, textures) {
    this.scene = scene
    this.camera = camera
    this.textures = textures
    this._tmp = new THREE.Vector3()
    this.muzzleT = 0

    // ── Rain (line streaks wrapped in a volume around the camera) ────────
    this.rainCount = 2200
    this.rainRangeXZ = 30
    this.rainHeight = 24
    const rp = new Float32Array(this.rainCount * 6)
    this.rainDrops = []
    for (let i = 0; i < this.rainCount; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * this.rainRangeXZ * 2,
        y: Math.random() * this.rainHeight,
        z: (Math.random() - 0.5) * this.rainRangeXZ * 2,
        speed: 22 + Math.random() * 12,
        len: 0.45 + Math.random() * 0.75,
      })
    }
    const rainGeo = new THREE.BufferGeometry()
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3).setUsage(THREE.DynamicDrawUsage))
    const rainMat = new THREE.LineBasicMaterial({ color: 0xa9c4ee, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
    this.rain = new THREE.LineSegments(rainGeo, rainMat)
    this.rain.frustumCulled = false
    this.rain.renderOrder = 5
    scene.add(this.rain)

    // ── Drifting autumn leaves around the player ─────────────────────────
    this.leafCount = 70
    const lp = new Float32Array(this.leafCount * 3)
    this.leafState = []
    for (let i = 0; i < this.leafCount; i++) {
      this.leafState.push({
        x: (Math.random() - 0.5) * 34, y: 0.5 + Math.random() * 9, z: (Math.random() - 0.5) * 34,
        phase: Math.random() * 6.28, spin: 0.5 + Math.random() * 1.5, speed: 0.6 + Math.random() * 1.6,
        sx: (Math.random() - 0.5) * 1.5, sz: (Math.random() - 0.5) * 1.5,
      })
    }
    const leafGeo = new THREE.BufferGeometry()
    leafGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3).setUsage(THREE.DynamicDrawUsage))
    this.leafPts = new THREE.Points(leafGeo, new THREE.PointsMaterial({
      map: textures.leaf, size: 0.26, transparent: true, alphaTest: 0.25, depthWrite: false, color: 0xd6a565, sizeAttenuation: true, opacity: 0.9,
    }))
    this.leafPts.frustumCulled = false
    scene.add(this.leafPts)

    // ── Sparks / debris (pooled additive points) ─────────────────────────
    this.sparkMax = 620
    this.sparks = this.sparkMax > 0 ? [] : []
    this.sparkPos = new Float32Array(this.sparkMax * 3)
    this.sparkCol = new Float32Array(this.sparkMax * 3)
    const sparkGeo = new THREE.BufferGeometry()
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3).setUsage(THREE.DynamicDrawUsage))
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3).setUsage(THREE.DynamicDrawUsage))
    sparkGeo.setDrawRange(0, 0)
    this.sparkPts = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
      size: 0.11, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, sizeAttenuation: true, toneMapped: false, fog: false,
    }))
    this.sparkPts.frustumCulled = false
    scene.add(this.sparkPts)

    // ── Smoke / mist (pooled soft points) ────────────────────────────────
    this.smokeMax = 170
    this.smoke = []
    this.smokePos = new Float32Array(this.smokeMax * 3)
    this.smokeCol = new Float32Array(this.smokeMax * 3)
    const smokeGeo = new THREE.BufferGeometry()
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePos, 3).setUsage(THREE.DynamicDrawUsage))
    smokeGeo.setAttribute('color', new THREE.BufferAttribute(this.smokeCol, 3).setUsage(THREE.DynamicDrawUsage))
    smokeGeo.setDrawRange(0, 0)
    this.smokePts = new THREE.Points(smokeGeo, new THREE.PointsMaterial({
      size: 1.15, map: textures.smoke, vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false, sizeAttenuation: true, fog: true,
    }))
    this.smokePts.frustumCulled = false
    this.smokePts.renderOrder = 3
    scene.add(this.smokePts)

    // ── Tracers ──────────────────────────────────────────────────────────
    this.tracers = []
    for (let i = 0; i < 16; i++) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
      const m = new THREE.LineBasicMaterial({ color: 0xffdd99, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })
      const line = new THREE.Line(g, m)
      line.frustumCulled = false
      line.visible = false
      scene.add(line)
      this.tracers.push({ line, life: 0, max: 0.08 })
    }

    // ── Muzzle flash light ───────────────────────────────────────────────
    this.muzzleLight = new THREE.PointLight(0xffc27a, 0, 16, 2)
    scene.add(this.muzzleLight)

    // ── Lightning ────────────────────────────────────────────────────────
    this.lightning = new THREE.DirectionalLight(0xcfe0ff, 0)
    this.lightning.position.set(-60, 90, -40)
    scene.add(this.lightning)
    this.lightningTimer = 6 + Math.random() * 10
    this.lightningSeq = 0
    this.lightningValue = 0

    this.wind = new THREE.Vector3(2.4, 0.2, 1.2)
    this.windGust = 0
  }

  spawnSparks(pos, count, { speed = 5, color = 0xffc27a, life = 0.45, gravity = 12, spread = 1, dir = null, size = 1 } = {}) {
    const c = new THREE.Color(color)
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= this.sparkMax) this.sparks.shift()
      const a = Math.random() * Math.PI * 2
      const b = Math.acos(2 * Math.random() - 1)
      const sp = speed * (0.35 + Math.random() * 0.85) * spread
      let vx = Math.sin(b) * Math.cos(a) * sp, vy = Math.abs(Math.cos(b)) * sp * 0.8 + 0.5, vz = Math.sin(b) * Math.sin(a) * sp
      if (dir) { vx += dir.x * speed * 0.6; vy += dir.y * speed * 0.6; vz += dir.z * speed * 0.6 }
      this.sparks.push({
        x: pos.x, y: pos.y, z: pos.z, vx, vy, vz,
        life: life * (0.5 + Math.random() * 0.7), max: life, grav: gravity, size,
        r: c.r * (0.8 + Math.random() * 0.5), g: c.g * (0.8 + Math.random() * 0.4), b: c.b * (0.8 + Math.random() * 0.4),
      })
    }
  }

  spawnSmoke(pos, { count = 1, color = 0x9aa4b2, life = 1.4, rise = 1.2, spread = 0.6, dir = null, speed = 0.4, alpha = 0.5 } = {}) {
    const c = new THREE.Color(color)
    for (let i = 0; i < count; i++) {
      if (this.smoke.length >= this.smokeMax) this.smoke.shift()
      const a = Math.random() * Math.PI * 2
      const sp = speed * (0.4 + Math.random())
      this.smoke.push({
        x: pos.x + (Math.random() - 0.5) * spread, y: pos.y + (Math.random() - 0.5) * spread * 0.5, z: pos.z + (Math.random() - 0.5) * spread,
        vx: Math.cos(a) * sp + (dir?.x || 0), vy: rise * (0.6 + Math.random() * 0.7), vz: Math.sin(a) * sp + (dir?.z || 0),
        life: life * (0.6 + Math.random() * 0.7), max: life, alpha,
        r: c.r, g: c.g, b: c.b, seed: Math.random() * 10,
      })
    }
  }

  tracer(from, to, color = 0xffdd99) {
    let t = this.tracers.find((x) => x.life <= 0) || this.tracers[0]
    const p = t.line.geometry.attributes.position.array
    p[0] = from.x; p[1] = from.y; p[2] = from.z
    // shorten the tracer to the last ~35% of the path so it reads as a fast round
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z
    p[3] = from.x + dx * 0.72; p[4] = from.y + dy * 0.72; p[5] = from.z + dz * 0.72
    t.line.geometry.attributes.position.needsUpdate = true
    t.line.material.color.setHex(color)
    t.life = 0.085; t.max = 0.085
    t.line.visible = true
  }

  muzzle(pos, { color = 0xffc27a, intensity = 26, flash = 0 } = {}) {
    this.muzzleLight.position.copy(pos)
    this.muzzleLight.color.setHex(color)
    this.muzzleLight.intensity = intensity
    this.muzzleT = 0.07
    if (flash > 0) this.spawnSparks(pos, 3 + Math.floor(Math.random() * 3), { speed: 3.2, color: 0xffd28a, life: 0.12, gravity: 2 })
  }

  update(dt, camera, focus, elapsed = 0) {
    // Wind gust model
    this.windGust = 0.65 + 0.35 * Math.sin(elapsed * 0.31) + 0.2 * Math.sin(elapsed * 0.83 + 1.7)
    this.wind.set((2.1 + Math.sin(elapsed * 0.23) * 0.9) * this.windGust, 0.2, (1.1 + Math.cos(elapsed * 0.19) * 0.7) * this.windGust)

    // ── Rain streaks ─────────────────────────────────────────────────────
    const cam = camera.position
    const half = this.rainRangeXZ
    const windX = this.wind.x, windZ = this.wind.z
    const arr = this.rain.geometry.attributes.position.array
    for (let i = 0; i < this.rainCount; i++) {
      const d = this.rainDrops[i]
      d.y -= d.speed * dt
      d.x += windX * dt * 1.6
      d.z += windZ * dt * 1.6
      if (d.y < 0) {
        d.y = this.rainHeight * (0.55 + Math.random() * 0.45)
        d.x = (Math.random() - 0.5) * half * 2
        d.z = (Math.random() - 0.5) * half * 2
      }
      // Wrap around camera so the volume follows the player
      let wx = d.x - cam.x, wz = d.z - cam.z
      wx = ((wx + half) % (half * 2) + half * 2) % (half * 2) - half
      wz = ((wz + half) % (half * 2) + half * 2) % (half * 2) - half
      const x = cam.x + wx, z = cam.z + wz, y = d.y
      const k = i * 6
      arr[k] = x; arr[k + 1] = y; arr[k + 2] = z
      arr[k + 3] = x - windX * 0.035 * d.len; arr[k + 4] = y + d.len; arr[k + 5] = z - windZ * 0.035 * d.len
    }
    this.rain.geometry.attributes.position.needsUpdate = true

    // ── Leaves ───────────────────────────────────────────────────────────
    const la = this.leafPts.geometry.attributes.position.array
    const lhalf = 17
    for (let i = 0; i < this.leafCount; i++) {
      const l = this.leafState[i]
      l.phase += dt * l.spin
      l.x += (windX * 0.45 * l.speed + Math.sin(l.phase) * 0.55) * dt
      l.z += (windZ * 0.45 * l.speed + Math.cos(l.phase * 0.8) * 0.55) * dt
      l.y -= (0.35 + Math.sin(l.phase * 1.3) * 0.28 + 0.2) * dt * l.speed
      if (l.y < 0.12) { l.y = 6 + Math.random() * 5; l.x = (Math.random() - 0.5) * 30; l.z = (Math.random() - 0.5) * 30 }
      let wx = l.x - cam.x, wz = l.z - cam.z
      wx = ((wx + lhalf) % (lhalf * 2) + lhalf * 2) % (lhalf * 2) - lhalf
      wz = ((wz + lhalf) % (lhalf * 2) + lhalf * 2) % (lhalf * 2) - lhalf
      la[i * 3] = cam.x + wx; la[i * 3 + 1] = l.y; la[i * 3 + 2] = cam.z + wz
    }
    this.leafPts.geometry.attributes.position.needsUpdate = true

    // ── Sparks ───────────────────────────────────────────────────────────
    const sp = this.sparkPos, sc = this.sparkCol
    let n = 0
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i]
      p.life -= dt
      if (p.life <= 0) { this.sparks.splice(i, 1); continue }
      p.vy -= p.grav * dt
      p.vx *= 1 - 1.8 * dt; p.vz *= 1 - 1.8 * dt
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      if (p.y < 0.02) { p.y = 0.02; p.vy = -p.vy * 0.35; p.vx *= 0.6; p.vz *= 0.6 }
    }
    for (let i = 0; i < this.sparks.length && n < this.sparkMax; i++) {
      const p = this.sparks[i]
      const f = Math.min(1, p.life / (p.max * 0.75))
      sp[n * 3] = p.x; sp[n * 3 + 1] = p.y; sp[n * 3 + 2] = p.z
      sc[n * 3] = p.r * f; sc[n * 3 + 1] = p.g * f; sc[n * 3 + 2] = p.b * f
      n++
    }
    this.sparkPts.geometry.setDrawRange(0, n)
    this.sparkPts.geometry.attributes.position.needsUpdate = true
    this.sparkPts.geometry.attributes.color.needsUpdate = true

    // ── Smoke ────────────────────────────────────────────────────────────
    const mp = this.smokePos, mc = this.smokeCol
    let sn = 0
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const p = this.smoke[i]
      p.life -= dt
      if (p.life <= 0) { this.smoke.splice(i, 1); continue }
      p.vx += (windX * 0.35 - p.vx) * dt * 0.8
      p.vz += (windZ * 0.35 - p.vz) * dt * 0.8
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      p.vy *= 1 - 0.25 * dt
    }
    for (let i = 0; i < this.smoke.length && sn < this.smokeMax; i++) {
      const p = this.smoke[i]
      const t = p.life / p.max
      const f = Math.min(1, (1 - t) * 7) * t * p.alpha
      mp[sn * 3] = p.x; mp[sn * 3 + 1] = p.y; mp[sn * 3 + 2] = p.z
      mc[sn * 3] = p.r * f; mc[sn * 3 + 1] = p.g * f; mc[sn * 3 + 2] = p.b * f
      sn++
    }
    this.smokePts.geometry.setDrawRange(0, sn)
    this.smokePts.geometry.attributes.position.needsUpdate = true
    this.smokePts.geometry.attributes.color.needsUpdate = true

    // ── Tracers & muzzle flash ───────────────────────────────────────────
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt
        const k = Math.max(0, t.life / t.max)
        t.line.material.opacity = k * 0.95
        if (t.life <= 0) t.line.visible = false
      }
    }
    if (this.muzzleT > 0) {
      this.muzzleT -= dt
      this.muzzleLight.intensity *= Math.max(0, 1 - dt * 26)
      if (this.muzzleT <= 0) this.muzzleLight.intensity = 0
    }

    // ── Lightning ────────────────────────────────────────────────────────
    this.lightningTimer -= dt
    if (this.lightningTimer <= 0) {
      this.lightningTimer = 18 + Math.random() * 34
      this.lightningSeq = 0.42
    }
    let lv = 0
    if (this.lightningSeq > 0) {
      this.lightningSeq -= dt
      const s = this.lightningSeq
      lv = s > 0.3 ? 1 : s > 0.22 ? 0.05 : s > 0.14 ? 0.7 : Math.max(0, s / 0.14) * 0.35
    }
    this.lightningValue = lv
    this.lightning.intensity = lv * 3.8
    this.lightning.position.set(cam.x - 50, 85, cam.z - 40)
    this.lightning.target.position.set(cam.x, 0, cam.z)
    this.lightning.target.updateMatrixWorld()
  }
}
