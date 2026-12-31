import * as THREE from 'three';
import { mulberry32, randRange, addMesh, addBeam, StaticBatch, mergeGeometryList } from './utils.js';
import { G } from './architecture.js';
import { terrainHeight, pathX, groundHeight } from './terrain.js';
import { poissonDiskSampling } from './sampling.js';
import { growLSystem } from './lsystem.js';

const _dummy = new THREE.Object3D();
const _col = new THREE.Color();

/* ================================================================== */
/*  WAVING NOBORI BANNERS (vertex-shader cloth, always on show)       */
/* ================================================================== */
export function buildNobori(scene, mats, timeUniform, o) {
  const { x, z, rotY = 0, mat = 'bannerRed', width = 0.92, height = 2.7, poleH = 5.6, y = terrainHeight(x, z), phase = 0, lean = 0.06 } = o;
  const g = new THREE.Group();
  g.position.set(x, y, z); g.rotation.y = rotY;
  scene.add(g);
  const poleMat = mats.woodDark;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, poleH, 8), poleMat);
  pole.position.y = poleH / 2; pole.rotation.z = -lean; pole.castShadow = true; g.add(pole);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, width + 0.3, 6), poleMat);
  arm.rotation.z = Math.PI / 2; arm.rotation.y = 0;
  arm.position.set(Math.cos(lean) * (width / 2 + 0.14) - poleH * Math.sin(lean), poleH * Math.cos(lean) - 0.22, 0);
  g.add(arm);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mats.roofGold);
  finial.position.set(-Math.sin(lean) * poleH, poleH * Math.cos(lean) + 0.06, 0); g.add(finial);

  // cloth plane hangs from the cross-arm, free edge away from the pole
  const geo = new THREE.PlaneGeometry(width, height, 5, 12);
  geo.translate(width / 2 + 0.03, -height / 2, 0);
  const m = mats[mat].clone();
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uPhase = { value: phase };
    shader.vertexShader = 'uniform float uTime;\nuniform float uPhase;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float wv = clamp(transformed.x / ${width.toFixed(2)}, 0.0, 1.0);
       float wave = sin(uTime * 2.6 + transformed.y * 2.1 + uPhase) * 0.22 + sin(uTime * 4.3 + transformed.y * 4.0 + uPhase * 1.7) * 0.06;
       transformed.z += wave * wv * (0.35 + 0.65 * wv);
       transformed.x -= 0.07 * wv * wv * (0.5 + 0.5 * sin(uTime * 1.4 + uPhase));
       transformed.y += 0.03 * wv * sin(uTime * 2.0 + uPhase * 0.6);`
    );
  };
  m.customProgramCacheKey = () => 'nobori_wave_' + width.toFixed(2);
  const cloth = new THREE.Mesh(geo, m);
  cloth.position.set(Math.cos(lean) * 0.16 + width / 2 * 0 + 0.12, poleH * Math.cos(lean) - 0.26, 0.04);
  cloth.castShadow = false; cloth.frustumCulled = false;
  g.add(cloth);
  return g;
}

/* ================================================================== */
/*  SAKURA TREES — stochastic L-system crowns + instanced blossom      */
/*  Trunk hand-sculpted; every crown is grown by a 3D L-system with    */
/*  weighted production rules so each tree branches differently.       */
/* ================================================================== */
export function buildSakura(scene, batch, mats, blossoms, x, z, { scale = 1, seed = 1, lean = 0 } = {}) {
  const rng = mulberry32(seed * 977 + 13);
  const ground = terrainHeight(x, z);
  const g = new THREE.Group(); g.position.set(x, ground, z);
  const barkMat = mats.bark;
  const start = new THREE.Vector3(0, -0.3, 0);
  const trunkEnd = new THREE.Vector3(lean * 0.9 + (rng() - 0.5) * 0.25, 2.9 * scale, (rng() - 0.5) * 0.3);
  addBeam(g, barkMat, start, trunkEnd, 0.46 * scale, 0.3 * scale, 8, true);
  // root flares
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rng() * 0.5;
    const p0 = new THREE.Vector3(Math.cos(a) * 0.1, 0.45 * scale, Math.sin(a) * 0.1);
    const p1 = new THREE.Vector3(Math.cos(a) * 0.95 * scale, -0.15, Math.sin(a) * 0.95 * scale);
    addBeam(g, barkMat, p0, p1, 0.2 * scale, 0.08 * scale, 6, false);
  }

  /* ---- L-system crown ------------------------------------------- */
  // Axiom opens three boughs and a leader; each rule draws a tapered
  // segment then forks into two or three daughter boughs.
  const ls = growLSystem({
    axiom: '[+A][-A][/^A]A',
    rules: {
      A: [
        [0.36, 'F[+A][-A]'],
        [0.34, 'F[+A][-A][/^A]'],
        [0.30, 'F[+A][-A][&A]'],
      ],
    },
    iterations: 5,
    start: trunkEnd,
    dir: new THREE.Vector3(0, 1, 0),
    length: 1.02 * scale,
    radius: 0.22 * scale,
    lengthDecay: 0.75,
    radiusDecay: 0.71,
    angle: 0.52,
    angleJitter: 0.5,
    jitter: 0.2,
    tropism: new THREE.Vector3(lean * 0.35, 0.55, 0),
    tropismStrength: 0.055,
    minRadius: 0.013,
    tipGen: 5,
    rng,
    maxSegments: 420,
  });
  for (const s of ls.segments) addBeam(g, barkMat, s.a, s.b, s.r0, s.r1, s.r0 > 0.075 * scale ? 6 : 4, s.r0 > 0.04 * scale);

  /* ---- blossom clusters at L-system tips ------------------------ */
  for (const tip of ls.tips) {
    const n = 2 + (rng() < 0.45 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const p = tip.p.clone().add(new THREE.Vector3((rng() - 0.5) * 1.15, (rng() - 0.5) * 0.85 + 0.15, (rng() - 0.5) * 1.15));
      blossoms.push({ p: new THREE.Vector3(x + p.x, ground + p.y, z + p.z), s: (0.58 + rng() * 0.62) * scale, ry: rng() * 6.28, tone: rng() });
    }
  }
  // dome filler — Poisson-disk sampled so the crown has even volume
  const cc = new THREE.Vector3(lean * 0.5 + (rng() - 0.5) * 0.3, 5.15 * scale, 0);
  const rx = 3.35 * scale, rz = 3.1 * scale;
  const fillerPts = poissonDiskSampling({
    x0: cc.x - rx, x1: cc.x + rx, z0: cc.z - rz, z1: cc.z + rz,
    radius: 0.68 * scale, k: 10, rng, maxPoints: 46,
    reject: (px, pz) => {
      const ux = (px - cc.x) / rx, uz = (pz - cc.z) / rz;
      return ux * ux + uz * uz > 1;
    },
  });
  for (const [fx, fz] of fillerPts) {
    const ux = (fx - cc.x) / rx, uz = (fz - cc.z) / rz;
    const dome = 1 - (ux * ux + uz * uz);
    const fy = cc.y + dome * 0.9 * scale + (rng() - 0.5) * 1.5 * scale;
    blossoms.push({ p: new THREE.Vector3(x + fx, ground + fy, z + fz), s: (0.55 + rng() * 0.58) * scale, ry: rng() * 6.28, tone: rng() });
  }
  batch.consume(g);
}

/* ================================================================== */
/*  JAPANESE BLACK PINE — sculpted pads                               */
/* ================================================================== */
export function buildPine(scene, batch, mats, pads, x, z, { scale = 1, seed = 1 } = {}) {
  const rng = mulberry32(seed * 613 + 5);
  const ground = terrainHeight(x, z);
  const g = new THREE.Group(); g.position.set(x, ground, z);
  const bark = mats.barkDark;
  // leaning, kinked trunk
  let p = new THREE.Vector3(0, -0.25, 0);
  let rad = 0.34 * scale;
  const bendX = (rng() - 0.5) * 1.6, bendZ = (rng() - 0.5) * 1.2;
  const pts = [];
  for (let i = 0; i < 5; i++) {
    const t = (i + 1) / 5;
    const np = new THREE.Vector3(bendX * t * t + (rng() - 0.5) * 0.35, t * 4.6 * scale, bendZ * t * t + (rng() - 0.5) * 0.35);
    addBeam(g, bark, p, np, rad, rad * 0.8, 7, true);
    pts.push(np); p = np; rad *= 0.8;
  }
  function pad(pos, r) {
    pads.push({ p: new THREE.Vector3(x + pos.x, ground + pos.y, z + pos.z), s: new THREE.Vector3(r, r * (0.3 + rng() * 0.1), r * (0.82 + rng() * 0.2)), ry: rng() * 6.28, tone: rng() });
  }
  // horizontal cloud-pruned branches
  const levels = [pts[2], pts[3], pts[4]];
  for (let l = 0; l < levels.length; l++) {
    const base = levels[l];
    const n = 2 + (l === 1 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const a = rng() * Math.PI * 2;
      const len = (1.5 + rng() * 1.2) * scale * (1.0 - l * 0.12);
      const end = base.clone().add(new THREE.Vector3(Math.cos(a) * len, 0.25 + rng() * 0.4, Math.sin(a) * len));
      addBeam(g, bark, base, end, rad * 0.5, rad * 0.18, 5, true);
      pad(end.clone().add(new THREE.Vector3(0, 0.3 * scale, 0)), (1.15 + rng() * 0.55) * scale);
      pad(base.clone().lerp(end, 0.55).add(new THREE.Vector3(0, 0.45 * scale, 0)), (0.9 + rng() * 0.4) * scale);
    }
  }
  pad(pts[4].clone().add(new THREE.Vector3(0, 0.5 * scale, 0)), 1.5 * scale);
  pad(pts[4].clone().add(new THREE.Vector3(0.6, 0.2, 0.3)), 1.05 * scale);
  batch.consume(g);
}

/* ================================================================== */
/*  INSTANCED CANOPY BUILDS                                            */
/* ================================================================== */
/** Three crossed alpha-cut quads = a volumetric blossom puff when instanced. */
function makeBlossomClusterGeo(half = 0.72) {
  const pos = [], uv = [], nor = [], idx = [];
  let v = 0;
  const quads = [
    { ry: 0.0, rx: 0.0 },
    { ry: Math.PI / 3, rx: 0.42 },
    { ry: -Math.PI / 3, rx: -0.36 },
  ];
  for (const q of quads) {
    const c = Math.cos(q.ry), s = Math.sin(q.ry), cx = Math.cos(q.rx), sx = Math.sin(q.rx);
    const corners = [[-half, -half], [half, -half], [half, half], [-half, half]];
    for (const [lx, ly] of corners) {
      const py = ly * cx, pz0 = ly * sx;
      const px = lx * c + pz0 * s;
      const pz = -lx * s + pz0 * c;
      pos.push(px, py, pz);
      uv.push(lx / (2 * half) + 0.5, ly / (2 * half) + 0.5);
      nor.push(px * 0.4, 0.85, pz * 0.4);
    }
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    v += 4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.normalizeNormals();
  return g;
}

export function buildCanopyInstances(scene, blossoms, pads, mats) {
  // --- sakura blossoms: alpha-cut flower clusters on crossed cards ----
  const bGeo = makeBlossomClusterGeo(0.72);
  const bMat = new THREE.MeshStandardMaterial({
    map: mats?.tex?.blossomCard || null,
    color: 0xffffff, roughness: 0.9, metalness: 0,
    alphaTest: mats?.tex?.blossomCard ? 0.34 : 0,
    side: THREE.DoubleSide,
    emissive: 0x3d1524, emissiveIntensity: 0.16, envMapIntensity: 0.35,
  });
  bMat.name = 'sakura_blossom';
  const bm = new THREE.InstancedMesh(bGeo, bMat, blossoms.length);
  // near-white tints keep the painted petals readable while adding variety
  const palette = [0xffffff, 0xfff1f6, 0xffe4ee, 0xffd7e5, 0xfff6fa, 0xffcfe0].map((h) => new THREE.Color(h));
  blossoms.forEach((b, i) => {
    _dummy.position.copy(b.p); _dummy.rotation.set(b.ry * 0.3, b.ry, b.ry * 0.2);
    _dummy.scale.setScalar(b.s); _dummy.updateMatrix(); bm.setMatrixAt(i, _dummy.matrix);
    _col.copy(palette[Math.floor(b.tone * palette.length) % palette.length]);
    _col.offsetHSL(0, 0, 0.02 * Math.sin(i * 1.3));
    bm.setColorAt(i, _col);
  });
  bm.castShadow = true; bm.receiveShadow = false;
  bm.name = 'sakura_blossoms (instanced)';
  bm.instanceMatrix.needsUpdate = true; if (bm.instanceColor) bm.instanceColor.needsUpdate = true;
  scene.add(bm);

  // --- pine pads ---
  const pGeo = new THREE.IcosahedronGeometry(1, 1);
  const pp = pGeo.attributes.position; const rng2 = mulberry32(313);
  for (let i = 0; i < pp.count; i++) { const k = 0.86 + rng2() * 0.28; pp.setXYZ(i, pp.getX(i) * k, pp.getY(i) * k, pp.getZ(i) * k); }
  pGeo.computeVertexNormals();
  const pMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0, flatShading: true, emissive: 0x0a150a, emissiveIntensity: 0.4 });
  pMat.name = 'pine_needles';
  const pm = new THREE.InstancedMesh(pGeo, pMat, pads.length);
  const greens = [0x2f4a2c, 0x3a5a33, 0x284225, 0x45653a, 0x314e30].map((h) => new THREE.Color(h));
  pads.forEach((p, i) => {
    _dummy.position.copy(p.p); _dummy.rotation.set(0, p.ry, 0); _dummy.scale.copy(p.s); _dummy.updateMatrix();
    pm.setMatrixAt(i, _dummy.matrix); _col.copy(greens[Math.floor(p.tone * greens.length) % greens.length]); pm.setColorAt(i, _col);
  });
  pm.castShadow = true; pm.receiveShadow = false;
  pm.name = 'pine_pads (instanced)';
  scene.add(pm);
  return { sakuraCount: blossoms.length, pineCount: pads.length };
}

/* ================================================================== */
/*  INSTANCED GRASS, BAMBOO, ROCKS                                     */
/* ================================================================== */
function makeGrassGeometry() {
  const pos = [], uv = [], idx = [], nor = [];
  let v = 0;
  const blades = [[0, 1], [Math.PI / 3, 0.88], [2 * Math.PI / 3, 0.8]];
  const segs = 3, h = 1.0, bw = 0.055;
  for (const [ang, hs] of blades) {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    let prevL = -1, prevR = -1;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const yy = t * h * hs;
      const bendX = Math.pow(t, 2.0) * 0.22;
      const w = bw * (1 - t * 0.88);
      const lx = -w * ca, lz = -w * sa, rx = w * ca, rz = w * sa;
      pos.push(lx + bendX, yy, lz); pos.push(rx + bendX, yy, rz);
      nor.push(0, 1, 0, 0, 1, 0);
      uv.push(0, t, 1, t);
      if (i > 0) {
        const a = v - 2, b = v - 1, c = v, d = v + 1;
        idx.push(a, c, b, b, c, d);
      }
      v += 2;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export function buildGrass(scene, timeUniform, count = 3200) {
  const rng = mulberry32(5150);
  const geo = makeGrassGeometry();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  mat.name = 'grass_wind';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
         float wx = instanceMatrix[3].x; float wz = instanceMatrix[3].z;
         float bend = position.y * position.y;
         transformed.x += (sin(uTime * 1.75 + wx * 0.38 + wz * 0.27) * 0.30 + sin(uTime * 3.4 + wx * 0.9) * 0.06) * bend;
         transformed.z += cos(uTime * 1.35 + wx * 0.24 + wz * 0.33) * 0.20 * bend;
       #endif`
    );
  };
  mat.customProgramCacheKey = () => 'grass_wind';
  const im = new THREE.InstancedMesh(geo, mat, count);
  im.name = 'grass (instanced)';
  im.receiveShadow = true; im.castShadow = false;
  const palette = [0x728446, 0x8b8c4e, 0x5c7039, 0xa08a51, 0x667c40, 0x969455].map((h) => new THREE.Color(h));
  // Blue-noise (Poisson disk) distribution: even coverage without clumps,
  // denser near the path shoulders and thinning out on the far slopes.
  const candidates = poissonDiskSampling({
    x0: -42, z0: 16.5, x1: 42, z1: 108, radius: 0.58, k: 12, rng, maxPoints: 9200,
    reject: (x, z) => {
      const dp = Math.abs(x - pathX(Math.min(z, 98)));
      if (dp < 2.75) return true; // keep the stone path clear
      if (z < 21 && Math.abs(x) < 35.5) return true; // town floor
      return false;
    },
  });
  let n = 0;
  for (const [x, z] of candidates) {
    if (n >= count) break;
    const dp = Math.abs(x - pathX(Math.min(z, 98)));
    // density falloff: lush at the path edge, sparser into the hills
    const density = dp < 6 ? 0.92 : dp < 13 ? 0.58 : 0.34;
    if (rng() > density) continue;
    const y = terrainHeight(x, z);
    _dummy.position.set(x, y + 0.01, z);
    _dummy.rotation.set(0, rng() * 6.28, 0);
    const s = 0.5 + rng() * 0.95;
    _dummy.scale.set(0.8 + rng() * 0.6, s, 0.8 + rng() * 0.6);
    _dummy.updateMatrix(); im.setMatrixAt(n, _dummy.matrix);
    _col.copy(palette[Math.floor(rng() * palette.length)]).offsetHSL((rng() - 0.5) * 0.03, 0, (rng() - 0.5) * 0.08);
    im.setColorAt(n, _col);
    n++;
  }
  im.count = n;
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  scene.add(im);
  return im;
}

