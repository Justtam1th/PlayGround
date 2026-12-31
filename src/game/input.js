// Unified keyboard / mouse / touch input with pointer-lock look and drag fallback.
const KEY_ACTIONS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space'],
  interact: ['KeyE'],
  melee: ['KeyF'],
  reload: ['KeyR'],
  mute: ['KeyM'],
  pause: ['Escape'],
  horn: ['KeyH'],
}

export class Input {
  constructor(canvas) {
    this.canvas = canvas
    this.keys = new Set()
    this.pressedCodes = new Set()
    this.mouse = { dx: 0, dy: 0, wheel: 0, left: false, right: false, leftPressed: false, rightPressed: false, dragging: false }
    this.touch = { mx: 0, my: 0, lookDX: 0, lookDY: 0, fire: false, aim: false, sprint: false }
    this.touchPressed = new Set()
    this.touchHeld = new Set()
    this.locked = false
    this.enabled = false
    this.onEscape = null
    this.onLockLost = null
    this.isTouch = false
    this._dragId = null
    this._dragX = 0
    this._dragY = 0
    this._lockRequested = false
    this._stickPointer = null
    this._lookPointer = null
    this._bind()
  }

  _bind() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return
      // Avoid page scroll on game keys
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && this.enabled) e.preventDefault()
      this.keys.add(e.code)
      this.pressedCodes.add(e.code)
      if (e.code === 'Escape' && this.onEscape) this.onEscape()
    })
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code) })
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.left = false; this.mouse.right = false; this.touch.fire = false; this.touch.aim = false; this.touch.sprint = false })

    document.addEventListener('pointerlockchange', () => {
      const was = this.locked
      this.locked = document.pointerLockElement === this.canvas
      if (was && !this.locked) {
        this.mouse.left = false; this.mouse.right = false
        if (this.onLockLost) this.onLockLost()
      }
    })
    document.addEventListener('pointerlockerror', () => { this.locked = false; this._lockRequested = false })

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return
      if (e.button === 0) {
        this.mouse.left = true; this.mouse.leftPressed = true
        if (!this.locked) {
          // drag-to-look fallback when pointer lock is unavailable
          this.mouse.dragging = true
          this._dragX = e.clientX; this._dragY = e.clientY
        }
      } else if (e.button === 2) {
        this.mouse.right = true; this.mouse.rightPressed = true
        if (!this.locked) this.requestLock()
      }
    })
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) { this.mouse.left = false; this.mouse.dragging = false }
      if (e.button === 2) this.mouse.right = false
    })
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return
      if (this.locked) {
        this.mouse.dx += e.movementX || 0
        this.mouse.dy += e.movementY || 0
      } else if (this.mouse.dragging) {
        const dx = e.clientX - this._dragX, dy = e.clientY - this._dragY
        this._dragX = e.clientX; this._dragY = e.clientY
        this.mouse.dx += dx * 1.35; this.mouse.dy += dy * 1.35
      }
    })
    this.canvas.addEventListener('wheel', (e) => {
      if (!this.enabled) return
      e.preventDefault()
      this.mouse.wheel += Math.sign(e.deltaY)
    }, { passive: false })
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault())

    // ── Touch controls ────────────────────────────────────────────────
    const enableTouch = () => {
      if (this.isTouch) return
      this.isTouch = true
      document.body.classList.add('touch')
      const ui = document.getElementById('touch-ui')
      if (ui && this.enabled) ui.classList.remove('hidden')
    }
    window.addEventListener('touchstart', enableTouch, { passive: true, once: true })

    const stick = document.getElementById('touch-stick')
    const knob = document.getElementById('touch-knob')
    if (stick) {
      const updateStick = (e) => {
        const r = stick.getBoundingClientRect()
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2
        let dx = (e.clientX - cx) / (r.width * 0.36), dy = (e.clientY - cy) / (r.height * 0.36)
        const l = Math.hypot(dx, dy)
        if (l > 1) { dx /= l; dy /= l }
        this.touch.mx = dx; this.touch.my = -dy
        if (knob) knob.style.transform = `translate(${dx * r.width * 0.3}px, ${dy * r.height * 0.3}px)`
      }
      stick.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation()
        this._stickPointer = e.pointerId
        try { stick.setPointerCapture(e.pointerId) } catch {}
        updateStick(e)
      })
      stick.addEventListener('pointermove', (e) => { if (e.pointerId === this._stickPointer) updateStick(e) })
      const endStick = (e) => {
        if (e.pointerId !== this._stickPointer) return
        this._stickPointer = null
        this.touch.mx = 0; this.touch.my = 0
        if (knob) knob.style.transform = 'translate(0px, 0px)'
      }
      stick.addEventListener('pointerup', endStick)
      stick.addEventListener('pointercancel', endStick)
    }
    const look = document.getElementById('touch-look')
    if (look) {
      let lx = 0, ly = 0
      look.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation()
        this._lookPointer = e.pointerId; lx = e.clientX; ly = e.clientY
        try { look.setPointerCapture(e.pointerId) } catch {}
      })
      look.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this._lookPointer) return
        this.touch.lookDX += (e.clientX - lx) * 1.7
        this.touch.lookDY += (e.clientY - ly) * 1.7
        lx = e.clientX; ly = e.clientY
      })
      const endLook = (e) => { if (e.pointerId === this._lookPointer) this._lookPointer = null }
      look.addEventListener('pointerup', endLook)
      look.addEventListener('pointercancel', endLook)
    }
    document.querySelectorAll('.tbtn').forEach((btn) => {
      const action = btn.dataset.touch
      const down = (e) => {
        e.preventDefault(); e.stopPropagation()
        btn.classList.add('active')
        this.touchHeld.add(action)
        this.touchPressed.add(action)
        if (action === 'fire') this.touch.fire = true
        if (action === 'aim') this.touch.aim = !this.touch.aim
        if (action === 'sprint') this.touch.sprint = true
      }
      const up = (e) => {
        e.preventDefault(); e.stopPropagation()
        btn.classList.remove('active')
        this.touchHeld.delete(action)
        if (action === 'fire') this.touch.fire = false
        if (action === 'sprint') this.touch.sprint = false
      }
      btn.addEventListener('pointerdown', down)
      btn.addEventListener('pointerup', up)
      btn.addEventListener('pointercancel', up)
      btn.addEventListener('pointerleave', (e) => { if (e.buttons) up(e) })
    })
  }

  requestLock() {
    if (this.isTouch) return
    this._lockRequested = true
    try {
      const p = this.canvas.requestPointerLock?.()
      if (p && p.catch) p.catch(() => { this._lockRequested = false })
    } catch { this._lockRequested = false }
  }
  releaseLock() {
    try { if (document.pointerLockElement === this.canvas) document.exitPointerLock() } catch {}
  }

  setEnabled(v) {
    this.enabled = v
    if (!v) {
      this.keys.clear(); this.mouse.left = false; this.mouse.right = false; this.mouse.dragging = false
      this.touch.fire = false; this.touch.aim = false; this.touch.sprint = false
      this.touch.mx = 0; this.touch.my = 0
      this.touchHeld.clear()
    }
  }

  isDown(action) {
    const codes = KEY_ACTIONS[action]
    if (codes) for (const c of codes) if (this.keys.has(c)) return true
    if (action === 'sprint') return this.touch.sprint
    return false
  }
  wasPressed(action) {
    const codes = KEY_ACTIONS[action]
    if (codes) for (const c of codes) if (this.pressedCodes.has(c)) return true
    return this.touchPressed.has(action)
  }
  /** Normalized movement axes: x right, y forward. */
  moveAxes() {
    let x = 0, y = 0
    if (this.isDown('forward')) y += 1
    if (this.isDown('back')) y -= 1
    if (this.isDown('right')) x += 1
    if (this.isDown('left')) x -= 1
    x += this.touch.mx; y += this.touch.my
    const l = Math.hypot(x, y)
    if (l > 1) { x /= l; y /= l }
    return { x, y }
  }
  get firing() { return this.mouse.left || this.touch.fire }
  get aiming() { return this.mouse.right || this.touch.aim }
  get firePressed() { return this.mouse.leftPressed || this.touchPressed.has('fire') }
  get aimPressed() { return this.mouse.rightPressed }

  consumeLook() {
    const dx = this.mouse.dx + this.touch.lookDX
    const dy = this.mouse.dy + this.touch.lookDY
    this.touch.lookDX = 0; this.touch.lookDY = 0
    return { dx, dy }
  }
  consumeWheel() { const w = this.mouse.wheel; this.mouse.wheel = 0; return w }

  endFrame() {
    this.mouse.dx = 0; this.mouse.dy = 0; this.mouse.wheel = 0
    this.mouse.leftPressed = false; this.mouse.rightPressed = false
    this.pressedCodes.clear()
    this.touchPressed.clear()
  }
}
