import * as THREE from 'three';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _ab = new THREE.Vector3();
const _ap = new THREE.Vector3();

/**
 * Real-time Verlet cloth: pinned top row, structural + shear + bend
 * constraints, wind turbulence, and capsule collisions against the
 * wearer's body so the cloth flows and folds instead of clipping.
 */
export class Cloth {
  constructor(scene, opts) {
    const {
      cols = 10, rows = 14, width = 0.8, height = 1.0, material,
      gravity = -13.5, damping = 0.985, iterations = 5, windStrength = 7.5,
      stiffness = 1.0, groundOffset = 0.03, name = 'cloth',
    } = opts;
    this.cols = cols; this.rows = rows; this.width = width; this.height = height;
    this.gravity = gravity; this.damping = damping; this.iterations = iterations;
    this.windStrength = windStrength; this.stiffness = stiffness; this.groundOffset = groundOffset;
    this.acc = 0; this.time = 0; this.inited = false;
    const n = cols * rows;
    this.n = n;
    this.p = new Array(n); this.prev = new Array(n); this.pinned = new Uint8Array(n);
    for (let i = 0; i < n; i++) { this.p[i] = new THREE.Vector3(); this.prev[i] = new THREE.Vector3(); }
    for (let c = 0; c < cols; c++) this.pinned[c] = 1;

    // constraint lists: [a,b,rest,stiffness]
    this.constraints = [];
    const addC = (a, b, k) => this.constraints.push({ a, b, rest: 0, k });
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (c < cols - 1) addC(i, i + 1, 1.0);            // structural horizontal
      if (r < rows - 1) addC(i, i + cols, 1.0);         // structural vertical
      if (c < cols - 1 && r < rows - 1) {               // shear
        addC(i, i + cols + 1, 0.55); addC(i + 1, i + cols, 0.55);
      }
      if (c < cols - 2) addC(i, i + 2, 0.28);           // bend horizontal
      if (r < rows - 2) addC(i, i + 2 * cols, 0.22);    // bend vertical
    }

