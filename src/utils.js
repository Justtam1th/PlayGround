import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/*  Deterministic random + math helpers                                */
/* ------------------------------------------------------------------ */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const smootherstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
export const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));
export const dampAngle = (cur, target, lambda, dt) => {
  let d = ((target - cur + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return cur + d * (1 - Math.exp(-lambda * dt));
};
export const randRange = (rng, a, b) => a + (b - a) * rng();
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];
export function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
export function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}
export function fbm2(x, z, oct = 4) {
  let v = 0, amp = 0.5, fx = x, fz = z;
  for (let i = 0; i < oct; i++) { v += amp * noise2(fx, fz); fx *= 2.03; fz *= 2.01; amp *= 0.5; }
  return v;
}

/* ------------------------------------------------------------------ */
/*  Canvas texture helpers                                             */
/* ------------------------------------------------------------------ */
export function canvasTexture(w, h, draw, { repeat = null, srgb = true, aniso = 8, wrap = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (wrap) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    if (repeat) tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/*  Static geometry batching: turns authored Groups into a handful     */
/*  of merged meshes (one per material) to keep draw calls low.        */
/* ------------------------------------------------------------------ */
export class StaticBatch {
  constructor() { this.buckets = new Map(); this.triangles = 0; this.sourceMeshes = 0; }

  addGeometry(geometry, material, matrix, castShadow = true, receiveShadow = true) {
    if (!geometry || !material) return;
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    // keep only the attributes that every geometry shares
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const uv = g.attributes.uv;
    if (!pos) return;
    const clean = new THREE.BufferGeometry();
    clean.setAttribute('position', pos);
    if (nor) clean.setAttribute('normal', nor);
    else { g.computeVertexNormals(); clean.setAttribute('normal', g.attributes.normal); }
    if (uv) clean.setAttribute('uv', uv);
    else clean.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
    if (matrix) clean.applyMatrix4(matrix);
    const key = `${material.uuid}|${castShadow ? 1 : 0}|${receiveShadow ? 1 : 0}`;
    let bucket = this.buckets.get(key);
    if (!bucket) { bucket = { material, castShadow, receiveShadow, geos: [] }; this.buckets.set(key, bucket); }
    bucket.geos.push(clean);
    this.triangles += pos.count / 3;
    this.sourceMeshes++;
  }

  /** Consume an authored Group; matrixWorld is baked into merged geometry. */
  consume(root) {
    root.updateMatrixWorld(true);
    const meshes = [];
    root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !o.userData.dynamic && !o.userData.noMerge) meshes.push(o); });
    for (const m of meshes) {
      if (Array.isArray(m.material)) {
        // only single-material meshes are merged
        continue;
      }
      this.addGeometry(m.geometry, m.material, m.matrixWorld, m.userData.cast !== false, m.userData.receive !== false);
    }
  }

  build(scene, name = 'static') {
    let n = 0;
    for (const bucket of this.buckets.values()) {
      const merged = mergeGeometryList(bucket.geos);
      if (!merged) continue;
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const mesh = new THREE.Mesh(merged, bucket.material);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      mesh.name = `${name}_${bucket.material.name || n++}`;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
    }
    this.buckets.clear();
  }
}

/** A robust merge that only needs position/normal/uv and silently skips mismatched data. */
export function mergeGeometryList(geos) {
  if (!geos.length) return null;
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let o = 0;
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    pos.set(p.array.subarray(0, p.count * 3), o * 3);
    if (n) nor.set(n.array.subarray(0, n.count * 3), o * 3);
    if (u) uv.set(u.array.subarray(0, u.count * 2), o * 2);
    o += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

/** Helper to create a Mesh quickly and add to parent. */
export function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

/** Cylinder between two points (useful for branches, ropes, beams). */
export function addBeam(parent, mat, a, b, r1 = 0.1, r2 = r1, radial = 6, cast = true) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-5) return null;
  const geo = new THREE.CylinderGeometry(r2, r1, len, radial, 1);
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.userData.cast = cast;
  parent.add(m);
  return m;
}

