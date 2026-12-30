import * as THREE from 'three';
import { part, ball, limbGeo, shellGeo, buildKatana, addCapeAnchors, mergeRigMeshes } from './rig.js';

const PI = Math.PI;

/* ================================================================== */
/*  THE RONIN — player samurai                                         */
/*  Black lacquered ō-yoroi, crimson cords & haori, golden crescent    */
/*  maedate, katana with glowing hamon. Fully articulated rig.         */
/* ================================================================== */
export function buildSamurai(rig, mats) {
  const m = mats;

  /* ---------------- PELVIS / OBI / SCABBARD ---------------------- */
  part(rig.hips, new THREE.SphereGeometry(0.225, 14, 10), m.indigo, 0, -0.04, 0, 0, 0, 0, 1.25, 0.82, 1.0);
  // obi sash
  part(rig.hips, new THREE.CylinderGeometry(0.238, 0.248, 0.135, 16, 1, true), m.crimson, 0, 0.075, 0, 0, 0, 0, 1.0, 1, 0.78);
  part(rig.hips, new THREE.TorusGeometry(0.242, 0.02, 6, 20), m.crimsonBright, 0, 0.125, 0, PI / 2, 0, 0, 1, 1, 0.78);
  part(rig.hips, new THREE.TorusGeometry(0.246, 0.02, 6, 20), m.crimsonDark, 0, 0.02, 0, PI / 2, 0, 0, 1, 1, 0.78);
  // gold buckle plate
  part(rig.hips, new THREE.CylinderGeometry(0.055, 0.055, 0.03, 14), m.gold, 0, 0.075, -0.19, PI / 2, 0, 0);
  part(rig.hips, new THREE.TorusGeometry(0.036, 0.011, 6, 14), m.ironDark, 0, 0.075, -0.208);
  // obi knot at the back-left
  part(rig.hips, new THREE.SphereGeometry(0.07, 10, 8), m.crimsonBright, 0.16, 0.07, 0.17, 0, 0, 0, 1.3, 0.85, 0.7);
  part(rig.hips, new THREE.BoxGeometry(0.09, 0.36, 0.025), m.crimson, 0.21, -0.1, 0.19, 0.15, 0, -0.35);
  part(rig.hips, new THREE.BoxGeometry(0.08, 0.3, 0.025), m.crimson, 0.11, -0.07, 0.2, 0.1, 0, 0.28);

  // scabbard (saya) thrust through the sash on the left hip
  {
    const saya = new THREE.Group(); rig.hips.add(saya);
    const p0 = new THREE.Vector3(-0.2, 0.1, -0.14), p1 = new THREE.Vector3(-0.36, -0.36, 0.84);
    const dir = new THREE.Vector3().subVectors(p1, p0), len = dir.length();
    const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
    saya.position.copy(mid);
    saya.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    part(saya, new THREE.CylinderGeometry(0.031, 0.026, len, 8), m.blackLacquer, 0, 0, 0);
    part(saya, new THREE.CylinderGeometry(0.036, 0.036, 0.05, 8), m.gold, 0, -len / 2 + 0.025, 0);
    part(saya, new THREE.CylinderGeometry(0.037, 0.037, 0.05, 8), m.gold, 0, len / 2 - 0.04, 0);
    part(saya, new THREE.CylinderGeometry(0.035, 0.035, 0.1, 8), m.crimsonBright, 0, len / 2 - 0.22, 0);
    part(saya, new THREE.CylinderGeometry(0.035, 0.035, 0.06, 8), m.ropeGold, 0, len / 2 - 0.6, 0);
  }

  /* ---------------- KUSAZURI (armoured skirt) -------------------- */
  rig.kusazuri = [];
  const panels = [[-0.62, -1], [0.62, -1], [-1.52, 0], [1.52, 0], [3.14, 0]];
  for (let pi = 0; pi < panels.length; pi++) {
    const [a, ] = panels[pi];
    const pg = new THREE.Group();
    pg.position.set(Math.sin(a) * 0.255, 0.0, -Math.cos(a) * 0.205);
    pg.rotation.y = PI - a;
    rig.hips.add(pg);
    rig.kusazuri.push(pg);
    for (let k = 0; k < 3; k++) {
      const w = 0.235 + k * 0.028;
      const yy = -0.045 - k * 0.105, zz = 0.012 + k * 0.022;
      part(pg, new THREE.BoxGeometry(w, 0.115, 0.036), k % 2 ? m.ironDark : m.blackLacquer, 0, yy, zz, 0.14 * k, 0, 0);
      // crimson lacing strips
      for (const lx of [-w * 0.3, 0, w * 0.3]) {
        part(pg, new THREE.BoxGeometry(0.022, 0.09, 0.012), m.crimsonBright, lx, yy, zz + 0.023, 0.14 * k, 0, 0);
      }
      // gold studs
      part(pg, new THREE.SphereGeometry(0.015, 6, 4), m.gold, -w * 0.43, yy + 0.035, zz + 0.022, 0.14 * k, 0, 0);
      part(pg, new THREE.SphereGeometry(0.015, 6, 4), m.gold, w * 0.43, yy + 0.035, zz + 0.022, 0.14 * k, 0, 0);
    }
  }

  /* ---------------- LEGS ------------------------------------------ */
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    const thigh = rig['thigh' + side], shin = rig['shin' + side], foot = rig['foot' + side];
    // baggy hakama thigh
    part(thigh, limbGeo(0.46, 0.16, 0.135, 10), m.indigo, 0, 0.02, 0);
    part(thigh, new THREE.SphereGeometry(0.14, 10, 8), m.indigo, 0, 0.0, 0, 0, 0, 0, 1.0, 0.9, 1.0);
    ball(thigh, m.indigo, 0.12, 0, -0.45, 0, 1, 0.8, 1);
    // cloth folds
    part(thigh, new THREE.BoxGeometry(0.018, 0.32, 0.03), m.indigoLight, s * 0.11, -0.2, -0.08, 0.05, 0, 0.06);
    // shin — hakama tucked into greaves
    part(shin, limbGeo(0.43, 0.125, 0.095, 10), m.indigo, 0, 0.0, 0);
    // suneate greave (front plate)
    part(shin, new THREE.BoxGeometry(0.145, 0.3, 0.06), m.blackLacquer, 0, -0.2, -0.095, -0.05, 0, 0);
    part(shin, new THREE.BoxGeometry(0.155, 0.05, 0.07), m.gold, 0, -0.07, -0.093);
    part(shin, new THREE.BoxGeometry(0.145, 0.04, 0.065), m.ironDark, 0, -0.34, -0.096);
    for (const yy of [-0.14, -0.21, -0.28]) part(shin, new THREE.BoxGeometry(0.11, 0.018, 0.02), m.crimsonBright, 0, yy, -0.122, -0.05, 0, 0);
    // knee poleyn
    ball(shin, m.blackLacquer, 0.085, 0, 0.0, -0.085, 1.0, 0.95, 0.5);
    part(shin, new THREE.TorusGeometry(0.05, 0.011, 5, 12), m.gold, 0, 0.0, -0.128, 0, 0, 0, 1, 1, 1);
    // wrapped ankle + tabi + waraji sandal
    part(shin, new THREE.CylinderGeometry(0.088, 0.076, 0.1, 10), m.cream, 0, -0.4, 0);
    part(foot, new THREE.BoxGeometry(0.135, 0.09, 0.25), m.leatherDark, 0, -0.015, -0.06);
    part(foot, new THREE.BoxGeometry(0.15, 0.032, 0.3), m.wood, 0, -0.058, -0.065);
    part(foot, new THREE.BoxGeometry(0.142, 0.025, 0.035), m.ropeRed, 0, 0.018, -0.1, 0.35, 0, 0);
    part(foot, new THREE.SphereGeometry(0.068, 8, 6), m.cream, 0, 0.0, -0.16, 0, 0, 0, 1, 0.75, 1.0);
  }

  /* ---------------- TORSO ----------------------------------------- */
  // abdomen under the cuirass
  part(rig.spine, new THREE.CylinderGeometry(0.225, 0.245, 0.26, 14), m.leatherDark, 0, 0.0, 0, 0, 0, 0, 1, 1, 0.78);
  part(rig.spine, new THREE.TorusGeometry(0.24, 0.018, 6, 18), m.crimson, 0, 0.02, 0, PI / 2, 0, 0, 1, 1, 0.78);

  // dō (cuirass)
  const torsoScaleZ = 0.76;
  part(rig.chest, new THREE.CylinderGeometry(0.292, 0.252, 0.46, 16), m.blackLacquer, 0, 0.085, 0, 0, 0, 0, 1, 1, torsoScaleZ);
  // horizontal lames with gold/iron bands
  for (const [yy, mat] of [[0.26, m.ironDark], [0.14, m.blackLacquer], [0.02, m.ironDark], [-0.1, m.blackLacquer]]) {
    part(rig.chest, new THREE.TorusGeometry(0.272 + yy * 0.07, 0.02, 6, 20), mat, 0, yy, 0, PI / 2, 0, 0, 1, 1, torsoScaleZ);
  }
  for (const yy of [0.2, 0.08, -0.04]) {
    part(rig.chest, new THREE.TorusGeometry(0.29 + yy * 0.04, 0.01, 5, 20), m.goldDark, 0, yy, 0, PI / 2, 0, 0, 1, 1, torsoScaleZ);
  }
  // crimson odoshi lacing rows on the chest front and back
  for (let r = 0; r < 3; r++) {
    for (let k = -2; k <= 2; k++) {
      const ang = k * 0.33;
      const yy = 0.2 - r * 0.12;
      for (const zs of [-1, 1]) {
        part(rig.chest, new THREE.BoxGeometry(0.024, 0.085, 0.02), m.crimsonBright,
          Math.sin(ang) * 0.279 * (zs > 0 ? 1 : -1) * 1.0, yy, zs * Math.cos(ang) * 0.279 * torsoScaleZ * 0.97, 0, 0, 0);
      }
    }
  }
  // gold clan crest on the breastplate (front = -Z)
  part(rig.chest, new THREE.CylinderGeometry(0.062, 0.062, 0.025, 18), m.gold, 0, 0.2, -0.235, PI / 2, 0, 0);
  part(rig.chest, new THREE.CylinderGeometry(0.042, 0.042, 0.03, 18), m.blackLacquer, 0, 0.2, -0.245, PI / 2, 0, 0);
  part(rig.chest, new THREE.BoxGeometry(0.018, 0.078, 0.034), m.gold, 0, 0.2, -0.25);
  for (const s of [-1, 1]) part(rig.chest, new THREE.BoxGeometry(0.07, 0.016, 0.034), m.gold, s * 0.04, 0.14, -0.25, 0, 0, s * 0.6);
  // shoulder straps (watagami)
  for (const s of [-1, 1]) {
    part(rig.chest, new THREE.BoxGeometry(0.115, 0.05, 0.34), m.blackLacquer, s * 0.18, 0.33, 0.0);
    part(rig.chest, new THREE.BoxGeometry(0.13, 0.025, 0.035), m.gold, s * 0.18, 0.355, -0.13);
    part(rig.chest, new THREE.BoxGeometry(0.13, 0.025, 0.035), m.gold, s * 0.18, 0.355, 0.13);
  }
  // gorget (nodowa)
  part(rig.chest, new THREE.CylinderGeometry(0.135, 0.19, 0.12, 14, 1, true), m.ironDark, 0, 0.38, -0.005, 0.1, 0, 0, 1, 1, 0.88);
  part(rig.chest, new THREE.TorusGeometry(0.14, 0.016, 6, 18), m.gold, 0, 0.435, -0.005, PI / 2, 0, 0, 1, 1, 0.88);
  part(rig.chest, new THREE.CylinderGeometry(0.085, 0.1, 0.14, 10), m.skin, 0, 0.42, 0);
  // crimson silk cords crossing the chest
  for (const s of [-1, 1]) {
    part(rig.chest, new THREE.BoxGeometry(0.028, 0.22, 0.03), m.crimsonBright, s * 0.15, 0.29, -0.195, -0.25, 0, s * 0.28);
    part(rig.chest, new THREE.SphereGeometry(0.035, 8, 6), m.crimsonBright, s * 0.18, 0.34, -0.15);
  }

  /* ---------------- ARMS + SODE ----------------------------------- */
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    const arm = rig['arm' + side], fore = rig['fore' + side], hand = rig['hand' + side];
    // sleeve
    part(arm, limbGeo(0.3, 0.098, 0.082, 10), m.crimsonDark, 0, 0.0, 0);
    part(arm, new THREE.SphereGeometry(0.09, 10, 8), m.ironDark, 0, 0.0, 0, 0, 0, 0, 1, 0.9, 1);
    // shoulder plate / sode — three flared lames covering the outer arm
    const sodeG = new THREE.Group(); sodeG.position.set(s * 0.025, 0.015, 0); sodeG.rotation.z = -s * 0.12; arm.add(sodeG);
    for (let k = 0; k < 3; k++) {
      const rT = 0.16 + k * 0.032, rB = 0.195 + k * 0.036, hh = 0.105;
      part(sodeG, new THREE.CylinderGeometry(rT, rB, hh, 12, 1, true), k % 2 ? m.ironDark : m.blackLacquer, 0, 0.03 - k * 0.09, 0, 0, 0, 0, 1.0, 1, 0.86);
      part(sodeG, new THREE.TorusGeometry(rB, 0.011, 5, 14), m.crimsonBright, 0, 0.03 - k * 0.09 - hh / 2, 0, PI / 2, 0, 0, 1, 1, 0.86);
      // gold rivets & crimson cord ticks
      for (const a of [-0.9, 0.9]) {
        part(sodeG, new THREE.SphereGeometry(0.019, 6, 5), m.gold, Math.sin(a) * rB, 0.03 - k * 0.09 - 0.015, Math.cos(a) * rB * 0.86);
      }
      for (const a of [-0.4, 0.0, 0.4]) {
        part(sodeG, new THREE.BoxGeometry(0.022, 0.088, 0.018), m.crimsonBright, Math.sin(a) * (rB - 0.005) * 1.01, 0.03 - k * 0.09, Math.cos(a) * (rB - 0.005) * 0.865);
      }
    }
    // big shoulder crest plate on top
    part(sodeG, new THREE.CylinderGeometry(0.14, 0.18, 0.06, 12, 1, true), m.blackLacquer, 0, 0.095, 0, 0, 0, 0, 1.0, 1, 0.9);
    part(sodeG, new THREE.TorusGeometry(0.142, 0.014, 5, 14), m.gold, 0, 0.125, 0, PI / 2, 0, 0, 1, 1, 0.9);
    // forearm
    part(fore, limbGeo(0.27, 0.075, 0.062, 9), m.leatherDark, 0, 0.0, 0);
    ball(fore, m.ironDark, 0.073, 0, 0.0, 0, 1, 0.9, 1);
    // kote armored bracer (open shell on the outer/back side + plates front)
    part(fore, new THREE.CylinderGeometry(0.083, 0.07, 0.21, 10, 1, true), m.blackLacquer, 0, -0.135, 0);
    for (const yy of [-0.06, -0.13, -0.2]) {
      part(fore, new THREE.TorusGeometry(0.083 - (yy + 0.06) * 0.09, 0.01, 5, 12), m.goldDark, 0, yy, 0, PI / 2, 0, 0);
    }
    part(fore, new THREE.BoxGeometry(0.09, 0.18, 0.035), m.ironDark, 0, -0.14, -0.07, -0.05, 0, 0);
    for (const yy of [-0.1, -0.16, -0.22]) part(fore, new THREE.BoxGeometry(0.06, 0.018, 0.02), m.crimsonBright, 0, yy, -0.092);
    // hand
    ball(hand, m.leather, 0.062, 0, -0.015, 0, 1, 1.08, 0.9);
    part(hand, new THREE.BoxGeometry(0.10, 0.035, 0.05), m.ironDark, 0, 0.015, 0.035);
    // hand guard plate (tekko)
    part(hand, new THREE.BoxGeometry(0.07, 0.075, 0.035), m.blackLacquer, s * 0.048, -0.025, 0);
  }

  /* ---------------- HEAD: KABUTO, MENPO, CRESCENT ----------------- */
  // upper face
  ball(rig.head, m.skin, 0.125, 0, 0.105, 0, 0.93, 1.06, 0.96, 16);
  // eyes + brows
  for (const s of [-1, 1]) {
    part(rig.head, new THREE.BoxGeometry(0.038, 0.014, 0.012), m.leatherDark, s * 0.047, 0.15, -0.118, 0, 0, -s * 0.15);
    part(rig.head, new THREE.BoxGeometry(0.06, 0.016, 0.02), m.leatherDark, s * 0.052, 0.18, -0.115, 0, 0, -s * 0.32);
  }
  // menpo (face mask)
  part(rig.head, new THREE.SphereGeometry(0.125, 14, 8, 0, PI * 2, PI * 0.5, PI * 0.5), m.ironDark, 0, 0.09, -0.012, 0, 0, 0, 0.98, 0.95, 1.03);
  part(rig.head, new THREE.SphereGeometry(0.1, 12, 8), m.ironDark, 0, 0.072, -0.07, 0, 0, 0, 1.12, 0.72, 0.7);
  // yamagara (nose/cheek ridge) + mouth slit
  part(rig.head, new THREE.ConeGeometry(0.036, 0.085, 4), m.blackLacquer, 0, 0.095, -0.128, 0.55, PI / 4, 0);
  part(rig.head, new THREE.BoxGeometry(0.08, 0.014, 0.025), m.blackCloth, 0, 0.025, -0.125);
  for (const s of [-1, 1]) {
    part(rig.head, new THREE.BoxGeometry(0.055, 0.016, 0.02), m.ironWarm, s * 0.06, 0.058, -0.108, 0, 0, -s * 0.5);
    part(rig.head, new THREE.SphereGeometry(0.014, 6, 4), m.gold, s * 0.082, 0.118, -0.09);
  }
  // neck guard shikoro — 3 flared lamellae with a front opening
  for (let k = 0; k < 3; k++) {
    const rT = 0.178 + k * 0.03, rB = 0.222 + k * 0.035, y = 0.1 - k * 0.075;
    const geo = new THREE.CylinderGeometry(rT, rB, 0.09, 18, 1, true, PI + 0.62, PI * 2 - 1.24);
    part(rig.head, geo, k % 2 ? m.ironDark : m.blackLacquer, 0, y, 0.01, 0.12, 0, 0, 1.0, 1, 0.95);
    // crimson edge at the side/back bottom (a partial torus matched to flare)
    const rim = new THREE.TorusGeometry(rB + 0.002, 0.011, 5, 22, PI * 2 - 1.24);
    part(rig.head, rim, m.crimsonBright, 0, y - 0.04, 0.01, PI / 2, 0, PI + 0.62 + PI / 2, 1.0, 1, 0.95);
  }
  // kabuto bowl
  part(rig.head, new THREE.SphereGeometry(0.182, 20, 12, 0, PI * 2, 0, PI * 0.56), m.blackLacquer, 0, 0.14, 0, 0, 0, 0, 1.0, 0.94, 1.04);
  // brim + visor
  part(rig.head, new THREE.CylinderGeometry(0.195, 0.224, 0.036, 20), m.ironDark, 0, 0.155, -0.005, 0.06, 0, 0, 1.0, 1, 1.03);
  part(rig.head, new THREE.BoxGeometry(0.25, 0.026, 0.13), m.blackLacquer, 0, 0.168, -0.155, 0.34, 0, 0);
  part(rig.head, new THREE.BoxGeometry(0.26, 0.016, 0.025), m.gold, 0, 0.158, -0.216, 0.34, 0, 0);
  // helmet ribs
  for (let k = 0; k < 5; k++) {
    const rib = new THREE.TorusGeometry(0.181, 0.008, 5, 20, PI);
    part(rig.head, rib, k === 2 ? m.gold : m.ironWarm, 0, 0.14, 0, 0, k * PI / 5, 0, 1.0, 0.94, 1.04);
  }
  // tehen kanamono (top gold fitting)
  part(rig.head, new THREE.CylinderGeometry(0.035, 0.048, 0.03, 10), m.gold, 0, 0.315, 0);
  part(rig.head, new THREE.SphereGeometry(0.026, 8, 6), m.gold, 0, 0.335, 0);
  // fukigaeshi (turned-back side plates)
  for (const s of [-1, 1]) {
    const fg = new THREE.Group(); fg.position.set(s * 0.21, 0.15, -0.02); fg.rotation.y = s * 0.58; fg.rotation.z = s * 0.18; rig.head.add(fg);
    part(fg, new THREE.BoxGeometry(0.032, 0.135, 0.13), m.blackLacquer, 0, 0, 0);
    part(fg, new THREE.BoxGeometry(0.036, 0.022, 0.14), m.gold, 0, 0.068, 0);
    part(fg, new THREE.CylinderGeometry(0.028, 0.028, 0.038, 12), m.gold, s * 0.004, 0.005, 0, 0, 0, PI / 2);
  }
  // golden crescent maedate
  const crest = new THREE.Group(); crest.position.set(0, 0.165, -0.205); rig.head.add(crest);
  part(crest, new THREE.TorusGeometry(0.135, 0.022, 8, 30, PI * 1.34), m.gold, 0, 0.015, 0, 0, 0, -0.37 + PI * 0.0, 1.0, 1.12, 0.82);
  part(crest, new THREE.CylinderGeometry(0.052, 0.052, 0.028, 16), m.gold, 0, 0.018, 0.028, PI / 2, 0, 0);
  part(crest, new THREE.TorusGeometry(0.036, 0.012, 6, 16), m.ironDark, 0, 0.018, 0.006);
  // small sun disc rising in the crescent
  part(crest, new THREE.CylinderGeometry(0.024, 0.024, 0.034, 12), m.crimsonBright, 0, 0.075, 0.012, PI / 2, 0, 0);
  // red tassel knot at the back of the helmet
  part(rig.head, new THREE.SphereGeometry(0.042, 8, 6), m.crimsonBright, 0, 0.11, 0.2);
  part(rig.head, new THREE.ConeGeometry(0.045, 0.2, 7), m.crimson, 0, 0.0, 0.21, 0.2, 0, 0);

  /* ---------------- KATANA ---------------------------------------- */
  rig.weaponR = buildKatana(mats, { len: 1.04, glowEdge: true, tassel: true });
  rig.weaponR.position.set(0, -0.03, 0);
  rig.weaponR.rotation.set(PI * 0.08, 0, -0.1);
  rig.handR.add(rig.weaponR);

  // cloth rig metadata
  rig.capeCols = 10; rig.capeRows = 14; rig.capeWidth = 0.84; rig.capeHeight = 1.04;
  rig.capeAnchor = addCapeAnchors(rig, 0.84, 1.04, 0.185, 0.22, 10);
  mergeRigMeshes(rig);
  return rig;
}
