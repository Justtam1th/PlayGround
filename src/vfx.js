import * as THREE from 'three';

/* =====================================================================
   VFX — pooled particles, weapon trails, shockwaves, telegraphs
   ===================================================================== */

const PARTICLE_VERT = /* glsl */`
  attribute float aSize;
  attribute vec4 aColor;
  varying vec4 vColor;
  uniform float uScale;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.35, -mv.z);
    gl_Position = projectionMatrix * mv;
    vColor = aColor;
  }
`;

const PARTICLE_FRAG = /* glsl */`
  precision highp float;
  varying vec4 vColor;
  uniform float uAdditive;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float a = smoothstep(1.0, 0.0, d);
    a = pow(a, 1.7);
    vec3 rgb = vColor.rgb;
    float alpha = vColor.a * a;
    if (uAdditive > 0.5) gl_FragColor = vec4(rgb * alpha, alpha);
    else gl_FragColor = vec4(rgb, alpha);
  }
`;

class ParticlePool {
  constructor(scene, max, additive) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.siz = new Float32Array(max);
    this.px = new Float32Array(max); this.py = new Float32Array(max); this.pz = new Float32Array(max);
    this.vx = new Float32Array(max); this.vy = new Float32Array(max); this.vz = new Float32Array(max);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.cr = new Float32Array(max); this.cg = new Float32Array(max); this.cb = new Float32Array(max);
    this.a0 = new Float32Array(max);
    this.grav = new Float32Array(max); this.drag = new Float32Array(max); this.fadeIn = new Float32Array(max);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4); this.aCol.setUsage(THREE.DynamicDrawUsage);
    this.aSiz = new THREE.BufferAttribute(this.siz, 1); this.aSiz.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aCol);
    geo.setAttribute('aSize', this.aSiz);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG,
      uniforms: { uScale: { value: 800 }, uAdditive: { value: additive ? 1 : 0 } },
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 14 : 12;
    scene.add(this.points);
  }

  spawn(x, y, z, vx, vy, vz, o) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    const L = o.life ?? 0.6;
    this.life[i] = L; this.maxLife[i] = L;
    this.s0[i] = o.s0 ?? 0.2; this.s1[i] = o.s1 ?? this.s0[i];
    const c = o.color || [1, 0.7, 0.3];
    this.cr[i] = c[0]; this.cg[i] = c[1]; this.cb[i] = c[2];
    this.a0[i] = o.alpha ?? 1;
    this.grav[i] = o.gravity ?? 0; this.drag[i] = o.drag ?? 1.2; this.fadeIn[i] = o.fadeIn ?? 0;
  }

  update(dt) {
    const { px, py, pz, vx, vy, vz, life, maxLife, pos, col, siz, s0, s1, cr, cg, cb, a0, grav, drag, fadeIn } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) { siz[i] = 0; col[i * 4 + 3] = 0; continue; }
      life[i] -= dt;
      if (life[i] <= 0) { siz[i] = 0; col[i * 4 + 3] = 0; continue; }
      const t = 1 - life[i] / maxLife[i];
      const d = Math.exp(-drag[i] * dt);
      vx[i] *= d; vy[i] *= d; vz[i] *= d;
      vy[i] += grav[i] * dt;
      px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
      pos[i * 3] = px[i]; pos[i * 3 + 1] = py[i]; pos[i * 3 + 2] = pz[i];
      siz[i] = s0[i] + (s1[i] - s0[i]) * t;
      let a = (1 - t) * (1 - t) * a0[i];
      if (fadeIn[i] > 0) a *= Math.min(1, t / fadeIn[i]);
      col[i * 4] = cr[i]; col[i * 4 + 1] = cg[i]; col[i * 4 + 2] = cb[i]; col[i * 4 + 3] = a;
    }
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSiz.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ */
/*  Weapon ribbon trail                                                */
/* ------------------------------------------------------------------ */
export class BladeTrail {
  constructor(scene, { color = [1.0, 0.85, 0.6], max = 20, life = 0.22, intensity = 2.2 } = {}) {
    this.max = max; this.life = life; this.color = color; this.intensity = intensity;
    this.samples = [];
    this.pos = new Float32Array(max * 2 * 3);
    this.col = new Float32Array(max * 2 * 4);
    const idx = [];
    for (let i = 0; i < max - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4); this.aCol.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('color', this.aCol);
    geo.setIndex(idx);
    this.mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  clear() { this.samples.length = 0; this.mesh.visible = false; }

  /** @param base, tip world-space THREE.Vector3 copies (cloned internally) */
  push(base, tip, strength = 1) {
    this.samples.unshift({ bx: base.x, by: base.y, bz: base.z, tx: tip.x, ty: tip.y, tz: tip.z, life: this.life, w: strength });
    if (this.samples.length > this.max) this.samples.length = this.max;
  }

  update(dt) {
    const s = this.samples;
    for (let i = s.length - 1; i >= 0; i--) {
      s[i].life -= dt;
      if (s[i].life <= 0) s.splice(i, 1);
    }
    if (s.length < 2) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    const [r, g, b] = this.color;
    for (let i = 0; i < s.length; i++) {
      const q = s[i];
      const k = Math.max(0, q.life / this.life);
      const a = Math.pow(k, 1.6) * 0.92;
      const I = this.intensity * (0.55 + 0.45 * k) * q.w;
      const o = i * 2;
      this.pos[o * 3] = q.bx; this.pos[o * 3 + 1] = q.by; this.pos[o * 3 + 2] = q.bz;
      this.pos[(o + 1) * 3] = q.tx; this.pos[(o + 1) * 3 + 1] = q.ty; this.pos[(o + 1) * 3 + 2] = q.tz;
      // inner edge tinted white-hot, outer edge deep colour
      this.col[o * 4] = r * 0.75 * I; this.col[o * 4 + 1] = g * 0.75 * I; this.col[o * 4 + 2] = b * 0.75 * I; this.col[o * 4 + 3] = a * 0.35;
      this.col[(o + 1) * 4] = r * I; this.col[(o + 1) * 4 + 1] = g * I; this.col[(o + 1) * 4 + 2] = b * I; this.col[(o + 1) * 4 + 3] = a;
    }
    // zero out stale tail to keep geometry clean
    for (let i = s.length; i < this.max; i++) {
      const o = i * 2;
      this.col[o * 4 + 3] = 0; this.col[(o + 1) * 4 + 3] = 0;
    }
    this.mesh.geometry.setDrawRange(0, (s.length - 1) * 6);
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ */
/*  Ground telegraph decal (attack warning)                            */
/* ------------------------------------------------------------------ */
const TELE_VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const TELE_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform vec3 uColor; uniform float uOpacity; uniform float uTime; uniform float uSector;
  void main() {
    vec2 p = vUv - 0.5;
    float r = length(p) * 2.0;
    if (r > 1.0) discard;
    float base = 0.14 + 0.34 * smoothstep(0.15, 1.0, r);
    float ring = smoothstep(0.045, 0.0, abs(fract(r * 3.0 - uTime * 1.5) - 0.5)) * 0.14;
    float edge = smoothstep(0.90, 0.975, r) * smoothstep(1.0, 0.985, r);
    float a = (base + ring + edge * 0.7) * uOpacity;
    gl_FragColor = vec4(uColor * (0.85 + edge * 1.6 + ring), a);
  }
`;

export class Telegraph {
  constructor(scene) {
    this.group = new THREE.Group(); scene.add(this.group); this.group.visible = false;
    const make = (sector) => {
      const geo = new THREE.CircleGeometry(1, 56, sector ? Math.PI / 2 - 1 : 0, sector ? 2 : Math.PI * 2);
      const mat = new THREE.ShaderMaterial({
        vertexShader: TELE_VERT, fragmentShader: TELE_FRAG,
        uniforms: { uColor: { value: new THREE.Color(1.0, 0.32, 0.1) }, uOpacity: { value: 0 }, uTime: { value: 0 }, uSector: { value: sector ? 1 : 0 } },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.renderOrder = 4;
      return m;
    };
    this.sector = make(true);
    this.circle = make(false);
    this.group.add(this.sector, this.circle);
    this.mode = 'sector';
    this.opacity = 0; this.progress = 0; this.time = 0;
  }

  showSector(x, y, z, radius, halfAngle, yaw, color) {
    this.mode = 'sector';
    this.sector.geometry.dispose();
    this.sector.geometry = new THREE.CircleGeometry(radius, 48, Math.PI / 2 - halfAngle, halfAngle * 2);
    this.sector.visible = true; this.circle.visible = false;
    this.sector.material.uniforms.uColor.value.set(color?.[0] ?? 1.0, color?.[1] ?? 0.34, color?.[2] ?? 0.1);
    this.group.position.set(x, y, z); this.group.rotation.set(0, yaw, 0);
    this.group.visible = true; this.progress = 0;
  }

  showCircle(x, y, z, radius, color) {
    this.mode = 'circle';
    this.circle.scale.setScalar(radius);
    this.circle.visible = true; this.sector.visible = false;
    this.circle.material.uniforms.uColor.value.set(color?.[0] ?? 1.0, color?.[1] ?? 0.3, color?.[2] ?? 0.1);
    this.group.position.set(x, y, z); this.group.rotation.set(0, 0, 0);
    this.group.visible = true; this.progress = 0;
  }

  /** seconds since show; `windup` = telegraph lead time to fill and brighten */
  update(dt, windup = 1) {
    if (!this.group.visible) return;
    this.time += dt; this.progress = Math.min(1, this.progress + dt / windup);
    const m = this.mode === 'sector' ? this.sector.material : this.circle.material;
    m.uniforms.uTime.value = this.time;
    m.uniforms.uOpacity.value = (0.45 + 0.55 * this.progress) * (0.8 + 0.2 * Math.sin(this.time * 18));
  }

  hide() { this.group.visible = false; }
}

/* ------------------------------------------------------------------ */
/*  Ember barrier (boss arena seal)                                    */
/* ------------------------------------------------------------------ */
const BARRIER_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform float uTime; uniform float uStrength;
  float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p=p*2.07+7.1; a*=0.5; } return v; }
  void main() {
    float n1 = fbm(vec2(vUv.x * 34.0 + uTime * 0.35, vUv.y * 2.6 - uTime * 1.25));
    float n2 = fbm(vec2(vUv.x * 70.0 - uTime * 0.5, vUv.y * 5.0 - uTime * 2.0) + 9.0);
    float flame = n1 * 0.7 + n2 * 0.45;
    float body = smoothstep(1.02 - flame * 0.55, 0.55 - flame * 0.3, vUv.y * 1.15);
    float baseGlow = smoothstep(0.22, 0.0, vUv.y) * 0.55;
    float a = clamp(body * 0.55 + baseGlow, 0.0, 1.0) * uStrength;
    vec3 col = mix(vec3(0.85, 0.10, 0.03), vec3(2.4, 1.15, 0.32), smoothstep(0.25, 0.85, flame));
    gl_FragColor = vec4(col * a, a * 0.8);
  }
`;
const BARRIER_VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

export function createEmberBarrier(scene, width = 68, height = 4.4, thickness = 1) {
  const geo = new THREE.PlaneGeometry(width, height, 1, 1);
  const mat = new THREE.ShaderMaterial({
    vertexShader: BARRIER_VERT, fragmentShader: BARRIER_FRAG,
    uniforms: { uTime: { value: 0 }, uStrength: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, height / 2, 0);
  mesh.renderOrder = 10; mesh.frustumCulled = false; mesh.visible = false;
  scene.add(mesh);
  return {
    mesh, mat,
    set(x, z) { mesh.position.x = x; mesh.position.z = z; },
    update(dt, time, strength) {
      mat.uniforms.uTime.value = time;
      mat.uniforms.uStrength.value = strength;
      mesh.visible = strength > 0.004;
    },
  };
}

/* ------------------------------------------------------------------ */
/*  VFX facade                                                         */
/* ------------------------------------------------------------------ */
const _v = new THREE.Vector3();

export class VFX {
  constructor(scene) {
    this.scene = scene;
    this.sparks = new ParticlePool(scene, 760, true);
    this.smoke = new ParticlePool(scene, 560, false);
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.82, 1.0, 72);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
      const m = new THREE.Mesh(ringGeo, mat); m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 9;
      scene.add(m);
      this.rings.push({ mesh: m, mat, t: 0, dur: 0.5, r0: 0.5, r1: 4, active: false });
    }
    this.telegraph = new Telegraph(scene);
    this.trails = [];
  }

  addTrail(opts) { const t = new BladeTrail(this.scene, opts); this.trails.push(t); return t; }

  setViewport(heightPx, fovDeg) {
    const s = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
    this.sparks.mat.uniforms.uScale.value = s;
    this.smoke.mat.uniforms.uScale.value = s;
  }

  ring(x, y, z, r0, r1, dur, color = 0xff9a48, opacity = 0.85) {
    const r = this.rings.find(q => !q.active) || this.rings[0];
    r.active = true; r.t = 0; r.dur = dur; r.r0 = r0; r.r1 = r1; r.opacity = opacity;
    r.mesh.position.set(x, y, z); r.mesh.visible = true;
    r.mat.color.set(color); r.mesh.scale.setScalar(r0);
  }

  /** Metal sparks + warm flash */
  hitSparks(pos, dir, power = 1, hue = 0) {
    const n = Math.round(10 + 14 * power);
    const colors = hue === 2 ? [[0.6, 0.9, 1.0], [0.9, 0.98, 1.0]] : [[1.6, 0.85, 0.3], [1.8, 1.15, 0.55], [1.2, 0.45, 0.18]];
    for (let i = 0; i < n; i++) {
      const sp = (2.4 + Math.random() * 6.5) * (0.55 + power * 0.55);
      const dx = (dir.x || 0) + (Math.random() - 0.5) * 1.7;
      const dy = 0.25 + Math.random() * 1.2;
      const dz = (dir.z || 0) + (Math.random() - 0.5) * 1.7;
      const L = Math.hypot(dx, dy, dz) || 1;
      this.sparks.spawn(pos.x, pos.y, pos.z, (dx / L) * sp, (dy / L) * sp, (dz / L) * sp, {
        life: 0.25 + Math.random() * 0.4, s0: 0.10 + Math.random() * 0.09, s1: 0.01,
        color: colors[i % colors.length], gravity: -11, drag: 1.4, alpha: 1.6,
      });
    }
    this.sparks.spawn(pos.x, pos.y, pos.z, 0, 0, 0, { life: 0.12, s0: 1.1 * power + 0.5, s1: 1.8 * power, color: hue === 2 ? [0.7, 0.95, 1.0] : [1.8, 0.95, 0.4], alpha: 1.2, drag: 0 });
  }

  /** Dark ink / blood mist + red glints for enemy strikes */
  inkBurst(pos, dir, power = 1, color = [0.28, 0.03, 0.04]) {
    const n = Math.round(6 + 8 * power);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, sp = 1.2 + Math.random() * 3.4 * power;
      this.smoke.spawn(pos.x + (Math.random() - 0.5) * 0.3, pos.y + (Math.random() - 0.5) * 0.4, pos.z + (Math.random() - 0.5) * 0.3,
        Math.cos(a) * sp + (dir.x || 0) * 1.6, 0.5 + Math.random() * 2.1, Math.sin(a) * sp + (dir.z || 0) * 1.6, {
          life: 0.45 + Math.random() * 0.45, s0: 0.22 + Math.random() * 0.16, s1: 0.85 + Math.random() * 0.5,
          color, alpha: 0.7, gravity: -2.5, drag: 2.6, fadeIn: 0.08,
        });
    }
    for (let i = 0; i < 5 + 5 * power; i++) {
      const a = Math.random() * 6.283, sp = 2 + Math.random() * 4.5;
      this.sparks.spawn(pos.x, pos.y, pos.z, Math.cos(a) * sp, 0.8 + Math.random() * 2.8, Math.sin(a) * sp, {
        life: 0.3 + Math.random() * 0.35, s0: 0.08, s1: 0.01, color: [1.4, 0.25, 0.12], gravity: -9, drag: 1.2, alpha: 1.4,
      });
    }
  }

  dust(pos, count = 6, spread = 0.5, color = [0.62, 0.54, 0.44], up = 0.6) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283, r = Math.random() * spread;
      this.smoke.spawn(pos.x + Math.cos(a) * r, pos.y + 0.08, pos.z + Math.sin(a) * r,
        Math.cos(a) * (0.4 + Math.random() * 1.2), up * (0.3 + Math.random()), Math.sin(a) * (0.4 + Math.random() * 1.2), {
          life: 0.5 + Math.random() * 0.5, s0: 0.22, s1: 0.9 + Math.random() * 0.5, color, alpha: 0.36, gravity: 0.25, drag: 2.2, fadeIn: 0.15,
        });
    }
  }

