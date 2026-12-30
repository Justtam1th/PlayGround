import * as THREE from 'three';
import { resetPose } from './rig.js';
import { clamp, smoothstep, lerp } from './utils.js';

const D = Math.PI / 180;
const _down = new THREE.Vector3(0, -1, 0);
const _pq = new THREE.Quaternion();
const _wq = new THREE.Quaternion();
const _dir = new THREE.Vector3();
const _tq = new THREE.Quaternion();
const _rollQ = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);

function aimKatana(rig, hand, dirLocal, roll = 0) {
  rig.root.updateMatrixWorld(true);
  _pq.setFromRotationMatrix(hand.parent.matrixWorld);
  _dir.copy(dirLocal).normalize().applyQuaternion(rig.root.quaternion).applyQuaternion(_pq.invert());
  _tq.setFromUnitVectors(_down, _dir);
  if (roll) { _rollQ.setFromAxisAngle(_dir, roll); _tq.premultiply(_rollQ); }
  hand.quaternion.copy(_tq);
}

function vdir(x, y, z) { return new THREE.Vector3(x, y, z).normalize(); }
function set3(j, x, y, z) { j.rotation.set(x, y, z); }
function add3(j, x, y, z) { j.rotation.x += x; j.rotation.y += y; j.rotation.z += z; }

function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
function easeIn(t) { return t * t; }

