import * as THREE from 'three';
import { mulberry32, smoothstep, smootherstep, fbm2, lerp, clamp, addMesh } from './utils.js';

/* ================================================================== */
/*  WORLD LAYOUT                                                       */
/*  Spawn on a hilltop (z≈85) → winding path down → gate at z=14 →     */
/*  walled town (x ±33, z 14…-82) → boss courtyard → castle keep.      */
/* ================================================================== */
export const WORLD = {
  gateZ: 14,
  townMinX: -33, townMaxX: 33, townMinZ: -82, townMaxZ: 14,
  courtyardZ: -54,
  spawn: new THREE.Vector3(0, 0, 85),
  boss: new THREE.Vector3(0, 0, -64),
  townCenter: new THREE.Vector3(0, 0, -30),
};

/** Horizontal position of the uphill path for a given z (0 inside town). */
export function pathX(z) {
  if (z <= 14) return 0;
  const t = z - 14;
  return Math.sin(t * 0.071) * 5.4 * Math.min(1, t / 12);
}

/** Analytic terrain height used by visuals, characters, props and particles. */
export function terrainHeight(x, z) {
  let y = 0;
  if (z > 21) {
    y = 19.0 * smootherstep(21, 82, z);
    if (z > 86) y += Math.min(2.4, (z - 86) * 0.06);
  }
  // valley slopes beyond the town walls
  const side = Math.max(0, Math.abs(x) - 35);
  if (z < 27) y += Math.min(17, side * side * 0.011 + side * 0.12);
  // rolling shoulders next to the path on the hill
  if (z > 23) {
    const px = pathX(Math.min(z, 98));
    const d = Math.abs(x - px);
    y += smoothstep(5.5, 28, d) * (2.2 + 2.2 * Math.sin(((Math.min(z, 92) - 21) / 70) * Math.PI));
    const pathMask = 1 - smoothstep(1.8, 5.0, d);
    y += (fbm2(x * 0.075 + 3.1, z * 0.075 - 8.2) - 0.5) * 1.5 * (1 - pathMask) * smoothstep(2.0, 8.0, d);
  }
  // hills folding in behind the castle
  if (z < -85) {
    const back = -85 - z;
    const offCenter = smoothstep(15, 30, Math.abs(x));
    y += Math.min(16, back * back * 0.02) * offCenter + Math.min(10, back * back * 0.0035);
  }
  if (z > 100) y += Math.min(22, (z - 100) * (z - 100) * 0.05);
  return y;
}

/** Blend the terrain into the flat town floor. */
export function groundHeight(x, z) {
  if (z < 20 && Math.abs(x) < 35) return 0;
  return terrainHeight(x, z);
}

