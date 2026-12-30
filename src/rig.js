import * as THREE from 'three';
import { mergeGeometryList } from './utils.js';

const PI = Math.PI;

/* ================================================================== */
/*  CHARACTER MATERIAL PALETTE                                         */
/* ================================================================== */
export function createCharacterMaterials() {
  const S = (name, o) => { const m = new THREE.MeshStandardMaterial(o); m.name = name; return m; };
  return {
    blackLacquer: S('blackLacquer', { color: 0x11141b, metalness: 0.78, roughness: 0.27, envMapIntensity: 1.25 }),
    ironDark: S('ironDark', { color: 0x2b2f39, metalness: 0.94, roughness: 0.34, envMapIntensity: 1.1 }),
    ironWarm: S('ironWarm', { color: 0x3d332c, metalness: 0.85, roughness: 0.4, envMapIntensity: 1.0 }),
    steel: S('steel', { color: 0xe8eef8, metalness: 1.0, roughness: 0.14, envMapIntensity: 2.3 }),
    steelDark: S('steelDark', { color: 0x8a929f, metalness: 1.0, roughness: 0.25, envMapIntensity: 1.6 }),
    gold: S('gold', { color: 0xe9b451, metalness: 1.0, roughness: 0.19, envMapIntensity: 1.9, emissive: 0x3a2004, emissiveIntensity: 0.35 }),
    goldDark: S('goldDark', { color: 0x9c6a26, metalness: 1.0, roughness: 0.33, envMapIntensity: 1.2 }),
    crimson: S('crimson', { color: 0x8e1a1c, roughness: 0.86, metalness: 0.0 }),
    crimsonBright: S('crimsonBright', { color: 0xc22724, roughness: 0.8, metalness: 0.0 }),
    crimsonDark: S('crimsonDark', { color: 0x4a1012, roughness: 0.9, metalness: 0.0 }),
    indigo: S('indigo', { color: 0x161f38, roughness: 0.88, metalness: 0.0 }),
    indigoLight: S('indigoLight', { color: 0x2b3c68, roughness: 0.86 }),
    purple: S('purple', { color: 0x3f205e, roughness: 0.86 }),
    blackCloth: S('blackCloth', { color: 0x111219, roughness: 0.95, metalness: 0.0 }),
    charcoal: S('charcoal', { color: 0x262833, roughness: 0.9 }),
    leather: S('leather', { color: 0x3c2b20, roughness: 0.74, metalness: 0.02 }),
    leatherDark: S('leatherDark', { color: 0x1e1713, roughness: 0.78 }),
    skin: S('skin', { color: 0xcf9d7c, roughness: 0.62, metalness: 0.0 }),
    skinShadow: S('skinShadow', { color: 0x5b4034, roughness: 0.7 }),
    cream: S('cream', { color: 0xd9cbb0, roughness: 0.9 }),
    ropeRed: S('ropeRed', { color: 0xa52624, roughness: 0.86 }),
    ropeGold: S('ropeGold', { color: 0xd2a345, roughness: 0.72, metalness: 0.2 }),
    wood: S('charWood', { color: 0x4d3322, roughness: 0.82 }),
    bone: S('bone', { color: 0xe2d8bd, roughness: 0.7 }),
    glowRed: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 0.3, 0.12) }),
    glowEmber: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 1.2, 0.25) }),
    eyeGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 0.45, 0.18) }),
    bladeGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.4, 3.2) }),
    wrapDark: S('wrapDark', { color: 0x1d1a20, roughness: 0.95 }),
    wrapRed: S('wrapRed', { color: 0x7d1a1c, roughness: 0.92 }),
  };
}