  embers(pos, count = 12, radius = 0.6, color = [1.8, 0.7, 0.2], up = 2.6) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283, r = Math.random() * radius;
      this.sparks.spawn(pos.x + Math.cos(a) * r, pos.y + Math.random() * 0.5, pos.z + Math.sin(a) * r,
        Math.cos(a) * (0.3 + Math.random() * 1.2), up * (0.3 + Math.random() * 0.9), Math.sin(a) * (0.3 + Math.random() * 1.2), {
          life: 0.6 + Math.random() * 0.9, s0: 0.12 + Math.random() * 0.1, s1: 0.02, color, gravity: 1.2, drag: 0.7, alpha: 1.5,
        });
    }
  }

  healBurst(pos) {
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.283, r = 0.3 + Math.random() * 0.5;
      this.sparks.spawn(pos.x + Math.cos(a) * r, pos.y + Math.random() * 1.2, pos.z + Math.sin(a) * r,
        Math.cos(a) * 0.3, 1.2 + Math.random() * 2.2, Math.sin(a) * 0.3, {
          life: 0.7 + Math.random() * 0.7, s0: 0.14, s1: 0.02, color: [0.6, 1.8, 1.1], gravity: 1.0, drag: 0.9, alpha: 1.3,
        });
    }
    this.ring(pos.x, pos.y + 0.08, pos.z, 0.3, 2.2, 0.6, 0x66ffbb, 0.7);
  }

  soulBurst(pos) {
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * 6.283, r = Math.random() * 0.5;
      this.sparks.spawn(pos.x + Math.cos(a) * r, pos.y + 0.4 + Math.random() * 1.3, pos.z + Math.sin(a) * r,
        Math.cos(a) * 0.5, 1.0 + Math.random() * 2.6, Math.sin(a) * 0.5, {
          life: 0.8 + Math.random() * 1.0, s0: 0.16, s1: 0.02, color: i % 3 ? [1.6, 0.55, 0.22] : [0.75, 0.65, 1.5], gravity: 1.4, drag: 0.8, alpha: 1.5,
        });
    }
  }

  shockwave(pos, radius, color = 0xff8a3a, dur = 0.55) {
    this.ring(pos.x, pos.y + 0.09, pos.z, radius * 0.15, radius, dur, color, 0.95);
    this.ring(pos.x, pos.y + 0.1, pos.z, radius * 0.05, radius * 0.72, dur * 1.25, 0xffdd99, 0.6);
  }

  update(dt, time) {
    this.sparks.update(dt);
    this.smoke.update(dt);
    for (const r of this.rings) {
      if (!r.active) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { r.active = false; r.mesh.visible = false; continue; }
      const e = 1 - Math.pow(1 - k, 2.4);
      r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
      r.mat.opacity = (1 - k) * (1 - k) * r.opacity;
    }
    this.telegraph.update(dt);
    for (const t of this.trails) t.update(dt);
  }

  worldToScreenTrailPoints(weapon, trail, baseY, tipY, curveX, strength, _b, _t) {
    _b.set(0, baseY, 0); _t.set(curveX, tipY, 0);
    weapon.localToWorld(_b); weapon.localToWorld(_t);
    trail.push(_b, _t, strength);
  }
}
