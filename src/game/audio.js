// Fully procedural WebAudio soundscape: rainy ambience, city drone, gunfire, engine, impacts.
export class GameAudio {
  constructor() {
    this.ctx = null
    this.started = false
    this.muted = false
    this.master = null
    this.noiseBuf = null
    this.engine = null
    this.thunderTimer = 18
    this.engineTarget = 0
  }

  start() {
    if (this.started) { this.ctx?.resume?.(); return }
    try {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return
      this.ctx = new AC()
      this.started = true
      const ctx = this.ctx
      this.master = ctx.createGain()
      this.master.gain.value = this.muted ? 0 : 0.62
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -16; comp.knee.value = 22; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22
      this.master.connect(comp).connect(ctx.destination)

      // 1 second of white noise for bursts and textures
      const len = ctx.sampleRate
      const buf = ctx.createBuffer(1, len, ctx.sampleRate)
      const d = buf.getChannelData(0)
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
      this.noiseBuf = buf

      // Falling rain: high-passed noise with slow amplitude drift
      this._noiseLoop({ type: 'highpass', freq: 720, q: 0.4, gain: 0.058, extraLowpass: 6800 })
      // Deep wind / city rumble
      this._noiseLoop({ type: 'lowpass', freq: 170, q: 0.6, gain: 0.16, lfoRate: 0.11, lfoDepth: 0.05 })
      // Distant traffic hiss
      this._noiseLoop({ type: 'bandpass', freq: 1400, q: 0.7, gain: 0.016, lfoRate: 0.07, lfoDepth: 0.01 })

      // Dark synth pad drone
      const pad = ctx.createGain(); pad.gain.value = 0.03
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340; lp.Q.value = 1.2
      pad.connect(lp).connect(this.master)
      for (const [f, type, g] of [[55, 'triangle', 0.5], [82.4, 'sine', 0.42], [110.2, 'sawtooth', 0.14], [164.8, 'sine', 0.2]]) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = f
        const og = ctx.createGain(); og.gain.value = g
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05 + Math.random() * 0.05
        const lg = ctx.createGain(); lg.gain.value = g * 0.35
        lfo.connect(lg).connect(og.gain)
        o.connect(og).connect(pad); o.start(); lfo.start()
        o.detune.value = (Math.random() - 0.5) * 9
      }

      // Engine
      const eg = ctx.createGain(); eg.gain.value = 0
      const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 380; ef.Q.value = 1.1
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 46
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 23
      const g1 = ctx.createGain(); g1.gain.value = 0.5
      const g2 = ctx.createGain(); g2.gain.value = 0.32
      o1.connect(g1).connect(ef); o2.connect(g2).connect(ef); ef.connect(eg).connect(this.master)
      o1.start(); o2.start()
      this.engine = { gain: eg, filter: ef, o1, o2, on: false }
    } catch (err) {
      console.warn('Audio unavailable', err)
    }
  }

  _noiseLoop({ type, freq, q = 0.7, gain = 0.05, extraLowpass = 0, lfoRate = 0, lfoDepth = 0 }) {
    const ctx = this.ctx
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q
    const g = ctx.createGain(); g.gain.value = gain
    src.connect(f)
    if (extraLowpass) { const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = extraLowpass; f.connect(f2).connect(g) }
    else f.connect(g)
    g.connect(this.master)
    if (lfoRate > 0) {
      const lfo = ctx.createOscillator(); lfo.frequency.value = lfoRate
      const lg = ctx.createGain(); lg.gain.value = lfoDepth
      lfo.connect(lg).connect(g.gain); lfo.start()
    }
    src.start()
  }

  setMuted(v) {
    this.muted = v
    if (this.master) this.master.gain.setTargetAtTime(v ? 0 : 0.62, this.ctx.currentTime, 0.08)
  }
  toggleMute() { this.setMuted(!this.muted); return this.muted }

  _noiseBurst(dur, { type = 'bandpass', freq = 1200, q = 0.8, gain = 0.5, sweepTo = 0, attack = 0.002, delay = 0 } = {}) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime + delay
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf
    src.playbackRate.value = 0.8 + Math.random() * 0.3
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(30, sweepTo), t + dur)
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05)
  }
  _tone(freq, dur, { type = 'sine', gain = 0.2, to = 0, delay = 0 } = {}) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime + delay
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t)
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur)
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05)
  }

  gunshot(enemy = false) {
    const p = enemy ? 0.75 : 1
    this._noiseBurst(0.19, { type: 'highpass', freq: 650, gain: 0.62 * p, sweepTo: 260 })
    this._noiseBurst(0.24, { type: 'bandpass', freq: 1500, q: 0.5, gain: 0.36 * p, sweepTo: 300 })
    this._tone(150, 0.16, { type: 'triangle', gain: 0.5 * p, to: 42 })
    this._tone(2400, 0.045, { type: 'square', gain: 0.06 * p, to: 700 })
    // short concrete-like tail
    this._noiseBurst(0.5, { type: 'lowpass', freq: 900, gain: 0.11 * p, sweepTo: 180, delay: 0.03 })
  }
  punch() {
    this._tone(120, 0.12, { type: 'sine', gain: 0.55, to: 42 })
    this._noiseBurst(0.08, { type: 'lowpass', freq: 700, gain: 0.35 })
  }
  hit() {
    this._tone(180, 0.08, { type: 'triangle', gain: 0.3, to: 70 })
    this._noiseBurst(0.07, { type: 'bandpass', freq: 1000, q: 1, gain: 0.26 })
  }
  footstep(hard = true) {
    this._noiseBurst(0.075, { type: 'bandpass', freq: hard ? 420 : 900, q: 1.2, gain: 0.12 + Math.random() * 0.05, sweepTo: 180 })
    this._tone(70 + Math.random() * 14, 0.06, { type: 'sine', gain: 0.11, to: 40 })
  }
  jump() { this._noiseBurst(0.09, { type: 'bandpass', freq: 600, gain: 0.1, sweepTo: 1100 }) }
  land() { this._tone(82, 0.14, { type: 'sine', gain: 0.34, to: 36 }); this._noiseBurst(0.12, { type: 'lowpass', freq: 500, gain: 0.2 }) }
  reload() {
    this._noiseBurst(0.05, { type: 'bandpass', freq: 2400, q: 3, gain: 0.24, delay: 0.05 })
    this._noiseBurst(0.06, { type: 'bandpass', freq: 1600, q: 2.4, gain: 0.28, delay: 0.55 })
    this._noiseBurst(0.04, { type: 'bandpass', freq: 3100, q: 3, gain: 0.24, delay: 0.95 })
  }
  dryFire() { this._noiseBurst(0.035, { type: 'bandpass', freq: 2800, q: 4, gain: 0.22 }) }
  pickup() { this._tone(660, 0.16, { type: 'triangle', gain: 0.2 }); this._tone(990, 0.3, { type: 'triangle', gain: 0.2, delay: 0.11 }); this._tone(1320, 0.42, { type: 'sine', gain: 0.14, delay: 0.2 }) }
  missionPass() {
    [392, 523.25, 659.25, 783.99].forEach((f, i) => this._tone(f, 1.4, { type: 'triangle', gain: 0.15, delay: i * 0.13 }))
    this._tone(196, 1.8, { type: 'sawtooth', gain: 0.05, delay: 0.1 })
  }
  missionFail() {
    this._tone(220, 0.5, { type: 'sawtooth', gain: 0.13, to: 165 })
    this._tone(110, 0.9, { type: 'triangle', gain: 0.2, to: 55, delay: 0.28 })
  }
  ui() { this._tone(720, 0.07, { type: 'triangle', gain: 0.12 }); this._tone(1080, 0.1, { type: 'sine', gain: 0.09, delay: 0.05 }) }
  crash() {
    this._noiseBurst(0.3, { type: 'bandpass', freq: 900, q: 0.6, gain: 0.42, sweepTo: 200 })
    this._tone(95, 0.24, { type: 'triangle', gain: 0.35, to: 40 })
  }
  horn() { this._tone(415, 0.45, { type: 'square', gain: 0.14 }); this._tone(523, 0.45, { type: 'square', gain: 0.11 }) }
  thunder() {
    this._noiseBurst(2.6, { type: 'lowpass', freq: 160, q: 0.4, gain: 0.44, attack: 0.25, sweepTo: 42 })
    this._noiseBurst(1.2, { type: 'bandpass', freq: 320, q: 0.5, gain: 0.18, attack: 0.08, delay: 0.1, sweepTo: 90 })
  }

  setEngine(active, speedNorm = 0, throttle = 0) {
    if (!this.engine || !this.ctx) return
    this.engine.on = active
    this.engineTarget = active ? 0.055 + throttle * 0.04 + Math.min(speedNorm, 1) * 0.025 : 0
    const t = this.ctx.currentTime
    const freq = 44 + speedNorm * 118 + throttle * 12
    this.engine.o1.frequency.setTargetAtTime(freq, t, 0.06)
    this.engine.o2.frequency.setTargetAtTime(freq * 0.5, t, 0.06)
    this.engine.filter.frequency.setTargetAtTime(320 + speedNorm * 520 + throttle * 180, t, 0.08)
    this.engine.gain.gain.setTargetAtTime(this.engineTarget, t, 0.09)
  }

  update(dt) {
    if (!this.ctx) return
    this.thunderTimer -= dt
    if (this.thunderTimer <= 0) {
      this.thunderTimer = 22 + Math.random() * 28
      this.thunder()
    }
  }
}