/* ================================================================== */
/*  HUMANOID RIG (game-ready articulated skeleton, 18 joints)          */
/*  root → base → hips → spine → chest → head / arms / legs            */
/* ================================================================== */
export function createRig() {
  const root = new THREE.Group(); root.name = 'character_root';
  const base = new THREE.Group(); base.name = 'base'; root.add(base);
  const hips = new THREE.Group(); hips.name = 'hips'; hips.position.set(0, 1.0, 0); base.add(hips);
  const spine = new THREE.Group(); spine.name = 'spine'; spine.position.set(0, 0.1, 0); hips.add(spine);
  const chest = new THREE.Group(); chest.name = 'chest'; chest.position.set(0, 0.22, 0); spine.add(chest);
  const head = new THREE.Group(); head.name = 'head'; head.position.set(0, 0.4, 0); chest.add(head);

  const makeArm = (side) => {
    const s = side === 'L' ? -1 : 1;
    const arm = new THREE.Group(); arm.name = 'arm' + side; arm.position.set(s * 0.3, 0.3, 0); chest.add(arm);
    const fore = new THREE.Group(); fore.name = 'fore' + side; fore.position.set(0, -0.29, 0); arm.add(fore);
    const hand = new THREE.Group(); hand.name = 'hand' + side; hand.position.set(0, -0.27, 0); fore.add(hand);
    return { arm, fore, hand, side: s };
  };
  const makeLeg = (side) => {
    const s = side === 'L' ? -1 : 1;
    const thigh = new THREE.Group(); thigh.name = 'thigh' + side; thigh.position.set(s * 0.135, -0.04, 0); hips.add(thigh);
    const shin = new THREE.Group(); shin.name = 'shin' + side; shin.position.set(0, -0.45, 0); thigh.add(shin);
    const foot = new THREE.Group(); foot.name = 'foot' + side; foot.position.set(0, -0.44, 0); shin.add(foot);
    return { thigh, shin, foot, side: s };
  };
  const armL = makeArm('L'), armR = makeArm('R');
  const legL = makeLeg('L'), legR = makeLeg('R');

  const rig = {
    root, base, hips, spine, chest, head,
    armL: armL.arm, foreL: armL.fore, handL: armL.hand,
    armR: armR.arm, foreR: armR.fore, handR: armR.hand,
    thighL: legL.thigh, shinL: legL.shin, footL: legL.foot,
    thighR: legR.thigh, shinR: legR.shin, footR: legR.foot,
    weaponR: null, weaponL: null, scabbard: null,
    // all joints reset each frame
    joints: [],
  };
  rig.joints = [hips, spine, chest, head, rig.armL, rig.foreL, rig.handL, rig.armR, rig.foreR, rig.handR,
    rig.thighL, rig.shinL, rig.footL, rig.thighR, rig.shinR, rig.footR];
  return rig;
}

export function resetPose(rig) {
  for (const j of rig.joints) j.rotation.set(0, 0, 0);
  rig.base.rotation.set(0, 0, 0);
  rig.base.position.set(0, 0, 0);
  rig.hips.position.y = 1.0;
}

/* ================================================================== */
/*  RIG DRAW-CALL OPTIMIZER                                            */
/*  Bakes sibling meshes that share a parent joint + material into one */
/*  mesh (their local transforms are already static relative to that   */
/*  joint), so a ~300-part character renders in ~100 draw calls.       */
/*  Meshes flagged userData.dynamic / noMerge or with children are     */
/*  left untouched.                                                     */
/* ================================================================== */
export function mergeRigMeshes(rig) {
  const parents = [];
  rig.root.traverse((o) => { if (o.children && o.children.length) parents.push(o); });
  for (const parent of parents) {
    const groups = new Map();
    for (const m of parent.children) {
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || m.children.length) continue;
      if (Array.isArray(m.material) || !m.material || !m.geometry) continue;
      if (m.userData.dynamic || m.userData.noMerge) continue;
      if (m.geometry.morphAttributes && Object.keys(m.geometry.morphAttributes).length) continue;
      const key = `${m.material.uuid}|${m.castShadow ? 1 : 0}|${m.receiveShadow ? 1 : 0}|${m.renderOrder}`;
      let grp = groups.get(key);
      if (!grp) { grp = []; groups.set(key, grp); }
      grp.push(m);
    }
    for (const grp of groups.values()) {
      if (grp.length < 2) continue;
      const geos = [];
      for (const m of grp) {
        m.updateMatrix();
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrix);
        geos.push(g);
      }
      const merged = mergeGeometryList(geos);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const first = grp[0];
      const mesh = new THREE.Mesh(merged, first.material);
      mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow;
      mesh.renderOrder = first.renderOrder;
      mesh.name = (parent.name || 'joint') + '_merged';
      for (const m of grp) parent.remove(m);
      parent.add(mesh);
    }
  }
  return rig;
}

/* ================================================================== */
/*  GEOMETRY HELPERS                                                   */
/* ================================================================== */
export function part(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
  m.castShadow = true; m.receiveShadow = false;
  parent.add(m);
  return m;
}

/** Limb cylinder with its pivot at the top, extending down -Y. */
export function limbGeo(len, rTop, rBot, seg = 10) {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, seg, 1);
  g.translate(0, -len / 2, 0);
  return g;
}