/* ================================================================== */
/*  TERRAIN MESH                                                       */
/* ================================================================== */
export function buildTerrain(scene, mats) {
  const minX = -125, maxX = 125, minZ = -150, maxZ = 130;
  const segX = 180, segZ = 200;
  const nx = segX + 1, nz = segZ + 1;
  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const uv = new Float32Array(nx * nz * 2);
  const idx = [];

  const cGrassA = new THREE.Color(0x546b36);
  const cGrassB = new THREE.Color(0x7c8345);
  const cGrassWarm = new THREE.Color(0x95854c);
  const cGrassDark = new THREE.Color(0x35482b);
  const cDirt = new THREE.Color(0x77654f);
  const cRock = new THREE.Color(0x716c64);
  const cTown = new THREE.Color(0x6c6358);
  const c = new THREE.Color();

  let p = 0, q = 0, u = 0;
  for (let iz = 0; iz < nz; iz++) {
    const z = lerp(minZ, maxZ, iz / segZ);
    for (let ix = 0; ix < nx; ix++) {
      const x = lerp(minX, maxX, ix / segX);
      const y = groundHeight(x, z);
      pos[p++] = x; pos[p++] = y; pos[p++] = z;
      uv[u++] = x / 7.5; uv[u++] = z / 7.5;

      // slope estimate
      const hx = groundHeight(x + 0.6, z) - groundHeight(x - 0.6, z);
      const hz = groundHeight(x, z + 0.6) - groundHeight(x, z - 0.6);
      const slope = Math.sqrt(hx * hx + hz * hz) / 1.2;

      const n1 = fbm2(x * 0.11 + 7, z * 0.11 - 2, 3);
      const n2 = fbm2(x * 0.035 - 4, z * 0.035 + 9, 3);
      c.copy(cGrassA).lerp(cGrassB, smoothstep(0.3, 0.72, n1));
      c.lerp(cGrassWarm, smoothstep(0.52, 0.86, n2) * 0.55);
      c.lerp(cGrassDark, smoothstep(0.25, 0.05, n1) * 0.5);
      // path corridor and town floor
      const inTown = (z < 19 && Math.abs(x) < 36) ? 1 - smoothstep(34, 37, Math.abs(x)) : 0;
      c.lerp(cTown, inTown * 0.9);
      if (z > 14 && z < 100) {
        const px = pathX(Math.min(z, 98));
        const m = 1 - smoothstep(2.0, 5.2, Math.abs(x - px));
        if (m > 0) c.lerp(cDirt, m * 0.75);
      }
      // rocky steep ground
      c.lerp(cRock, smoothstep(0.48, 0.95, slope) * 0.9);
      // height tint (cooler valleys, warmer ridges)
      c.lerp(cGrassWarm, smoothstep(10, 24, y) * 0.22);
      // subtle random brightness variation
      const b = 0.9 + 0.22 * fbm2(x * 0.4, z * 0.4, 2);
      col[q++] = c.r * b; col[q++] = c.g * b; col[q++] = c.b * b;
    }
  }
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * nx + ix, b = a + 1, d = a + nx, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, map: mats.tex.noise, bumpMap: mats.tex.noise, bumpScale: 0.55,
    roughness: 0.97, metalness: 0.0, color: 0xffffff,
  });
  mat.map = mats.tex.noise.clone();
  mat.map.repeat.set(1, 1); mat.map.needsUpdate = true;
  // UVs already scale the detail texture
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  scene.add(mesh);
  return mesh;
}

/* ================================================================== */
/*  PATH RIBBON, STREET, COURTYARD                                     */
/* ================================================================== */
export function buildPathAndStreets(scene, mats) {
  // ---- Winding hill path ribbon ----------------------------------
  const segs = 150, zTop = 94, zBottom = 14;
  const positions = [], uvs = [], indices = [];
  let dist = 0, prevX = pathX(zTop), prevZ = zTop;
  for (let i = 0; i <= segs; i++) {
    const z = lerp(zTop, zBottom, i / segs);
    const x = pathX(z);
    dist += Math.hypot(x - prevX, z - prevZ); prevX = x; prevZ = z;
    const dx = (pathX(z - 0.5) - pathX(z + 0.5));
    // perpendicular in xz
    const len = Math.hypot(dx, 1);
    const px = 1 / len, pz = -dx / len;
    const half = 2.25 + 0.15 * Math.sin(z * 0.3);
    for (const s of [-1, 1]) {
      const ex = x + px * half * s, ez = z + pz * half * s;
      positions.push(ex, terrainHeight(ex, ez) + 0.07, ez);
      uvs.push(s * 0.5 + 0.5, dist / 3.4);
    }
    if (i < segs) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }
  const pgeo = new THREE.BufferGeometry();
  pgeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  pgeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  pgeo.setIndex(indices);
  pgeo.computeVertexNormals();
  // make sure winding faces up
  const nrm = pgeo.attributes.normal;
  if (nrm.getY(0) < 0) { pgeo.setIndex(indices.slice().reverse()); pgeo.computeVertexNormals(); }
  const pm = new THREE.Mesh(pgeo, mats.path);
  pm.receiveShadow = true;
  pm.name = 'hill_path';
  scene.add(pm);

  // ---- Main street ------------------------------------------------
  const mkPlane = (w, h, mat, x, y, z, ru, rv) => {
    const g = new THREE.PlaneGeometry(w, h, 1, 1);
    const uvA = g.attributes.uv;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * ru, uvA.getY(i) * rv);
    const m = new THREE.Mesh(g, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  mkPlane(10.4, 71, mats.cobble, 0, 0.05, -20.5, 2.2, 15.0);
  mkPlane(60, 5.2, mats.cobble, 0, 0.042, -23.5, 12.5, 1.15);
  mkPlane(43, 29, mats.cobble, 0, 0.046, -67.5, 9, 6.1);
  // dark stone inlay strips across the main street for graphic rhythm
  const inlayMat = mats.stoneDark;
  for (const z of [8, -4, -16, -34, -46, -56, -70, -78]) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.035, 0.22), inlayMat);
    a.position.set(0, 0.07, z); a.receiveShadow = true; scene.add(a);
  }
  // circular duel ring in the boss courtyard
  for (const [r, tube] of [[7.4, 0.11], [10.8, 0.08]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 5, 72), inlayMat);
    ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.075, -65); ring.receiveShadow = true; scene.add(ring);
  }
}