/* ================================================================== */
/*  PLAYER — samurai                                                    */
/*  anim: { state, t, dur, phase, combo, moving, sprint, time, dt }    */
/* ================================================================== */
export function animatePlayer(rig, anim) {
  resetPose(rig);
  rig.weaponR.rotation.set(0, 0, 0);
  const t = anim.time;
  const p = clamp((anim.t || 0) / (anim.dur || 1), 0, 1);
  const br = Math.sin(t * 1.9) * 0.015;
  const state = anim.state || 'idle';

  // shared combat stance
  const stance = (k = 1) => {
    rig.base.position.y += -0.06 * k + br * k;
    set3(rig.hips, -0.03 * k, -0.2 * k, 0.02 * k);
    set3(rig.spine, -0.05 * k, 0.1 * k, 0);
    set3(rig.chest, -0.04 * k, -0.06 * k, 0);
    set3(rig.head, 0.03 * k, 0.16 * k, 0);
    set3(rig.thighL, 0.3 * k, 0.05 * k, -0.13 * k);
    set3(rig.shinL, -0.56 * k, 0, 0);
    set3(rig.footL, 0.25 * k, 0, 0.06 * k);
    set3(rig.thighR, -0.2 * k, -0.1 * k, 0.16 * k);
    set3(rig.shinR, -0.5 * k, 0, 0);
    set3(rig.footR, 0.3 * k, 0, -0.12 * k);
    set3(rig.armL, 0.55 * k, 0.12 * k, -0.36 * k);
    set3(rig.foreL, 1.1 * k, 0, 0.18 * k);
    set3(rig.handL, 0.15, 0, 0);
    set3(rig.armR, 0.28 * k, -0.18 * k, 0.52 * k);
    set3(rig.foreR, 1.08 * k, -0.08 * k, -0.22 * k);
    set3(rig.handR, 0, 0, 0);
  };

  if (state === 'idle') {
    stance(1);
    rig.armR.rotation.x += Math.sin(t * 1.9) * 0.025;
    rig.hips.rotation.y += Math.sin(t * 0.8) * 0.025;
    rig.head.rotation.y += Math.sin(t * 0.45) * 0.06;
    aimKatana(rig, rig.handR, vdir(0.36, 0.86, 0.34), 0.3 + Math.sin(t * 0.9) * 0.08);
    return;
  }

  if (state === 'run') {
    const ph = anim.phase || 0;
    const s = Math.sin(ph), c = Math.cos(ph);
    const sp = anim.sprint ? 1.15 : 1.0;
    rig.base.position.y = -0.055 + Math.abs(c) * 0.055 * sp;
    rig.base.rotation.x = -0.11 * sp;
    set3(rig.hips, -0.04, s * 0.2 * sp, 0);
    set3(rig.spine, -0.08 * sp, -s * 0.12, 0);
    set3(rig.chest, -0.07 * sp, -s * 0.24 * sp, 0);
    set3(rig.head, 0.15 * sp, s * 0.1, 0);
    set3(rig.thighL, s * 0.98 * sp + 0.12, 0, -0.04);
    set3(rig.shinL, -Math.max(0, Math.sin(ph + 0.95)) * 1.3 * sp - 0.12, 0, 0);
    set3(rig.footL, 0.18 + Math.max(0, -s) * 0.3, 0, 0);
    set3(rig.thighR, -s * 0.98 * sp + 0.12, 0, 0.04);
    set3(rig.shinR, -Math.max(0, Math.sin(ph + 0.95 + Math.PI)) * 1.3 * sp - 0.12, 0, 0);
    set3(rig.footR, 0.18 + Math.max(0, s) * 0.3, 0, 0);
    set3(rig.armL, -s * 0.9 * sp + 0.1, 0, -0.22);
    set3(rig.foreL, 0.75 + Math.max(0, -s) * 0.35, 0, 0.12);
    set3(rig.armR, 0.18 + s * 0.16, -0.2, 0.5);
    set3(rig.foreR, 0.62, -0.1, -0.22);
    set3(rig.handR, 0, 0, 0);
    aimKatana(rig, rig.handR, vdir(0.45 + s * 0.1, -0.16 + Math.abs(c) * 0.08, 0.88), 0.55);
    return;
  }

  if (state === 'attack' || state === 'heavy' || state === 'special') {
    const combo = anim.combo || 0;
    const heavy = state === 'heavy';
    const special = state === 'special';
    if (special) {
      // iai whirlwind: two full spinning cuts
      const spin = easeInOut(clamp(p / 0.78, 0, 1)) * Math.PI * 4;
      rig.base.rotation.y = spin;
      rig.base.position.y = -0.16 + Math.sin(p * Math.PI) * 0.05;
      set3(rig.hips, -0.05, 0.2, 0);
      set3(rig.spine, -0.12, 0.25, 0);
      set3(rig.chest, -0.06, 0.28, 0);
      set3(rig.head, 0.02, -0.38, 0);
      set3(rig.thighL, 0.42, 0, -0.28); set3(rig.shinL, -0.7, 0, 0); set3(rig.footL, 0.3, 0, 0.1);
      set3(rig.thighR, -0.22, 0, 0.32); set3(rig.shinR, -0.62, 0, 0); set3(rig.footR, 0.32, 0, -0.2);
      set3(rig.armR, 0.25, 0.1, 1.35 - p * 0.25); set3(rig.foreR, 0.18, 0, 0.05);
      set3(rig.armL, 0.2, 0, -1.0); set3(rig.foreL, 0.5, 0, 0.1);
      set3(rig.handR, 0, 0, 0);
      aimKatana(rig, rig.handR, vdir(0.94, 0.06, -0.32), 0.1 + p * 5);
      return;
    }
    // windup / strike / recovery envelopes
    const windEnd = heavy ? 0.42 : (combo === 2 ? 0.36 : 0.3);
    const hitEnd = heavy ? 0.58 : (combo === 2 ? 0.56 : 0.5);
    let k; // -1 = windup extreme, +1 = follow-through, 0 = stance
    if (p < windEnd) k = -easeOut(p / windEnd);
    else if (p < hitEnd) k = lerp(-1, 1, easeInOut((p - windEnd) / (hitEnd - windEnd)));
    else k = lerp(1, 0, smoothstep(hitEnd, 1, p));
    // step-in lunge
    const lunge = Math.sin(clamp((p - 0.1) / 0.75, 0, 1) * Math.PI) * (heavy ? 0.45 : 0.28);
    rig.base.position.z = -lunge;
    rig.base.position.y = -0.085 - (heavy ? 0.055 : 0) + br;
    stance(1.15);

    if (combo === 0 && !heavy) {
      // kesa-giri — diagonal slash from high right to low left
      set3(rig.hips, -0.03, -0.55 * k, 0.05 * k);
      set3(rig.spine, -0.08 + 0.06 * k, 0.28 * -k, 0.04 * k);
      set3(rig.chest, -0.04, 0.5 * -k, 0.03 * k);
      set3(rig.head, 0.04, 0.34 * -k, 0);
      set3(rig.armR, 0.7 - 0.2 * k, -0.25 - 0.25 * k, 1.15 - 0.95 * (k + 1) * 0.5);
      set3(rig.foreR, 0.75 - 0.45 * k, -0.1, -0.25);
      set3(rig.armL, 0.62 + 0.2 * k, 0.1, -0.5 - 0.35 * (k + 1) * 0.5);
      set3(rig.foreL, 1.05, 0, 0.15);
      set3(rig.thighL, 0.36 + 0.2 * (k + 1) * 0.5, 0.1, -0.14);
      set3(rig.shinL, -0.62, 0, 0);
      set3(rig.thighR, -0.26, -0.12, 0.18);
      set3(rig.shinR, -0.46, 0, 0);
      const w = vdir(0.82, 0.36, 0.44), s = vdir(-0.8, -0.23, -0.54);
      _dir.copy(w).lerp(s, clamp((k + 1) * 0.5, 0, 1)).normalize();
      aimKatana(rig, rig.handR, _dir, 0.35 - 0.4 * (k + 1) * 0.5);
    } else if (combo === 1 && !heavy) {
      // gyaku-giri — rising backhand from low left to high right
      set3(rig.hips, -0.04, 0.5 * k, 0.05 * k);
      set3(rig.spine, -0.1 + 0.1 * k, -0.26 * k, -0.04 * k);
      set3(rig.chest, -0.05, -0.46 * k, -0.03 * k);
      set3(rig.head, 0.03, -0.3 * k, 0);
      set3(rig.armR, 0.95 - 0.25 * k, 0.35 - 0.4 * (k + 1) * 0.5, -0.55 + 1.3 * (k + 1) * 0.5);
      set3(rig.foreR, 0.55 - 0.25 * k, 0.0, -0.15);
      set3(rig.armL, 0.5 - 0.2 * k, 0.1, -0.55 + 0.3 * (k + 1) * 0.5);
      set3(rig.foreL, 1.0, 0, 0.15);
      set3(rig.thighL, 0.32, 0.1, -0.14);
      set3(rig.shinL, -0.6, 0, 0);
      set3(rig.thighR, -0.2 + 0.15 * (k + 1) * 0.5, -0.12, 0.18);
      set3(rig.shinR, -0.5, 0, 0);
      const w = vdir(-0.72, -0.2, -0.62), s = vdir(0.88, 0.3, -0.34);
      _dir.copy(w).lerp(s, clamp((k + 1) * 0.5, 0, 1)).normalize();
      aimKatana(rig, rig.handR, _dir, -0.25 + 0.65 * (k + 1) * 0.5);
    } else {
      // overhead executioner cleave (combo 3 / heavy)
      const w = vdir(0.1, 0.96, 0.26), s = heavy ? vdir(0.02, -0.62, -0.78) : vdir(-0.06, -0.45, -0.89);
      const q = clamp((k + 1) * 0.5, 0, 1);
      set3(rig.hips, -0.02 + 0.05 * q, -0.15 * k, 0);
      set3(rig.spine, 0.08 * k - 0.18 * q, 0.1 * k, 0);
      set3(rig.chest, 0.06 * k - 0.16 * q, 0.2 * k, 0);
      set3(rig.head, -0.08 * k + 0.05 * q, -0.08 * k, 0);
      set3(rig.armR, 2.25 - 1.3 * q, -0.15, 0.32 - 0.12 * q);
      set3(rig.foreR, 0.55 - 0.35 * q, 0, -0.05);
      set3(rig.armL, 2.0 - 1.15 * q, 0.2, -0.38);
      set3(rig.foreL, 0.85 - 0.45 * q, 0, 0.25);
      set3(rig.thighL, 0.42 + 0.25 * q, 0.06, -0.16);
      set3(rig.shinL, -0.72 - 0.15 * q, 0, 0);
      set3(rig.footL, 0.32, 0, 0.06);
      set3(rig.thighR, -0.25 - 0.1 * q, -0.1, 0.18);
      set3(rig.shinR, -0.55 - 0.2 * q, 0, 0);
      rig.base.position.y -= 0.08 * q;
      _dir.copy(w).lerp(s, easeIn(q)).normalize();
      aimKatana(rig, rig.handR, _dir, 0.15);
    }
    return;
  }

  if (state === 'dodge') {
    // lightning step with low crouch, trailing crimson cloth
    const e = Math.sin(clamp(p, 0, 1) * Math.PI);
    rig.base.position.y = -0.06 - 0.3 * e + br;
    rig.base.rotation.x = -0.42 * e;
    rig.base.rotation.z = Math.sin(p * Math.PI * 2) * 0.1 * e;
    set3(rig.hips, -0.1, -0.35 * e, 0);
    set3(rig.spine, -0.2 * e, 0.15, 0);
    set3(rig.chest, -0.12, 0.1, 0);
    set3(rig.head, 0.3 * e, 0.2, 0);
    set3(rig.thighL, 0.85 * e, 0, -0.2);
    set3(rig.shinL, -1.25 * e - 0.1, 0, 0);
    set3(rig.footL, 0.4 * e, 0, 0.1);
    set3(rig.thighR, -0.55 * e, 0, 0.22);
    set3(rig.shinR, -0.9 * e - 0.1, 0, 0);
    set3(rig.footR, 0.45 * e, 0, -0.15);
    set3(rig.armL, 0.3 - 0.8 * e, 0, -0.5);
    set3(rig.foreL, 0.9, 0, 0.15);
    set3(rig.armR, 0.25, -0.2, 0.65);
    set3(rig.foreR, 0.75, -0.1, -0.2);
    set3(rig.handR, 0, 0, 0);
    aimKatana(rig, rig.handR, vdir(0.48, -0.35 - 0.2 * e, 0.8), 0.5);
    return;
  }

  if (state === 'hit') {
    const e = Math.sin(clamp(p, 0, 1) * Math.PI);
    stance(0.7);
    rig.base.position.y = -0.07 - 0.04 * e;
    rig.base.position.z = 0.16 * e;
    rig.base.rotation.x = 0.26 * e;
    add3(rig.spine, 0.22 * e, 0.15 * e, 0.1 * e);
    add3(rig.head, 0.28 * e, -0.2 * e, 0);
    add3(rig.armL, 0.15, 0, -0.45 * e);
    add3(rig.armR, -0.15, 0, 0.3 * e);
    aimKatana(rig, rig.handR, vdir(0.55 - 0.3 * e, 0.55, 0.45), 0.4);
    return;
  }

  if (state === 'heal') {
    const e = Math.sin(clamp(p, 0, 1) * Math.PI);
    stance(0.85);
    rig.base.position.y = -0.05;
    rig.armL.rotation.set(2.15 * e + 0.3, 0.4 * e, -0.45);
    rig.foreL.rotation.set(2.0 * e + 0.4, 0, 0.35 * e);
    rig.head.rotation.set(0.22 * e, 0.15, 0.05 * e);
    add3(rig.spine, 0.05 * e, 0, 0.06 * e);
    add3(rig.armR, -0.15 * e, 0, 0.25 * e);
    aimKatana(rig, rig.handR, vdir(0.6, -0.35, 0.55), 0.4);
    return;
  }

  if (state === 'dead') {
    const e = easeInOut(clamp(p, 0, 1));
    const wob = Math.sin(clamp(p * 2.2, 0, 1) * Math.PI);
    rig.base.position.y = -0.08 - 0.72 * e;
    rig.base.position.z = -0.25 * e;
    rig.base.rotation.x = 1.42 * e;
    set3(rig.hips, 0.1 * wob, 0.15, 0.08);
    set3(rig.spine, -0.2 * wob, 0, 0.1);
    set3(rig.chest, -0.1, 0, 0);
    set3(rig.head, 0.25 * e, 0.4, 0);
    set3(rig.thighL, 0.5 * wob + 0.1, 0, -0.25);
    set3(rig.shinL, -0.9 * wob - 0.1, 0, 0);
    set3(rig.thighR, 0.25 * wob - 0.1, 0, 0.32);
    set3(rig.shinR, -0.5 * wob, 0, 0);
    set3(rig.armL, 0.4 + 0.8 * e, 0.2, -1.0 * e - 0.2);
    set3(rig.foreL, 0.4, 0, 0.2);
    set3(rig.armR, 0.3 + 0.5 * e, -0.2, 0.9 * e + 0.2);
    set3(rig.foreR, 0.5, 0, -0.2);
    set3(rig.handR, 0, 0, 0);
    aimKatana(rig, rig.handR, vdir(0.5, 0.1, 0.85), 0.6);
    return;
  }
  // fallback
  stance(1);
  aimKatana(rig, rig.handR, vdir(0.36, 0.86, 0.34), 0.3);
}

