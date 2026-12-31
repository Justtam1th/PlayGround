import { CITY } from '../world/city.js'

const $ = (id) => document.getElementById(id)

function setText(el, v) {
  if (!el) return
  if (el._v !== v) { el._v = v; el.textContent = v }
}

export class UI {
  constructor() {
    this.el = {
      hud: $('hud'), loading: $('loading'), start: $('start'), pause: $('pause'),
      loadBar: $('load-bar'), loadStatus: $('load-status'),
      area: $('hud-area'), time: $('hud-time'), money: $('hud-money'), heat: $('heat-pips'),
      missionBox: $('mission-box'), missionTag: $('mission-tag'), missionTitle: $('mission-title'),
      missionObjective: $('mission-objective'), missionDistance: $('mission-distance'), missionProgress: $('mission-progress'),
      subtitle: $('subtitle'), subtitleSpeaker: $('subtitle-speaker'), subtitleText: $('subtitle-text'),
      hpText: $('hp-text'), hpFill: $('hp-fill'), staminaText: $('stamina-text'), staminaFill: $('stamina-fill'),
      weaponBox: $('weapon-box'), ammoMag: $('ammo-mag'), ammoReserve: $('ammo-reserve'), reloadHint: $('reload-hint'),
      minimap: $('minimap'), minimapN: $('minimap-n'),
      speedo: $('speedo'), speedVal: $('speed-val'), speedFill: $('speed-fill'), speedGear: $('speed-gear'),
      crosshair: $('crosshair'), hitmarker: $('hitmarker'),
      prompt: $('prompt'), promptText: $('prompt-text'),
      banner: $('banner'), bannerKicker: $('banner-kicker'), bannerTitle: $('banner-title'), bannerSub: $('banner-sub'),
      toastStack: $('toast-stack'), damage: $('fx-damage'), touchUI: $('touch-ui'),
      pauseStats: $('pause-stats'), fps: $('fps'),
    }
    this.ctx = this.el.minimap?.getContext('2d') || null
    this.subtitleTimer = 0
    this.bannerTimer = 0
    this.moneyShown = 0
    this.moneyTarget = 0
    this.toasts = []
    this._checkTimer = 0
  }

  setLoading(progress, text) {
    if (this.el.loadBar) this.el.loadBar.style.width = `${Math.round(progress * 100)}%`
    if (text) setText(this.el.loadStatus, text)
  }
  showLoading() { this.el.loading?.classList.remove('hidden'); this.el.start?.classList.add('hidden'); this.el.pause?.classList.add('hidden') }
  hideLoading() { this.el.loading?.classList.add('hidden') }
  showStart() { this.el.start?.classList.remove('hidden'); this.el.hud?.classList.add('hidden') }
  hideStart() { this.el.start?.classList.add('hidden'); this.el.hud?.classList.remove('hidden') }
  showPause(stats = {}) {
    this.el.pause?.classList.remove('hidden')
    if (this.el.pauseStats) {
      this.el.pauseStats.innerHTML = `
        <span><b>$${Math.round(stats.money || 0).toLocaleString()}</b> CASH</span>
        <span><b>${stats.kills || 0}</b> TAKEDOWNS</span>
        <span><b>${(stats.area || 'ASHFALL DISTRICT')}</b></span>`
    }
  }
  hidePause() { this.el.pause?.classList.add('hidden') }
  setTouchVisible(v) { this.el.touchUI?.classList.toggle('hidden', !v) }

