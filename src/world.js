import * as THREE from 'three';
import { StaticBatch, mulberry32, addMesh } from './utils.js';
import { WORLD, pathX, terrainHeight, groundHeight, buildTerrain, buildPathAndStreets, buildMountains } from './terrain.js';
import { createSky, createLighting } from './sky.js';
import { G, buildHouse, buildWall, buildGate } from './architecture.js';
import {
  buildTorii, buildStoneLantern, buildWatchtower, buildCastleKeep, buildPagoda,
  buildShrine, buildStall, buildBrazier,
} from './arch_landmarks.js';
import {
  buildNobori, buildSakura, buildPine, buildCanopyInstances, buildGrass, buildBamboo,
  buildRocks, createPetals, createLeafParticles, createEmbers, createWaypoint,
} from './nature.js';
import {
  HEIGHT_FOG, installHeightFog, buildVolumetricShafts, buildMistBanks,
} from './atmosphere.js';
import { createPond } from './water.js';

export { WORLD, pathX, terrainHeight, groundHeight };

/** Path tangent rotation for gates placed across the path. */
function pathYaw(z) {
  const dx = pathX(z - 0.8) - pathX(z + 0.8);
  return Math.atan2(dx, 1.6);
}

export function buildWorld(scene, renderer, mats) {
  const batch = new StaticBatch();
  const colliders = [];
  const timeUniform = { value: 0 };
  const rng = mulberry32(20260);
  const sunDir = new THREE.Vector3(-0.52, 0.285, -0.80).normalize();

  // Height fog is patched into every built-in material chunk; the scene's
  // FogExp2 supplies the density/colour uniforms the patched chunk reads.
  installHeightFog();
  scene.fog = new THREE.FogExp2(HEIGHT_FOG.color, HEIGHT_FOG.density);

  const sky = createSky(scene, renderer, sunDir);
  const lights = createLighting(scene, sunDir);

  buildTerrain(scene, mats);
  buildPathAndStreets(scene, mats);
  buildMountains(scene);

  const addBox = (cx, cz, hx, hz) => colliders.push({ type: 'box', minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz });
  const addCircle = (cx, cz, r) => colliders.push({ type: 'circle', x: cx, z: cz, r });

  /* ---------------------------------------------------------------- */
  /*  TOWN WALLS                                                       */
  /* ---------------------------------------------------------------- */
  const wallH = 4.3, wallT = 1.15;
  function placeWall(x1, z1, x2, z2, height = wallH) {
    const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
    const g = new THREE.Group();
    g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    g.rotation.y = -Math.atan2(dz, dx);
    const wg = buildWall(g, mats, len, height, wallT);
    batch.consume(g);
    // axis-aligned collider (all wall segments are axis-aligned here)
    if (Math.abs(dx) > Math.abs(dz)) addBox((x1 + x2) / 2, (z1 + z2) / 2, len / 2 + 0.2, wallT / 2 + 0.25);
    else addBox((x1 + x2) / 2, (z1 + z2) / 2, wallT / 2 + 0.25, len / 2 + 0.2);
  }
  // front wall (split around the gatehouse opening)
  placeWall(-34.0, 14, -6.85, 14);
  placeWall(6.85, 14, 34.0, 14);
  // side walls
  placeWall(-33.35, 14.7, -33.35, -82, wallH + 0.15);
  placeWall(33.35, 14.7, 33.35, -82, wallH + 0.15);
  // back wall
  placeWall(-34.0, -82, 34.0, -82, wallH + 0.15);

  // corner watchtowers
  for (const [tx, tz, s] of [[-29.3, 9.1, 0.9], [29.3, 9.1, 0.9], [-29.2, -78.2, 1], [29.2, -78.2, 1]]) {
    const g = new THREE.Group(); g.position.set(tx, 0, tz); g.scale.setScalar(s);
    addMesh(g, new THREE.BoxGeometry(7.6, 1.2, 7.6), mats.stoneDark, 0, 0.6, 0);
    const wt = buildWatchtower(g, mats);
    // buildWatchtower already adds a stone plinth — sink it into ours
    batch.consume(g);
    addBox(tx, tz, 3.55 * s, 3.55 * s);
  }

  // gatehouse
  {
    const g = new THREE.Group(); g.position.set(0, 0, 14);
    buildGate(g, mats);
    batch.consume(g);
    addCircle(-6.05, 14, 0.78); addCircle(6.05, 14, 0.78);
    addCircle(-10.3, 15.25, 0.52); addCircle(10.3, 15.25, 0.52);
    // open door leaves resting outside the opening
    addBox(-7.0, 17.6, 0.45, 2.3); addBox(7.0, 17.6, 0.45, 2.3);
  }

  /* ---------------------------------------------------------------- */
  /*  HOUSES                                                           */
  /* ---------------------------------------------------------------- */
  const houses = [
    // left main street row (front faces +X)
    { x: -13.7, z: 2.2, rot: Math.PI / 2, w: 10.4, d: 8.2, twoStory: true, sign: '茶屋', noren: '茶' },
    { x: -13.7, z: -10.3, rot: Math.PI / 2, w: 10.2, d: 8.0, twoStory: false, sign: '酒蔵', noren: '酒' },
    { x: -13.7, z: -36.2, rot: Math.PI / 2, w: 10.7, d: 8.4, twoStory: true, sign: '刀鍛冶', noren: '武' },
    { x: -13.7, z: -48.8, rot: Math.PI / 2, w: 10.4, d: 8.2, twoStory: false, sign: '薬師', noren: '宿' },
    // right main street row (front faces -X)
    { x: 13.7, z: 2.5, rot: -Math.PI / 2, w: 10.2, d: 8.0, twoStory: false, sign: '武具', noren: '武' },
    { x: 13.7, z: -10.1, rot: -Math.PI / 2, w: 10.5, d: 8.2, twoStory: true, sign: '宿場', noren: '宿' },
    { x: 13.7, z: -35.9, rot: -Math.PI / 2, w: 10.4, d: 8.0, twoStory: false, sign: '茶屋', noren: '茶' },
    { x: 13.7, z: -48.7, rot: -Math.PI / 2, w: 10.7, d: 8.4, twoStory: true, sign: '酒蔵', noren: '酒' },
    // outer western row
    { x: -25.8, z: -2.7, rot: Math.PI / 2, w: 9.2, d: 7.6, twoStory: false, sign: '宿場', noren: '宿' },
    { x: -25.8, z: -14.4, rot: Math.PI / 2, w: 9.0, d: 7.2, twoStory: true, sign: '茶屋', noren: '茶' },
    { x: -25.8, z: -38.4, rot: Math.PI / 2, w: 9.0, d: 7.4, twoStory: false, sign: '武具', noren: '武' },
    // outer eastern row
    { x: 25.8, z: -2.7, rot: -Math.PI / 2, w: 9.0, d: 7.4, twoStory: true, sign: '薬師', noren: '湯' },
    { x: 25.8, z: -14.4, rot: -Math.PI / 2, w: 9.2, d: 7.6, twoStory: false, sign: '酒蔵', noren: '酒' },
    { x: 25.8, z: -38.4, rot: -Math.PI / 2, w: 8.8, d: 7.2, twoStory: true, sign: '茶屋', noren: '茶' },
  ];
  for (const h of houses) {
    const g = new THREE.Group();
    g.position.set(h.x, 0, h.z); g.rotation.y = h.rot;
    buildHouse(g, mats, h);
    batch.consume(g);
    addBox(h.x, h.z, h.d / 2 + 0.25, h.w / 2 + 0.25);
  }

  // market stalls along the main street
  const stalls = [
    { x: -8.05, z: -9.2, rot: Math.PI / 2, w: 2.9 },
    { x: 8.05, z: -2.4, rot: -Math.PI / 2, w: 2.7 },
    { x: 8.1, z: -27.4, rot: -Math.PI / 2, w: 2.8 },
    { x: -20.5, z: -22.0, rot: 0, w: 3.0 },
  ];
  for (const s of stalls) {
    const g = new THREE.Group(); g.position.set(s.x, 0, s.z); g.rotation.y = s.rot;
    buildStall(g, mats, { w: s.w });
    batch.consume(g);
    addBox(s.x, s.z, 0.95, s.w / 2 + 0.1);
  }

  /* ---------------------------------------------------------------- */
  /*  HILLTOP: SPAWN, SHRINE, TORII, TREES                             */
  /* ---------------------------------------------------------------- */
  const blossoms = [], pinePads = [], sakuraTrees = [], hillTreeColliders = [];
  const addSakura = (x, z, scale, seed, collide = true) => {
    buildSakura(scene, batch, mats, blossoms, x, z, { scale, seed, lean: (rng() - 0.5) * 0.25 });
    sakuraTrees.push({ x, z, scale });
    if (collide) { addCircle(x, z, 0.55 * scale + 0.25); hillTreeColliders.push({ x, z, r: 0.55 * scale + 0.25 }); }
  };
  const addPine = (x, z, scale, seed, collide = true) => {
    buildPine(scene, batch, mats, pinePads, x, z, { scale, seed });
    if (collide) { addCircle(x, z, 0.42 * scale + 0.2); hillTreeColliders.push({ x, z, r: 0.42 * scale + 0.2 }); }
  };

  // sacred grove framing the spawn
  addSakura(3.6, 88.2, 1.38, 7);
  addSakura(8.8, 96.5, 1.05, 14);
  addSakura(12.6, 80.5, 0.92, 21);
  addSakura(-16.2, 77.4, 0.95, 28);
  // sacred tree marker rope on the big hilltop sakura
  {
    const ringG = new THREE.Group();
    ringG.position.set(3.6, terrainHeight(3.6, 88.2), 88.2);
    addMesh(ringG, new THREE.TorusGeometry(0.82, 0.075, 7, 20), mats.rope, 0, 0.95, 0, Math.PI / 2, 0, 0);
    for (const s of [-1, 1]) addMesh(ringG, new THREE.BoxGeometry(0.16, 0.42, 0.03), mats.plaster, s * 0.2, 0.7, 0.84, 0, 0, s * 0.2);
    batch.consume(ringG);
  }
  // pines crowning the slopes
  const pines = [
    [-17.5, 81.5, 1.15, 3], [15.8, 75.2, 1.22, 8], [-12.4, 70.8, 1.0, 12], [17.6, 89.2, 1.1, 19],
    [-7.0, 97.0, 1.25, 22], [9.5, 63.8, 0.95, 27], [-17.5, 61.0, 1.15, 31], [19.5, 52.0, 1.0, 36],
    [-14.5, 42.0, 0.9, 41], [21.5, 32.5, 1.05, 46], [-22.0, 26.5, 1.1, 51], [15.0, 21.5, 0.88, 57],
    [-27.5, 90.5, 1.3, 63], [27.0, 88.5, 1.25, 68], [-26.0, 68.0, 1.2, 73], [26.2, 66.5, 1.15, 79],
  ];
  for (const [x, z, s, seed] of pines) addPine(x, z, s, seed);
  // sakura lining the descent
  const hillSakura = [
    [-10.6, 93.6, 1.0, 33], [8.7, 68.2, 0.95, 38], [12.6, 54.0, 1.05, 44], [-9.4, 49.2, 0.96, 49],
    [12.8, 36.2, 0.95, 54], [-6.8, 31.2, 0.88, 59], [23.5, 79.0, 1.1, 66], [-23.2, 52.5, 1.08, 71],
  ];
  for (const [x, z, s, seed] of hillSakura) addSakura(x, z, s, seed);

  // shrine
  {
    const sx = -13.8, sz = 88.8;
    const g = new THREE.Group(); g.position.set(sx, terrainHeight(sx, sz), sz); g.rotation.y = Math.PI;
    buildShrine(g, mats);
    batch.consume(g);
    addBox(sx, sz, 2.7, 2.3);
    // offering lanterns
    for (const [lx, lz] of [[-9.4, 91.6], [-18.0, 91.0]]) {
      const lg = new THREE.Group(); lg.position.set(lx, terrainHeight(lx, lz), lz);
      buildStoneLantern(lg, mats, 0, 0, 0, { scale: 1.05 });
      batch.consume(lg);
      addCircle(lx, lz, 0.45);
    }
  }

  // small guide lanterns + torii down the path
  const lanternPositions = [
    [78, 3.25], [72, -3.1], [66, 3.15], [59, -3.1], [52, 3.1], [46, -3.1], [39, -3.1], [33, 3.1], [27, -3.1], [22, 3.1],
  ];
  for (let i = 0; i < lanternPositions.length; i++) {
    const [z, off] = lanternPositions[i];
    const lx = pathX(Math.min(z, 94)) + off, lz = z;
    const ly = terrainHeight(lx, lz);
    const lg = new THREE.Group(); lg.position.set(lx, ly, lz);
    buildStoneLantern(lg, mats, 0, 0, 0, { scale: 0.95 + (i % 2) * 0.08 });
    batch.consume(lg);
    if (Math.abs(off) < 3.4) addCircle(lx, lz, 0.42);
  }

  function placeTorii(z, x, opts, scale, meta) {
    const y = terrainHeight(x, z);
    const rot = pathYaw(z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; g.scale.setScalar(scale);
    buildTorii(g, mats, opts);
    batch.consume(g);
    const span = opts.pillarSpan * scale;
    for (const s of [-1, 1]) addCircle(x + Math.cos(rot) * span * s, z - Math.sin(rot) * span * s, 0.48 * scale + 0.12);
    if (meta) meta.push({ x, z, y, rot, scale });
  }
  const hillTorii = [];
  placeTorii(78.2, pathX(78.2), { pillarSpan: 3.3, height: 6.9, topW: 10.4 }, 1.0, hillTorii);
  placeTorii(41.0, pathX(41.0), { pillarSpan: 3.1, height: 6.4, topW: 9.6 }, 0.86, hillTorii);

  /* ---------------------------------------------------------------- */
  /*  TOWN DRESSING: lanterns, banners, courtyard                      */
  /* ---------------------------------------------------------------- */
  // street-side stone lanterns
  for (const [lx, lz, s] of [[-6.2, 8.2, 0.92], [6.2, 8.2, 0.92], [-6.2, -4.3, 0.9], [6.2, -17.2, 0.9], [-6.2, -30.2, 0.9], [6.2, -42.5, 0.9], [-6.2, -41.8, 0.9], [6.2, -30.0, 0.9]]) {
    const g = new THREE.Group(); g.position.set(lx, 0, lz);
    buildStoneLantern(g, mats, 0, 0, 0, { scale: s });
    batch.consume(g); addCircle(lx, lz, 0.42);
  }

  // lantern strings across the main street
  for (const lz of [5.8, -6.4, -18.6, -30.4, -42.6]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-9.2, 4.9, lz), new THREE.Vector3(-3, 4.25, lz), new THREE.Vector3(3, 4.25, lz), new THREE.Vector3(9.2, 4.9, lz),
    ]);
    const g = new THREE.Group();
    addMesh(g, new THREE.TubeGeometry(curve, 16, 0.028, 5, false), mats.rope, 0, 0, 0);
    for (const u of [0.16, 0.32, 0.5, 0.68, 0.84]) {
      const p = curve.getPoint(u);
      const isRed = Math.abs(u - 0.5) < 0.2;
      addMesh(g, new THREE.CylinderGeometry(0.02, 0.02, 0.28, 5), mats.rope, p.x, p.y - 0.16, p.z);
      addMesh(g, new THREE.SphereGeometry(0.22, 10, 8), isRed ? mats.lanternPaperRed : mats.lanternPaperCream, p.x, p.y - 0.6, p.z, 0, 0, 0, 1, 1.25, 1);
      addMesh(g, new THREE.CylinderGeometry(0.1, 0.13, 0.07, 8), mats.lanternFrame, p.x, p.y - 0.34, p.z);
      addMesh(g, new THREE.CylinderGeometry(0.13, 0.1, 0.07, 8), mats.lanternFrame, p.x, p.y - 0.86, p.z);
    }
    batch.consume(g);
  }

  // boss courtyard: torii, braziers, pagoda, trees, banners
  const courtyardTorii = [];
  placeTorii(-52.3, 0, { pillarSpan: 3.9, height: 7.5, topW: 11.8 }, 1.08, courtyardTorii);

  for (const [bx, bz] of [[-9.6, -62.5], [9.6, -62.5], [-9.6, -75.5], [9.6, -75.5]]) {
    const g = new THREE.Group(); g.position.set(bx, 0, bz);
    buildBrazier(g, mats);
    batch.consume(g);
    addCircle(bx, bz, 0.72);
  }
  {
    const g = new THREE.Group(); g.position.set(25.2, 0, -64.0);
    buildPagoda(g, mats);
    batch.consume(g);
    addBox(25.2, -64.0, 4.3, 4.3);
  }
  // castle keep behind the back wall
  {
    const g = new THREE.Group(); g.position.set(0, 0, -96.5);
    const res = buildCastleKeep(g, mats);
    batch.consume(g);
  }
  // courtyard sakura + pines
  addSakura(-15.2, -57.6, 1.15, 101);
  addSakura(14.8, -79.2, 1.08, 107);
  addSakura(-24.6, -75.0, 1.05, 113);
  addSakura(22.0, -54.8, 0.95, 119);
  addPine(-23.8, -55.5, 1.05, 123);
  // bamboo grove inside town corners for greenery
  addPine(-22.8, 4.6, 0.9, 127);
  // courtyard lanterns
  for (const [lx, lz] of [[-14.5, -66.5], [14.5, -66.5], [-6.0, -79.2], [6.0, -79.2]]) {
    const g = new THREE.Group(); g.position.set(lx, 0, lz);
    buildStoneLantern(g, mats, 0, 0, 0, { scale: 1.15 });
    batch.consume(g); addCircle(lx, lz, 0.5);
  }

  // courtyard koi pond — planar mirror reflections, ripples and sun glitter
  const pond = createPond(scene, {
    x: 16.2, z: -70.6, radius: 2.55, y: 0.14,
    sunDir, sunColor: 0xffb066, deepColor: 0x061317, shallowColor: 0x183433,
    fogColor: HEIGHT_FOG.color, reflectionScale: 0.5, throttle: 2,
  });
  {
    const rim = new THREE.Group();
    addMesh(rim, new THREE.TorusGeometry(2.7, 0.22, 6, 30), mats.stoneMoss, 16.2, 0.08, -70.6, Math.PI / 2, 0, 0);
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + 0.3;
      addMesh(rim, new THREE.IcosahedronGeometry(0.3 + (i % 3) * 0.07, 0), mats.stoneDark,
        16.2 + Math.cos(a) * 2.98, 0.16, -70.6 + Math.sin(a) * 2.98, i * 0.4, i * 1.1, 0, 1.2, 0.75, 1.0);
    }
    batch.consume(rim);
    addCircle(16.2, -70.6, 2.72);
  }

  // banners (dynamic vertex-shader cloth)
  const flags = [
    // hilltop approach
    { x: pathX(72) - 5.0, z: 72, rotY: 0.2, mat: 'bannerRed' },
    { x: pathX(61) + 5.0, z: 61, rotY: -0.2, mat: 'bannerIndigo' },
    { x: pathX(47) - 5.0, z: 47, rotY: 0.15, mat: 'bannerCream' },
    { x: pathX(33) + 5.0, z: 33, rotY: -0.15, mat: 'bannerRed' },
    // gate front
    { x: -11.4, z: 18.4, rotY: 0.25, mat: 'bannerBlack', poleH: 6.4, width: 1.05, height: 3.2 },
    { x: 11.4, z: 18.4, rotY: -0.25, mat: 'bannerRed', poleH: 6.4, width: 1.05, height: 3.2 },
    // main street
    { x: -6.35, z: -2.2, rotY: Math.PI / 2, mat: 'bannerCream', poleH: 4.8, width: 0.75, height: 2.2 },
    { x: 6.35, z: -8.6, rotY: -Math.PI / 2, mat: 'bannerIndigo', poleH: 4.8, width: 0.75, height: 2.2 },
    { x: -6.35, z: -20.0, rotY: Math.PI / 2, mat: 'bannerRed', poleH: 4.8, width: 0.75, height: 2.2 },
    { x: 6.35, z: -33.4, rotY: -Math.PI / 2, mat: 'bannerBlack', poleH: 4.8, width: 0.75, height: 2.2 },
    { x: -6.35, z: -45.6, rotY: Math.PI / 2, mat: 'bannerIndigo', poleH: 4.8, width: 0.75, height: 2.2 },
    // boss courtyard — tall crimson war banners
    { x: -12.0, z: -54.6, rotY: 0.3, mat: 'bannerBlack', poleH: 7.6, width: 1.25, height: 3.8 },
    { x: 12.0, z: -54.6, rotY: -0.3, mat: 'bannerRed', poleH: 7.6, width: 1.25, height: 3.8 },
    { x: -17.0, z: -68.8, rotY: 0.8, mat: 'bannerRed', poleH: 7.0, width: 1.15, height: 3.4 },
    { x: 17.2, z: -73.8, rotY: -0.7, mat: 'bannerBlack', poleH: 7.0, width: 1.15, height: 3.4 },
    { x: -4.5, z: -79.6, rotY: 0.05, mat: 'bannerRed', poleH: 7.2, width: 1.08, height: 3.3 },
    { x: 4.5, z: -79.6, rotY: -0.05, mat: 'bannerBlack', poleH: 7.2, width: 1.08, height: 3.3 },
  ];
  flags.forEach((f, i) => buildNobori(scene, mats, timeUniform, { ...f, phase: i * 1.37 }));
  // flags along the town wall battlements (smaller pennants)
  for (const [fx, fz, ry, m] of [[-20, 12.9, Math.PI, 'bannerIndigo'], [20, 12.9, Math.PI, 'bannerRed'], [-31.8, -20, Math.PI / 2, 'bannerBlack'], [31.8, -20, -Math.PI / 2, 'bannerCream'], [-31.8, -48, Math.PI / 2, 'bannerRed'], [31.8, -48, -Math.PI / 2, 'bannerIndigo']]) {
    buildNobori(scene, mats, timeUniform, { x: fx, z: fz, y: 4.4, rotY: ry, mat: m, poleH: 3.4, width: 0.62, height: 1.9, lean: 0.03, phase: 11 + fx });
  }

  // add loose props: extra crates / barrels along the street
  {
    const g = new THREE.Group();
    const props = [
      [-6.4, 0.0, 1.4, 0.2], [6.2, -11.2, 1.4, -0.3], [-6.3, -26.4, 1.4, 0.1], [6.3, -40.0, 1.4, 0.5],
      [-11.8, -54.4, 0.1, 0.2], [11.8, -54.4, 0.1, -0.2],
    ];
    for (const [x, z, rot, junk] of props) {
      addMesh(g, new THREE.BoxGeometry(0.8, 0.65, 0.7), mats.crate, x, 0.325, z, 0, rot, 0);
      addMesh(g, new THREE.BoxGeometry(0.58, 0.48, 0.58), mats.crate, x + 0.12, 0.9, z + 0.08, 0, rot + 0.4, 0);
      addMesh(g, new THREE.CylinderGeometry(0.3, 0.26, 0.72, 10), mats.barrel, x + 1.0, 0.36, z + 0.2);
      addMesh(g, new THREE.TorusGeometry(0.3, 0.028, 5, 12), mats.barrelBand, x + 1.0, 0.56, z + 0.2, Math.PI / 2, 0, 0);
    }
    batch.consume(g);
  }

  /* ---------------------------------------------------------------- */
  /*  INSTANCED NATURE                                                 */
  /* ---------------------------------------------------------------- */
  buildRocks(scene, 180);
  buildGrass(scene, timeUniform, 3100);
  buildBamboo(scene, 126);
  const canopyStats = buildCanopyInstances(scene, blossoms, pinePads, mats);
  const petals = createPetals(scene, mats, 340);
  const leaves = createLeafParticles(scene, mats, 160);
  const embers = createEmbers(scene, mats, 130);
  const waypoint = createWaypoint(scene);

  /* ---------------------------------------------------------------- */
  /*  WARM POINT LIGHTS                                                */
  /* ---------------------------------------------------------------- */
  const pointLights = [];
  const addPoint = (x, y, z, color, intensity, dist) => {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, y, z); scene.add(l); pointLights.push(l); return l;
  };
  addPoint(0, 5.0, 17.2, 0xffa050, 95, 24);       // gate lanterns
  addPoint(0, 3.8, 4.0, 0xff9c52, 48, 17);        // upper street
  addPoint(0, 3.8, -15.0, 0xff9c52, 48, 17);      // mid street
  addPoint(0, 3.8, -38.0, 0xff9c52, 48, 17);      // lower street
  addPoint(-9.6, 2.9, -62.5, 0xff7a32, 75, 22);   // brazier W
  addPoint(9.6, 2.9, -62.5, 0xff7a32, 75, 22);    // brazier E
  addPoint(0, 4.8, -70.0, 0xff6a2e, 55, 26);      // boss arena glow
  addPoint(16.2, 2.2, -70.6, 0xffb070, 26, 12);   // koi pond spill light

  /* ---------------------------------------------------------------- */
  /*  VOLUMETRIC LIGHT + GROUND MIST                                   */
  /* ---------------------------------------------------------------- */
  const shafts = buildVolumetricShafts(scene, timeUniform, [
    { x: 0, y: 6.4, z: 17.2, r: 2.6, h: 6.0, color: 0xffa050, i: 0.44, seed: 1.3 },
    { x: 0, y: 4.7, z: 4.0, r: 2.1, h: 4.5, color: 0xff9c52, i: 0.34, seed: 2.1 },
    { x: 0, y: 4.7, z: -15.0, r: 2.1, h: 4.5, color: 0xff9c52, i: 0.34, seed: 3.7 },
    { x: 0, y: 4.7, z: -38.0, r: 2.1, h: 4.5, color: 0xff9c52, i: 0.34, seed: 4.9 },
    { x: -9.6, y: 1.75, z: -62.5, r: 2.1, h: 1.75, color: 0xff7a32, i: 0.58, seed: 5.2 },
    { x: 9.6, y: 1.75, z: -62.5, r: 2.1, h: 1.75, color: 0xff7a32, i: 0.58, seed: 6.4 },
    { x: -9.6, y: 1.75, z: -75.5, r: 2.1, h: 1.75, color: 0xff7a32, i: 0.58, seed: 7.8 },
    { x: 9.6, y: 1.75, z: -75.5, r: 2.1, h: 1.75, color: 0xff7a32, i: 0.58, seed: 8.3 },
    { x: 16.2, y: 2.6, z: -70.6, r: 1.9, h: 2.5, color: 0xffb070, i: 0.24, seed: 9.4 },
  ]);
  const mist = buildMistBanks(scene, timeUniform);

  /* ---------------------------------------------------------------- */
  /*  FINALIZE STATIC BATCH                                            */
  /* ---------------------------------------------------------------- */
  batch.build(scene, 'kurogane');

  const spawnX = pathX(85);
  const spawnPos = new THREE.Vector3(spawnX, terrainHeight(spawnX, 85), 85);

  const world = {
    colliders, spawnPos, sunDir, sky, lights, pointLights, timeUniform,
    sakuraTrees, petals, leaves, embers, waypoint, pond, shafts, mist, stats: canopyStats,
    update(dt, time, focus, camera) {
      timeUniform.value = time;
      sky.uniforms.uTime.value = time;
      petals.update(dt, time, focus);
      leaves.update(dt, time, focus);
      embers.update(dt, time);
      shafts.update(time);
      pond.update(dt, time, camera, renderer, scene);
      if (camera) sky.sky.position.copy(camera.position);
      // keep sun shadow frustum centered around the action
      lights.sun.position.set(focus.x + sunDir.x * 95, focus.y + sunDir.y * 95 + 6, focus.z + sunDir.z * 95);
      lights.sun.target.position.set(focus.x, focus.y, focus.z - 6);
      lights.sun.target.updateMatrixWorld();
    },
    triangles: batch.triangles,
  };
  return world;
}
