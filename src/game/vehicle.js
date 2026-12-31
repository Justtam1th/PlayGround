import * as THREE from 'three'
import { getCarStaticAssets, getPaintMaterial } from '../vehicle/carGeo.js'
import { clamp, damp } from '../core/utils.js'

const WHEEL_RADIUS = 0.365
const WHEEL_POS = [
  [0.9, 0.39, 1.49, true], [-0.9, 0.39, 1.49, true],
  [0.9, 0.39, -1.49, false], [-0.9, 0.39, -1.49, false],
]

/** Build the visual rig for one car (body + 4 steering/rolling wheels + headlight). */
export function createCarVisual(color = 0x1a1d24) {
  const assets = getCarStaticAssets()
  const group = new THREE.Group()
  group.rotation.order = 'YXZ'
  const bodyGroup = new THREE.Group()
  group.add(bodyGroup)

  const paint = getPaintMaterial(color)
  for (const [key, geo] of Object.entries(assets.geos)) {
    if (!key.startsWith('body_')) continue
    const part = key.slice(5)
    const mat = part === 'paint' ? paint : assets.mats[part]
    if (!mat) continue
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = part !== 'glass' && part !== 'headlight' && part !== 'plateRear'
    mesh.receiveShadow = true
    bodyGroup.add(mesh)
  }

  const wheels = []
  for (const [x, y, z, front] of WHEEL_POS) {
    const pivot = new THREE.Group()
    pivot.position.set(x, y, z)
    const roll = new THREE.Group()
    pivot.add(roll)
    const wrap = new THREE.Group()
    if (x < 0) wrap.rotation.y = Math.PI
    roll.add(wrap)
    for (const [key, geo] of Object.entries(assets.geos)) {
      if (!key.startsWith('wheel_')) continue
      const part = key.slice(6)
      const mat = assets.mats[part]
      if (!mat) continue
      const mesh = new THREE.Mesh(geo, mat)
      mesh.castShadow = part !== 'caliper'
      mesh.receiveShadow = true
      wrap.add(mesh)
    }
    group.add(pivot)
    wheels.push({ pivot, roll, front, left: x > 0 })
  }

  // Headlight beam + tail glow
  const headlight = new THREE.SpotLight(0xfff0cc, 95, 42, 0.5, 0.62, 1.35)
  headlight.position.set(0, 0.78, 2.15)
  const target = new THREE.Object3D()
  target.position.set(0, 0.15, 16)
  group.add(target)
  headlight.target = target
  group.add(headlight)

  return { group, bodyGroup, wheels, headlight, paint }
}

export class Vehicle {
  constructor(scene, { x = 0, z = 0, heading = 0, color = 0x1a1d24, name = 'Falcon GT', id = 0, parked = false } = {}) {
    this.id = id
    this.name = name
    this.color = color
    this.parked = parked
    this.scene = scene
    const v = createCarVisual(color)
    this.visual = v
    this.group = v.group
    this.group.position.set(x, 0, z)
    this.group.rotation.y = heading
    scene.add(this.group)

    this.x = x; this.z = z
    this.heading = heading
    this.vx = 0; this.vz = 0
    this.steer = 0
    this.steerVis = 0
    this.speedF = 0
    this.speedR = 0
    this.wheelRoll = 0
    this.roll = 0; this.pitch = 0
    this.length = 4.9
    this.radius = 1.0
    this.crashCooldown = 0
    this.smokeTimer = 0
    this.driver = null
    this.occupied = false
    this.engineOn = false
    this._f = new THREE.Vector3()
    this._p = new THREE.Vector3()
  }

  forward() { return { x: Math.sin(this.heading), z: Math.cos(this.heading) } }
  // Driver's right-hand side in a Y-up right-handed world where the car faces +Z.
  right() { return { x: -Math.cos(this.heading), z: Math.sin(this.heading) } }

  reset(x, z, heading) {
    this.x = x; this.z = z; this.heading = heading
    this.vx = 0; this.vz = 0; this.speedF = 0; this.speedR = 0
    this.steer = 0; this.steerVis = 0
    this.group.position.set(x, 0, z)
    this.group.rotation.set(0, heading, 0)
  }