/* ================================================================== */
/*  DISTANT MOUNTAIN RING                                              */
/* ================================================================== */
export function buildMountains(scene) {
  const rng = mulberry32(404);
  const group = new THREE.Group();
  const matA = new THREE.MeshStandardMaterial({ color: 0x3c445c, roughness: 1, metalness: 0, flatShading: true });
  const matB = new THREE.MeshStandardMaterial({ color: 0x4d5069, roughness: 1, metalness: 0, flatShading: true });
  const matC = new THREE.MeshStandardMaterial({ color: 0x5a5367, roughness: 1, metalness: 0, flatShading: true });
  const snow = new THREE.MeshStandardMaterial({ color: 0xd8c6c4, roughness: 0.9, emissive: 0x3c2520, emissiveIntensity: 0.35, flatShading: true });
  const peaks = [
    // behind the castle / town (seen when looking down the valley)
    [-150, -330, 95, 138], [-55, -300, 78, 112], [35, -360, 110, 160], [125, -300, 86, 122], [215, -345, 100, 128],
    [-240, -270, 86, 102], [260, -250, 84, 96], [-190, -210, 62, 82], [195, -205, 64, 86],
    // flanks
    [-270, -80, 84, 84], [-250, 60, 80, 68], [-230, 190, 92, 78], [265, -60, 88, 88], [255, 80, 82, 66], [230, 210, 88, 72],
    // behind the hillside
    [-140, 320, 98, 86], [-25, 350, 110, 104], [95, 320, 92, 78], [200, 330, 96, 72],
  ];
  peaks.forEach(([x, z, r, h], i) => {
    const geo = new THREE.ConeGeometry(r, h, 7 + (i % 3), 5, true);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k);
      const t = (y + h / 2) / h;
      const jitter = 0.82 + rng() * 0.38;
      pos.setX(k, pos.getX(k) * jitter + (rng() - 0.5) * r * 0.12 * t);
      pos.setZ(k, pos.getZ(k) * jitter + (rng() - 0.5) * r * 0.12 * t);
      pos.setY(k, y + (rng() - 0.5) * h * 0.1 * (1 - t));
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, i % 3 === 0 ? matA : i % 3 === 1 ? matB : matC);
    m.position.set(x, h / 2 - 8, z);
    m.rotation.y = rng() * 6.28;
    group.add(m);
    if (h > 100) {
      // small snow cap
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.3, h * 0.25, 7, 2, true), snow);
      cap.position.set(x, h - 8 - h * 0.125 + 1.5, z);
      cap.rotation.y = m.rotation.y;
      cap.scale.set(1, 1, 1);
      group.add(cap);
    }
  });
  group.name = 'mountains';
  scene.add(group);
  return group;
}