/** Rounded joint sphere. */
export function ball(parent, mat, r, x, y, z, sx = 1, sy = 1, sz = 1, seg = 10) {
  return part(parent, new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), mat, x, y, z, 0, 0, 0, sx, sy, sz);
}

/** Open armour lame / frustum shell wrapping around Y, optional opening. */
export function shellGeo(rTop, rBot, h, thetaStart = 0, thetaLength = PI * 2, seg = 14) {
  return new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, true, thetaStart, thetaLength);
}

/** Curved katana blade: centerline curves toward +X, blade extends -Y. */
export function makeBladeGeometry(len = 1.04, width = 0.052, curve = 0.12, thick = 0.014, tip = 0.12) {
  const rings = 14;
  const pos = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const cx = curve * t * t;
    let hw = width * (1 - 0.22 * t);
    if (t > 1 - tip) { const k = (t - (1 - tip)) / tip; hw *= Math.max(0.03, 1 - k * k); }
    const ht = thick * (1 - 0.55 * t);
    const y = -t * len;
    // 4 ring vertices: edge (+X), front (+Z), spine (-X), back (-Z)
    pos.push(cx + hw * 0.55, y, 0, cx + hw * 0.08, y, ht, cx - hw * 0.45, y, 0, cx + hw * 0.08, y, -ht);
    if (i > 0) {
      const a = (i - 1) * 4, b = i * 4;
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        idx.push(a + k, b + k, a + k2, a + k2, b + k, b + k2);
      }
    }
  }
  // tip cap
  const last = rings * 4;
  idx.push(last, last + 1, last + 3, last, last + 3, last + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Katana in hand: grip at origin, blade points down -Y and curves toward +X. */
export function buildKatana(mats, { len = 1.02, bladeMat = mats.steel, wrapMat = mats.wrapRed, guardMat = mats.gold, tassel = true, glowEdge = false } = {}) {
  const g = new THREE.Group(); g.name = 'katana';
  // hilt (tsuka)
  part(g, new THREE.CylinderGeometry(0.026, 0.029, 0.3, 10), wrapMat, 0, 0.02, 0);
  // diamond wrap pattern diamonds
  for (let i = 0; i < 6; i++) {
    const yy = 0.13 - i * 0.045;
    part(g, new THREE.SphereGeometry(0.018, 6, 4), mats.goldDark, 0.026, yy, 0, 0, 0, 0, 0.8, 1, 0.6);
    part(g, new THREE.SphereGeometry(0.018, 6, 4), mats.goldDark, -0.026, yy, 0, 0, 0, 0, 0.8, 1, 0.6);
  }
  part(g, new THREE.CylinderGeometry(0.034, 0.036, 0.035, 10), mats.gold, 0, 0.176, 0);
  // tsuba guard
  part(g, new THREE.CylinderGeometry(0.074, 0.074, 0.018, 16), guardMat, 0, -0.135, 0);
  part(g, new THREE.TorusGeometry(0.074, 0.012, 6, 18), mats.goldDark, 0, -0.135, 0, PI / 2, 0, 0);
  // habaki collar
  part(g, new THREE.BoxGeometry(0.055, 0.07, 0.03), mats.gold, 0.008, -0.18, 0);
  // blade
  const blade = part(g, makeBladeGeometry(len, 0.056, 0.115, 0.016), bladeMat, 0.0, -0.16, 0);
  // bright hamon edge (thin, slightly proud of the cutting edge)
  if (glowEdge) {
    const edge = part(g, makeBladeGeometry(len * 0.995, 0.014, 0.118, 0.019), mats.bladeGlow, 0.016, -0.16, 0);
    edge.material = mats.bladeGlow;
  }
  if (tassel) {
    part(g, new THREE.CylinderGeometry(0.008, 0.012, 0.16, 5), mats.ropeRed, 0, 0.26, 0, 0, 0, 0.2);
    part(g, new THREE.ConeGeometry(0.03, 0.15, 6), mats.crimsonBright, 0.035, 0.32, 0, 0, 0, 0.35);
  }
  g.userData.bladeLen = len + 0.16;
  return g;
}

/** Heavy oni axe: haft along +Y, crescent blade facing +X, glowing edge halo. */
export function buildOniAxe(mats) {
  const g = new THREE.Group(); g.name = 'oni_axe';
  // long wrapped haft
  part(g, new THREE.CylinderGeometry(0.038, 0.045, 1.55, 10), mats.wood, 0, 0.2, 0);
  part(g, new THREE.CylinderGeometry(0.052, 0.052, 0.42, 10), mats.leatherDark, 0, 0.0, 0);
  for (let i = 0; i < 5; i++) part(g, new THREE.TorusGeometry(0.052, 0.012, 6, 12), mats.ropeGold, 0, 0.17 - i * 0.085, 0, PI / 2, 0, 0);
  part(g, new THREE.SphereGeometry(0.075, 10, 8), mats.goldDark, 0, -0.6, 0);
  part(g, new THREE.ConeGeometry(0.065, 0.22, 6), mats.ironDark, 0, -0.71, 0, PI, 0, 0);
  // collar
  part(g, new THREE.BoxGeometry(0.17, 0.34, 0.14), mats.ironDark, 0, 0.84, 0);
  part(g, new THREE.BoxGeometry(0.2, 0.08, 0.17), mats.gold, 0, 0.69, 0);
  part(g, new THREE.BoxGeometry(0.2, 0.08, 0.17), mats.gold, 0, 1.0, 0);

  // blade profile
  const shape = new THREE.Shape();
  shape.moveTo(0.02, 0.64);
  shape.quadraticCurveTo(0.44, 0.56, 0.72, 0.72);
  shape.quadraticCurveTo(1.02, 0.9, 0.98, 1.24);
  shape.quadraticCurveTo(0.66, 1.1, 0.36, 1.16);
  shape.quadraticCurveTo(0.16, 1.2, 0.02, 1.2);
  shape.closePath();
  const ex = { depth: 0.075, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 1, curveSegments: 10 };
  const bladeGeo = new THREE.ExtrudeGeometry(shape, ex); bladeGeo.translate(0, 0, -0.0375);
  const blade = part(g, bladeGeo, mats.ironDark, 0, 0, 0);
  // inlaid gold plate
  const inner = new THREE.Shape();
  inner.moveTo(0.12, 0.78); inner.quadraticCurveTo(0.42, 0.72, 0.64, 0.86);
  inner.quadraticCurveTo(0.82, 0.96, 0.82, 1.13); inner.quadraticCurveTo(0.56, 1.02, 0.3, 1.06); inner.quadraticCurveTo(0.16, 1.08, 0.1, 1.08); inner.closePath();
  const inGeo = new THREE.ExtrudeGeometry(inner, { depth: 0.1, bevelEnabled: false, curveSegments: 8 }); inGeo.translate(0, 0, -0.05);
  part(g, inGeo, mats.goldDark, 0, 0, 0);
  // glowing outer edge halo
  const glowShape = new THREE.Shape();
  glowShape.moveTo(0.02, 0.60);
  glowShape.quadraticCurveTo(0.46, 0.5, 0.76, 0.67);
  glowShape.quadraticCurveTo(1.1, 0.87, 1.06, 1.32);
  glowShape.quadraticCurveTo(0.66, 1.16, 0.32, 1.22);
  glowShape.quadraticCurveTo(0.14, 1.26, 0.02, 1.26);
  glowShape.closePath();
  const glowGeo = new THREE.ExtrudeGeometry(glowShape, { depth: 0.04, bevelEnabled: false, curveSegments: 10 }); glowGeo.translate(0, 0, -0.02);
  const glow = part(g, glowGeo, mats.glowEmber, 0.0, 0.0, 0);
  glow.userData.glow = true; glow.userData.dynamic = true;
  // back spike
  part(g, new THREE.ConeGeometry(0.085, 0.44, 6), mats.ironDark, -0.28, 0.94, 0, 0, 0, PI / 2);
  part(g, new THREE.SphereGeometry(0.11, 8, 6), mats.goldDark, 0.1, 0.92, 0);
  g.userData.bladeLen = 1.55;
  g.userData.glowMesh = glow;
  return g;
}

/* ================================================================== */
/*  SHARED BODY PIECES                                                 */
/* ================================================================== */
export function addCapeAnchors(rig, width, height, zBack = 0.17, yOff = 0.2) {
  // returns a function computing world-space top-row anchors from the chest bone
  const cols = arguments[4] || 10;
  return function (out) {
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1) - 0.5;
      const v = out[c] || (out[c] = new THREE.Vector3());
      v.set(u * width, yOff - Math.abs(u) * 0.07, zBack - Math.abs(u) * 0.08);
      rig.chest.localToWorld(v);
    }
    return out;
  };
}