  /** controls: { throttle -1..1, steer -1..1 (left positive), handbrake, boost } */
  update(dt, controls = {}, ctx = {}) {
    const { colliders = [], fx = null, audio = null, bounds = 146 } = ctx
    const throttle = clamp(controls.throttle || 0, -1, 1)
    const steerIn = clamp(controls.steer || 0, -1, 1)
    const handbrake = !!controls.handbrake
    const boost = !!controls.boost
    this.crashCooldown = Math.max(0, this.crashCooldown - dt)

    const f = this.forward()
    const r = this.right()
    let vF = this.vx * f.x + this.vz * f.z
    let vR = this.vx * r.x + this.vz * r.z

    const maxF = boost ? 37 : 31
    const maxR = 10.5
    let accel = 0

    if (throttle > 0.01) {
      if (vF < -0.5) accel = 26 * throttle // braking out of reverse
      else accel = (boost ? 18.5 : 13.5) * throttle * (1 - Math.pow(clamp(vF / maxF, 0, 1), 1.6) * 0.82)
    } else if (throttle < -0.01) {
      if (vF > 0.5) accel = 27 * throttle // brakes
      else accel = 9.5 * throttle * (1 - clamp(-vF / maxR, 0, 1) * 0.8)
    } else {
      // engine drag + rolling resistance
      accel = -Math.sign(vF) * Math.min(Math.abs(vF), (1.2 + Math.abs(vF) * 0.16) * dt * 4) * 0.25
      accel -= vF * 0.22
    }
    if (handbrake) accel -= Math.sign(vF) * Math.min(Math.abs(vF) * 3.0, 14) * 0.55

    vF += accel * dt
    vF = clamp(vF, -maxR, maxF)

    // Steering: speed-sensitive, reverses when driving in reverse
    const speedAbs = Math.abs(vF)
    const maxSteer = 0.62 * (0.36 + 0.64 / (1 + speedAbs * 0.075))
    const steerTarget = steerIn * maxSteer
    this.steer = damp(this.steer, steerTarget, 9, dt)
    this.steerVis = damp(this.steerVis, steerIn * (0.55 * (0.4 + 0.6 / (1 + speedAbs * 0.07))), 10, dt)

    const dirSign = vF >= 0 ? 1 : -1
    let yawRate = (vF / 2.65) * Math.tan(this.steer) * 0.92
    if (handbrake) yawRate *= 1.38
    this.heading += yawRate * dt

    // Grip: lateral velocity bleeds off; handbrake lets the rear slide
    const grip = handbrake ? 1.35 : 8.2
    vR *= Math.exp(-grip * dt)
    if (handbrake && speedAbs > 5) vF *= Math.exp(-0.32 * dt)

    // Update world velocity using the new heading
    const f2 = this.forward()
    const r2 = this.right()
    this.vx = f2.x * vF + r2.x * vR
    this.vz = f2.z * vF + r2.z * vR
    this.x += this.vx * dt
    this.z += this.vz * dt
    this.speedF = vF
    this.speedR = vR

    // ── Collisions against static AABBs with two collision circles ───────
    this._collide(colliders, f2, fx, audio)
    // World bounds
    const lim = bounds
    if (this.x > lim) { this.x = lim; this.vx = Math.min(0, this.vx) * -0.25 }
    if (this.x < -lim) { this.x = -lim; this.vx = Math.max(0, this.vx) * -0.25 }
    if (this.z > lim) { this.z = lim; this.vz = Math.min(0, this.vz) * -0.25 }
    if (this.z < -lim) { this.z = -lim; this.vz = Math.max(0, this.vz) * -0.25 }

    // ── Visual update ────────────────────────────────────────────────────
    this.group.position.set(this.x, 0, this.z)
    this.group.rotation.y = this.heading
    const latG = yawRate * vF
    this.roll = damp(this.roll, clamp(latG * 0.012, -0.085, 0.085), 7, dt)
    const accelVis = (throttle > 0 ? 1 : throttle < 0 ? -1 : 0) * (speedAbs > 1 ? 0.015 : 0.008)
    this.pitch = damp(this.pitch, accelVis, 5, dt)
    this.visual.bodyGroup.rotation.z = this.roll
    this.visual.bodyGroup.rotation.x = -this.pitch
    // Suspension squat
    this.visual.bodyGroup.position.y = Math.sin(this.wheelRoll * 0.5) * 0.004 * clamp(speedAbs / 20, 0, 1)

    this.wheelRoll += (vF / WHEEL_RADIUS) * dt
    for (const w of this.visual.wheels) {
      if (w.front) w.pivot.rotation.y = this.steerVis
      w.roll.rotation.x = this.wheelRoll
    }
    this.visual.headlight.intensity = this.engineOn || this.parked ? 95 : (this.isPlayerCar ? 95 : 0)
    // Brake light pulse
    if (this.visual.bodyGroup.children.length && this.engineOn) {
      // no-op handled by material glow if needed
    }

    // Tyre smoke while handbrake drifting
    if (fx && handbrake && speedAbs > 4.5) {
      this.smokeTimer -= dt
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.045
        for (const w of this.visual.wheels) {
          if (w.front) continue
          this._p.set(-w.pivot.position.x, 0.18, w.pivot.position.z)
          this.group.localToWorld(this._p)
          fx.spawnSmoke(this._p, { count: 1, color: 0xb9c0cc, life: 1.25, rise: 0.8, spread: 0.35, speed: 0.5, alpha: 0.42 })
        }
      }
    }
    if (fx && boost && throttle > 0.5 && speedAbs > 12) {
      // subtle wet exhaust spray
      this.smokeTimer -= dt
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.06
        this._p.set(0.55, 0.22, -2.48); this.group.localToWorld(this._p)
        fx.spawnSmoke(this._p, { count: 1, color: 0x8fa0b8, life: 0.7, rise: 0.25, spread: 0.2, speed: 0.4, alpha: 0.24 })
      }
    }
  }

  _collide(colliders, f, fx, audio) {
    const r = this.radius
    let hit = 0
    let nx = 0, nz = 0
    for (const off of [1.45, -1.45]) {
      for (const c of colliders) {
        if (c.kind === 'fountain') {
          // approximate the fountain as a box collider, already provided as AABB
        }
        const cx = this.x + f.x * off, cz = this.z + f.z * off
        const qx = clamp(cx, c.x0, c.x1), qz = clamp(cz, c.z0, c.z1)
        const dx = cx - qx, dz = cz - qz
        const d2 = dx * dx + dz * dz
        if (d2 < r * r) {
          let d = Math.sqrt(d2)
          let ux, uz
          if (d < 1e-4) {
            // center inside box: push out via nearest face
            const dl = cx - c.x0, dr = c.x1 - cx, dn = cz - c.z0, df = c.z1 - cz
            const m = Math.min(dl, dr, dn, df)
            if (m === dl) { ux = -1; uz = 0; d = -dl } else if (m === dr) { ux = 1; uz = 0; d = -dr } else if (m === dn) { ux = 0; uz = -1; d = -dn } else { ux = 0; uz = 1; d = -df }
            const push = r - d
            this.x += ux * push; this.z += uz * push
          } else {
            ux = dx / d; uz = dz / d
            const push = r - d
            this.x += ux * push; this.z += uz * push
          }
          const vn = this.vx * ux + this.vz * uz
          if (vn < 0) {
            hit = Math.max(hit, -vn)
            this.vx -= ux * vn * 1.28
            this.vz -= uz * vn * 1.28
            this.vx *= 0.82; this.vz *= 0.82
            nx = ux; nz = uz
          }
        }
      }
    }
    if (hit > 1.2) {
      // Recompute forward speed for the visual
      const nf = this.forward()
      this.speedF = this.vx * nf.x + this.vz * nf.z
      if (hit > 3.2 && this.crashCooldown <= 0) {
        this.crashCooldown = 0.35
        if (fx) {
          this._p.set(this.x - nx * 1.4, 0.8, this.z - nz * 1.4)
          fx.spawnSparks(this._p, 16, { speed: 6, color: 0xffc27a, life: 0.5 })
          fx.spawnSmoke(this._p, { count: 3, color: 0x707a88, life: 1.0, rise: 1.2, spread: 0.8, alpha: 0.35 })
        }
        if (audio) audio.crash()
      }
    }
  }
}

