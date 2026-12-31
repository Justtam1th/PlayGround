import * as THREE from 'three'
import { createCharacter } from '../character/rig.js'
import { updateAnimation, triggerHit, setMood } from '../character/animation.js'
import { CITY } from '../world/city.js'
import { clamp, damp, dampAngle } from '../core/utils.js'

const CORNERS = [[1, 1], [1, -1], [-1, -1], [-1, 1]]

/** Sidewalk top is 0.14m above the wet road; blocks are raised slabs. */
export function groundHeightAt(x, z) {
  for (const bx of CITY.blockCenters) {
    for (const bz of CITY.blockCenters) {
      if (Math.abs(x - bx) <= 22.1 && Math.abs(z - bz) <= 22.1) return 0.14
    }
  }
  return 0
}

/** Push a vertical capsule/circle out of static AABB colliders. Returns collision info. */
export function resolveCircle(pos, radius, colliders, bounds = 147) {
  let hit = false
  for (let iter = 0; iter < 2; iter++) {
    for (const c of colliders) {
      const qx = clamp(pos.x, c.x0, c.x1)
      const qz = clamp(pos.z, c.z0, c.z1)
      let dx = pos.x - qx, dz = pos.z - qz
      const d2 = dx * dx + dz * dz
      if (d2 >= radius * radius) continue
      let d = Math.sqrt(d2)
      if (d < 1e-5) {
        // Inside the box: escape through the nearest face
        const dl = pos.x - c.x0, dr = c.x1 - pos.x, dn = pos.z - c.z0, df = c.z1 - pos.z
        const m = Math.min(dl, dr, dn, df)
        if (m === dl) pos.x = c.x0 - radius
        else if (m === dr) pos.x = c.x1 + radius
        else if (m === dn) pos.z = c.z0 - radius
        else pos.z = c.z1 + radius
      } else {
        const push = (radius - d) / d
        pos.x += dx * push
        pos.z += dz * push
      }
      hit = true
    }
  }
  if (pos.x > bounds) { pos.x = bounds; hit = true }
  if (pos.x < -bounds) { pos.x = -bounds; hit = true }
  if (pos.z > bounds) { pos.z = bounds; hit = true }
  if (pos.z < -bounds) { pos.z = -bounds; hit = true }
  return hit
}

/** Segment vs axis-aligned box (slab method), returns entry distance or Infinity. */
export function rayAABB(ox, oy, oz, dx, dy, dz, c, maxT) {
  let tmin = 0, tmax = maxT
  const axes = [[ox, dx, c.x0, c.x1], [oy, dy, 0, c.h || 200], [oz, dz, c.z0, c.z1]]
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < lo || o > hi) return Infinity
    } else {
      let t1 = (lo - o) / d, t2 = (hi - o) / d
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp }
      if (t1 > tmin) tmin = t1
      if (t2 < tmax) tmax = t2
      if (tmin > tmax) return Infinity
    }
  }
  return tmin
}

/** True if a straight line between two points is unobstructed by buildings. */
export function hasLineOfSight(ax, ay, az, bx, by, bz, colliders) {
  const dx = bx - ax, dy = by - ay, dz = bz - az
  const len = Math.hypot(dx, dy, dz)
  if (len < 1e-4) return true
  const ux = dx / len, uy = dy / len, uz = dz / len
  for (const c of colliders) {
    if (rayAABB(ax, ay, az, ux, uy, uz, c, len) < len - 0.05) return false
  }
  return true
}