    // render geometry
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(n * 2);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      uv[i * 2] = c / (cols - 1);
      uv[i * 2 + 1] = 1 - r / (rows - 1);
    }
    const idx = [];
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;
    this.mesh.name = name;
    scene.add(this.mesh);
    this.geometry = geo;
  }

  /** Initialise particle positions hanging from the supplied top anchors. */
  init(anchors) {
    const { cols, rows, height } = this;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const a = anchors[Math.min(c, anchors.length - 1)];
      const t = r / (rows - 1);
      // slightly fan out and curl at the beginning so it settles naturally
      this.p[i].set(a.x + (c / (cols - 1) - 0.5) * 0.02, a.y - t * height, a.z + Math.sin(t * 2.0) * 0.05);
      this.prev[i].copy(this.p[i]);
    }
    for (const con of this.constraints) con.rest = this.p[con.a].distanceTo(this.p[con.b]);
    this.inited = true;
    this.sync();
  }

  reset(anchors) { this.inited = false; this.init(anchors); }

  /**
   * @param {number} dt frame delta
   * @param {THREE.Vector3[]} anchors world-space anchor points for the top row
   * @param {Array} capsules [{a:Vector3,b:Vector3,r:number,pad?:number}]
   * @param {THREE.Vector3} wind world-space wind acceleration
   * @param {number} groundY floor height under the cloth
   */
  update(dt, anchors, capsules, wind, groundY = 0) {
    if (!this.inited) this.init(anchors);
    this.acc += Math.min(dt, 0.05);
    const step = 1 / 60;
    let steps = 0;
    while (this.acc >= step && steps < 3) {
      this.substep(step, anchors, capsules, wind, groundY);
      this.acc -= step; steps++;
    }
    if (steps === 0) {
      // still pin anchors every frame so fast-moving wearers stay attached
      this.pin(anchors);
    }
    this.sync();
  }

  pin(anchors) {
    const cols = this.cols;
    // move top row smoothly towards the anchors so rotating torsos don't explode the sim
    for (let c = 0; c < cols; c++) {
      const a = anchors[Math.min(c, anchors.length - 1)];
      this.p[c].copy(a);
      this.prev[c].copy(a);
    }
  }

  substep(dt, anchors, capsules, wind, groundY) {
    this.time += dt;
    const g = this.gravity;
    const damp = this.damping;
    const wx = wind.x * this.windStrength, wy = wind.y * this.windStrength, wz = wind.z * this.windStrength;
    const cols = this.cols, rows = this.rows;
    // integrate
    for (let i = cols; i < this.n; i++) {
      const p = this.p[i], pr = this.prev[i];
      const r = (i / cols) | 0, c = i % cols;
      // spatially varying gusting noise
      const gust = 0.72 + 0.28 * Math.sin(this.time * 3.1 + c * 0.9 + r * 0.45) + 0.16 * Math.sin(this.time * 7.3 + r * 0.7 - c * 0.3);
      const fx = wx * gust + Math.sin(this.time * 5.2 + r * 1.3) * 0.6;
      const fy = wy * gust * 0.35;
      const fz = wz * gust + Math.cos(this.time * 4.6 + c * 0.8) * 0.5;
      const vx = (p.x - pr.x) * damp, vy = (p.y - pr.y) * damp, vz = (p.z - pr.z) * damp;
      pr.copy(p);
      p.x += vx + fx * dt * dt;
      p.y += vy + (g + fy) * dt * dt;
      p.z += vz + fz * dt * dt;
    }
    this.pin(anchors);
    // constraints
    const stiff = this.stiffness;
    for (let it = 0; it < this.iterations; it++) {
      for (let k = 0; k < this.constraints.length; k++) {
        const con = this.constraints[k];
        const a = con.a, b = con.b;
        const pa = this.p[a], pb = this.p[b];
        const dx = pb.x - pa.x, dy = pb.y - pa.y, dz = pb.z - pa.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const diff = ((d - con.rest) / d) * 0.5 * con.k * stiff;
        const ox = dx * diff, oy = dy * diff, oz = dz * diff;
        if (!this.pinned[a]) { pa.x += ox; pa.y += oy; pa.z += oz; }
        if (!this.pinned[b]) { pb.x -= ox; pb.y -= oy; pb.z -= oz; }
      }
      this.pin(anchors);
      // collisions against body capsules
      if (capsules && capsules.length) {
        for (let i = cols; i < this.n; i++) {
          const p = this.p[i];
          for (let ci = 0; ci < capsules.length; ci++) {
            const cap = capsules[ci];
            _ab.subVectors(cap.b, cap.a);
            _ap.subVectors(p, cap.a);
            const abLen2 = _ab.lengthSq() || 1e-6;
            let t = _ap.dot(_ab) / abLen2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            _w.copy(cap.a).addScaledVector(_ab, t);
            const dx = p.x - _w.x, dy = p.y - _w.y, dz = p.z - _w.z;
            const r = cap.r + (cap.pad ?? 0.02);
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < r * r) {
              const d = Math.sqrt(d2) || 1e-5;
              const push = (r - d) / d;
              p.x += dx * push; p.y += dy * push; p.z += dz * push;
              // mild friction
              this.prev[i].x += dx * push * 0.15; this.prev[i].z += dz * push * 0.15;
            }
          }
          if (p.y < groundY + this.groundOffset) {
            p.y = groundY + this.groundOffset;
            this.prev[i].y = p.y;
            // ground friction
            this.prev[i].x += (p.x - this.prev[i].x) * 0.35;
            this.prev[i].z += (p.z - this.prev[i].z) * 0.35;
          }
        }
      }
    }
  }

  sync() {
    const arr = this.posAttr.array;
    for (let i = 0; i < this.n; i++) {
      const p = this.p[i];
      arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z;
    }
    this.posAttr.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
  }

  dispose(scene) {
    scene.remove(this.mesh);
    this.geometry.dispose();
  }
}