export function buildBamboo(scene, count = 126) {
  const rng = mulberry32(8181);
  const clusters = [
    [-31, 80], [-35, 62], [-29, 45], [-37, 32], [32, 74], [36, 56], [30, 39], [38, 24], [-22, 97], [24, 97], [-41, 12], [41, 8],
  ];
  const stemGeo = new THREE.CylinderGeometry(0.07, 0.1, 1, 6); stemGeo.translate(0, 0.5, 0);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0 });
  stemMat.name = 'bamboo_stems';
  const im = new THREE.InstancedMesh(stemGeo, stemMat, count);
  const leafGeo = new THREE.ConeGeometry(0.44, 1.15, 5); leafGeo.translate(0, 0.57, 0);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  leafMat.name = 'bamboo_leaves';
  const lm = new THREE.InstancedMesh(leafGeo, leafMat, count * 3);
  const cols = [0x5f7c3e, 0x708b46, 0x4f6d37, 0x7c924d].map((h) => new THREE.Color(h));
  const leafCols = [0x6e8c40, 0x89a04b, 0x577638, 0x95a650].map((h) => new THREE.Color(h));
  let n = 0, li = 0;
  for (const [cx, cz] of clusters) {
    const k = Math.ceil(count / clusters.length);
    for (let i = 0; i < k && n < count; i++) {
      const x = cx + (rng() - 0.5) * 4.6, z = cz + (rng() - 0.5) * 5.2;
      const y = terrainHeight(x, z);
      const h = 6.0 + rng() * 5.0;
      const tiltX = (rng() - 0.5) * 0.16, tiltZ = (rng() - 0.5) * 0.16;
      _dummy.position.set(x, y, z); _dummy.rotation.set(tiltX, rng() * 6.28, tiltZ);
      _dummy.scale.set(0.75 + rng() * 0.6, h, 0.75 + rng() * 0.6); _dummy.updateMatrix();
      im.setMatrixAt(n, _dummy.matrix); _col.copy(cols[Math.floor(rng() * cols.length)]); im.setColorAt(n, _col);
      // leafy tufts near the top
      for (let t = 0; t < 3; t++) {
        const tt = 0.72 + t * 0.1 + rng() * 0.06;
        _dummy.position.set(x + Math.sin(tiltZ) * h * tt + (rng() - 0.5) * 0.5, y + h * tt, z - Math.sin(tiltX) * h * tt + (rng() - 0.5) * 0.5);
        _dummy.rotation.set((rng() - 0.5) * 1.0, rng() * 6.28, (rng() - 0.5) * 1.0);
        _dummy.scale.setScalar(0.75 + rng() * 0.7); _dummy.updateMatrix();
        lm.setMatrixAt(li, _dummy.matrix); _col.copy(leafCols[Math.floor(rng() * leafCols.length)]); lm.setColorAt(li, _col); li++;
      }
      n++;
    }
  }
  im.count = n; lm.count = li;
  im.castShadow = false; im.receiveShadow = true; lm.castShadow = false;
  im.instanceMatrix.needsUpdate = true; lm.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true; if (lm.instanceColor) lm.instanceColor.needsUpdate = true;
  im.name = 'bamboo (instanced)'; lm.name = 'bamboo leaves (instanced)';
  scene.add(im, lm);
}

