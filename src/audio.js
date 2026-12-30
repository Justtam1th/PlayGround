/* =====================================================================
   KUROGANE — procedural WebAudio: ambience, taiko score, combat SFX
   ===================================================================== */
const SCALE = [146.83, 155.56, 174.61, 196.0, 220.0, 233.08, 261.63, 293.66, 311.13, 349.23, 392.0, 440.0];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.intensity = 0;
    this._nextBeat = 0;
    this._beat = 0;
    this._padNodes = [];
    this._loops = [];
  }

  init() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain(); this.master.gain.value = 0.72;
      // gentle master compression so big hits never clip: pre -> comp -> master -> output
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22;
      const pre = ctx.createGain(); pre.gain.value = 1.0;
      pre.connect(comp); comp.connect(this.master); this.master.connect(ctx.destination);
      this.bus = pre;

      this.sfx = ctx.createGain(); this.sfx.gain.value = 0.95; this.sfx.connect(pre);
      this.music = ctx.createGain(); this.music.gain.value = 0.42; this.music.connect(pre);

      // shared noise buffer
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = last * 0.35 + w * 0.65; // slightly pink
        d[i] = last;
      }
      this.noiseBuf = buf;
      this.ready = true;
      this._startAmbience();
      this._nextBeat = ctx.currentTime + 0.4;
    } catch (e) {
      console.warn('[audio] init failed', e);
    }
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.72, this.ctx.currentTime, 0.05); }

  /* ---------------------------------------------------------------- */
  _env(g, t0, a, peak, dur, curve = 2.5) {
    g.gain.cancelScheduledValues(t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }

  _noise({ dur = 0.2, type = 'bandpass', f0 = 1200, f1 = null, q = 1.0, gain = 0.3, attack = 0.005, delay = 0, dest = null, rate = 1 }) {
    if (!this.ready) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = rate;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.Q.value = q;
    flt.frequency.setValueAtTime(f0, t0);
    if (f1) flt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = ctx.createGain(); this._env(g, t0, attack, gain, dur);
    src.connect(flt); flt.connect(g); g.connect(dest || this.sfx);
    src.start(t0, Math.random() * 1.5); src.stop(t0 + dur + 0.05);
  }

  _tone({ type = 'sine', f0 = 200, f1 = null, dur = 0.2, gain = 0.3, attack = 0.005, delay = 0, dest = null, curve = 'exp' }) {
    if (!this.ready) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t0 + dur);
    else if (f1) o.frequency.linearRampToValueAtTime(f1, t0 + dur);
    const g = ctx.createGain(); this._env(g, t0, attack, gain, dur);
    o.connect(g); g.connect(dest || this.sfx);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  _startAmbience() {
    const ctx = this.ctx;
    // wind bed
    const wsrc = ctx.createBufferSource(); wsrc.buffer = this.noiseBuf; wsrc.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.6;
    const wg = ctx.createGain(); wg.gain.value = 0.055;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11;
    const lg = ctx.createGain(); lg.gain.value = 0.03;
    lfo.connect(lg); lg.connect(wg.gain);
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.17;
    const lg2 = ctx.createGain(); lg2.gain.value = 190;
    lfo2.connect(lg2); lg2.connect(wf.frequency);
    wsrc.connect(wf); wf.connect(wg); wg.connect(this.music);
    wsrc.start(); lfo.start(); lfo2.start(); this._loops.push(wsrc, lfo, lfo2);

    // dusk drone pad: D + A, low-passed, slow shimmer
    const padGain = ctx.createGain(); padGain.gain.value = 0.05; padGain.connect(this.music);
    const padFilter = ctx.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 340; padFilter.Q.value = 2.5;
    padFilter.connect(padGain);
    for (const [f, type, det] of [[73.42, 'sawtooth', 4], [110.0, 'triangle', -5], [146.83, 'triangle', 6], [220.0, 'sine', -3]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det;
      const g = ctx.createGain(); g.gain.value = type === 'sawtooth' ? 0.35 : 0.5; o.connect(g); g.connect(padFilter); o.start();
      this._padNodes.push(o);
    }
    // boss layer (tritone growl), silent until intensity 2
    const bossG = ctx.createGain(); bossG.gain.value = 0; bossG.connect(this.music);
    const bossF = ctx.createBiquadFilter(); bossF.type = 'lowpass'; bossF.frequency.value = 260; bossF.connect(bossG);
    for (const [f, t, d] of [[103.83, 'sawtooth', 5], [146.83, 'sawtooth', -7]]) {
      const o = ctx.createOscillator(); o.type = t; o.frequency.value = f; o.detune.value = d; o.connect(bossF); o.start(); this._padNodes.push(o);
    }
    this._bossPad = bossG; this._bossFilter = bossF;
  }

  setIntensity(level) { this.intensity = level; }

  /* ---------------------------------------------------------------- */
  /*  SOUND EFFECTS                                                    */
  /* ---------------------------------------------------------------- */
  ui() { this._tone({ type: 'triangle', f0: 660, f1: 440, dur: 0.09, gain: 0.14 }); this._noise({ dur: 0.06, f0: 3200, q: 2, gain: 0.08 }); }

  swing(heavy = false) {
    if (heavy) {
      this._noise({ dur: 0.34, type: 'bandpass', f0: 340, f1: 1700, q: 1.3, gain: 0.44, attack: 0.04 });
      this._tone({ type: 'sine', f0: 150, f1: 70, dur: 0.24, gain: 0.18 });
    } else {
      this._noise({ dur: 0.19, type: 'bandpass', f0: 900, f1: 3600, q: 1.8, gain: 0.32, attack: 0.025 });
      // faint blade ring
      this._tone({ type: 'triangle', f0: 2050, f1: 1500, dur: 0.16, gain: 0.045, delay: 0.02 });
    }
  }

  hit(heavy = false, crit = false) {
    const t = 0;
    this._tone({ type: 'sine', f0: heavy ? 130 : 170, f1: 42, dur: heavy ? 0.26 : 0.15, gain: heavy ? 0.6 : 0.42 });
    this._noise({ dur: heavy ? 0.20 : 0.11, type: 'bandpass', f0: 1800, f1: 500, q: 0.9, gain: heavy ? 0.5 : 0.36 });
    this._noise({ dur: 0.05, type: 'highpass', f0: 3800, q: 0.7, gain: crit ? 0.32 : 0.2 });
    if (crit) {
      this._tone({ type: 'triangle', f0: 1320, f1: 880, dur: 0.22, gain: 0.10, delay: 0.01 });
      this._tone({ type: 'sine', f0: 80, f1: 34, dur: 0.36, gain: 0.55 });
    }
  }

  clash() {
    this._tone({ type: 'square', f0: 1900, f1: 1300, dur: 0.12, gain: 0.07 });
    this._tone({ type: 'triangle', f0: 2700, f1: 2300, dur: 0.2, gain: 0.07 });
    this._noise({ dur: 0.12, type: 'highpass', f0: 3200, q: 0.8, gain: 0.22 });
  }

  dodge() {
    this._noise({ dur: 0.22, type: 'bandpass', f0: 500, f1: 1900, q: 1.4, gain: 0.24, attack: 0.03 });
  }

  perfectDodge() {
    this._noise({ dur: 0.3, type: 'bandpass', f0: 320, f1: 2800, q: 2.2, gain: 0.3, attack: 0.02 });
    this._tone({ type: 'sine', f0: 1480, f1: 2220, dur: 0.3, gain: 0.09, delay: 0.04 });
  }

  hurt() {
    this._tone({ type: 'sawtooth', f0: 170, f1: 62, dur: 0.24, gain: 0.3 });
    this._noise({ dur: 0.16, type: 'lowpass', f0: 1400, f1: 300, q: 0.8, gain: 0.38 });
    this._tone({ type: 'sine', f0: 92, f1: 40, dur: 0.3, gain: 0.45 });
  }

  playerDeath() {
    this._tone({ type: 'sine', f0: 220, f1: 45, dur: 1.4, gain: 0.5 });
    this._tone({ type: 'sawtooth', f0: 110, f1: 55, dur: 1.2, gain: 0.2 });
    this._noise({ dur: 1.0, type: 'lowpass', f0: 900, f1: 120, q: 0.7, gain: 0.3 });
  }

  elixir() {
    for (let i = 0; i < 3; i++) this._tone({ type: 'sine', f0: 520 + i * 180, f1: 780 + i * 200, dur: 0.18, gain: 0.12, delay: i * 0.07 });
    this._noise({ dur: 0.35, type: 'bandpass', f0: 2400, f1: 1200, q: 1.5, gain: 0.08, delay: 0.1 });
  }

  special() {
    this._noise({ dur: 0.7, type: 'bandpass', f0: 300, f1: 4200, q: 1.2, gain: 0.4, attack: 0.06 });
    this._tone({ type: 'sawtooth', f0: 880, f1: 1760, dur: 0.5, gain: 0.1 });
    this._tone({ type: 'sine', f0: 70, f1: 35, dur: 0.8, gain: 0.5, delay: 0.05 });
    this._noise({ dur: 0.3, type: 'highpass', f0: 3000, q: 0.9, gain: 0.25, delay: 0.15 });
  }

  shuriken() {
    this._noise({ dur: 0.16, type: 'highpass', f0: 2600, f1: 5200, q: 2.5, gain: 0.2, attack: 0.02 });
    this._tone({ type: 'triangle', f0: 1900, f1: 2600, dur: 0.1, gain: 0.05 });
  }

  deflect() {
    this.clash();
    this._tone({ type: 'sine', f0: 2400, f1: 1900, dur: 0.18, gain: 0.1 });
  }

  alert() {
    this._tone({ type: 'sawtooth', f0: 180, f1: 240, dur: 0.28, gain: 0.14, attack: 0.03 });
    this._noise({ dur: 0.25, type: 'bandpass', f0: 900, q: 3, gain: 0.1 });
  }

  bossRoar() {
    this._tone({ type: 'sawtooth', f0: 92, f1: 55, dur: 1.7, gain: 0.5, attack: 0.12 });
    this._tone({ type: 'square', f0: 68, f1: 41, dur: 1.5, gain: 0.22, attack: 0.15 });
    this._noise({ dur: 1.6, type: 'bandpass', f0: 380, f1: 160, q: 0.7, gain: 0.4, attack: 0.15 });
    this._tone({ type: 'sine', f0: 46, f1: 28, dur: 1.9, gain: 0.6, attack: 0.1 });
  }

  bossSlam() {
    this._tone({ type: 'sine', f0: 96, f1: 26, dur: 0.9, gain: 0.85, attack: 0.005 });
    this._noise({ dur: 0.75, type: 'lowpass', f0: 1300, f1: 90, q: 0.7, gain: 0.7 });
    this._noise({ dur: 0.3, type: 'bandpass', f0: 2400, f1: 600, q: 0.9, gain: 0.3, delay: 0.02 });
  }

  bossWhirl() {
    this._noise({ dur: 1.05, type: 'bandpass', f0: 260, f1: 950, q: 1.2, gain: 0.42, attack: 0.12 });
    this._noise({ dur: 0.9, type: 'bandpass', f0: 700, f1: 380, q: 2.0, gain: 0.22, attack: 0.2 });
    this._tone({ type: 'sawtooth', f0: 58, f1: 50, dur: 1.0, gain: 0.2, attack: 0.15 });
  }

  bossHurt() {
    this.clash();
    this._tone({ type: 'sine', f0: 120, f1: 50, dur: 0.2, gain: 0.34 });
  }

  bossDeath() {
    this._tone({ type: 'sine', f0: 110, f1: 24, dur: 2.6, gain: 0.85 });
    this._tone({ type: 'sawtooth', f0: 180, f1: 36, dur: 2.2, gain: 0.3 });
    this._noise({ dur: 2.4, type: 'lowpass', f0: 1800, f1: 60, q: 0.6, gain: 0.6 });
    this._noise({ dur: 1.6, type: 'highpass', f0: 2200, q: 0.7, gain: 0.18, delay: 0.1 });
  }

  victory() {
    const seq = [293.66, 349.23, 440.0, 587.33, 698.46, 880.0];
    seq.forEach((f, i) => this._tone({ type: 'triangle', f0: f, dur: 1.5, gain: 0.14, delay: i * 0.16, attack: 0.02 }));
    this._tone({ type: 'sine', f0: 73.42, dur: 3.2, gain: 0.3, delay: 0.1, attack: 0.4 });
    this._noise({ dur: 2.2, type: 'bandpass', f0: 2600, q: 0.6, gain: 0.08, attack: 0.5 });
  }

  defeat() {
    [220.0, 196.0, 174.61, 146.83].forEach((f, i) => this._tone({ type: 'triangle', f0: f, dur: 1.2, gain: 0.16, delay: i * 0.3, attack: 0.03 }));
    this._tone({ type: 'sine', f0: 55, dur: 2.6, gain: 0.36, attack: 0.3 });
  }

  checkpoint() {
    this._tone({ type: 'sine', f0: 392, dur: 0.5, gain: 0.1 });
    this._tone({ type: 'sine', f0: 587.33, dur: 0.6, gain: 0.09, delay: 0.12 });
  }

  /* ---------------------------------------------------------------- */
  /*  MUSIC — taiko + koto score driven from the game loop             */
  /* ---------------------------------------------------------------- */
  _taiko(when, gain = 0.5, pitch = 1) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(128 * pitch, when); o.frequency.exponentialRampToValueAtTime(46 * pitch, when + 0.22);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.34);
    o.connect(g); g.connect(this.music); o.start(when); o.stop(when + 0.4);
    // stick attack
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(gain * 0.5, when); ng.gain.exponentialRampToValueAtTime(0.0001, when + 0.07);
    s.connect(f); f.connect(ng); ng.connect(this.music); s.start(when, Math.random()); s.stop(when + 0.1);
  }

  _pluck(when, freq, gain = 0.12) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = freq * 2.003;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2600, when); f.frequency.exponentialRampToValueAtTime(480, when + 0.5);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, when + 1.15);
    const g2 = ctx.createGain(); g2.gain.value = 0.18;
    o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(this.music);
    o.start(when); o2.start(when); o.stop(when + 1.2); o2.stop(when + 1.2);
  }

  update() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.12;
    const lvl = this.intensity;
    // boss layer volume
    if (this._bossPad) {
      const target = lvl >= 2 ? 0.2 : 0;
      this._bossPad.gain.setTargetAtTime(target, ctx.currentTime, 0.8);
      this._bossFilter.frequency.setTargetAtTime(lvl >= 2 ? 420 : 200, ctx.currentTime, 0.8);
    }
    if (now < this._nextBeat) return;
    const beatLen = lvl >= 2 ? 0.46 : lvl === 1 ? 0.56 : 0.72;
    const step = this._beat;
    const t = this._nextBeat;
    this._nextBeat += beatLen;
    this._beat++;
    // --- taiko pattern ------------------------------------------------
    const patternCalm = [1, 0, 0, 0, 0, 0, 0.5, 0];
    const patternTown = [1, 0, 0.35, 0.6, 0, 0.3, 0.75, 0];
    const patternBoss = [1, 0.4, 0.7, 0.45, 0.9, 0.4, 0.8, 0.55];
    const pat = lvl >= 2 ? patternBoss : lvl === 1 ? patternTown : patternCalm;
    const v = pat[step % 8];
    if (v > 0) this._taiko(t, 0.32 * v + 0.12, (step % 8 === 0) ? 0.85 : 1.05);
    if (lvl >= 2 && step % 4 === 2) this._taiko(t + beatLen * 0.5, 0.2, 1.3);
    // --- koto melody --------------------------------------------------
    const melodyP = lvl >= 2 ? 0.75 : lvl === 1 ? 0.62 : 0.45;
    if (Math.random() < melodyP) {
      const idx = Math.floor(Math.random() * SCALE.length);
      const f = SCALE[idx] * (Math.random() < 0.25 ? 0.5 : 1);
      this._pluck(t + (Math.random() < 0.3 ? beatLen * 0.5 : 0), f, lvl >= 2 ? 0.075 : 0.1);
      if (Math.random() < 0.3) this._pluck(t + beatLen * 0.5, f * 1.5, 0.055);
    }
  }
}