  setMoney(v, bump = false) {
    this.moneyTarget = v
    if (bump) { this.el.money?.classList.remove('bump'); void this.el.money?.offsetWidth; this.el.money?.classList.add('bump') }
  }
  setHeat(n) {
    if (!this.el.heat) return
    const pips = this.el.heat.children
    for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < n)
    this.el.heat.classList.toggle('hot', n >= 4)
  }
  setMission(tag, title, objective, distance, progress = '') {
    setText(this.el.missionTag, tag)
    setText(this.el.missionTitle, title)
    setText(this.el.missionObjective, objective)
    setText(this.el.missionDistance, distance)
    setText(this.el.missionProgress, progress)
  }
  flashMission() {
    const b = this.el.missionBox
    if (!b) return
    b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash')
  }
  setPrompt(text, key = 'E') {
    if (!text) { this.el.prompt?.classList.add('hidden'); return }
    this.el.prompt?.classList.remove('hidden')
    const kbd = this.el.prompt?.querySelector('kbd')
    if (kbd) setText(kbd, key)
    setText(this.el.promptText, text)
  }
  showSubtitle(speaker, text, duration = 4.2) {
    if (!this.el.subtitle) return
    setText(this.el.subtitleSpeaker, speaker)
    setText(this.el.subtitleText, text)
    this.el.subtitle.classList.remove('hidden')
    this.subtitleTimer = duration
  }
  toast(text, type = '', duration = 2.6) {
    if (!this.el.toastStack) return
    const d = document.createElement('div')
    d.className = `toast ${type}`
    d.textContent = text
    this.el.toastStack.appendChild(d)
    while (this.el.toastStack.children.length > 5) this.el.toastStack.firstChild.remove()
    setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 420) }, duration * 1000)
  }
  banner(kicker, title, sub = '', { fail = false, duration = 4.6 } = {}) {
    if (!this.el.banner) return
    setText(this.el.bannerKicker, kicker)
    setText(this.el.bannerTitle, title)
    setText(this.el.bannerSub, sub)
    this.el.banner.classList.toggle('fail', fail)
    this.el.banner.classList.remove('hidden')
    this.bannerTimer = duration
  }
  hideBanner() { this.el.banner?.classList.add('hidden'); this.bannerTimer = 0 }

  hitmarker(kill = false) {
    const h = this.el.hitmarker
    if (!h) return
    h.classList.remove('on', 'kill'); void h.offsetWidth
    h.classList.add('on'); if (kill) h.classList.add('kill')
    clearTimeout(this._hitT)
    this._hitT = setTimeout(() => h.classList.remove('on', 'kill'), 160)
  }

  update(dt, data) {
    // Timed messages
    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt
      if (this.subtitleTimer <= 0) this.el.subtitle?.classList.add('hidden')
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt
      if (this.bannerTimer <= 0) this.el.banner?.classList.add('hidden')
    }

    // Money counter easing
    if (Math.abs(this.moneyTarget - this.moneyShown) > 1) {
      this.moneyShown += (this.moneyTarget - this.moneyShown) * Math.min(1, dt * 5)
    } else this.moneyShown = this.moneyTarget
    setText(this.el.money, `$${Math.round(this.moneyShown).toLocaleString()}`)

    const { hp, stamina, ammo, reserve, reloading, inCar, speedKmh, aiming, speedNorm, weaponVisible } = data
    setText(this.el.hpText, String(Math.round(hp)))
    if (this.el.hpFill) this.el.hpFill.style.width = `${Math.max(0, Math.min(100, hp))}%`
    setText(this.el.staminaText, String(Math.round(stamina)))
    if (this.el.staminaFill) this.el.staminaFill.style.width = `${Math.max(0, Math.min(100, stamina))}%`
    setText(this.el.ammoMag, String(ammo))
    setText(this.el.ammoReserve, String(reserve))
    this.el.weaponBox?.classList.toggle('empty', ammo === 0)
    this.el.weaponBox?.classList.toggle('reloading', !!reloading)
    this.el.reloadHint?.classList.toggle('hidden', !reloading)
    this.el.crosshair?.classList.toggle('hidden', inCar || !weaponVisible)
    this.el.crosshair?.classList.toggle('aiming', !!aiming)
    this.el.speedo?.classList.toggle('hidden', !inCar)
    if (inCar) {
      setText(this.el.speedVal, String(Math.round(speedKmh)))
      if (this.el.speedFill) this.el.speedFill.style.width = `${Math.min(100, (speedKmh / 130) * 100)}%`
      setText(this.el.speedGear, speedKmh < 1 ? 'N' : 'D')
    }

    // Damage vignette + low-health pulse
    if (this.el.damage) {
      const low = hp > 0 && hp < 32 && !inCar
      this.el.damage.classList.toggle('low', low)
      if (data.damageFlash > 0.01) this.el.damage.style.opacity = String(Math.min(1, data.damageFlash))
      else if (!low) this.el.damage.style.opacity = '0'
    }

    // FPS readout (toggled with F3)
    if (this._fpsVisible) setText(this.el.fps, `${Math.round(data.fps || 0)} FPS`)
  }

  drawMinimap(state) {
    const ctx = this.ctx
    if (!ctx) return
    const W = 180, H = 180, cx = W / 2, cy = H / 2
    const R = 88
    const scale = state.scale || 0.72
    const px = state.x, pz = state.z
    const a = state.camYaw || 0
    const ca = Math.cos(a), sa = Math.sin(a)
    const sx = (wx, wz) => { const dx = (wx - px) * scale, dz = (wz - pz) * scale; return [cx + dx * ca - dz * sa, cy + dx * sa + dz * ca] }
    ctx.clearRect(0, 0, W, H)
    ctx.save()
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip()
    ctx.fillStyle = '#060a13'; ctx.fillRect(0, 0, W, H)

    // Roads: draw road strips along each grid line
    ctx.strokeStyle = '#1d2636'
    ctx.lineWidth = 9.6 * 2 * scale
    ctx.lineCap = 'butt'
    for (const line of CITY.roadLines) {
      let p0 = sx(line, -150), p1 = sx(line, 150)
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke()
      p0 = sx(-150, line); p1 = sx(150, line)
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke()
    }
    // Road center lines
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 0.7
    for (const line of CITY.roadLines) {
      let p0 = sx(line, -150), p1 = sx(line, 150)
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke()
      p0 = sx(-150, line); p1 = sx(150, line)
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke()
    }
    // Blocks (sidewalk + park tint)
    for (const b of CITY.blockCenters) {
      for (const bz of CITY.blockCenters) {
        const c = sx(b, bz)
        const half = 22 * scale * 1.0
        ctx.save(); ctx.translate(c[0], c[1]); ctx.rotate(a)
        const isPark = b === CITY.parkCenter.x && bz === CITY.parkCenter.z
        ctx.fillStyle = isPark ? '#12251f' : '#151c29'
        ctx.fillRect(-half, -half, half * 2, half * 2)
        ctx.restore()
      }
    }
    // Buildings
    if (state.buildings) {
      for (const b of state.buildings) {
        const c = sx(b.cx, b.cz)
        ctx.save(); ctx.translate(c[0], c[1]); ctx.rotate(a)
        ctx.fillStyle = b.style === 'glass' ? '#24344c' : b.style === 'brick' ? '#31282a' : '#2a3140'
        ctx.fillRect(-b.w / 2 * scale, -b.d / 2 * scale, b.w * scale, b.d * scale)
        ctx.restore()
      }
    }
    // Vehicles
    if (state.vehicles) {
      for (const v of state.vehicles) {
        const p = sx(v.x, v.z)
        ctx.fillStyle = v.player ? '#ffffff' : '#7fd8ff'
        ctx.beginPath(); ctx.arc(p[0], p[1], v.player ? 2.6 : 1.9, 0, Math.PI * 2); ctx.fill()
      }
    }
    // Enemies (alerted or close)
    if (state.enemies) {
      for (const e of state.enemies) {
        if (!e.alive) continue
        if (!e.alerted && !state.revealEnemies) continue
        const p = sx(e.x, e.z)
        const pulse = 2.2 + Math.sin(state.time * 6) * 0.5
        ctx.fillStyle = '#ff4763'
        ctx.beginPath(); ctx.arc(p[0], p[1], pulse, 0, Math.PI * 2); ctx.fill()
      }
    }
    // Objective marker
    if (state.target) {
      const p = sx(state.target.x, state.target.z)
      // Keep marker visible at rim if outside the circle
      const dx = p[0] - cx, dy = p[1] - cy, d = Math.hypot(dx, dy)
      const lim = R - 10
      const fx = d > lim ? cx + dx / d * lim : p[0], fy = d > lim ? cy + dy / d * lim : p[1]
      const pulse = 1 + Math.sin(state.time * 4) * 0.15
      ctx.save(); ctx.translate(fx, fy); ctx.scale(pulse, pulse)
      ctx.fillStyle = '#ff5c3d'; ctx.strokeStyle = '#ffe0d0'; ctx.lineWidth = 1.4
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(6, 0); ctx.lineTo(0, 6); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill(); ctx.stroke()
      ctx.restore()
    }
    // Player arrow (at center when on foot; actual position always in the middle of the map)
    ctx.save(); ctx.translate(cx, cy)
    if (state.inCar) {
      // car heading vs camera: rotate world dir to canvas
      const yaw = state.playerYaw
      const dx = Math.sin(yaw), dz = Math.cos(yaw)
      const vx = dx * ca - dz * sa, vy = dx * sa + dz * ca
      ctx.rotate(Math.atan2(vx, -vy))
    } else {
      const yaw = state.playerYaw
      const dx = Math.sin(yaw), dz = Math.cos(yaw)
      const vx = dx * ca - dz * sa, vy = dx * sa + dz * ca
      ctx.rotate(Math.atan2(vx, -vy))
    }
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.5
    ctx.beginPath(); ctx.moveTo(0, -7.5); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3.2); ctx.lineTo(-5.5, 6); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.restore()
    ctx.restore()

    // North indicator around the ring
    if (this.el.minimapN) {
      const nx = Math.sin(a), ny = -Math.cos(a)
      this.el.minimapN.style.left = `${50 + nx * 40}%`
      this.el.minimapN.style.top = `${50 + ny * 40}%`
      this.el.minimapN.style.transform = 'translate(-50%, -50%)'
    }
  }
}
