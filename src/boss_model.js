import * as THREE from 'three';
import { part, ball, limbGeo, buildKatana, buildOniAxe, addCapeAnchors, mergeRigMeshes } from './rig.js';

const PI = Math.PI;

/* ================================================================== */
/*  ONI-GENERAL KUROGANE — armoured axe lord, phase-two ember core     */
/*  Built on the same 18-joint rig, scaled 1.42× in game.              */
/* ================================================================== */
export function buildBoss(rig, mats, bossCapeMat) {
  const m = mats;
  const bronze = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, metalness: 0.9, roughness: 0.36, envMapIntensity: 1.2 });
  const oxblood = new THREE.MeshStandardMaterial({ color: 0x3a0e10, roughness: 0.86, metalness: 0.05 });
  const emberCore = new THREE.MeshStandardMaterial({ color: 0xff7a2a, emissive: 0xff4a12, emissiveIntensity: 3.2, roughness: 0.45 });
  rig.bossEmberMats = [emberCore];

  /* massive pelvis, war-skirt & rope belt */
  part(rig.hips, new THREE.SphereGeometry(0.28, 14, 10), oxblood, 0, -0.04, 0, 0, 0, 0, 1.22, 0.85, 1.02);
  // thick shimenawa-style rope belt
  part(rig.hips, new THREE.TorusGeometry(0.33, 0.048, 8, 22), m.ropeGold, 0, 0.065, 0, PI / 2, 0, 0, 1.0, 1, 0.8);
  part(rig.hips, new THREE.TorusGeometry(0.33, 0.04, 7, 22), m.ropeRed, 0, -0.015, 0, PI / 2, 0, 0, 1.0, 1, 0.8);
  // huge knot and hanging tassels
  part(rig.hips, new THREE.SphereGeometry(0.1, 10, 8), m.ropeGold, 0, 0.04, -0.27, 0, 0, 0, 1.35, 1, 0.8);
  for (const s of [-1, 1]) {
    part(rig.hips, new THREE.CylinderGeometry(0.032, 0.05, 0.46, 7), m.ropeGold, s * 0.1, -0.2, -0.3, 0.1, 0, s * 0.16);
    part(rig.hips, new THREE.ConeGeometry(0.055, 0.18, 6), m.crimsonBright, s * 0.135, -0.5, -0.33, 0.1, 0, s * 0.16);
  }
  // tattered waist cloth front and back
  part(rig.hips, new THREE.BoxGeometry(0.42, 0.62, 0.045), oxblood, 0, -0.36, -0.255, 0.12, 0, 0);
  part(rig.hips, new THREE.BoxGeometry(0.5, 0.72, 0.045), m.crimsonDark, 0, -0.42, 0.25, -0.1, 0, 0);
  part(rig.hips, new THREE.BoxGeometry(0.17, 0.12, 0.06), m.gold, 0, -0.1, -0.3, 0.1, 0, 0);

  /* kusazuri — five heavy tassets, four lames each */
  rig.kusazuri = [];
  const panels = [[-0.68, 0, 0], [0.68, 0, 0], [-1.55, 0, 0], [1.55, 0, 0], [3.14, 0, 0]];
  for (const [a] of panels) {
    const pg = new THREE.Group();
    pg.position.set(Math.sin(a) * 0.34, 0.0, -Math.cos(a) * 0.27);
    pg.rotation.y = PI - a;
    rig.hips.add(pg); rig.kusazuri.push(pg);
    for (let k = 0; k < 4; k++) {
      const w = 0.32 + k * 0.032;
      const yy = -0.055 - k * 0.115, zz = 0.01 + k * 0.03;
      part(pg, new THREE.BoxGeometry(w, 0.125, 0.05), k % 2 ? m.ironDark : m.blackLacquer, 0, yy, zz, 0.15 * k, 0, 0);
      part(pg, new THREE.BoxGeometry(w * 0.92, 0.026, 0.06), k % 2 ? m.goldDark : bronze, 0, yy + 0.046, zz + 0.004, 0.15 * k, 0, 0);
      for (const lx of [-w * 0.32, -w * 0.1, w * 0.12, w * 0.34]) part(pg, new THREE.BoxGeometry(0.03, 0.095, 0.016), m.crimsonBright, lx, yy - 0.005, zz + 0.032, 0.15 * k, 0, 0);
      for (const lx of [-w * 0.44, w * 0.44]) part(pg, new THREE.ConeGeometry(0.036, 0.09, 5), m.gold, lx, yy - 0.035, zz + 0.032, PI, 0, 0);
    }
  }

  /* legs — armoured suneate, oni knee guards */
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    const thigh = rig['thigh' + side], shin = rig['shin' + side], foot = rig['foot' + side];
    part(thigh, limbGeo(0.46, 0.2, 0.165, 10), oxblood, 0, 0.02, 0);
    part(thigh, new THREE.CylinderGeometry(0.19, 0.2, 0.22, 10, 1, true), m.blackLacquer, 0, -0.12, 0, 0, 0, 0, 1.0, 1, 0.92);
    for (const yy of [-0.04, -0.19]) part(thigh, new THREE.TorusGeometry(0.2, 0.017, 5, 16), m.goldDark, 0, yy, 0, PI / 2, 0, 0, 1, 1, 0.92);
    ball(thigh, m.indigo, 0.15, 0, -0.45, 0, 1, 0.85, 1);
    part(shin, limbGeo(0.43, 0.17, 0.13, 10), m.indigo, 0, 0.0, 0);
    // heavy greave front + sides
    part(shin, new THREE.CylinderGeometry(0.17, 0.14, 0.34, 10, 1, true), m.blackLacquer, 0, -0.23, 0, 0, 0, 0, 1.0, 1, 0.95);
    part(shin, new THREE.BoxGeometry(0.22, 0.34, 0.075), m.ironDark, 0, -0.22, -0.12, -0.04, 0, 0);
    for (const yy of [-0.12, -0.21, -0.3]) {
      part(shin, new THREE.BoxGeometry(0.24, 0.032, 0.085), bronze, 0, yy, -0.12, -0.04, 0, 0);
      for (const lx of [-0.065, 0.065]) part(shin, new THREE.BoxGeometry(0.03, 0.036, 0.095), m.crimsonBright, lx, yy, -0.124, -0.04, 0, 0);
    }
    part(shin, new THREE.TorusGeometry(0.15, 0.026, 6, 16), m.goldDark, 0, -0.41, 0, PI / 2, 0, 0, 1, 1, 0.95);
    // ferocious knee oni face
    ball(shin, m.ironDark, 0.13, 0, 0.0, -0.09, 1.15, 0.95, 0.55);
    for (const hs of [-1, 1]) {
      part(shin, new THREE.ConeGeometry(0.034, 0.14, 5), m.gold, hs * 0.075, 0.075, -0.13, -0.25, 0, -hs * 0.45);
      part(shin, new THREE.BoxGeometry(0.032, 0.018, 0.025), m.glowRed, hs * 0.045, 0.02, -0.16, 0, 0, -hs * 0.3);
    }
    // heavy sabaton
    part(shin, new THREE.CylinderGeometry(0.13, 0.12, 0.12, 10), m.ironDark, 0, -0.4, 0);
    part(foot, new THREE.BoxGeometry(0.19, 0.1, 0.31), m.blackLacquer, 0, -0.015, -0.065);
    part(foot, new THREE.BoxGeometry(0.205, 0.045, 0.35), m.ironDark, 0, -0.06, -0.07);
    part(foot, new THREE.BoxGeometry(0.18, 0.055, 0.08), bronze, 0, -0.005, -0.2, 0.18, 0, 0);
    for (const zz of [-0.02, -0.12]) part(foot, new THREE.BoxGeometry(0.195, 0.025, 0.04), m.crimsonBright, 0, 0.03, zz);
  }

  /* torso — towering cuirass with glowing oni core */
  part(rig.spine, new THREE.CylinderGeometry(0.27, 0.29, 0.26, 14), m.leatherDark, 0, 0.0, 0, 0, 0, 0, 1, 1, 0.8);
  part(rig.chest, new THREE.CylinderGeometry(0.37, 0.31, 0.5, 18), m.blackLacquer, 0, 0.085, 0, 0, 0, 0, 1.0, 1, 0.8);
  // iron rib bands
  for (const [yy, mat] of [[0.29, bronze], [0.19, m.ironDark], [0.09, bronze], [-0.03, m.ironDark], [-0.15, m.goldDark]]) {
    part(rig.chest, new THREE.TorusGeometry(0.345 + yy * 0.1, 0.032, 7, 22), mat, 0, yy, 0, PI / 2, 0, 0, 1, 1, 0.8);
  }
  for (let r = 0; r < 4; r++) for (let k = -3; k <= 3; k++) {
    const ang = k * 0.3, yy = 0.24 - r * 0.11;
    for (const zs of [-1, 1]) {
      part(rig.chest, new THREE.BoxGeometry(0.035, 0.095, 0.028), m.crimsonBright,
        Math.sin(ang) * 0.36 * (zs > 0 ? 1 : -1), yy, zs * Math.cos(ang) * 0.29);
    }
  }
  // glowing oni furnace set into the breastplate (front -Z)
  part(rig.chest, new THREE.CylinderGeometry(0.135, 0.135, 0.06, 20), bronze, 0, 0.15, -0.295, PI / 2, 0, 0);
  part(rig.chest, new THREE.CylinderGeometry(0.098, 0.098, 0.07, 20), m.blackLacquer, 0, 0.15, -0.305, PI / 2, 0, 0);
  part(rig.chest, new THREE.CylinderGeometry(0.062, 0.062, 0.075, 16), emberCore, 0, 0.15, -0.312, PI / 2, 0, 0);
  // oni face grille over the core
  for (const s of [-1, 1]) {
    part(rig.chest, new THREE.BoxGeometry(0.075, 0.024, 0.03), m.gold, s * 0.05, 0.19, -0.345, 0, 0, -s * 0.45);
    part(rig.chest, new THREE.ConeGeometry(0.018, 0.075, 5), m.bone, s * 0.045, 0.105, -0.342, PI, 0, 0);
  }
  part(rig.chest, new THREE.BoxGeometry(0.11, 0.02, 0.03), m.blackLacquer, 0, 0.125, -0.348);
  // gold chain/medallions on the upper chest
  for (const s of [-1, 1]) {
    part(rig.chest, new THREE.TorusGeometry(0.07, 0.018, 6, 16), m.gold, s * 0.22, 0.27, -0.26, 0.15, 0, s * 0.3);
    part(rig.chest, new THREE.ConeGeometry(0.035, 0.11, 6), m.gold, s * 0.28, 0.33, -0.19, 0, 0, -s * 0.6);
  }
  // giant shoulder yokes / watagami
  for (const s of [-1, 1]) {
    part(rig.chest, new THREE.BoxGeometry(0.2, 0.075, 0.43), m.blackLacquer, s * 0.235, 0.36, 0);
    part(rig.chest, new THREE.BoxGeometry(0.22, 0.04, 0.06), m.gold, s * 0.235, 0.395, -0.17);
    part(rig.chest, new THREE.BoxGeometry(0.22, 0.04, 0.06), m.gold, s * 0.235, 0.395, 0.17);
  }
  // gorget
  part(rig.chest, new THREE.CylinderGeometry(0.17, 0.25, 0.16, 16, 1, true), m.ironDark, 0, 0.43, -0.005, 0.1, 0, 0, 1, 1, 0.88);
  part(rig.chest, new THREE.TorusGeometry(0.175, 0.024, 6, 20), bronze, 0, 0.5, -0.005, PI / 2, 0, 0, 1, 1, 0.88);
  for (const s of [-1, 1]) part(rig.chest, new THREE.ConeGeometry(0.03, 0.14, 5), m.gold, s * 0.21, 0.5, -0.1, -0.3, 0, -s * 0.35);

  /* arms & colossal spiked sode */
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    const arm = rig['arm' + side], fore = rig['fore' + side], hand = rig['hand' + side];
    part(arm, limbGeo(0.3, 0.125, 0.11, 10), oxblood, 0, 0.0, 0);
    part(arm, new THREE.CylinderGeometry(0.125, 0.135, 0.2, 10, 1, true), m.blackLacquer, 0, -0.1, 0);
    ball(arm, m.ironDark, 0.115, 0, 0.0, 0, 1, 0.9, 1);
    const sodeG = new THREE.Group(); sodeG.position.set(s * 0.04, 0.02, 0); sodeG.rotation.z = -s * 0.16; arm.add(sodeG);
    for (let k = 0; k < 4; k++) {
      const rT = 0.21 + k * 0.035, rB = 0.255 + k * 0.042, hh = 0.115;
      part(sodeG, new THREE.CylinderGeometry(rT, rB, hh, 14, 1, true), k % 2 ? m.ironDark : m.blackLacquer, 0, 0.03 - k * 0.095, 0, 0, 0, 0, 1.0, 1, 0.86);
      part(sodeG, new THREE.TorusGeometry(rB, 0.018, 5, 16), k % 2 ? bronze : m.goldDark, 0, 0.03 - k * 0.095 - hh / 2, 0, PI / 2, 0, 0, 1, 1, 0.86);
      // three spikes per lame on the outer side
      for (const a of [-0.75, 0, 0.75]) {
        part(sodeG, new THREE.ConeGeometry(0.035, 0.14, 5), m.gold, Math.sin(s * a + s * 0) * rB * 0.99, 0.03 - k * 0.095, Math.cos(a) * rB * 0.8, 0, s * 0.1, 0);
      }
      for (const a of [-0.38, 0.0, 0.38]) part(sodeG, new THREE.BoxGeometry(0.034, 0.1, 0.024), m.crimsonBright, s * Math.sin(a) * rB, 0.03 - k * 0.095, Math.cos(a) * rB * 0.87);
    }
    // huge shoulder crest plate
    part(sodeG, new THREE.CylinderGeometry(0.19, 0.25, 0.075, 14, 1, true), m.blackLacquer, 0, 0.1, 0, 0, 0, 0, 1, 1, 0.9);
    part(sodeG, new THREE.TorusGeometry(0.195, 0.02, 6, 16), m.gold, 0, 0.135, 0, PI / 2, 0, 0, 1, 1, 0.9);
    for (const a of [-0.6, 0, 0.6]) part(sodeG, new THREE.ConeGeometry(0.045, 0.22, 6), m.gold, s * Math.sin(a) * 0.2, 0.245, Math.cos(a) * 0.19, 0, 0, -s * Math.sin(a) * 0.45);
    // forearms — iron bracers
    part(fore, limbGeo(0.27, 0.115, 0.1, 10), m.leatherDark, 0, 0.0, 0);
    ball(fore, m.ironDark, 0.11, 0, 0.0, 0, 1, 0.9, 1);
    part(fore, new THREE.CylinderGeometry(0.125, 0.105, 0.24, 10, 1, true), m.blackLacquer, 0, -0.14, 0);
    for (const yy of [-0.05, -0.14, -0.23]) part(fore, new THREE.TorusGeometry(0.12 - (yy + 0.05) * 0.1, 0.018, 5, 14), bronze, 0, yy, 0, PI / 2, 0, 0);
    part(fore, new THREE.BoxGeometry(0.13, 0.22, 0.055), m.ironDark, 0, -0.15, -0.1, -0.04, 0, 0);
    for (const yy of [-0.09, -0.16, -0.23]) part(fore, new THREE.BoxGeometry(0.09, 0.026, 0.03), m.crimsonBright, 0, yy, -0.13);
    // gauntlet
    ball(hand, m.ironDark, 0.1, 0, -0.02, 0, 1.05, 1.12, 0.95);
    part(hand, new THREE.BoxGeometry(0.15, 0.055, 0.08), bronze, 0, 0.02, 0.05);
    for (const kx of [-0.055, 0, 0.055]) part(hand, new THREE.ConeGeometry(0.022, 0.07, 5), m.gold, kx, 0.08, 0.07, 0.4, 0, 0);
  }

  /* head — demon helm with great horns, tusks and burning gaze */
  ball(rig.head, m.skinShadow, 0.135, 0, 0.105, 0, 0.96, 1.08, 0.98, 14);
  // oni menpo: dark red lacquer face with ridged snarl
  part(rig.head, new THREE.SphereGeometry(0.14, 16, 10, 0, PI * 2, PI * 0.42, PI * 0.58), m.ironDark, 0, 0.09, -0.02, 0, 0, 0, 1.02, 1.0, 1.04);
  part(rig.head, new THREE.SphereGeometry(0.12, 14, 10), m.ironWarm, 0, 0.075, -0.075, 0, 0, 0, 1.12, 0.8, 0.8);
  part(rig.head, new THREE.ConeGeometry(0.055, 0.11, 5), m.ironDark, 0, 0.125, -0.15, 0.8, PI / 4, 0);
  // snarl mouth with bone fangs
  part(rig.head, new THREE.BoxGeometry(0.13, 0.035, 0.04), m.blackCloth, 0, 0.035, -0.165);
  for (const s of [-1, 1]) {
    part(rig.head, new THREE.ConeGeometry(0.022, 0.085, 6), m.bone, s * 0.055, 0.01, -0.175, PI + 0.15, 0, s * 0.12);
    part(rig.head, new THREE.ConeGeometry(0.02, 0.07, 6), m.bone, s * 0.03, 0.06, -0.18, -0.1, 0, -s * 0.12);
    // brows + burning eyes
    part(rig.head, new THREE.BoxGeometry(0.082, 0.03, 0.05), m.blackLacquer, s * 0.068, 0.165, -0.143, 0, 0, -s * 0.42);
    part(rig.head, new THREE.BoxGeometry(0.058, 0.028, 0.035), m.glowRed, s * 0.062, 0.132, -0.157, 0, 0, -s * 0.3);
    part(rig.head, new THREE.BoxGeometry(0.06, 0.025, 0.035), m.blackLacquer, s * 0.065, 0.095, -0.15, 0, 0, s * 0.4);
    // cheek tusks / spikes
    part(rig.head, new THREE.ConeGeometry(0.028, 0.13, 6), m.gold, s * 0.135, 0.075, -0.06, 0, 0, -s * 1.15);
  }
  // kabuto bowl — black lacquer with radiating ridges
  part(rig.head, new THREE.SphereGeometry(0.205, 20, 12, 0, PI * 2, 0, PI * 0.58), m.blackLacquer, 0, 0.135, 0, 0, 0, 0, 1.0, 0.98, 1.06);
  part(rig.head, new THREE.CylinderGeometry(0.215, 0.25, 0.05, 20), m.ironDark, 0, 0.165, -0.008, 0.07, 0, 0, 1.0, 1, 1.04);
  part(rig.head, new THREE.BoxGeometry(0.3, 0.04, 0.16), m.blackLacquer, 0, 0.18, -0.17, 0.38, 0, 0);
  part(rig.head, new THREE.BoxGeometry(0.32, 0.026, 0.03), m.gold, 0, 0.165, -0.245, 0.38, 0, 0);
  for (let k = 0; k < 6; k++) {
    part(rig.head, new THREE.TorusGeometry(0.207, 0.012, 5, 22, PI), k % 2 ? bronze : m.goldDark, 0, 0.135, 0, 0, k * PI / 6, 0, 1.0, 0.98, 1.06);
  }
  part(rig.head, new THREE.CylinderGeometry(0.05, 0.065, 0.05, 10), m.gold, 0, 0.338, 0);
  // great demon horns (kabuto horns) sweeping up and outward
  for (const s of [-1, 1]) {
    const horn = new THREE.Group(); horn.position.set(s * 0.13, 0.24, -0.14); rig.head.add(horn);
    const pts = [
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(s * 0.15, 0.14, -0.04),
      new THREE.Vector3(s * 0.28, 0.33, -0.03), new THREE.Vector3(s * 0.34, 0.55, 0.04),
    ];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dir = new THREE.Vector3().subVectors(b, a); const len = dir.length();
      const mg = new THREE.Mesh(new THREE.CylinderGeometry(0.04 - i * 0.011, 0.056 - i * 0.012, len * 1.08, 8), i === 0 ? m.goldDark : m.gold, 0, 0, 0);
      mg.position.copy(a).addScaledVector(dir, 0.5);
      mg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      mg.castShadow = true; horn.add(mg);
    }
    part(horn, new THREE.SphereGeometry(0.055, 8, 6), bronze, 0, 0, 0, 0, 0, 0, 1, 1.2, 1);
  }
  // shikoro — four wide neck lamellae
  for (let k = 0; k < 4; k++) {
    const rT = 0.205 + k * 0.036, rB = 0.255 + k * 0.044, y = 0.1 - k * 0.082;
    const geo = new THREE.CylinderGeometry(rT, rB, 0.095, 18, 1, true, PI + 0.7, PI * 2 - 1.4);
    part(rig.head, geo, k % 2 ? m.ironDark : m.blackLacquer, 0, y, 0.012, 0.16, 0, 0, 1.0, 1, 0.95);
    const rim = new THREE.TorusGeometry(rB + 0.003, 0.015, 5, 24, PI * 2 - 1.4);
    part(rig.head, rim, k % 2 ? m.goldDark : m.crimsonBright, 0, y - 0.042, 0.012, PI / 2, 0, PI + 0.7 + PI / 2, 1.0, 1, 0.95);
  }
  // fukigaeshi side wings with gold oni crests
  for (const s of [-1, 1]) {
    const fg = new THREE.Group(); fg.position.set(s * 0.25, 0.15, -0.02); fg.rotation.y = s * 0.55; fg.rotation.z = s * 0.22; rig.head.add(fg);
    part(fg, new THREE.BoxGeometry(0.05, 0.18, 0.17), m.blackLacquer, 0, 0, 0);
    part(fg, new THREE.BoxGeometry(0.055, 0.03, 0.18), m.gold, 0, 0.09, 0);
    part(fg, new THREE.CylinderGeometry(0.04, 0.04, 0.055, 12), m.gold, s * 0.006, 0.0, 0, 0, 0, PI / 2);
  }
  // tattered neck mantle
  for (let i = 0; i < 7; i++) {
    const a = -1.1 + i * 0.37;
    part(rig.chest, new THREE.ConeGeometry(0.075, 0.24, 5), m.crimsonDark, Math.sin(a) * 0.27, 0.39 + Math.abs(a) * 0.02, Math.cos(a) * 0.23 + 0.02, 2.56, 0, -a * 0.5);
  }

  /* dual oni axes */
  rig.weaponR = buildOniAxe(mats); rig.weaponR.position.set(0, -0.05, 0); rig.handR.add(rig.weaponR);
  rig.weaponL = buildOniAxe(mats); rig.weaponL.position.set(0, -0.05, 0); rig.handL.add(rig.weaponL);
  rig.axeGlows = [rig.weaponR.userData.glowMesh, rig.weaponL.userData.glowMesh];

  // tattered cape metadata & anchor function
  rig.capeCols = 10; rig.capeRows = 15; rig.capeWidth = 1.12; rig.capeHeight = 1.55;
  rig.capeAnchor = addCapeAnchors(rig, 1.12, 1.55, 0.30, 0.34, 10);
  rig.capeMat = bossCapeMat;
  rig.bodyHeight = 2.55;
  mergeRigMeshes(rig);
  return rig;
}