export function buildRocks(scene, count = 170) {
  const rng = mulberry32(2024);
  const geo = new THREE.IcosahedronGeometry(0.8, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.82 + rng() * 0.4;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.72, p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, flatShading: true });
  mat.name = 'rocks';
  const im = new THREE.InstancedMesh(geo, mat, count);
  const cols = [0x79766f, 0x65625d, 0x8a857c, 0x6f735f, 0x585650, 0x777162].map((h) => new THREE.Color(h));
  // Poisson-disk scatter for boulders and scree along the hillside
  const candidates = poissonDiskSampling({
    x0: -42, z0: 19, x1: 42, z1: 104, radius: 1.35, k: 14, rng, maxPoints: 920,
    reject: (x, z) => {
      if (Math.abs(x - pathX(Math.min(z, 98))) < 3.1) return true;
      if (z < 21 && Math.abs(x) < 35) return true;
      return false;
    },
  });
  let n = 0;
  for (const [x, z] of candidates) {
    if (n >= count) break;
    const nearPath = Math.abs(x - pathX(Math.min(z, 98))) < 8;
    if (!nearPath && rng() < 0.4) continue;
    const y = terrainHeight(x, z);
    const s = 0.25 + rng() * (nearPath ? 0.6 : 1.45);
    _dummy.position.set(x, y + s * 0.15, z);
    _dummy.rotation.set(rng() * 0.7, rng() * 6.28, rng() * 0.7);
    _dummy.scale.set(s * (0.8 + rng() * 0.6), s * (0.6 + rng() * 0.55), s * (0.8 + rng() * 0.5));
    _dummy.updateMatrix(); im.setMatrixAt(n, _dummy.matrix);
    _col.copy(cols[Math.floor(rng() * cols.length)]); im.setColorAt(n, _col); n++;
  }
  im.count = n; im.castShadow = true; im.receiveShadow = true;
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.name = 'rocks (instanced)';
  scene.add(im);
}

