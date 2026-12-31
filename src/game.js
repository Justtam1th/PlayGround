import * as THREE from 'three'
import { CITY } from './world/city.js'
import { UI } from './game/ui.js'
import { Input } from './game/input.js'
import { GameAudio } from './game/audio.js'
import { FX } from './game/particles.js'
import { Vehicle, TrafficCar } from './game/vehicle.js'
import { Actor, groundHeightAt, resolveCircle, hasLineOfSight, rayAABB } from './game/actors.js'
import { triggerPunch, triggerRecoil } from './character/animation.js'
import { clamp, damp, dampAngle } from './core/utils.js'
import {
  DROP, CASE_POS, SAFE, MAG_SIZE, ENEMY_GUARDS, CIV_SPAWNS, RING_CORNERS, PARKED_CARS,
  createMarker, createBriefcase, createCrates,
} from './game/props.js'

function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const x = ox - cx, y = oy - cy, z = oz - cz
  const b = x * dx + y * dy + z * dz
  const c = x * x + y * y + z * z - r * r
  const disc = b * b - c
  if (disc < 0) return Infinity
  const s = Math.sqrt(disc)
  const t = -b - s
  return t >= 0 ? t : Infinity
}

const MISSIONS = {
  drive: { tag: 'CHAPTER 01', title: 'THE DROP', objective: 'Drive to the south docks drop-off' },
  clear: { tag: 'CHAPTER 01', title: 'THE DROP', objective: 'Eliminate the Vipers at the drop' },
  collect: { tag: 'CHAPTER 01', title: 'THE DROP', objective: 'Secure the briefcase' },
  escape: { tag: 'CHAPTER 01', title: 'THE DROP', objective: 'Return to the safehouse garage' },
  complete: { tag: 'MISSION PASSED', title: 'THE DROP', objective: 'The night is yours' },
  freeroam: { tag: 'FREE ROAM', title: 'AFTER HOURS', objective: 'Explore Ashfall — the city never sleeps' },
}