/** Ambient traffic car that follows a fixed lane along one of the city's roads. */
export class TrafficCar {
  constructor(scene, { axis = 'z', line = 0, lane = 3.4, dir = 1, offset = 0, color = 0x30343c }) {
    this.axis = axis // 'z' = travels along z at x = line + lane*dir? ; lanes are offset to driver's right
    this.line = line
    this.dir = dir
    this.speed = 8.5 + Math.random() * 4.5
    const v = createCarVisual(color)
    this.visual = v
    this.group = v.group
    scene.add(this.group)
    this.color = color
    // Position: lane should be on the legal right side of travel direction.
    if (axis === 'z') {
      // heading 0 (+z): right = -x ; heading PI (-z): right = +x
      this.x = line + (dir > 0 ? -lane : lane)
      this.z = offset
      this.heading = dir > 0 ? 0 : Math.PI
    } else {
      // heading PI/2 (+x): right = +z ; heading -PI/2 (-x): right = -z
      this.x = offset
      this.z = line + (dir > 0 ? lane : -lane)
      this.heading = dir > 0 ? Math.PI / 2 : -Math.PI / 2
    }
    this.group.position.set(this.x, 0, this.z)
    this.group.rotation.y = this.heading
    this.wheelRoll = Math.random() * 10
    v.headlight.intensity = 70
    this.limit = 150
  }

  update(dt, playerPos) {
    const step = this.speed * this.dir * dt
    if (this.axis === 'z') this.z += step; else this.x += step
    // Wrap around the playable district
    if (this.z > this.limit) this.z = -this.limit
    if (this.z < -this.limit) this.z = this.limit
    if (this.x > this.limit) this.x = -this.limit
    if (this.x < -this.limit) this.x = this.limit

    // Ease off and come to a full stop if the player is directly ahead in the lane
    let slow = 1
    if (playerPos) {
      const dx = playerPos.x - this.x, dz = playerPos.z - this.z
      const fx = Math.sin(this.heading), fz = Math.cos(this.heading)
      const ahead = dx * fx + dz * fz
      const side = Math.abs(dx * -Math.cos(this.heading) + dz * Math.sin(this.heading))
      if (ahead > 0 && ahead < 12.5 && side < 2.6) slow = clamp((ahead - 2.5) / 8.5, 0, 1)
    }
    const move = step * slow
    if (this.axis === 'z') this.z += move - step; else this.x += move - step
    this.group.position.set(this.x, 0, this.z)
    this.wheelRoll += (this.speed * slow / WHEEL_RADIUS) * dt
    for (const w of this.visual.wheels) w.roll.rotation.x = this.wheelRoll
    this.visual.bodyGroup.position.y = Math.sin(this.wheelRoll * 0.4) * 0.004
  }
}
