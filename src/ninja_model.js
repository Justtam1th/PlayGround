import * as THREE from 'three';
import { part, ball, limbGeo, buildKatana, mergeRigMeshes } from './rig.js';

const PI = Math.PI;

/* ================================================================== */
/*  SHADOW CLAN NINJA — hooded shinobi, wrapped limbs, glowing eyes    */
/* ================================================================== */
export function buildNinja(rig, mats, variant = 0) {
  const m = mats;
  const accents = [0x4a2a72, 0x7a1b22, 0x1b335a, 0x54205f, 0x6b3a16];
  const accent = new THREE.MeshStandardMaterial({ color: accents[variant % accents.length], roughness: 0.86, metalness: 0.0 });
  const accentDark = new THREE.MeshStandardMaterial({ color: 0x15131b, roughness: 0.92 });
  const cloth = m.blackCloth, cloth2 = m.charcoal;

  /* pelvis, sash and pouches */
  part(rig.hips, new THREE.SphereGeometry(0.2, 12, 8), cloth, 0, -0.04, 0, 0, 0, 0, 1.16, 0.8, 0.95);
  part(rig.hips, new THREE.CylinderGeometry(0.215, 0.225, 0.12, 14, 1, true), accent, 0, 0.065, 0, 0, 0, 0, 1, 1, 0.76);
  part(rig.hips, new THREE.CylinderGeometry(0.22, 0.22, 0.045, 14, 1, true), accentDark, 0, 0.14, 0, 0, 0, 0, 1, 1, 0.78);
  // rope belt
  part(rig.hips, new THREE.TorusGeometry(0.225, 0.016, 5, 18), m.ropeGold, 0, 0.02, 0, PI / 2, 0, 0, 1, 1, 0.78);
  // sash knot + hanging tail
  part(rig.hips, new THREE.SphereGeometry(0.055, 8, 6), accent, 0.16, 0.03, -0.15, 0, 0, 0, 1.1, 1.0, 0.7);
  part(rig.hips, new THREE.BoxGeometry(0.075, 0.36, 0.022), accent, 0.19, -0.15, -0.17, 0.08, 0, -0.18);
  part(rig.hips, new THREE.BoxGeometry(0.065, 0.28, 0.022), accent, 0.1, -0.11, -0.185, 0.05, 0, 0.25);
  // hip pouches + shuriken holster
  part(rig.hips, new THREE.BoxGeometry(0.11, 0.13, 0.09), m.leatherDark, -0.2, -0.03, -0.06, 0, 0.35, 0.05);
  part(rig.hips, new THREE.BoxGeometry(0.08, 0.16, 0.065), m.leather, 0.2, -0.06, 0.07, 0, -0.3, 0);
  part(rig.hips, new THREE.BoxGeometry(0.085, 0.04, 0.07), m.ironDark, 0.2, 0.02, 0.07, 0, -0.3, 0);
  // short tantō strapped at the lower back
  part(rig.hips, new THREE.CylinderGeometry(0.025, 0.025, 0.46, 6), m.blackLacquer, -0.02, 0.02, 0.19, 0.3, 0, PI / 2 - 0.25);
  part(rig.hips, new THREE.CylinderGeometry(0.045, 0.045, 0.02, 10), m.ironDark, 0.2, 0.085, 0.155, 0.3, 0, PI / 2 - 0.25);

  /* legs */
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    const thigh = rig['thigh' + side], shin = rig['shin' + side], foot = rig['foot' + side];
    part(thigh, limbGeo(0.46, 0.14, 0.11, 9), cloth2, 0, 0.02, 0);
    ball(thigh, cloth2, 0.108, 0, 0.0, 0, 1, 0.9, 1);
    // wrapped thigh cords
    for (const yy of [-0.16, -0.23, -0.3]) part(thigh, new THREE.TorusGeometry(0.128 - (-yy) * 0.1, 0.012, 5, 12), accentDark, 0, yy, 0, PI / 2, 0, 0);
    ball(shin, cloth2, 0.098, 0, -0.01, 0, 1, 0.9, 1);
    part(shin, limbGeo(0.43, 0.105, 0.075, 9), cloth, 0, 0.0, 0);
    // shin wraps — alternating bands
    for (let k = 0; k < 6; k++) {
      part(shin, new THREE.CylinderGeometry(0.105 - k * 0.004, 0.099 - k * 0.004, 0.055, 9, 1, true), k % 2 ? cloth2 : accentDark, 0, -0.11 - k * 0.055, 0, 0, 0, 0, 1, 1, 0.92);
    }
    // small greave plate
    part(shin, new THREE.BoxGeometry(0.095, 0.24, 0.04), m.ironDark, 0, -0.18, -0.09, -0.04, 0, 0);
    part(shin, new THREE.BoxGeometry(0.07, 0.022, 0.02), accent, 0, -0.11, -0.115);
    part(shin, new THREE.BoxGeometry(0.07, 0.022, 0.02), accent, 0, -0.25, -0.115);
    // tabi boots + sandal
    part(shin, new THREE.CylinderGeometry(0.08, 0.074, 0.1, 9), accentDark, 0, -0.4, 0);
    part(foot, new THREE.BoxGeometry(0.12, 0.085, 0.25), cloth, 0, -0.018, -0.055);
    part(foot, new THREE.BoxGeometry(0.135, 0.028, 0.285), m.wood, 0, -0.06, -0.06);
    part(foot, new THREE.BoxGeometry(0.125, 0.022, 0.03), accent, 0, 0.012, -0.09, 0.3, 0, 0);
  }

  /* torso */
  part(rig.spine, new THREE.CylinderGeometry(0.195, 0.21, 0.25, 12), cloth, 0, 0.0, 0, 0, 0, 0, 1, 1, 0.76);
  // wrapped belly bands
  for (const yy of [-0.06, 0.02, 0.1]) part(rig.spine, new THREE.TorusGeometry(0.203, 0.013, 5, 16), accentDark, 0, yy, 0, PI / 2, 0, 0, 1, 1, 0.76);
  part(rig.chest, new THREE.CylinderGeometry(0.235, 0.205, 0.42, 14), cloth, 0, 0.06, 0, 0, 0, 0, 1, 1, 0.76);
  // light lamellar chest protector (front & back plates)
  part(rig.chest, new THREE.BoxGeometry(0.31, 0.32, 0.065), m.ironDark, 0, 0.09, -0.158, 0.02, 0, 0);
  part(rig.chest, new THREE.BoxGeometry(0.26, 0.28, 0.065), m.ironDark, 0, 0.09, 0.158, -0.02, 0, 0);
  for (const yy of [0.2, 0.12, 0.04, -0.04]) {
    part(rig.chest, new THREE.BoxGeometry(0.31, 0.028, 0.078), accentDark, 0, yy, -0.158, 0.02, 0, 0);
    part(rig.chest, new THREE.BoxGeometry(0.26, 0.028, 0.078), accentDark, 0, yy, 0.158, -0.02, 0, 0);
  }
  // crossed chest straps
  for (const s of [-1, 1]) {
    part(rig.chest, new THREE.BoxGeometry(0.04, 0.45, 0.02), accent, s * 0.055, 0.14, -0.197, 0.02, 0, s * 0.42);
    part(rig.chest, new THREE.BoxGeometry(0.04, 0.45, 0.02), accent, s * 0.055, 0.14, 0.197, -0.02, 0, -s * 0.42);
  }
  part(rig.chest, new THREE.CylinderGeometry(0.045, 0.045, 0.025, 10), m.ironDark, 0, 0.21, -0.2, PI / 2, 0, 0);
  // shoulder straps + small shoulder guards
  for (const s of [-1, 1]) part(rig.chest, new THREE.BoxGeometry(0.09, 0.035, 0.3), accentDark, s * 0.15, 0.29, 0);
  // collar wrapping the neck
  part(rig.chest, new THREE.CylinderGeometry(0.115, 0.175, 0.14, 12, 1, true), accent, 0, 0.33, 0, 0, 0, 0, 1, 1, 0.86);
  part(rig.chest, new THREE.CylinderGeometry(0.085, 0.095, 0.13, 8), cloth, 0, 0.4, 0);

  /* arms */
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    const arm = rig['arm' + side], fore = rig['fore' + side], hand = rig['hand' + side];
    part(arm, limbGeo(0.3, 0.08, 0.068, 9), cloth, 0, 0.0, 0);
    ball(arm, accentDark, 0.075, 0, 0.0, 0, 1, 0.9, 1);
    // layered small shoulder guard
    for (let k = 0; k < 2; k++) {
      part(arm, new THREE.CylinderGeometry(0.115 + k * 0.03, 0.145 + k * 0.032, 0.085, 10, 1, true, -PI * 0.62, PI * 1.24), m.ironDark, s * 0.035, 0.0 - k * 0.075, 0, 0, s > 0 ? 0 : PI, 0, 1, 1, 0.86);
      part(arm, new THREE.CylinderGeometry(0.149 + k * 0.032, 0.149 + k * 0.032, 0.017, 10, 1, true, -PI * 0.62, PI * 1.24), accent, s * 0.035, -0.045 - k * 0.075, 0, 0, s > 0 ? 0 : PI, 0, 1, 1, 0.86);
    }
    part(arm, new THREE.BoxGeometry(0.026, 0.14, 0.09), accent, s * 0.07, 0.02, 0, 0, 0, 0);
    part(fore, limbGeo(0.27, 0.068, 0.055, 8), cloth2, 0, 0.0, 0);
    ball(fore, accentDark, 0.064, 0, 0.0, 0, 1, 0.9, 1);
    // forearm wraps
    for (let k = 0; k < 5; k++) {
      part(fore, new THREE.CylinderGeometry(0.068 - k * 0.0025, 0.065 - k * 0.0025, 0.04, 8, 1, true), k % 2 ? cloth : accentDark, 0, -0.055 - k * 0.044, 0);
    }
    part(fore, new THREE.BoxGeometry(0.062, 0.2, 0.032), m.ironDark, 0, -0.14, -0.06, -0.04, 0, 0);
    part(fore, new THREE.BoxGeometry(0.03, 0.02, 0.024), accent, 0, -0.09, -0.08);
    part(fore, new THREE.BoxGeometry(0.03, 0.02, 0.024), accent, 0, -0.19, -0.08);
    // hand + tekko
    ball(hand, accentDark, 0.055, 0, -0.015, 0, 1, 1.1, 0.9);
    part(hand, new THREE.BoxGeometry(0.085, 0.03, 0.045), m.ironDark, 0, 0.012, 0.03);
  }

  /* head: hood, mask, eye slit, headband + trailing tails */
  ball(rig.head, cloth, 0.135, 0, 0.11, 0.005, 0.95, 1.08, 0.98, 14);
  // hood shroud tail at the back
  part(rig.head, new THREE.ConeGeometry(0.085, 0.24, 7), cloth, 0, 0.07, 0.13, 1.0, 0, 0);
  // face mask covering nose/mouth and cheeks
  part(rig.head, new THREE.SphereGeometry(0.128, 12, 8, 0, PI * 2, PI * 0.5, PI * 0.5), cloth2, 0, 0.095, -0.005, 0, 0, 0, 0.96, 0.98, 1.02);
  part(rig.head, new THREE.SphereGeometry(0.105, 12, 8), cloth2, 0, 0.07, -0.055, 0, 0, 0, 1.08, 0.72, 0.72);
  // eye band — only strip of skin
  part(rig.head, new THREE.BoxGeometry(0.2, 0.055, 0.06), m.skin, 0, 0.155, -0.1);
  part(rig.head, new THREE.BoxGeometry(0.23, 0.03, 0.075), accentDark, 0, 0.188, -0.095, 0.1, 0, 0);
  part(rig.head, new THREE.BoxGeometry(0.23, 0.028, 0.075), accentDark, 0, 0.12, -0.095, -0.1, 0, 0);
  for (const s of [-1, 1]) {
    // angry glowing eyes
    part(rig.head, new THREE.BoxGeometry(0.042, 0.017, 0.02), m.eyeGlow, s * 0.046, 0.15, -0.131, 0, 0, s * 0.24);
    part(rig.head, new THREE.BoxGeometry(0.058, 0.018, 0.022), accentDark, s * 0.05, 0.178, -0.128, 0, 0, -s * 0.32);
  }
  // forehead protector headband + metal plate
  part(rig.head, new THREE.CylinderGeometry(0.14, 0.145, 0.06, 14, 1, true, 0, PI * 2), accent, 0, 0.208, 0.004, 0, 0, 0, 1.0, 1, 0.99);
  part(rig.head, new THREE.BoxGeometry(0.15, 0.055, 0.02), m.ironDark, 0, 0.21, -0.132);
  part(rig.head, new THREE.BoxGeometry(0.075, 0.033, 0.022), m.steelDark, 0, 0.21, -0.138);
  // knot + two scarf tails streaming from the back of the head
  part(rig.head, new THREE.SphereGeometry(0.045, 8, 6), accent, 0, 0.2, 0.145, 0, 0, 0, 1.1, 0.8, 0.8);
  const tails = [];
  for (const s of [-1, 1]) {
    const t = new THREE.Group(); t.position.set(s * 0.035, 0.2, 0.14); rig.head.add(t);
    for (let k = 0; k < 4; k++) {
      part(t, new THREE.BoxGeometry(0.06 - k * 0.008, 0.012, 0.17), accent, 0, -0.03 - k * 0.015, 0.1 + k * 0.155, 0.22 * s, s * 0.08, 0);
    }
    t.rotation.x = 1.05 + s * 0.12; t.rotation.y = s * 0.3;
    tails.push(t);
  }
  rig.scarfTails = tails;

  /* weapon */
  rig.weaponR = buildKatana(mats, { len: 0.88, bladeMat: mats.steelDark, wrapMat: mats.wrapDark, guardMat: mats.ironDark, tassel: false, glowEdge: false });
  rig.weaponR.position.set(0, -0.03, 0);
  rig.handR.add(rig.weaponR);

  // back scabbard for the ninjatō
  {
    const s = new THREE.Group(); rig.chest.add(s);
    s.position.set(0.12, 0.06, 0.19); s.rotation.z = -0.65; s.rotation.x = 0.18;
    part(s, new THREE.CylinderGeometry(0.026, 0.022, 0.86, 7), accentDark, 0, 0, 0);
    part(s, new THREE.CylinderGeometry(0.032, 0.032, 0.04, 7), accent, 0, 0.41, 0);
    part(s, new THREE.CylinderGeometry(0.03, 0.028, 0.06, 7), m.ropeGold, 0, -0.41, 0);
  }
  rig.ninjaVariant = variant;
  rig.bodyHeight = 1.8;
  mergeRigMeshes(rig);
  return rig;
}