export class Actor {
  constructor(scene, textures, variantId, { x = 0, z = 0, yaw = 0, isHero = false, role = 'civ' } = {}) {
    this.scene = scene
    this.variantId = variantId
    this.role = role
    this.isHero = isHero
    this.char = createCharacter(variantId, { scene, textures, castShadow: true })
    this.name = this.char.def.name
    this.group = this.char.group
    this.group.rotation.order = 'YXZ'
    this.x = x; this.z = z; this.yaw = yaw
    this.y = groundHeightAt(x, z)
    this.vx = 0; this.vz = 0
    this.vy = 0
    this.grounded = true
    this.speed = 0
    this.radius = 0.4
    this.alive = true
    this.health = 100
    this.maxHealth = 100
    this.deadT = 0
    this.hidden = false
    this.aiming = false
    this.sprinting = false
    this.animSpeed = 0
    this.hurtT = 0
    this.stepT = 0
    this.knock = new THREE.Vector3()
    this.group.position.set(x, this.y, z)
    this.group.rotation.y = yaw
    this.char.cloth?.setActive(true)
    this.group.updateMatrixWorld(true)
  }

  get forward() { return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) } }

  /** Core per-frame visual + cloth update. Call after gameplay logic updates x/z/yaw. */
  updateVisual(dt, { wind = null, vel = null, mood = null } = {}) {
    if (this.hidden) {
      this.group.visible = false
      this.char.cloth?.setActive(false)
      return
    }
    this.group.visible = true
    const targetY = groundHeightAt(this.x, this.z)
    this.y = damp(this.y, targetY, 18, dt)
    this.hurtT = Math.max(0, this.hurtT - dt)

    this.group.position.set(this.x, this.y, this.z)
    this.group.rotation.y = this.yaw
    if (!this.alive) {
      this.deadT = Math.min(1.2, this.deadT + dt * 1.9)
      const k = Math.min(1, this.deadT)
      const ease = 1 - (1 - k) * (1 - k)
      this.group.rotation.x = ease * 1.38
      this.group.position.y = this.y + ease * 0.05
    } else {
      this.group.rotation.x = 0
      this.deadT = 0
    }

    const moving = Math.hypot(this.vx, this.vz)
    this.animSpeed = damp(this.animSpeed, this.alive ? moving : 0, 12, dt)
    updateAnimation(this.char, dt, {
      speed: this.animSpeed,
      aiming: this.alive && this.aiming,
      sprint: this.alive && this.sprinting,
      mood: this.alive ? (mood || undefined) : 'dead',
      lookYaw: 0,
    })
    this.group.updateMatrixWorld(true)

    if (this.char.cloth) {
      this.char.cloth.setActive(this.alive)
      if (this.alive) this.char.cloth.update(dt, wind, vel, 1)
    }
    // Footsteps for nearby actors
    if (this.alive && this.animSpeed > 1.2) {
      this.stepT -= dt * this.animSpeed
      if (this.stepT <= 0) {
        this.stepT = 1.9
        this.onFootstep?.(this)
      }
    }
  }

  damage(amount, game, { dir = null, headshot = false, melee = false } = {}) {
    if (!this.alive) return false
    this.health -= amount
    this.hurtT = 0.25
    triggerHit(this.char, clamp(amount / 40, 0.5, 1.4))
    if (dir) {
      const force = melee ? 5.2 : 2.4
      this.knock.x += dir.x * force
      this.knock.z += dir.z * force
    }
    if (this.health <= 0) {
      this.alive = false
      this.health = 0
      this.char.anim.dead = true
      this.deadT = 0
      this.char.setGunVisible?.(false)
      this.onDeath?.(this, game, { headshot, melee })
      return true
    }
    this.onHurt?.(this, game, { headshot, melee })
    return false
  }

  /** World-space muzzle position approximation (right hand in aim pose). */
  muzzleWorld(out = new THREE.Vector3()) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw)
    // driver right vector = (-cos yaw, sin yaw)
    out.set(this.x + fx * 0.72 - Math.cos(this.yaw) * 0.2, this.y + 1.38, this.z + fz * 0.72 + Math.sin(this.yaw) * 0.2)
    return out
  }
  chestWorld(out = new THREE.Vector3()) {
    return out.set(this.x, this.y + 1.22, this.z)
  }
  headWorld(out = new THREE.Vector3()) {
    return out.set(this.x, this.y + 1.7, this.z)
  }
}