/* ================================================================== */
/*  PETALS — CPU-animated instanced sakura snow                        */
/* ================================================================== */
export function createPetals(scene, mats, count = 360) {
  const rng = mulberry32(777);
  const geo = new THREE.PlaneGeometry(0.105, 0.075);
  const mat = new THREE.MeshBasicMaterial({ map: mats.tex.petal, transparent: true, alphaTest: 0.22, side: THREE.DoubleSide, depthWrite: false, color: 0xffe4ee });
  mat.name = 'petals';
  const im = new THREE.InstancedMesh(geo, mat, count);
  im.frustumCulled = false; im.renderOrder = 6; im.name = 'petals (instanced)';
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const state = [];
  for (let i = 0; i < count; i++) {
    state.push({
      x: (rng() - 0.5) * 54, y: rng() * 15, z: (rng() - 0.5) * 54,
      rx: rng() * 6.28, ry: rng() * 6.28, rz: rng() * 6.28,
      sx: (rng() - 0.5) * 3.2, sy: (rng() - 0.5) * 2.2, sz: (rng() - 0.5) * 3.0,
      fall: 0.55 + rng() * 0.8, drift: 0.25 + rng() * 0.55, ph: rng() * 6.28, s: 0.7 + rng() * 0.8,
    });
  }
  scene.add(im);
  const center = new THREE.Vector3();
  function update(dt, time, focus) {
    center.set(focus.x, focus.y, focus.z);
    for (let i = 0; i < count; i++) {
      const p = state[i];
      p.y -= p.fall * dt;
      p.x += (Math.sin(time * 0.7 + p.ph) * 0.8 + 1.05 + 0.35 * Math.sin(time * 0.21 + p.ph * 0.3)) * dt;
      p.z += (Math.cos(time * 0.55 + p.ph * 1.3) * 0.6 - 0.32) * dt;
      p.rx += p.sx * dt; p.ry += p.sy * dt; p.rz += p.sz * dt;
      // wrap relative to the camera focus
      let rx = p.x - center.x, rz = p.z - center.z, ry = p.y - (center.y - 2.5);
      if (rx > 27) p.x -= 54; else if (rx < -27) p.x += 54;
      if (rz > 27) p.z -= 54; else if (rz < -27) p.z += 54;
      if (ry < 0) p.y += 16; else if (ry > 17) p.y -= 16;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, p.rz);
      _dummy.scale.setScalar(p.s);
      _dummy.updateMatrix();
      im.setMatrixAt(i, _dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
  }
  return { im, update };
}

/* ================================================================== */
/*  AUTUMN LEAVES — tumbling maple leaves caught in the updraft        */
/* ================================================================== */
export function createLeafParticles(scene, mats, count = 160) {
  const rng = mulberry32(4242);
  const geo = new THREE.PlaneGeometry(0.24, 0.24);
  const mat = new THREE.MeshBasicMaterial({
    map: mats.tex.leaf, color: 0xffffff, transparent: true, alphaTest: 0.28,
    side: THREE.DoubleSide, depthWrite: false,
  });
  mat.name = 'autumn_leaves';
  const im = new THREE.InstancedMesh(geo, mat, count);
  im.frustumCulled = false; im.renderOrder = 6; im.name = 'leaves (instanced)';
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const palette = [0xe7b25a, 0xd07a34, 0xb9482a, 0xc99a3e, 0x9a4a26, 0xe2c05a, 0xc26a2e].map((h) => new THREE.Color(h));
  const state = [];
  for (let i = 0; i < count; i++) {
    state.push({
      x: (rng() - 0.5) * 62, y: 0.4 + rng() * 14, z: (rng() - 0.5) * 62,
      rx: rng() * 6.28, ry: rng() * 6.28, rz: rng() * 6.28,
      sx: (rng() - 0.5) * 4.6, sy: (rng() - 0.5) * 3.2, sz: (rng() - 0.5) * 4.2,
      fall: 0.42 + rng() * 0.55, gust: 0.8 + rng() * 1.6, ph: rng() * 6.28,
      s: 0.7 + rng() * 0.9, floor: 0,
    });
    _col.copy(palette[Math.floor(rng() * palette.length)]);
    im.setColorAt(i, _col);
  }
  im.instanceColor.needsUpdate = true;
  scene.add(im);
  const center = new THREE.Vector3();
  function update(dt, time, focus) {
    if (dt <= 0) return;
    center.copy(focus);
    // a slowly meandering gust field pushes leaves across the valley
    const gustX = 1.25 + 0.9 * Math.sin(time * 0.23) + 0.35 * Math.sin(time * 0.71 + 1.2);
    const gustZ = -0.55 + 0.55 * Math.cos(time * 0.19 + 0.6);
    for (let i = 0; i < count; i++) {
      const p = state[i];
      p.y -= p.fall * dt;
      p.x += (gustX * p.gust * 0.55 + Math.sin(time * 1.3 + p.ph) * 0.7 + Math.sin(time * 0.42 + p.ph * 2.1) * 0.45) * dt;
      p.z += (gustZ * p.gust * 0.55 + Math.cos(time * 1.05 + p.ph * 1.4) * 0.6) * dt;
      p.rx += p.sx * dt; p.ry += p.sy * dt; p.rz += p.sz * dt;
      let rxp = p.x - center.x, rzp = p.z - center.z, ryp = p.y - (center.y - 2.0);
      if (rxp > 31) p.x -= 62; else if (rxp < -31) p.x += 62;
      if (rzp > 31) p.z -= 62; else if (rzp < -31) p.z += 62;
      if (ryp < -1) p.y += 16; else if (ryp > 15) p.y -= 16;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, p.rz);
      _dummy.scale.setScalar(p.s);
      _dummy.updateMatrix();
      im.setMatrixAt(i, _dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
  }
  return { im, update };
}

/* ================================================================== */
/*  EMBERS / FIREFLIES around town and the boss courtyard             */
/* ================================================================== */
export function createEmbers(scene, mats, count = 130) {
  const rng = mulberry32(1212);
  const pos = new Float32Array(count * 3), color = new Float32Array(count * 3);
  const state = [];
  const warm = new THREE.Color(0xff7a36), gold = new THREE.Color(0xffc46a), cyan = new THREE.Color(0x8fd9ff);
  for (let i = 0; i < count; i++) {
    const courtyard = i < 62;
    const x = courtyard ? randRange(rng, -19, 19) : randRange(rng, -11, 11);
    const z = courtyard ? randRange(rng, -80, -52) : randRange(rng, -46, 14);
    const baseY = randRange(rng, 0.3, 5.5);
    state.push({ x, z, baseY, ph: rng() * 6.28, rise: 0.25 + rng() * 0.55, amp: 0.15 + rng() * 0.5, courtyard });
    pos[i * 3] = x; pos[i * 3 + 1] = baseY; pos[i * 3 + 2] = z;
    const c = rng() < 0.12 ? cyan : (rng() < 0.55 ? warm : gold);
    color[i * 3] = c.r; color[i * 3 + 1] = c.g; color[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  const mat = new THREE.PointsMaterial({ map: mats.tex.glow, size: 0.28, sizeAttenuation: true, transparent: true, opacity: 0.9, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false; pts.name = 'embers'; pts.renderOrder = 4;
  scene.add(pts);
  function update(dt, time) {
    const arr = geo.attributes.position.array;
    for (let i = 0; i < count; i++) {
      const s = state[i];
      const life = (s.baseY + time * s.rise + Math.sin(time * 0.7 + s.ph) * s.amp);
      const cyc = 0.4 + ((life % 6.2) + 6.2) % 6.2;
      arr[i * 3] = s.x + Math.sin(time * 0.33 + s.ph) * 1.2;
      arr[i * 3 + 1] = cyc;
      arr[i * 3 + 2] = s.z + Math.cos(time * 0.27 + s.ph * 1.4) * 1.0;
    }
    geo.attributes.position.needsUpdate = true;
    mat.opacity = 0.78 + 0.14 * Math.sin(time * 2.2);
  }
  return { points: pts, update };
}

/* ================================================================== */
/*  GOLDEN WAYPOINT BEACON (hovering diamond + pillar of light)        */
/* ================================================================== */
export function createWaypoint(scene) {
  const group = new THREE.Group();
  const geo = new THREE.OctahedronGeometry(0.42, 0);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const diamond = new THREE.Mesh(geo, mat);
  diamond.scale.set(0.7, 1.45, 0.7);
  group.add(diamond);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc35a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.78, 32), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06;
  group.add(ring);
  // volumetric-ish light shaft
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffc35a, transparent: true, opacity: 0.10, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.5, 14, 12, 1, true), beamMat);
  beam.position.y = 7;
  group.add(beam);
  group.visible = false; group.renderOrder = 8;
  scene.add(group);
  return { group, diamond, ring, beam, mat, ringMat, beamMat };
}