export class Game {
  constructor({ canvas, renderer, scene, camera, textures, world, post, quality }) {
    this.canvas = canvas
    this.renderer = renderer
    this.scene = scene
    this.camera = camera
    this.textures = textures
    this.world = world
    this.post = post
    this.quality = quality
    this.colliders = world.colliders
    this.buildings = world.buildings
    this.ui = new UI()
    this.input = new Input(canvas)
    this.audio = new GameAudio()
    this.fx = new FX(scene, camera, textures)

    this.mode = 'attract'
    this.time = 0
    this.playTime = 0
    this._v1 = new THREE.Vector3()
    this._v2 = new THREE.Vector3()
    this._v3 = new THREE.Vector3()
    this._q = new THREE.Quaternion()
    this._touchOn = false

    // Persistent progression / mission state
    this.phase = 'drive'
    this.phaseT = 0
    this.money = 0
    this.moneyTarget = 0
    this.heat = 0
    this.kills = 0
    this.shots = 0
    this.hits = 0
    this.everAlerted = false
    this.introQueue = []
    this.introT = 0
    this.briefcaseCollected = false
    this.downTimer = 0

    // Player vitals & combat state
    this.hp = 100
    this.maxHp = 100
    this.stamina = 100
    this.ammoMag = MAG_SIZE
    this.ammoReserve = 60
    this.reloadT = 0
    this.fireCooldown = 0
    this.meleeCooldown = 0
    this.meleeTimer = 0
    this.dryCooldown = 0
    this.damageFlash = 0
    this.camShake = 0
    this.hitFlash = 0
    this.footDustT = 0

    // Vehicle / camera state
    this.inCar = false
    this.playerCar = null
    this.camYaw = 0
    this.camPitch = 0.3
    this.camDist = 4.4
    this.camFov = 58
    this.aimBlend = 0
    this.zoomOffset = 0
    this.orbitHold = 0
    this.camPos = new THREE.Vector3(11, 2.6, 24)
    this.camLook = new THREE.Vector3(5.4, 1.5, 14)

    this._setupProps()
    this._setupVehicles()
    this._setupActors()

    // Input / UI hooks
    this.input.onEscape = () => {
      if (this.mode === 'playing') this.pause()
      else if (this.mode === 'paused') this.resume()
    }
    this.input.onLockLost = () => {
      if (this.mode === 'playing' && !this._suppressLockLoss) this.pause()
    }
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') {
        e.preventDefault()
        this.ui._fpsVisible = !this.ui._fpsVisible
        this.ui.el.fps?.classList.toggle('hidden', !this.ui._fpsVisible)
      }
      if (e.code === 'KeyM' && this.mode !== 'attract') {
        const m = this.audio.toggleMute()
        this.ui.toast(m ? 'Audio muted' : 'Audio on', '')
      }
    })
  }

  _setupProps() {
    this.marker = createMarker(this.scene)
    this.marker.setColor(0xff6a3d)
    this.briefcase = createBriefcase(this.scene)
    this.briefcase.visible = false
    createCrates(this.scene, this.colliders)
  }

  _setupVehicles() {
    this.heroCar = new Vehicle(this.scene, {
      x: CITY.carStart.x, z: CITY.carStart.z, heading: CITY.carStart.heading,
      color: 0x8f1c24, name: 'Falcon GT', id: 0,
    })
    this.heroCar.engineOn = true
    this.heroCar.visual.headlight.intensity = 95
    this.vehicles = [this.heroCar]
    PARKED_CARS.forEach((c, i) => {
      const v = new Vehicle(this.scene, { ...c, id: i + 1, parked: true })
      v.visual.headlight.visible = false
      v.visual.headlight.intensity = 0
      this.vehicles.push(v)
    })
    this.traffic = [
      new TrafficCar(this.scene, { axis: 'z', line: 0, lane: 3.6, dir: 1, offset: -84, color: 0x31363e }),
      new TrafficCar(this.scene, { axis: 'z', line: 0, lane: 3.6, dir: -1, offset: 72, color: 0x56616f }),
      new TrafficCar(this.scene, { axis: 'x', line: 0, lane: 3.6, dir: 1, offset: -78, color: 0x4c2c2c }),
      new TrafficCar(this.scene, { axis: 'x', line: 0, lane: 3.6, dir: -1, offset: 108, color: 0x26303a }),
    ]
    this.traffic.forEach((t) => { t.visual.headlight.intensity = 55; t.visual.headlight.visible = true })
  }

  _setupActors() {
    const p = new Actor(this.scene, this.textures, 'hero', { x: SAFE.x, z: SAFE.z, yaw: Math.PI, isHero: true, role: 'hero' })
    p.customY = true
    p.grounded = true
    p.vy = 0
    p.health = 100
    p.onFootstep = () => {
      if (this.mode === 'playing' && !this.inCar && p.grounded) {
        this.audio.footstep(false)
        if (p.sprinting) {
          this.fx.spawnSmoke(this._v1.set(p.x, p.y + 0.06, p.z), { count: 1, color: 0x9aa8bc, life: 0.45, rise: 0.35, spread: 0.35, alpha: 0.2 })
        }
      }
    }
    this.player = p

    this.enemies = ENEMY_GUARDS.map((g) => {
      const e = new Actor(this.scene, this.textures, g.variant, { x: g.x, z: g.z, yaw: g.yaw, role: 'enemy' })
      e.maxHealth = 85; e.health = 85
      e.guard = { x: g.x, z: g.z, yaw: g.yaw }
      e.alert = false
      e.shootT = 0.6 + Math.random() * 0.7
      e.aimT = 0
      e.guardT = Math.random() * 2.5
      e.guardMoving = false
      e.guardTarget = { x: g.x, z: g.z }
      e.strafeDir = Math.random() < 0.5 ? -1 : 1
      e.aiT = 0
      e.seed = Math.random() * 10
      e.guardYaw = g.yaw + (Math.random() - 0.5) * 0.8
      e.char.setGunVisible(true)
      e.onDeath = (actor, game, info) => this._onNpcDeath(actor, info)
      e.onHurt = (actor) => this._onNpcHurt(actor)
      return e
    })

    this.civilians = CIV_SPAWNS.map((c) => {
      const corner = RING_CORNERS[c.corner]
      const x = c.bx + corner[0], z = c.bz + corner[1]
      const next = RING_CORNERS[(c.corner + c.dir + 4) % 4]
      const a = new Actor(this.scene, this.textures, c.variant, { x, z, yaw: 0, role: 'civ' })
      a.home = { bx: c.bx, bz: c.bz }
      a.corner = c.corner
      a.dir = c.dir
      a.target = { x: c.bx + next[0], z: c.bz + next[1] }
      a.yaw = Math.atan2(a.target.x - x, a.target.z - z)
      a.maxHealth = 45; a.health = 45
      a.fleeT = 0
      a.threat = { x: 0, z: 0 }
      a.walkSpeed = 1.15 + Math.random() * 0.3
      a.char.setGunVisible(false)
      a.onDeath = (actor, game, info) => this._onNpcDeath(actor, info)
      a.onHurt = (actor) => this._onNpcHurt(actor)
      return a
    })
    this.npcs = [...this.enemies, ...this.civilians]
    this._applyPhaseVisuals()
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────
  start() {
    if (this.mode !== 'attract') return
    this.mode = 'playing'
    this.audio.start()
    this.ui.hideStart()
    this.input.setEnabled(true)
    this.input.requestLock()
    this.ui.setMoney(0)
    this.ui.setHeat(0)
    this.introT = 0
    this.introQueue = [
      { at: 0.9, speaker: 'Mara', text: 'Kane. The Vipers are holding our drop at the south docks. Take the Falcon, get down there, and bring the case home.', dur: 6.0 },
      { at: 7.6, speaker: 'Kane', text: 'Vipers. Of course it\'s the Vipers.', dur: 2.8 },
      { at: 11.0, speaker: 'Mara', text: 'Watch your heat. The whole district wakes up when guns go off.', dur: 3.6 },
    ]
    this.ui.toast('Chapter 01 — The Drop', '')
    this.ui.toast('Press E near the Falcon GT to drive', '')
    this._applyPhaseVisuals()
    this.camYaw = 0; this.camPitch = 0.3; this.camDist = 4.4
  }

  pause() {
    if (this.mode !== 'playing') return
    this.mode = 'paused'
    this._suppressLockLoss = true
    this.input.setEnabled(false)
    this.input.releaseLock()
    this.audio.setEngine(false, 0, 0)
    this.ui.showPause({ money: this.moneyTarget, kills: this.kills, area: 'ASHFALL DISTRICT' })
    this.ui.setPrompt(null)
    setTimeout(() => { this._suppressLockLoss = false }, 60)
  }

  resume() {
    if (this.mode !== 'paused') return
    this.mode = 'playing'
    this.ui.hidePause()
    this.input.setEnabled(true)
    this.input.requestLock()
  }

  restartMission() {
    // Exit car if needed
    if (this.inCar) this.exitCar(true)
    // Reset hero
    const p = this.player
    p.x = SAFE.x; p.z = SAFE.z; p.y = groundHeightAt(p.x, p.z); p.yaw = Math.PI
    p.vx = p.vz = p.vy = 0; p.knock.set(0, 0, 0); p.grounded = true; p.hidden = false; p.customY = true
    p.char.anim.dead = false
    p.aiming = false; p.sprinting = false
    p.char.setGunVisible(true)
    p.char.group.position.set(p.x, p.y, p.z)
    p.char.group.rotation.y = p.yaw
    p.char.group.updateMatrixWorld(true)
    p.char.cloth?.reset()
    // Reset car
    this.heroCar.reset(CITY.carStart.x, CITY.carStart.z, CITY.carStart.heading)
    this.heroCar.engineOn = true
    this.heroCar.visual.headlight.visible = true
    // Reset enemies
    for (const e of this.enemies) {
      e.x = e.guard.x; e.z = e.guard.z; e.y = groundHeightAt(e.x, e.z); e.yaw = e.guard.yaw
      e.vx = e.vz = 0; e.knock.set(0, 0, 0)
      e.alive = true; e.health = e.maxHealth; e.deadT = 0
      e.alert = false; e.shootT = 0.7 + Math.random() * 0.6; e.aimT = 0
      e.guardT = Math.random() * 2; e.guardMoving = false; e.char.anim.dead = false; e.char.anim.deadT = 0
      e.char.setGunVisible(true); e.aiming = false
      e.group.rotation.x = 0
    }
    for (const c of this.civilians) {
      if (!c.alive) {
        // Civilians stay down for the session
      }
      c.fleeT = 0
    }
    this.phase = 'drive'; this.phaseT = 0
    this.hp = this.maxHp; this.stamina = 100
    this.ammoMag = MAG_SIZE; this.ammoReserve = 60; this.reloadT = 0; this.fireCooldown = 0
    this.money = 0; this.moneyTarget = 0; this.heat = 0; this.kills = 0
    this.everAlerted = false
    this.damageFlash = 0; this.camShake = 0; this.downTimer = 0
    this.briefcaseCollected = false; this.briefcase.visible = false
    this.camYaw = 0; this.camPitch = 0.3; this.camDist = 4.4; this.zoomOffset = 0
    this.introT = 0
    this.introQueue = [
      { at: 0.8, speaker: 'Mara', text: 'Fresh start. The Vipers are still at the south docks — get the case and get home.', dur: 4.8 },
    ]
    this.ui.hideBanner()
    this.ui.setMoney(0)
    this.ui.setHeat(0)
    this._applyPhaseVisuals()
    this.ui.flashMission()
    this.resume()
  }

  _applyPhaseVisuals() {
    const colors = { drive: 0xff6a3d, clear: 0xff6a3d, collect: 0x46d9ff, escape: 0x7dffb2, complete: 0x7dffb2, freeroam: 0x46d9ff }
    this.marker.setColor(colors[this.phase] ?? 0xff6a3d)
  }
  // ── Player on-foot controller ─────────────────────────────────────────
  updateLook(dt) {
    const { dx, dy } = this.input.consumeLook()
    if (dx || dy) {
      const sens = this.input.isTouch ? 0.0027 : 0.0021
      this.camYaw -= dx * sens
      this.camPitch = clamp(this.camPitch + dy * sens * 0.82, 0.02, 1.08)
      if (this.inCar) this.orbitHold = 1.4
    }
    const w = this.input.consumeWheel()
    if (w) this.zoomOffset = clamp(this.zoomOffset + w * 0.55, -1.2, 2.6)
  }

  updateOnFoot(dt) {
    const p = this.player, input = this.input
    const axes = input.moveAxes()
    // Camera-relative movement axes (camera faces -(sin yaw, cos yaw))
    const camF = { x: -Math.sin(this.camYaw), z: -Math.cos(this.camYaw) }
    const camR = { x: Math.cos(this.camYaw), z: -Math.sin(this.camYaw) }
    let wishX = camF.x * axes.y + camR.x * axes.x
    let wishZ = camF.z * axes.y + camR.z * axes.x
    const wl = Math.hypot(wishX, wishZ)
    if (wl > 1) { wishX /= wl; wishZ /= wl }

    const aiming = input.aiming && this.reloadT <= 0
    const wantSprint = input.isDown('sprint') && axes.y > 0.25 && this.stamina > 0.5 && !aiming
    const speed = aiming ? 2.4 : (wantSprint ? 6.8 : 4.2)
    const lambda = p.grounded ? 13 : 4.5
    p.vx = damp(p.vx, wishX * speed, lambda, dt)
    p.vz = damp(p.vz, wishZ * speed, lambda, dt)
    p.sprinting = wantSprint && Math.hypot(p.vx, p.vz) > 3.5

    // Jump / gravity
    const groundY = groundHeightAt(p.x, p.z)
    if (input.wasPressed('jump') && p.grounded && this.stamina > 5) {
      p.vy = 5.5; p.grounded = false; this.stamina -= 7; this.audio.jump()
    }
    if (!p.grounded) {
      p.vy -= 16.5 * dt
      p.y += p.vy * dt
      if (p.y <= groundY && p.vy <= 0) {
        p.y = groundY; p.vy = 0; p.grounded = true
        this.audio.land(); this.camShake = Math.max(this.camShake, 0.1)
      }
    } else {
      p.y = damp(p.y, groundY, 18, dt)
      if (p.y < groundY - 0.5) p.y = groundY
    }

    // Integrate + collide
    const kn = Math.exp(-7 * dt)
    p.knock.multiplyScalar(kn)
    p.x += (p.vx + p.knock.x) * dt
    p.z += (p.vz + p.knock.z) * dt
    const pt = this._pt || (this._pt = { x: 0, z: 0 })
    pt.x = p.x; pt.z = p.z
    resolveCircle(pt, 0.42, this.colliders, 146)
    p.x = pt.x; p.z = pt.z
    this._separateFromCars(p)

    // Facing
    const hspeed = Math.hypot(p.vx, p.vz)
    if (aiming) {
      p.yaw = dampAngle(p.yaw, this.camYaw + Math.PI, 16, dt)
    } else if (hspeed > 0.35) {
      p.yaw = dampAngle(p.yaw, Math.atan2(p.vx, p.vz), 11, dt)
    }
    p.aiming = aiming

    // Stamina
    if (p.sprinting) this.stamina = Math.max(0, this.stamina - 13 * dt)
    else this.stamina = Math.min(100, this.stamina + (aiming ? 7 : 12) * dt)

    // Puddle splashes
    if (p.grounded && hspeed > 2.5) {
      this.footDustT -= dt * hspeed
      if (this.footDustT <= 0) {
        this.footDustT = 5.4
        this.fx.spawnSmoke(this._v1.set(p.x, p.y + 0.05, p.z), { count: 1, color: 0xa9b8cf, life: 0.5, rise: 0.35, spread: 0.3, alpha: p.sprinting ? 0.3 : 0.18 })
      }
    }

    this.nearVehicle = this._nearestVehicle()
  }

  _separateFromCars(p) {
    for (const v of this.vehicles) {
      const fx = Math.sin(v.heading), fz = Math.cos(v.heading)
      const t = clamp((p.x - v.x) * fx + (p.z - v.z) * fz, -1.6, 1.6)
      const cx = v.x + fx * t, cz = v.z + fz * t
      let dx = p.x - cx, dz = p.z - cz
      const d = Math.hypot(dx, dz)
      const rad = 1.04
      if (d < rad) {
        if (d < 1e-4) { dx = 1; dz = 0 } else { dx /= d; dz /= d }
        p.x = cx + dx * rad; p.z = cz + dz * rad
      }
    }
  }

  _nearestVehicle() {
    let best = null
    const p = this.player
    for (const v of this.vehicles) {
      if (v === this.playerCar && this.inCar) continue
      const fx = Math.sin(v.heading), fz = Math.cos(v.heading)
      const t = clamp((p.x - v.x) * fx + (p.z - v.z) * fz, -1.6, 1.6)
      const d = Math.hypot(p.x - (v.x + fx * t), p.z - (v.z + fz * t))
      if (!best || d < best.d) best = { v, d }
    }
    return best
  }

  _pointBlocked(x, z, r = 0.45) {
    if (Math.abs(x) > 146 || Math.abs(z) > 146) return true
    for (const c of this.colliders) {
      if (x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r) return true
    }
    return false
  }

  // ── Vehicle enter / exit / drive ───────────────────────────────────────
  enterCar(v) {
    if (this.inCar || !v) return
    this.inCar = true
    this.playerCar = v
    v.engineOn = true
    v.visual.headlight.visible = true
    v.visual.headlight.intensity = 95
    const p = this.player
    p.hidden = true; p.aiming = false; p.sprinting = false; p.vx = 0; p.vz = 0
    p.group.visible = false
    p.char.cloth?.setActive(false)
    p.char.setGunVisible(false)
    this.camYaw = v.heading + Math.PI
    this.camPitch = clamp(this.camPitch, 0.18, 0.55)
    this.orbitHold = 0
    this.audio.ui()
    this.ui.toast('Falcon GT — V8 twin-turbo', '')
    this.audio.setEngine(true, 0, 0)
    this.ui.setPrompt(null)
  }

  exitCar(silent = false) {
    const v = this.playerCar
    if (!v) return
    if (!silent && Math.abs(v.speedF) > 7) {
      this.ui.toast('Slow down before bailing out', 'bad')
      return
    }
    const p = this.player
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading)
    const rx = -Math.cos(v.heading), rz = Math.sin(v.heading)
    const candidates = [
      [v.x + rx * 2.15, v.z + rz * 2.15],
      [v.x - rx * 2.15, v.z - rz * 2.15],
      [v.x - fx * 3.4, v.z - fz * 3.4],
      [v.x + fx * 3.4, v.z + fz * 3.4],
    ]
    let spot = null
    for (const [cx, cz] of candidates) {
      if (!this._pointBlocked(cx, cz, 0.55)) { spot = { x: cx, z: cz }; break }
    }
    if (!spot) spot = { x: candidates[0][0], z: candidates[0][1] }
    p.x = spot.x; p.z = spot.z; p.y = groundHeightAt(p.x, p.z)
    p.vx = v.vx * 0.35; p.vz = v.vz * 0.35; p.vy = 0; p.grounded = true
    p.yaw = v.heading; p.hidden = false
    p.group.visible = true
    p.char.cloth?.setActive(true)
    p.char.setGunVisible(true); p.aiming = false
    resolveCircle(p, 0.42, this.colliders, 146)
    v.engineOn = false
    v.visual.headlight.intensity = 0
    this.inCar = false
    this.playerCar = null
    this.audio.setEngine(false, 0, 0)
    if (!silent) { this.audio.ui(); this.camPitch = clamp(this.camPitch, 0.12, 0.6) }
  }

  updateDriving(dt) {
    const car = this.playerCar, input = this.input
    const axes = input.moveAxes()
    const handbrake = input.isDown('jump') || input.touchHeld.has('jump')
    const boost = input.isDown('sprint')
    car.engineOn = true
    car.update(dt, { throttle: axes.y, steer: -axes.x, handbrake, boost }, {
      colliders: this.colliders, fx: this.fx, audio: this.audio, bounds: 146,
    })
    const p = this.player
    p.x = car.x; p.z = car.z; p.y = 0; p.vx = car.vx; p.vz = car.vz; p.yaw = car.heading
    const speedNorm = clamp(Math.abs(car.speedF) / 31, 0, 1)
    this.audio.setEngine(true, speedNorm, Math.abs(axes.y))
    this.orbitHold = Math.max(0, this.orbitHold - dt)
    if (this.orbitHold <= 0) this.camYaw = dampAngle(this.camYaw, car.heading + Math.PI, 2.8, dt)
    // Speed-shake at high velocity / rough road
    if (speedNorm > 0.72) this.camShake = Math.max(this.camShake, (speedNorm - 0.72) * 0.09)
    this.nearVehicle = null
  }

  // ── Camera ─────────────────────────────────────────────────────────────
  _attractCamera(dt, snap = false) {
    const t = this.time
    const ang = 0.52 + t * 0.07
    const cx = 5.8 + Math.sin(ang) * 6.8
    const cz = 15.4 + Math.cos(ang) * 6.8
    const cy = 2.15 + Math.sin(t * 0.21) * 0.4
    if (snap) { this.camPos.set(cx, cy, cz); this._attractLook = new THREE.Vector3(5.2, 1.35, 14.6) }
    const k = 1 - Math.exp(-1.6 * dt)
    this.camPos.x += (cx - this.camPos.x) * k
    this.camPos.y += (cy - this.camPos.y) * k
    this.camPos.z += (cz - this.camPos.z) * k
    const lx = 5.2 + Math.sin(t * 0.17) * 0.5, ly = 1.32, lz = 14.5
    if (!this._attractLook) this._attractLook = new THREE.Vector3(lx, ly, lz)
    this._attractLook.x = damp(this._attractLook.x, lx, 2, dt)
    this._attractLook.y = damp(this._attractLook.y, ly, 2, dt)
    this._attractLook.z = damp(this._attractLook.z, lz, 2, dt)
    const cam = this.camera
    cam.position.copy(this.camPos)
    cam.lookAt(this._attractLook)
    if (Math.abs(cam.fov - 44) > 0.01) { cam.fov = 44; cam.updateProjectionMatrix() }
    cam.updateMatrixWorld()
  }

  updateCamera(dt) {
    const cam = this.camera
    const car = this.playerCar
    const inCar = this.inCar
    const aiming = !inCar && (this.input.aiming || this.input.touch?.aim)
    this.aimBlend = damp(this.aimBlend, aiming ? 1 : 0, 10, dt)
    let fx, fy, fz
    if (inCar) { fx = car.x; fy = 1.15; fz = car.z }
    else { fx = this.player.x; fy = this.player.y + 1.42; fz = this.player.z }
    const speedNorm = inCar ? clamp(Math.abs(car.speedF) / 31, 0, 1) : 0
    const baseDist = inCar ? 7.2 + speedNorm * 1.3 : 4.5 + (2.55 - 4.5) * this.aimBlend
    this.camDist = damp(this.camDist, clamp(baseDist + this.zoomOffset, 1.5, 13), 6, dt)
    const pitch = clamp(this.camPitch, 0.02, 1.08)
    const cp = Math.cos(pitch), sp = Math.sin(pitch)
    const sy = Math.sin(this.camYaw), cy = Math.cos(this.camYaw)
    const shoulder = inCar ? 0 : (0.36 + (0.64 - 0.36) * this.aimBlend)
    const anchorX = fx + cy * shoulder
    const anchorY = fy + (inCar ? 0.5 : 0.14)
    const anchorZ = fz - sy * shoulder
    const kl = 1 - Math.exp(-18 * dt)
    this.camLook.x += (anchorX - this.camLook.x) * kl
    this.camLook.y += (anchorY - this.camLook.y) * kl
    this.camLook.z += (anchorZ - this.camLook.z) * kl

    // Offset from look target to camera: behind (+sin yaw, +cos yaw) and above
    const ox = sy * cp, oy = sp, oz = cy * cp
    let maxDist = this.camDist
    for (const c of this.colliders) {
      const t = rayAABB(this.camLook.x, this.camLook.y, this.camLook.z, ox, oy, oz, c, maxDist)
      if (t < maxDist) maxDist = t
    }
    maxDist = Math.max(0.65, maxDist - 0.26)
    let px = this.camLook.x + ox * maxDist
    let py = this.camLook.y + oy * maxDist
    let pz = this.camLook.z + oz * maxDist
    if (py < 0.34) py = 0.34
    const kp = 1 - Math.exp(-16 * dt)
    this.camPos.x += (px - this.camPos.x) * kp
    this.camPos.y += (py - this.camPos.y) * kp
    this.camPos.z += (pz - this.camPos.z) * kp
    cam.position.copy(this.camPos)
    cam.lookAt(this.camLook.x, this.camLook.y + (inCar ? 0.12 : 0.02), this.camLook.z)
    if (this.camShake > 0.001) {
      const s = this.camShake
      cam.position.x += Math.sin(this.time * 63.1) * s * 0.28 + Math.sin(this.time * 41.7) * s * 0.18
      cam.position.y += Math.sin(this.time * 57.3 + 1.3) * s * 0.24
      cam.rotation.z += Math.sin(this.time * 49.1) * s * 0.02
      this.camShake = Math.max(0, this.camShake - dt * 2.6)
    }
    const targetFov = inCar ? 56 + speedNorm * 12 + (this.input.isDown('sprint') && speedNorm > 0.1 ? 3 : 0) : 58 + (47 - 58) * this.aimBlend
    this.camFov = damp(this.camFov, targetFov, 5, dt)
    if (Math.abs(cam.fov - this.camFov) > 0.01) { cam.fov = this.camFov; cam.updateProjectionMatrix() }
    cam.updateMatrixWorld()
  }

  // ── Interaction / prompts ──────────────────────────────────────────────
  _handleInteract() {
    if (!this.input.wasPressed('interact')) return
    if (this.inCar) {
      if (Math.abs(this.playerCar.speedF) > 6) this.ui.toast('Slow down before bailing out', 'bad')
      else this.exitCar()
      return
    }
    const p = this.player
    if (this.phase === 'collect' && !this.briefcaseCollected && Math.hypot(p.x - CASE_POS.x, p.z - CASE_POS.z) < 2.8) {
      this._collectBriefcase()
      return
    }
    if (this.nearVehicle && this.nearVehicle.d < 3.1) this.enterCar(this.nearVehicle.v)
  }

  _updatePrompt() {
    let text = null
    if (this.mode === 'playing') {
      if (this.inCar) text = 'Exit vehicle'
      else {
        const p = this.player
        if (this.phase === 'collect' && !this.briefcaseCollected && Math.hypot(p.x - CASE_POS.x, p.z - CASE_POS.z) < 2.8) text = 'Secure the briefcase'
        else if (this.nearVehicle && this.nearVehicle.d < 3.1) text = `Drive ${this.nearVehicle.v.name}`
        else if (this.phase === 'drive' && this.world.trees && false) text = null
      }
    }
    this.ui.setPrompt(text, this.input.isTouch ? 'USE' : 'E')
  }

  // ── Combat ─────────────────────────────────────────────────────────────
  _updateCombat(dt) {
    const input = this.input
    this.fireCooldown = Math.max(0, this.fireCooldown - dt)
    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt)
    this.dryCooldown = Math.max(0, this.dryCooldown - dt)
    if (this.reloadT > 0) {
      this.reloadT -= dt
      if (this.reloadT <= 0) {
        const take = Math.min(MAG_SIZE - this.ammoMag, this.ammoReserve)
        this.ammoMag += take; this.ammoReserve -= take
      }
    }
    if (this.meleeTimer > 0) {
      this.meleeTimer -= dt
      if (this.meleeTimer <= 0) this._resolveMelee()
    }
    if (input.wasPressed('reload') && this.reloadT <= 0 && this.ammoMag < MAG_SIZE && this.ammoReserve > 0) {
      this.reloadT = 1.35
      this.audio.reload()
    }
    if (this.inCar) return
    if (input.wasPressed('melee') && this.meleeCooldown <= 0 && this.reloadT <= 0) {
      this.meleeCooldown = 0.62
      this.meleeTimer = 0.13
      triggerPunch(this.player.char)
      this.camShake = Math.max(this.camShake, 0.04)
    }
    if (input.firing && this.fireCooldown <= 0 && this.reloadT <= 0) {
      if (this.ammoMag > 0) {
        this._firePlayerShot()
      } else {
        if (this.dryCooldown <= 0) {
          this.audio.dryFire()
          this.dryCooldown = 0.32
          if (this.ammoReserve > 0) {
            this.reloadT = 1.35
            this.audio.reload()
            this.ui.toast('Reloading…', '')
          } else {
            this.ui.toast('Out of ammo', 'bad')
          }
        }
        this.fireCooldown = 0.16
      }
    }
  }

  _firePlayerShot() {
    const p = this.player
    this.ammoMag--
    this.shots++
    this.fireCooldown = 0.16
    this.audio.gunshot(false)
    triggerRecoil(p.char)
    this.camShake = Math.max(this.camShake, 0.07)
    this.hitFlash = Math.max(this.hitFlash, 0.035)

    const cam = this.camera
    const dir = this._dir || (this._dir = new THREE.Vector3())
    const end = this._end || (this._end = new THREE.Vector3())
    const muzzle = this._muzzle || (this._muzzle = new THREE.Vector3())
    const origin = cam.position
    cam.getWorldDirection(dir)
    const hspeed = Math.hypot(p.vx, p.vz)
    const spread = this.aimBlend > 0.6 ? 0.0045 : 0.012 + hspeed * 0.0022
    dir.x += (Math.random() - 0.5) * spread * 2
    dir.y += (Math.random() - 0.5) * spread * 2
    dir.z += (Math.random() - 0.5) * spread * 2
    dir.normalize()

    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw)
    const rx = -Math.cos(p.yaw), rz = Math.sin(p.yaw)
    muzzle.set(p.x + fx * 0.74 + rx * 0.18, p.y + 1.38, p.z + fz * 0.74 + rz * 0.18)
    this.fx.muzzle(muzzle, { color: 0xffc27a, intensity: 28, flash: 1 })

    // First static geometry hit along the ray
    let wallT = 115
    for (const c of this.colliders) {
      const t = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, c, wallT)
      if (t < wallT && t > 0.05) wallT = t
    }
    if (dir.y < -0.001) {
      const tg = -origin.y / dir.y
      if (tg > 0.05 && tg < wallT) wallT = tg
    }

    // Nearest NPC hit (head sphere vs body spheres)
    let bestActor = null, bestT = wallT, head = false
    for (const a of this.npcs) {
      if (!a.alive) continue
      const headT = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, a.x, a.y + 1.70, a.z, 0.22)
      let bodyT = Infinity
      for (const [hy, r] of [[1.25, 0.36], [0.92, 0.34], [0.5, 0.31]]) {
        const t = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, a.x, a.y + hy, a.z, r)
        if (t < bodyT) bodyT = t
      }
      const isHead = headT <= bodyT + 0.05
      const t = Math.min(headT, bodyT)
      if (t < bestT) { bestT = t; bestActor = a; head = isHead }
    }

    if (bestActor) {
      end.copy(origin).addScaledVector(dir, bestT)
      const dmg = head ? 68 : 30
      const killed = bestActor.damage(dmg, this, { dir: { x: dir.x, z: dir.z }, headshot: head })
      this.hits++
      this.audio.hit()
      this.ui.hitmarker(killed)
      this.fx.spawnSparks(end, head ? 11 : 6, { speed: 3.2, color: 0xff5a66, life: 0.4, gravity: 8 })
    } else {
      end.copy(origin).addScaledVector(dir, wallT)
      this.fx.spawnSparks(end, 9, { speed: 4.4, color: 0xffd08a, life: 0.38, gravity: 11 })
      this.fx.spawnSmoke(end, { count: 1, color: 0x8d97a6, life: 0.55, rise: 0.4, spread: 0.15, alpha: 0.3 })
    }
    this.fx.tracer(muzzle, end, 0xffdd99)
    this.alertEnemies(48, p.x, p.z)
    this.scareCivilians(p.x, p.z, 26, p.x, p.z)
  }

  _resolveMelee() {
    const p = this.player
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw)
    let hitAny = false
    for (const a of this.npcs) {
      if (!a.alive) continue
      const dx = a.x - p.x, dz = a.z - p.z
      const d = Math.hypot(dx, dz) || 1
      if (d < 2.3 && (dx * fx + dz * fz) / d > 0.28) {
        const killed = a.damage(56, this, { dir: { x: fx, z: fz }, melee: true })
        hitAny = true
        this.audio.hit()
        this.ui.hitmarker(killed)
        this.fx.spawnSparks(this._v1.set(a.x, a.y + 1.28, a.z), 7, { speed: 3.4, color: 0xffe0b0, life: 0.28, gravity: 7 })
        this.camShake = Math.max(this.camShake, 0.13)
      }
    }
    if (hitAny) this.audio.punch()
  }

  damagePlayer(amount, srcX, srcZ) {
    if (this.mode !== 'playing' || this.hp <= 0) return
    this.hp = Math.max(0, this.hp - amount)
    this.damageFlash = Math.min(1, this.damageFlash + amount / 28 + 0.14)
    this.camShake = Math.max(this.camShake, 0.15)
    if (this.hp <= 0) this._downPlayer()
  }

  _downPlayer() {
    if (this.inCar) this.exitCar(true)
    this.mode = 'down'
    this.downTimer = 3.8
    this.input.setEnabled(false)
    this.input.releaseLock()
    this.ui.setPrompt(null)
    this.ui.banner('YOU WENT DOWN', 'WASTED', 'Dragging yourself back to the safehouse…', { fail: true, duration: 3.5 })
    this.audio.missionFail()
    this.audio.setEngine(false, 0, 0)
    this.player.vx = 0; this.player.vz = 0
  }

  _reviveAtSafehouse() {
    const p = this.player
    p.x = SAFE.x; p.z = SAFE.z; p.y = groundHeightAt(p.x, p.z); p.yaw = Math.PI
    p.vx = p.vz = p.vy = 0; p.knock.set(0, 0, 0); p.grounded = true
    p.aiming = false; p.sprinting = false
    this.hp = this.maxHp; this.stamina = 100
    this.damageFlash = 0
    this.mode = 'playing'
    this.input.setEnabled(true)
    this.input.requestLock()
    this.camYaw = 0; this.camPitch = 0.32
    this.ui.toast('Patched up — back to work', '')
  }

  _onNpcHurt(actor) {
    if (actor.role === 'civ') {
      actor.fleeT = Math.max(actor.fleeT, 8)
      actor.threat.x = this.player.x; actor.threat.z = this.player.z
    } else {
      actor.alert = true
      this.alertEnemies(90, actor.x, actor.z)
      this.scareCivilians(actor.x, actor.z, 26, actor.x, actor.z)
    }
  }

  _onNpcDeath(actor, info) {
    this.kills++
    if (actor.role === 'enemy') {
      this.heat = clamp(Math.max(this.heat, 3) + 1, 0, 5)
      this.ui.setHeat(this.heat)
      this.scareCivilians(actor.x, actor.z, 32, actor.x, actor.z)
      this.fx.spawnSmoke(this._v1.set(actor.x, actor.y + 0.9, actor.z), { count: 3, color: 0x6a6f78, life: 0.8, rise: 0.5, spread: 0.5, alpha: 0.25 })
      if (info?.headshot) this.ui.toast('Headshot', 'good')
    } else {
      this.heat = Math.min(5, this.heat + 2)
      this.ui.setHeat(this.heat)
      this.ui.toast('Civilian down — heat rising', 'bad')
      this.scareCivilians(actor.x, actor.z, 36, actor.x, actor.z)
    }
  }

  alertEnemies(radius = 999, ox = this.player.x, oz = this.player.z) {
    if (this.phase === 'complete' || this.phase === 'freeroam') return
    let any = false
    for (const e of this.enemies) {
      if (!e.alive || e.alert) continue
      if (Math.hypot(e.x - ox, e.z - oz) <= radius) { e.alert = true; any = true }
    }
    if (!any) return
    if (this.phase === 'drive') {
      this.phase = 'clear'; this.phaseT = 0
      this._applyPhaseVisuals(); this.ui.flashMission()
      this._queueOrSay('Viper', 'We\'ve got company! Light him up!', 3.2)
    }
    this.heat = Math.max(this.heat, 3)
    this.ui.setHeat(this.heat)
    if (!this.everAlerted) {
      this.everAlerted = true
      this.ui.toast('Vipers alerted — watch your heat', 'bad')
    }
  }

  scareCivilians(x, z, radius, tx, tz) {
    for (const c of this.civilians) {
      if (!c.alive) continue
      if (Math.hypot(c.x - x, c.z - z) <= radius) {
        c.fleeT = Math.max(c.fleeT, 6 + Math.random() * 3)
        c.threat.x = tx; c.threat.z = tz
      }
    }
  }

  _queueOrSay(speaker, text, dur = 3.6) {
    this.ui.showSubtitle(speaker, text, dur)
  }

  enemyShoot(e, dist) {
    const from = this._v1
    e.muzzleWorld(from)
    const p = this.player
    const tx = p.x, ty = (this.inCar ? 0.95 : p.y + 1.25), tz = p.z
    if (!hasLineOfSight(from.x, from.y, from.z, tx, ty, tz, this.colliders)) return
    this.fx.muzzle(from, { color: 0xffb066, intensity: 20, flash: 1 })
    this.audio.gunshot(true)
    triggerRecoil(e.char)
    const hitChance = clamp(0.62 - dist * 0.014 - (this.inCar ? 0.12 : 0) - (p.sprinting ? 0.1 : 0), 0.14, 0.6)
    const hit = Math.random() < hitChance
    const end = this._v2.set(tx, ty, tz)
    if (!hit) {
      end.x += (Math.random() - 0.5) * 2.6
      end.y += (Math.random() - 0.15) * 1.3
      end.z += (Math.random() - 0.5) * 2.6
    }
    this.fx.tracer(from, end, 0xffb066)
    if (hit) {
      const dmg = 5.5 + Math.random() * 5.5
      this.fx.spawnSparks(end, 5, { speed: 3.2, color: 0xff8a5c, life: 0.3, gravity: 8 })
      this.damagePlayer(dmg, e.x, e.z)
    }
  }

  // ── NPC AI ─────────────────────────────────────────────────────────────
  updateEnemies(dt, attract = false) {
    const p = this.player
    const active = !attract && this.mode === 'playing'
    for (const e of this.enemies) {
      if (!e.alive) {
        e.vx = 0; e.vz = 0; e.aiming = false
        e.updateVisual(dt, { wind: this.fx.wind, vel: this._zeroVel || (this._zeroVel = new THREE.Vector3()) })
        continue
      }
      const pdx = p.x - e.x, pdz = p.z - e.z
      const pd = Math.hypot(pdx, pdz) || 1

      if (active && !e.alert && this.phase === 'clear' && pd < 27) this.alertEnemies(36, p.x, p.z)

      if (e.alert && active) {
        // ── Combat state: close distance, strafe, shoot ────────────────
        const ux = pdx / pd, uz = pdz / pd
        const eyeY = e.y + 1.45
        const los = hasLineOfSight(e.x, eyeY, e.z, p.x, p.y + 1.15, p.z, this.colliders)
        e.aiming = los && pd < 31
        e.aiT -= dt
        let mvx = 0, mvz = 0
        if (!los || pd > 14.5) { mvx = ux; mvz = uz }
        else if (pd < 7.2) { mvx = -ux * 0.9; mvz = -uz * 0.9 }
        else {
          if (e.aiT <= 0) { e.aiT = 1.1 + Math.random() * 1.5; e.strafeDir = Math.random() < 0.5 ? -1 : 1 }
          mvx = -uz * e.strafeDir * 0.72 + ux * 0.12
          mvz = ux * e.strafeDir * 0.72 + uz * 0.12
        }
        // Keep a little spacing from fellow Vipers
        for (const o of this.enemies) {
          if (o === e || !o.alive) continue
          const sx = e.x - o.x, sz = e.z - o.z, sd = Math.hypot(sx, sz)
          if (sd < 1.5 && sd > 1e-3) { mvx += (sx / sd) * 0.6; mvz += (sz / sd) * 0.6 }
        }
        const ml = Math.hypot(mvx, mvz)
        if (ml > 1) { mvx /= ml; mvz /= ml }
        const chase = !los || pd > 14.5
        const mSpeed = chase ? (pd > 22 ? 4.6 : 4.0) : 2.7
        e.vx = damp(e.vx, mvx * mSpeed, 8, dt)
        e.vz = damp(e.vz, mvz * mSpeed, 8, dt)
        e.x += e.vx * dt; e.z += e.vz * dt
        resolveCircle(e, 0.4, this.colliders, 146)
        e.yaw = dampAngle(e.yaw, Math.atan2(ux, uz), 10, dt)
        e.sprinting = chase && pd > 16
        e.shootT -= dt
        if (e.aimT > 0) e.aimT -= dt
        if (e.shootT <= 0 && los && pd < 30) {
          e.shootT = 0.78 + Math.random() * 0.85
          e.aimT = 0.3
          this.enemyShoot(e, pd)
        }
        e.updateVisual(dt, { wind: this.fx.wind, vel: this._dv2 || (this._dv2 = new THREE.Vector3()), mood: 'combat' })
      } else {
        // ── Guard patrol around the drop point ─────────────────────────
        e.aiming = false
        e.shootT = Math.max(e.shootT, 0.5)
        e.guardT -= dt
        if (e.guardT <= 0) {
          e.guardT = 1.7 + Math.random() * 2.6
          e.guardMoving = Math.random() < 0.58
          const a = Math.random() * Math.PI * 2
          const r = 0.8 + Math.random() * 1.9
          e.guardTarget.x = clamp(e.guard.x + Math.cos(a) * r, -144, 144)
          e.guardTarget.z = clamp(e.guard.z + Math.sin(a) * r, -144, 144)
          e.guardYaw = Math.random() * Math.PI * 2
        }
        if (e.guardMoving) {
          const dx = e.guardTarget.x - e.x, dz = e.guardTarget.z - e.z, d = Math.hypot(dx, dz)
          if (d > 0.3) {
            e.vx = damp(e.vx, (dx / d) * 1.25, 6, dt)
            e.vz = damp(e.vz, (dz / d) * 1.25, 6, dt)
            e.x += e.vx * dt; e.z += e.vz * dt
            resolveCircle(e, 0.4, this.colliders, 146)
            e.yaw = dampAngle(e.yaw, Math.atan2(e.vx, e.vz), 6, dt)
          } else {
            e.vx = damp(e.vx, 0, 8, dt); e.vz = damp(e.vz, 0, 8, dt)
            e.guardMoving = false
          }
        } else {
          e.vx = damp(e.vx, 0, 8, dt); e.vz = damp(e.vz, 0, 8, dt)
          e.yaw = dampAngle(e.yaw, e.guardYaw + Math.sin(this.time * 0.7 + e.seed) * 0.5, 2.4, dt)
        }
        e.sprinting = false
        e.updateVisual(dt, { wind: this.fx.wind, vel: this._dv2 || (this._dv2 = new THREE.Vector3()), mood: 'neutral' })
      }
    }
  }

  updateCivilians(dt) {
    for (const c of this.civilians) {
      if (!c.alive) {
        c.vx = 0; c.vz = 0; c.sprinting = false; c.aiming = false
        c.updateVisual(dt, { wind: this.fx.wind })
        continue
      }
      if (c.fleeT > 0) {
        c.fleeT -= dt
        let dx = c.x - c.threat.x, dz = c.z - c.threat.z
        let d = Math.hypot(dx, dz)
        if (d < 0.2) { dx = Math.sin(this.time + c.home.bx); dz = Math.cos(this.time + c.home.bz); d = 1 }
        dx /= d; dz /= d
        c.vx = damp(c.vx, dx * 4.5, 8, dt)
        c.vz = damp(c.vz, dz * 4.5, 8, dt)
        c.x += c.vx * dt; c.z += c.vz * dt
        resolveCircle(c, 0.4, this.colliders, 146)
        c.yaw = dampAngle(c.yaw, Math.atan2(c.vx, c.vz), 10, dt)
        c.sprinting = true; c.aiming = false
        c.updateVisual(dt, { wind: this.fx.wind, vel: this._dv2 || (this._dv2 = new THREE.Vector3()), mood: 'scared' })
        continue
      }
      // Stroll around the sidewalk ring of the home block
      let dx = c.target.x - c.x, dz = c.target.z - c.z
      let d = Math.hypot(dx, dz)
      if (d < 0.35) {
        c.corner = (c.corner + c.dir + 4) % 4
        const next = RING_CORNERS[(c.corner + c.dir + 4) % 4]
        c.target.x = c.home.bx + next[0]
        c.target.z = c.home.bz + next[1]
        dx = c.target.x - c.x; dz = c.target.z - c.z; d = Math.hypot(dx, dz) || 1
      }
      c.vx = damp(c.vx, (dx / d) * c.walkSpeed, 5, dt)
      c.vz = damp(c.vz, (dz / d) * c.walkSpeed, 5, dt)
      c.x += c.vx * dt; c.z += c.vz * dt
      resolveCircle(c, 0.4, this.colliders, 146)
      if (Math.hypot(c.vx, c.vz) > 0.2) c.yaw = dampAngle(c.yaw, Math.atan2(c.vx, c.vz), 5, dt)
      c.sprinting = false; c.aiming = false
      c.updateVisual(dt, { wind: this.fx.wind, vel: this._dv2 || (this._dv2 = new THREE.Vector3()), mood: 'neutral' })
    }
  }

  // ── Mission flow ───────────────────────────────────────────────────────
  _updateTimeline(dt) {
    this.introT += dt
    for (const line of this.introQueue) {
      if (!line.fired && this.introT >= line.at && this.ui.subtitleTimer <= 0.2) {
        line.fired = true
        this.ui.showSubtitle(line.speaker, line.text, line.dur)
      }
    }
  }

  _startClear() {
    if (this.phase !== 'drive') return
    this.phase = 'clear'; this.phaseT = 0
    this._applyPhaseVisuals()
    this.ui.flashMission()
    this.ui.toast('Vipers at the drop — clear them out', 'bad')
    this._queueOrSay('Viper', 'There he is! Take the car, take the case — whatever it takes!', 3.4)
    this.heat = Math.max(this.heat, 3)
    this.ui.setHeat(this.heat)
    this.alertEnemies(38, this.player.x, this.player.z)
  }

  _startCollect() {
    if (this.phase !== 'clear') return
    this.phase = 'collect'; this.phaseT = 0
    this.briefcase.visible = true
    this._applyPhaseVisuals()
    this.ui.flashMission()
    this.audio.pickup()
    this.ui.toast('Drop cleared — briefcase is on the ground', 'good')
    this._queueOrSay('Mara', 'Drop\'s clear. Case is on the ground — grab it and get back to the garage.', 4.6)
    this.heat = clamp(Math.max(this.heat, 4), 0, 5)
    this.ui.setHeat(this.heat)
  }

  _collectBriefcase() {
    if (this.phase !== 'collect' || this.briefcaseCollected) return
    this.briefcaseCollected = true
    this.briefcase.visible = false
    this.phase = 'escape'; this.phaseT = 0
    this._applyPhaseVisuals()
    this.ui.flashMission()
    this.audio.pickup()
    this.ui.toast('Briefcase secured — $25,000 payout pending', 'good')
    this._queueOrSay('Mara', 'Clean. Now bring it home before the heat closes in.', 4.0)
    this.heat = clamp(this.heat + 1, 0, 5)
    this.ui.setHeat(this.heat)
  }

  _completeMission() {
    if (this.phase !== 'escape') return
    this.phase = 'complete'; this.phaseT = 0
    this.money += 25000
    this.moneyTarget = this.money
    this.ui.setMoney(this.money, true)
    this.heat = 0
    this.ui.setHeat(0)
    this.hp = Math.min(this.maxHp, this.hp + 25)
    this.audio.missionPass()
    this.hitFlash = 0.25
    this.ui.banner('MISSION PASSED', 'THE DROP', `$25,000 wired to your account · ${this.kills} takedowns`, { duration: 5.8 })
    this._queueOrSay('Mara', 'Case is clean. The city never forgets a debt, Kane. Enjoy the night.', 4.2)
    this._applyPhaseVisuals()
    this.marker.group.visible = false
  }

  _updateMission(dt) {
    const p = this.player
    let target = null
    if (this.phase === 'drive' || this.phase === 'clear') target = DROP
    else if (this.phase === 'collect') target = CASE_POS
    else if (this.phase === 'escape') target = SAFE
    this.objectiveTarget = target

    if (this.phase === 'drive') {
      if (Math.hypot(p.x - DROP.x, p.z - DROP.z) < 21) this._startClear()
    } else if (this.phase === 'clear') {
      const alive = this.enemies.reduce((n, e) => n + (e.alive ? 1 : 0), 0)
      if (alive === 0) this._startCollect()
    } else if (this.phase === 'escape') {
      if (Math.hypot(p.x - SAFE.x, p.z - SAFE.z) < 8.5) this._completeMission()
    } else if (this.phase === 'complete') {
      this.phaseT += dt
      if (this.phaseT > 6.0) {
        this.phase = 'freeroam'; this.phaseT = 0
        this._applyPhaseVisuals()
        this.ui.toast('Free roam unlocked — the night is yours', 'good')
        this.ui.flashMission()
      }
    }

    // Marker placement
    const showMarker = !!target && this.mode === 'playing'
    this.marker.group.visible = showMarker
    if (showMarker) {
      this.marker.group.position.set(target.x, 0.04, target.z)
      this.marker.update(this.time)
      const mdx = this.camera.position.x - target.x, mdz = this.camera.position.z - target.z
      this.marker.setCameraDistance(Math.hypot(mdx, mdz))
    }
    if (this.briefcase.visible) {
      this.briefcase.rotation.y += dt * 0.5
      this.briefcase.position.y = 0.27 + Math.sin(this.time * 2.1) * 0.045
    }
  }

  // ── Frame update ───────────────────────────────────────────────────────
  _updateWorld(dt) {
    const f = this._focus || (this._focus = { x: 0, z: 0, cameraPos: this.camera.position })
    f.x = this.player.x; f.z = this.player.z; f.cameraPos = this.camera.position
    this.world.update(dt, this.time, f)
    this.fx.update(dt, this.camera, f, this.time)
    if (this.briefcase.visible) {
      // occasional glint on the case
      if (Math.random() < dt * 1.6) {
        this.fx.spawnSparks(this._v1.set(this.briefcase.position.x, this.briefcase.position.y + 0.28, this.briefcase.position.z), 2, { speed: 0.7, color: 0xffe2a8, life: 0.6, gravity: -0.6 })
      }
    }
  }

  _ambientVehicles(dt) {
    for (const v of this.vehicles) {
      if (this.inCar && v === this.playerCar) continue
      v.update(dt, {}, { colliders: this.colliders, fx: null, audio: null, bounds: 146 })
    }
    for (const t of this.traffic) t.update(dt, this.mode === 'attract' ? null : { x: this.player.x, z: this.player.z })
  }

  _attractUpdate(dt) {
    const p = this.player
    p.updateVisual(dt, { wind: this.fx.wind })
    this.updateCivilians(dt)
    this.updateEnemies(dt, true)
    this.heroCar.engineOn = true
    this._ambientVehicles(dt)
    this._attractCamera(dt, !this._attractInit)
    this._attractInit = true
    this._updateWorld(dt)
  }

  _updateDown(dt) {
    this.downTimer -= dt
    const p = this.player
    p.updateVisual(dt, { wind: this.fx.wind, mood: 'dead' })
    this.updateEnemies(dt, true)
    this.updateCivilians(dt)
    this._ambientVehicles(dt)
    // Slow dramatic orbit around the fallen hero
    const ang = this.time * 0.35
    const dx = p.x + Math.sin(ang) * 4.8, dz = p.z + Math.cos(ang) * 4.8
    const k = 1 - Math.exp(-1.5 * dt)
    this.camPos.x += (dx - this.camPos.x) * k
    this.camPos.y += (2.1 - this.camPos.y) * k
    this.camPos.z += (dz - this.camPos.z) * k
    this.camera.position.copy(this.camPos)
    this.camera.lookAt(p.x, p.y + 0.95, p.z)
    this.camera.updateMatrixWorld()
    this._updateWorld(dt)
    this._updateHud(dt, true)
    if (this.downTimer <= 0) this._reviveAtSafehouse()
  }

  update(dt) {
    dt = Math.min(dt, 0.05)
    this.time += dt
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.45)
    this.hitFlash = Math.max(0, this.hitFlash - dt * 7)
    this.fps = this.fps ? this.fps * 0.92 + (1 / Math.max(dt, 0.001)) * 0.08 : 60
    this.audio.update(dt)

    if (this.mode === 'attract') { this._attractUpdate(dt); this.input.endFrame(); return }
    if (this.mode === 'paused') { this.input.endFrame(); return }
    if (this.mode === 'down') { this._updateDown(dt); this.input.endFrame(); return }

    this.playTime += dt
    this.input.aimBlend = this.aimBlend
    if (this.input.isTouch && !this._touchOn) {
      this._touchOn = true
      this.ui.setTouchVisible(true)
      this.input.touch.aim = false
    }
    this._updateTimeline(dt)
    this.updateLook(dt)

    if (this.inCar) this.updateDriving(dt)
    else this.updateOnFoot(dt)

    if (!this.inCar) {
      const p = this.player
      const vel = this._dv || (this._dv = new THREE.Vector3())
      vel.set(p.vx, 0, p.vz)
      p.updateVisual(dt, { wind: this.fx.wind, vel })
    }
    this.updateCamera(dt)
    this._updateCombat(dt)
    this._handleInteract()
    this.updateEnemies(dt)
    this.updateCivilians(dt)
    this._ambientVehicles(dt)
    this._updateMission(dt)
    this._updatePrompt()
    this._updateWorld(dt)
    this._updateHud(dt)
    this.input.endFrame()
  }

  _areaName(x, z) {
    if (z < -92) return 'SOUTH DOCKS'
    if (Math.hypot(x + 32, z + 32) < 34) return 'MEMORIAL PARK'
    if (Math.abs(x) < 38 && Math.abs(z) < 38) return 'NEON MILE'
    if (x > 48 && z > 48) return 'ASHFALL HEIGHTS'
    if (x < -48 && z < -48) return 'THE FOUNDRY'
    return 'ASHFALL DISTRICT'
  }

  _updateHud(dt, down = false) {
    const p = this.player
    const ui = this.ui
    const speedNorm = this.inCar ? clamp(Math.abs(this.playerCar.speedF) / 31, 0, 1) : clamp(Math.hypot(p.vx, p.vz) / 6.8, 0, 1)
    ui.update(dt, {
      hp: this.hp, stamina: this.stamina,
      ammo: this.ammoMag, reserve: this.ammoReserve, reloading: this.reloadT > 0,
      inCar: this.inCar, speedKmh: this.inCar ? Math.abs(this.playerCar.speedF) * 3.6 : 0,
      aiming: this.aimBlend > 0.5 || !!this.input.aiming,
      speedNorm, weaponVisible: !this.inCar, damageFlash: this.damageFlash, fps: this.fps,
    })

    const m = MISSIONS[this.phase] || MISSIONS.freeroam
    let progress = ''
    if (this.phase === 'drive') progress = 'IN TRANSIT'
    else if (this.phase === 'clear') {
      const alive = this.enemies.reduce((n, e) => n + (e.alive ? 1 : 0), 0)
      progress = `${this.enemies.length - alive}/${this.enemies.length} DOWN`
    } else if (this.phase === 'collect') progress = 'CASE UNGUARDED'
    else if (this.phase === 'escape') progress = 'EXTRACTION'
    else if (this.phase === 'complete') progress = '$25,000 EARNED'
    else if (this.phase === 'freeroam') progress = `$${this.money.toLocaleString()} BANKED`
    const distText = this.objectiveTarget ? `${Math.round(Math.hypot(p.x - this.objectiveTarget.x, p.z - this.objectiveTarget.z))} m` : ''
    ui.setMission(m.tag, m.title, m.objective, distText, progress)
    if (!down) this._updatePrompt()

    // Minimap (throttled)
    this._mapT = (this._mapT || 0) - dt
    if (this._mapT <= 0) {
      this._mapT = 0.055
      ui.drawMinimap({
        x: p.x, z: p.z, camYaw: this.camYaw, playerYaw: p.yaw, inCar: this.inCar,
        scale: this.inCar ? 0.6 : 0.82, time: this.time,
        buildings: this.buildings, target: this.objectiveTarget,
        vehicles: this.vehicles.map((v) => ({ x: v.x, z: v.z, player: this.inCar && v === this.playerCar })),
        enemies: this.enemies.map((e) => ({ x: e.x, z: e.z, alive: e.alive, alerted: e.alert })),
        revealEnemies: this.everAlerted && (this.phase === 'clear' || this.phase === 'collect'),
      })
    }

    // Clock + district label
    this._hudT = (this._hudT || 0) - dt
    if (this._hudT <= 0) {
      this._hudT = 0.25
      const totalMin = 137 + Math.floor(this.playTime / 3)
      const hh = Math.floor(totalMin / 60) % 24, mm = totalMin % 60
      const ampm = hh >= 12 ? 'PM' : 'AM'
      const h12 = hh % 12 || 12
      ui.el.time.textContent = `${String(h12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${ampm}`
      ui.el.area.textContent = this._areaName(p.x, p.z)
    }
  }

  render(dt, elapsed) {
    let speedBlur = 0
    if (this.mode === 'playing') {
      if (this.inCar) {
        const sp = clamp(Math.abs(this.playerCar.speedF) / 31, 0, 1)
        if (sp > 0.4) speedBlur = (sp - 0.4) * 0.062
      } else {
        const sp = clamp(Math.hypot(this.player.vx, this.player.vz) / 6.8, 0, 1)
        if (sp > 0.78) speedBlur = (sp - 0.78) * 0.03
      }
    }
    this.post.update(dt, {
      speedBlur,
      damage: this.damageFlash * 0.85,
      flash: this.hitFlash + this.fx.lightningValue * 0.16,
      time: elapsed,
    })
    this.post.render()
  }
}