/* ================================================================== */
/*  NINJA — swift, crouched, one-handed katana                          */
/* ================================================================== */
export function animateNinja(rig, anim) {
  resetPose(rig);
  rig.weaponR.rotation.set(0, 0, 0);
  const t = anim.time || 0;
  const p = clamp((anim.t || 0) / (anim.dur || 1), 0, 1);
  const state = anim.state || 'idle';
  const br = Math.sin(t * 2.3 + rig.ninjaVariant) * 0.014;
  const bobArm = Math.sin(t * 1.6 + rig.ninjaVariant * 1.3);

  // scarf tails idle flutter
  if (rig.scarfTails) for (const [i, tail] of rig.scarfTails.entries()) {
    tail.rotation.x = 1.0 + i * 0.12 + Math.sin(t * 3.0 + i) * 0.12;
  }

  const ready = () => {
    rig.base.position.y = -0.11 + br;
    rig.base.rotation.x = -0.05;
    set3(rig.hips, -0.08, -0.35, 0);
    set3(rig.spine, -0.14, 0.16, 0);
    set3(rig.chest, -0.08, 0.1, 0);
    set3(rig.head, 0.16, 0.12, 0);
    set3(rig.thighL, 0.52, 0.1, -0.26); set3(rig.shinL, -0.95, 0, 0); set3(rig.footL, 0.42, 0, 0.1);
    set3(rig.thighR, -0.28, -0.15, 0.34); set3(rig.shinR, -0.9, 0, 0); set3(rig.footR, 0.48, 0, -0.2);
    set3(rig.armL, 0.68, 0.15, -0.32); set3(rig.foreL, 1.15, 0, 0.2); set3(rig.handL, 0.1, 0, 0);
    set3(rig.armR, 0.36, -0.25, 0.42); set3(rig.foreR, 0.95, -0.05, -0.18);
    set3(rig.handR, 0, 0, 0);
  };

  if (state === 'idle' || state === 'guard') {
    ready();
    rig.armR.rotation.x += bobArm * 0.04;
    aimKatana(rig, rig.handR, vdir(0.32, 0.78, 0.52), 0.45);
    if (state === 'idle') { rig.head.rotation.y += Math.sin(t * 0.6 + rig.ninjaVariant) * 0.28; }
    return;
  }

  if (state === 'chase') {
    const ph = anim.phase || 0;
    const s = Math.sin(ph), c = Math.cos(ph);
    rig.base.position.y = -0.13 + Math.abs(c) * 0.06;
    rig.base.rotation.x = -0.3;
    set3(rig.hips, -0.15, s * 0.22, 0);
    set3(rig.spine, -0.2, -s * 0.15, 0);
    set3(rig.chest, -0.1, -s * 0.3, 0);
    set3(rig.head, 0.4, s * 0.08, 0);
    set3(rig.thighL, s * 1.18 + 0.22, 0, -0.08);
    set3(rig.shinL, -Math.max(0, Math.sin(ph + 1.0)) * 1.5 - 0.25, 0, 0);
    set3(rig.footL, 0.25, 0, 0);
    set3(rig.thighR, -s * 1.18 + 0.22, 0, 0.08);
    set3(rig.shinR, -Math.max(0, Math.sin(ph + 1.0 + Math.PI)) * 1.5 - 0.25, 0, 0);
    set3(rig.footR, 0.25, 0, 0);
    set3(rig.armL, -s * 1.0 + 0.25, 0.1, -0.32);
    set3(rig.foreL, 1.25 + Math.max(0, -s) * 0.3, 0, 0.15);
    set3(rig.armR, 0.85 + s * 0.15, -0.35, 0.62);
    set3(rig.foreR, 0.45, -0.1, -0.15);
    set3(rig.handR, 0, 0, 0);
    aimKatana(rig, rig.handR, vdir(0.42, -0.18, 0.88), 0.5);
    return;
  }

  if (state === 'attack') {
    // windup (0..0.4), strike (0.4..0.6), recover
    let k;
    if (p < 0.4) k = -easeOut(p / 0.4);
    else if (p < 0.62) k = lerp(-1, 1, easeInOut((p - 0.4) / 0.22));
    else k = lerp(1, 0, smoothstep(0.62, 1, p));
    const q = clamp((k + 1) * 0.5, 0, 1);
    const lunge = Math.sin(clamp(p / 0.8, 0, 1) * Math.PI) * 0.45;
    ready();
    rig.base.position.z = -lunge;
    rig.base.position.y = -0.17 - 0.05 * q;
    rig.base.rotation.x = -0.12 - 0.15 * q;
    set3(rig.hips, -0.08, -0.75 + 1.3 * q, 0.06);
    set3(rig.spine, -0.1 + 0.1 * k, -0.25 + 0.6 * q, 0);
    set3(rig.chest, -0.06, -0.3 + 0.75 * q, 0);
    set3(rig.head, 0.16, 0.3 - 0.45 * q, 0);
    set3(rig.armR, 1.55 + 0.55 * (-k), -0.35 + 0.45 * q, 0.95 - 0.7 * q);
    set3(rig.foreR, 0.8 - 0.55 * q, 0, -0.2);
    set3(rig.armL, 0.55 + 0.35 * q, 0.1, -0.4 - 0.35 * q);
    set3(rig.foreL, 1.1, 0, 0.2);
    set3(rig.thighL, 0.45 + 0.35 * q, 0.1, -0.24); set3(rig.shinL, -0.85, 0, 0);
    set3(rig.thighR, -0.25 - 0.15 * q, -0.15, 0.32); set3(rig.shinR, -0.85, 0, 0);
    const w = vdir(0.72, 0.62, 0.32), s = vdir(-0.62, -0.42, -0.66);
    _dir.copy(w).lerp(s, easeIn(q)).normalize();
    aimKatana(rig, rig.handR, _dir, 0.2);
    return;
  }

  if (state === 'stagger' || state === 'hit') {
    const e = Math.sin(clamp(p, 0, 1) * Math.PI);
    ready();
    rig.base.position.y = -0.12 - 0.03 * e;
    rig.base.position.z = 0.22 * e;
    rig.base.rotation.x = 0.3 * e;
    add3(rig.spine, 0.25 * e, 0.2 * e, 0.12 * e);
    add3(rig.head, 0.3 * e, -0.25 * e, 0);
    add3(rig.armL, 0.1, 0, -0.5 * e);
    add3(rig.armR, -0.2, 0, 0.4 * e);
    aimKatana(rig, rig.handR, vdir(0.5 - 0.3 * e, 0.55, 0.45), 0.4);
    return;
  }

  if (state === 'stunned') {
    // knocked down, pushing back up
    ready();
    rig.base.position.y = -0.5;
    rig.base.rotation.x = 0.75;
    set3(rig.hips, -0.5, 0, 0.15);
    set3(rig.spine, -0.4, 0, 0);
    set3(rig.head, 0.4, 0.2, 0);
    set3(rig.thighL, 1.0, 0, -0.35); set3(rig.shinL, -1.6, 0, 0);
    set3(rig.thighR, 0.7, 0, 0.4); set3(rig.shinR, -1.4, 0, 0);
    set3(rig.armL, 1.0, 0, -0.6); set3(rig.foreL, 1.1, 0, 0.2);
    set3(rig.armR, 0.7, -0.3, 0.7); set3(rig.foreR, 1.1, 0, 0);
    aimKatana(rig, rig.handR, vdir(0.7, -0.1, 0.6), 0.4);
    return;
  }

  if (state === 'dead') {
    const e = easeInOut(clamp(p, 0, 1));
    const wob = Math.sin(clamp(p * 2.4, 0, 1) * Math.PI);
    ready();
    rig.base.position.y = -0.14 - 0.68 * e;
    rig.base.position.z = 0.28 * e;
    rig.base.rotation.x = 1.42 * e;
    set3(rig.hips, 0.1 * wob, 0.2, 0.1);
    set3(rig.spine, 0.15 * wob, 0, 0.08);
    set3(rig.head, 0.2, 0.45, 0);
    set3(rig.thighL, 0.55 * wob, 0, -0.25); set3(rig.shinL, -0.9 * wob, 0, 0);
    set3(rig.thighR, 0.3 * wob, 0, 0.3); set3(rig.shinR, -0.6 * wob, 0, 0);
    set3(rig.armL, 0.4 + 0.8 * e, 0.2, -0.95 * e);
    set3(rig.foreL, 0.45, 0, 0.15);
    set3(rig.armR, 0.3 + 0.5 * e, -0.2, 0.85 * e + 0.2);
    set3(rig.foreR, 0.5, 0, -0.15);
    aimKatana(rig, rig.handR, vdir(0.65, 0.2, 0.72), 0.7);
    return;
  }

  ready();
  aimKatana(rig, rig.handR, vdir(0.32, 0.78, 0.52), 0.45);
}