/* ------------------------------------------------------------------ */
/*  Collision helpers                                                  */
/* ------------------------------------------------------------------ */
export function resolveCircleCollisions(pos, radius, colliders) {
  // pos: Vector3-like {x,z}; returns true if any collision resolved
  let hit = false;
  for (let iter = 0; iter < 3; iter++) {
    for (const c of colliders) {
      if (c.disabled) continue;
      if (c.type === 'circle') {
        const dx = pos.x - c.x, dz = pos.z - c.z;
        const rr = radius + c.r;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 0.0001;
          pos.x = c.x + (dx / d) * rr;
          pos.z = c.z + (dz / d) * rr;
          hit = true;
        }
      } else if (c.type === 'box') {
        const nx = clamp(pos.x, c.minX, c.maxX);
        const nz = clamp(pos.z, c.minZ, c.maxZ);
        let dx = pos.x - nx, dz = pos.z - nz;
        let d2 = dx * dx + dz * dz;
        if (d2 < radius * radius) {
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            pos.x = nx + (dx / d) * radius;
            pos.z = nz + (dz / d) * radius;
          } else {
            // centre inside box — push out via nearest face
            const dl = pos.x - c.minX, dr = c.maxX - pos.x, dt = pos.z - c.minZ, db = c.maxZ - pos.z;
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) pos.x = c.minX - radius;
            else if (m === dr) pos.x = c.maxX + radius;
            else if (m === dt) pos.z = c.minZ - radius;
            else pos.z = c.maxZ + radius;
          }
          hit = true;
        }
      }
    }
  }
  return hit;
}

export function circleHitsAny(x, z, radius, colliders) {
  for (const c of colliders) {
    if (c.disabled) continue;
    if (c.type === 'circle') {
      const dx = x - c.x, dz = z - c.z, rr = radius + c.r;
      if (dx * dx + dz * dz < rr * rr) return true;
    } else {
      const nx = clamp(x, c.minX, c.maxX), nz = clamp(z, c.minZ, c.maxZ);
      const dx = x - nx, dz = z - nz;
      if (dx * dx + dz * dz < radius * radius) return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/*  Small geometry factories                                           */
/* ------------------------------------------------------------------ */
export function makeRoofGeometry(W, D, rise, ridgeLen, cornerLift = 0.3, curve = 1.35, segU = 16, segV = 6) {
  const pos = [], uvs = [], idx = [];
  const rowLen = segU + 1;
  for (const sign of [1, -1]) {
    const base = pos.length / 3;
    for (let v = 0; v <= segV; v++) {
      const t = v / segV;
      for (let u = 0; u <= segU; u++) {
        const uu = u / segU;
        const xTop = lerp(-ridgeLen / 2, ridgeLen / 2, uu);
        const xBot = lerp(-W / 2, W / 2, uu);
        const x = lerp(xTop, xBot, t);
        const z = sign * (D / 2) * t;
        const y = -rise * Math.pow(t, curve) + cornerLift * Math.pow(Math.abs(uu * 2 - 1), 4.0) * Math.pow(t, 2.0);
        pos.push(x, y, z);
        uvs.push(uu * (W / 1.05), t * (D / 1.35));
      }
    }
    for (let v = 0; v < segV; v++) {
      for (let u = 0; u < segU; u++) {
        const a = base + v * rowLen + u, b = a + 1, c = a + rowLen, d = c + 1;
        if (sign > 0) { idx.push(a, c, b, b, c, d); }
        else { idx.push(a, b, c, b, d, c); }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Returns projected screen position {x,y,visible} for a DOM overlay. */
const _v = new THREE.Vector3();
export function projectToScreen(vec3, camera, w, h) {
  _v.copy(vec3).project(camera);
  return { x: (_v.x * 0.5 + 0.5) * w, y: (-_v.y * 0.5 + 0.5) * h, visible: _v.z < 1 && _v.z > -1 };
}