/* ================================================================== */
/*  BOSS — Oni-General Kurogane with twin axes                          */
/*  state: idle, walk, cleave, whirlwind, slam, roar, stagger, dead     */
/* ================================================================== */
export function animateBoss(rig, anim) {
  resetPose(rig);
  const t = anim.time || 0;
  const p = clamp((anim.t || 0) / (anim.dur || 1), 0, 1);
  const state = anim.state || 'idle';
  const phase2 = anim.phase2 ? 1 : 0;
  const breath = Math.sin(t * (1.3 + phase2 * 0.7)) * 0.02;
  const bob = Math.sin(t * 1.2) * 0.02;
  const rage = Math.sin(t * 7.0) * 0.008 * phase2;

  // idle weapon grip — axes upright, heads towering
  const guardArms = (open = 0.58) => {
    set3(rig.armR, 0.22, -0.25, open); set3(rig.foreR, 0.72, -0.1, -0.28); set3(rig.handR, -0.72, 0.05, 0.14);
    set3(rig.armL, 0.22, 0.25, -open); set3(rig.foreL, 0.72, 0.1, 0.28); set3(rig.handL, -0.72, -0.05, -0.14);
  };
  const wideStance = (bend = 1) => {
    set3(rig.thighL, 0.22 * bend, 0.12, -0.34); set3(rig.shinL, -0.5 * bend, 0, 0.04); set3(rig.footL, 0.26 * bend, 0, 0.2);
    set3(rig.thighR, -0.16 * bend, -0.12, 0.34); set3(rig.shinR, -0.46 * bend, 0, -0.04); set3(rig.footR, 0.3 * bend, 0, -0.2);
  };

  if (state === 'idle') {
    rig.base.position.y = -0.075 + breath + bob * 0.5 + rage;
    wideStance(1);
    set3(rig.hips, -0.03, Math.sin(t * 0.5) * 0.06, 0);
    set3(rig.spine, -0.04 + breath * 0.5, 0.08, 0);
    set3(rig.chest, -0.03, -0.06, 0);
    set3(rig.head, 0.03, Math.sin(t * 0.4) * 0.1, 0);
    guardArms(0.56 + bob * 0.4);
    add3(rig.armR, 0.03 * Math.sin(t * 1.2), 0, 0); add3(rig.armL, 0.03 * Math.cos(t * 1.2), 0, 0);
    return;
  }

  if (state === 'walk') {
    const ph = anim.phase || 0;
    const s = Math.sin(ph), c = Math.cos(ph);
    rig.base.position.y = -0.08 + Math.abs(c) * 0.055;
    rig.base.rotation.x = -0.07;
    rig.base.rotation.z = s * 0.035;
    set3(rig.hips, -0.04, s * 0.16, s * 0.04);
    set3(rig.spine, -0.05, -s * 0.12, -s * 0.03);
    set3(rig.chest, -0.03, -s * 0.18, 0);
    set3(rig.head, 0.08, s * 0.08, 0);
    set3(rig.thighL, s * 0.62 + 0.16, 0.1, -0.3);
    set3(rig.shinL, -Math.max(0, Math.sin(ph + 0.9)) * 0.9 - 0.22, 0, 0);
    set3(rig.footL, 0.25, 0, 0.16);
    set3(rig.thighR, -s * 0.62 + 0.16, -0.1, 0.3);
    set3(rig.shinR, -Math.max(0, Math.sin(ph + 0.9 + Math.PI)) * 0.9 - 0.22, 0, 0);
    set3(rig.footR, 0.25, 0, -0.16);
    guardArms(0.62 + s * 0.03);
    add3(rig.armR, s * 0.08, 0, 0); add3(rig.armL, -s * 0.08, 0, 0);
    add3(rig.foreR, 0.05, 0, 0); add3(rig.foreL, 0.05, 0, 0);
    return;
  }

  if (state === 'cleave') {
    // twin axes raised high then crashing down in front
    let k;
    if (p < 0.46) k = -easeOut(p / 0.46);
    else if (p < 0.62) k = lerp(-1, 1, easeIn((p - 0.46) / 0.16));
    else k = lerp(1, 0, smoothstep(0.62, 1, p));
    const q = clamp((k + 1) * 0.5, 0, 1);
    rig.base.position.y = -0.09 - 0.12 * q + 0.06 * Math.max(0, -k);
    rig.base.position.z = -Math.sin(clamp(p / 0.78, 0, 1) * Math.PI) * 0.5;
    rig.base.rotation.x = 0.1 * Math.max(0, -k) - 0.35 * q;
    set3(rig.hips, -0.05 - 0.15 * q, -0.15 * k, 0);
    set3(rig.spine, 0.12 * Math.max(0, -k) - 0.25 * q, 0.2 * k, 0);
    set3(rig.chest, 0.1 * Math.max(0, -k) - 0.2 * q, 0.18 * k, 0);
    set3(rig.head, 0.1 * q - 0.1 * Math.max(0, -k), -0.1 * k, 0);
    set3(rig.armR, 2.55 - 1.55 * q, -0.15, 0.34 - 0.06 * q); set3(rig.foreR, 0.65 - 0.4 * q, 0, -0.2); set3(rig.handR, -0.45 + 0.5 * q, 0, 0.15);
    set3(rig.armL, 2.55 - 1.55 * q, 0.15, -0.34 + 0.06 * q); set3(rig.foreL, 0.65 - 0.4 * q, 0, 0.2); set3(rig.handL, -0.45 + 0.5 * q, 0, -0.15);
    set3(rig.thighL, 0.36 + 0.24 * q, 0.12, -0.36); set3(rig.shinL, -0.62 - 0.2 * q, 0, 0.04); set3(rig.footL, 0.3, 0, 0.2);
    set3(rig.thighR, -0.16 - 0.18 * q, -0.12, 0.36); set3(rig.shinR, -0.56 - 0.25 * q, 0, -0.04); set3(rig.footR, 0.34, 0, -0.2);
    return;
  }

  if (state === 'whirlwind') {
    // spinning hurricane of axe steel
    const spin = easeInOut(clamp(p / 0.82, 0, 1)) * Math.PI * 4;
    rig.base.rotation.y = spin;
    rig.base.position.y = -0.13 + Math.sin(p * Math.PI) * 0.06 - Math.abs(Math.sin(spin * 0.5)) * 0.02;
    rig.base.position.z = -Math.sin(clamp(p / 0.85, 0, 1) * Math.PI) * 0.7;
    set3(rig.hips, -0.05, 0.25, 0);
    set3(rig.spine, -0.12, 0.3, 0);
    set3(rig.chest, -0.06, 0.25, 0);
    set3(rig.head, 0.08, -0.45, 0);
    set3(rig.armR, 0.35, 0.15, 1.42 - 0.1 * Math.sin(p * 18)); set3(rig.foreR, 0.22, 0, -0.1); set3(rig.handR, 0.35, 0, 0.2);
    set3(rig.armL, 0.35, -0.15, -1.42 + 0.1 * Math.sin(p * 18)); set3(rig.foreL, 0.22, 0, 0.1); set3(rig.handL, 0.35, 0, -0.2);
    set3(rig.thighL, 0.45, 0.15, -0.42); set3(rig.shinL, -0.75, 0, 0.04); set3(rig.footL, 0.32, 0, 0.22);
    set3(rig.thighR, -0.22, -0.15, 0.42); set3(rig.shinR, -0.68, 0, -0.04); set3(rig.footR, 0.36, 0, -0.22);
    return;
  }

  if (state === 'slam') {
    // leap-less earthbreaker: both axes hurled into the flagstones
    let k;
    if (p < 0.5) k = -easeOut(p / 0.5);
    else if (p < 0.62) k = lerp(-1, 1, easeIn((p - 0.5) / 0.12));
    else k = lerp(1, 0, smoothstep(0.62, 1, p));
    const q = clamp((k + 1) * 0.5, 0, 1);
    rig.base.position.y = -0.08 + 0.05 * Math.max(0, -k) - 0.2 * q;
    rig.base.rotation.x = 0.12 * Math.max(0, -k) - 0.42 * q;
    set3(rig.hips, -0.05 - 0.2 * q, 0, 0);
    set3(rig.spine, 0.15 * Math.max(0, -k) - 0.35 * q, 0.05, 0);
    set3(rig.chest, 0.1 * Math.max(0, -k) - 0.25 * q, -0.05, 0);
    set3(rig.head, 0.12 * q - 0.1 * Math.max(0, -k), 0, 0);
    set3(rig.armR, 2.85 - 1.95 * q, -0.2, 0.3 - 0.1 * q); set3(rig.foreR, 0.45 - 0.3 * q, 0, -0.22); set3(rig.handR, -0.35 + 0.65 * q, 0, 0.12);
    set3(rig.armL, 2.85 - 1.95 * q, 0.2, -0.3 + 0.1 * q); set3(rig.foreL, 0.45 - 0.3 * q, 0, 0.22); set3(rig.handL, -0.35 + 0.65 * q, 0, -0.12);
    set3(rig.thighL, 0.45 + 0.35 * q, 0.16, -0.46); set3(rig.shinL, -0.85 - 0.3 * q, 0, 0.05); set3(rig.footL, 0.38, 0, 0.25);
    set3(rig.thighR, -0.12 - 0.25 * q, -0.16, 0.46); set3(rig.shinR, -0.8 - 0.35 * q, 0, -0.05); set3(rig.footR, 0.4, 0, -0.25);
    return;
  }

  if (state === 'roar') {
    const e = Math.sin(clamp(p, 0, 1) * Math.PI);
    const shake = Math.sin(t * 48) * 0.02 * e;
    rig.base.position.y = -0.06 + 0.02 * e + shake;
    rig.base.rotation.x = 0.2 * e;
    wideStance(1.05);
    set3(rig.hips, 0.05 * e, 0, 0);
    set3(rig.spine, 0.18 * e, 0.05, 0);
    set3(rig.chest, 0.2 * e, 0, 0);
    set3(rig.head, 0.48 * e, Math.sin(t * 30) * 0.04 * e, 0);
    set3(rig.armR, 0.4 - 0.25 * e, -0.2, 0.75 + 0.65 * e); set3(rig.foreR, 0.75 - 0.35 * e, -0.1, -0.25); set3(rig.handR, -0.7, 0.05, 0.1);
    set3(rig.armL, 0.4 - 0.25 * e, 0.2, -0.75 - 0.65 * e); set3(rig.foreL, 0.75 - 0.35 * e, 0.1, 0.25); set3(rig.handL, -0.7, -0.05, -0.1);
    return;
  }

  if (state === 'stagger') {
    const e = Math.sin(clamp(p, 0, 1) * Math.PI);
    rig.base.position.y = -0.1 - 0.03 * e;
    rig.base.position.z = 0.22 * e;
    rig.base.rotation.x = 0.24 * e;
    wideStance(1.1);
    set3(rig.hips, 0.02, 0.15 * e, 0.06 * e);
    set3(rig.spine, 0.26 * e, 0.1 * e, 0.08 * e);
    set3(rig.head, 0.3 * e, -0.2 * e, 0);
    guardArms(0.8 + 0.25 * e);
    add3(rig.armR, -0.25 * e, 0, 0.2 * e); add3(rig.armL, -0.2 * e, 0, -0.25 * e);
    return;
  }

  if (state === 'dead') {
    const e = easeInOut(clamp(p, 0, 1));
    const wob = Math.sin(clamp(p * 2.4, 0, 1) * Math.PI);
    rig.base.position.y = -0.1 - 0.72 * e;
    rig.base.position.z = 0.3 * e;
    rig.base.rotation.x = 1.38 * e;
    set3(rig.hips, 0.05, 0.2, 0.1 * wob);
    set3(rig.spine, 0.15 * wob, 0, 0.06);
    set3(rig.head, 0.25, 0.4, 0.1);
    set3(rig.thighL, 0.5 * wob + 0.15, 0.15, -0.45); set3(rig.shinL, -0.9 * wob - 0.1, 0, 0);
    set3(rig.thighR, 0.2 * wob, -0.15, 0.48); set3(rig.shinR, -0.6 * wob, 0, 0);
    set3(rig.armR, 0.6 + 0.7 * e, -0.2, 1.0 * e + 0.45); set3(rig.foreR, 0.4, 0, -0.2); set3(rig.handR, -0.3, 0, 0.2);
    set3(rig.armL, 0.6 + 0.7 * e, 0.2, -1.0 * e - 0.45); set3(rig.foreL, 0.4, 0, 0.2); set3(rig.handL, -0.3, 0, -0.2);
    return;
  }
  // fallback idle
  rig.base.position.y = -0.075 + breath;
  wideStance(1); guardArms(0.58);
}

export { aimKatana };
