import * as THREE from 'three'
import { clamp, damp, lerp, smoothstep } from '../core/utils.js'

const MOODS = {
  neutral: { angry: 0.0, raise: 0.12, open: 0.02, smile: 0.06, squint: 0.0, lookX: 0, lookY: 0 },
  determined: { angry: 0.42, raise: 0.02, open: 0.0, smile: 0.04, squint: 0.16, lookX: 0, lookY: 0 },
  combat: { angry: 0.92, raise: 0.08, open: 0.10, smile: -0.12, squint: 0.25, lookX: 0.06, lookY: 0.02 },
  angry: { angry: 1.0, raise: 0.16, open: 0.20, smile: -0.18, squint: 0.22, lookX: 0, lookY: 0 },
  scared: { angry: 0.05, raise: 0.95, open: 0.42, smile: -0.22, squint: 0.0, lookX: -0.1, lookY: 0.05 },
  pain: { angry: 0.62, raise: 0.24, open: 0.46, smile: -0.38, squint: 0.72, lookX: 0, lookY: -0.08 },
  smug: { angry: 0.18, raise: 0.3, open: 0.04, smile: 0.66, squint: 0.16, lookX: 0.1, lookY: 0 },
  driving: { angry: 0.22, raise: 0.06, open: 0.02, smile: 0.18, squint: 0.1, lookX: 0, lookY: 0 },
  dead: { angry: 0.0, raise: 0.0, open: 0.24, smile: -0.25, squint: 0.9, lookX: 0, lookY: 0, blink: 1.9 },
}

export function setMood(char, mood) {
  if (char.expression && char.expression.mood !== mood && MOODS[mood]) char.expression.mood = mood
}

export function triggerPunch(char) { char.anim.punchT = 0.42 }
export function triggerHit(char, amount = 1) { char.anim.hitT = 0.4; if (char.anim.hitT > 0) char.anim.hitT = 0.4; char.anim.hitStrength = amount }
export function triggerRecoil(char) { char.anim.recoilT = 0.16 }

export function updateExpression(char, dt) {
  const f = char.face, e = char.expression
  if (!f || !e) return
  // Blink timer
  e.blinkTimer -= dt
  if (e.blinkTimer <= 0) { e.blinkPhase = 0.16; e.blinkTimer = 2.2 + Math.random() * 4.2 }
  let blink = 0
  if (e.blinkPhase > 0) {
    e.blinkPhase -= dt
    blink = Math.sin(clamp(1 - e.blinkPhase / 0.16, 0, 1) * Math.PI)
  }
  const target = MOODS[e.mood] || MOODS.neutral
  const speed = 8
  e.angry = damp(e.angry, target.angry, speed, dt)
  e.raise = damp(e.raise, target.raise, speed, dt)
  e.open = damp(e.open, target.open, 6, dt)
  e.smile = damp(e.smile, target.smile, speed, dt)
  e.squint = damp(e.squint, target.squint, speed, dt)
  e.lookX = damp(e.lookX, target.lookX, 4, dt)
  e.lookY = damp(e.lookY, target.lookY, 4, dt)
  const blinkAmt = Math.max(blink, e.blink ?? 0)
  e.blink = damp(e.blink || 0, blinkAmt, 28, dt)

  // Eyes + eyelids
  for (const eye of f.eyes) {
    eye.group.rotation.y = e.lookX * 0.28 * -eye.side * 0.0 + e.lookX * 0.28
    eye.group.rotation.x = -e.lookY * 0.2
    eye.lid.position.y = 0.0084 - e.blink * 0.0138 - e.squint * 0.0026 - e.angry * 0.0011 + e.raise * 0.0008
    eye.lid.scale.y = 1 + e.blink * 0.95 + e.squint * 0.22
    eye.lid.scale.x = 1 + e.blink * 0.06
    eye.lowerLid.position.y = -0.0094 + e.squint * 0.0024 - e.blink * 0.001
  }
  // Brows: inner ends pull down and together for anger, lift for surprise
  for (const br of f.brows) {
    br.mesh.position.x = br.baseX - br.side * e.angry * 0.0045
    br.mesh.position.y = br.baseY + e.raise * 0.0055 - e.angry * 0.0038 + e.squint * 0.0008
    br.mesh.rotation.z = br.baseRotZ + br.side * (e.angry * 0.36 - e.raise * 0.08)
    br.mesh.rotation.x = -0.12 - e.raise * 0.05
  }
  // Mouth: jaw open, corners lift when smiling
  const m = f.mouth, o = e.open, sm = e.smile
  m.lower.position.y = m.lowerY - o * 0.021 + sm * 0.001
  m.lower.position.z = 0.0002 - o * 0.0015
  m.upper.position.y = m.upperY + o * 0.0015 + sm * 0.0012
  m.interior.scale.y = 1 + o * 6.2
  m.interior.position.y = m.interiorY - o * 0.0115
  m.teeth.position.y = m.teethY - o * 0.0065
  m.teeth.visible = o > 0.06
  m.group.scale.x = 1 + sm * 0.1
  for (const c of m.corners) {
    c.mesh.position.y = c.baseY + sm * 0.0078 + c.side * sm * 0.0008
    c.mesh.rotation.z = c.baseRot + c.side * (sm * 0.75)
  }
}

const restEuler = { x: 0, y: 0, z: 0 }

export function updateAnimation(char, dt, s = {}) {
  const a = char.anim, b = char.boneMap
  const dead = a.dead
  a.time += dt
  if (a.punchT > 0) a.punchT = Math.max(0, a.punchT - dt)
  if (a.hitT > 0) a.hitT = Math.max(0, a.hitT - dt)
  if (a.recoilT > 0) a.recoilT = Math.max(0, a.recoilT - dt)

  // Reset skeleton rotations
  for (const bone of char.bones) bone.rotation.set(0, 0, 0)
  b.hips.position.set(0, 1.0, 0)
  b.shoulderL.position.set(0.06, 0.15, 0)
  b.shoulderR.position.set(-0.06, 0.15, 0)

  const targetSpeed = dead ? 0 : clamp(s.speed || 0, 0, 10)
  a.speed = damp(a.speed, targetSpeed, 10, dt)
  const sp = a.speed
  const run = clamp(sp / 6.4, 0, 1)
  const aiming = dead ? 0 : (s.aiming ? 1 : 0)
  a.aimBlend = damp(a.aimBlend, aiming, 13, dt)
  const aim = a.aimBlend
  a.sprintBlend = damp(a.sprintBlend, s.sprint ? 1 : 0, 6, dt)
  const spr = a.sprintBlend

  const moving = smoothstep(0.08, 0.85, sp)
  if (sp > 0.05) {
    const stepLen = clamp(0.64 + sp * 0.13, 0.75, 1.62)
    a.phase += dt * Math.PI * sp / stepLen
  }
  const phase = a.phase, t = a.time
  const mb = moving
  const amp = (0.34 + 0.48 * run + 0.08 * spr) * mb
  const lean = mb * (0.045 + 0.21 * run + 0.08 * spr) + 0.02
  const idle = 1 - mb

  // ── Hips, spine, chest ────────────────────────────────────────────────
  const bob = idle * (Math.sin(t * 1.6) * 0.004 + Math.sin(t * 0.62) * 0.003) - mb * 0.022 * (0.55 + 0.45 * Math.abs(Math.sin(phase)))
  b.hips.position.y = 1.0 + bob - aim * 0.025 - spr * 0.01
  b.hips.rotation.x = 0.03 * mb + 0.02 * aim
  b.hips.rotation.y = Math.sin(phase) * 0.085 * mb
  b.hips.rotation.z = Math.sin(phase * 0.5) * 0.022 * mb + Math.sin(t * 0.7) * 0.008 * idle
  b.spine.rotation.x = 0.025 + lean * 0.42 + idle * Math.sin(t * 1.6) * 0.011 + aim * 0.06
  b.spine.rotation.y = -Math.sin(phase) * 0.11 * mb - aim * 0.1
  b.spine.rotation.z = -Math.sin(phase * 0.5) * 0.018 * mb
  b.chest.rotation.x = 0.02 + lean * 0.36 + idle * Math.sin(t * 1.6 + 0.4) * 0.016 + aim * 0.035
  b.chest.rotation.y = -Math.sin(phase) * 0.15 * mb + aim * 0.2
  b.chest.rotation.z = Math.sin(phase * 0.5) * 0.02 * mb
  b.neck.rotation.x = -lean * 0.42 - aim * 0.08
  b.neck.rotation.y = -aim * 0.12
  b.head.rotation.x = -lean * 0.3 + idle * Math.sin(t * 0.8) * 0.015 - aim * 0.02
  b.head.rotation.y = -aim * 0.08 + (s.lookYaw || 0)
  b.head.rotation.z = idle * Math.sin(t * 0.45) * 0.015

  // ── Legs ──────────────────────────────────────────────────────────────
  const sw = Math.sin(phase) * amp
  const stance = 0.028 + 0.035 * aim + 0.015 * (1 - mb)
  b.thighL.rotation.x = -sw - 0.05 * mb - 0.04 * aim
  b.thighR.rotation.x = sw - 0.05 * mb + 0.08 * aim
  b.thighL.rotation.z = stance
  b.thighR.rotation.z = -stance
  b.thighL.rotation.y = 0.05 * aim
  b.thighR.rotation.y = -0.16 * aim
  const kneeBase = 0.06 * mb + 0.1 * aim + 0.045 * idle
  const kneePhL = Math.max(0, -Math.sin(phase + 0.45))
  const kneePhR = Math.max(0, -Math.sin(phase + Math.PI + 0.45))
  const kneeAmp = mb * (0.28 + 0.92 * run + 0.2 * spr)
  b.shinL.rotation.x = kneeBase + kneeAmp * kneePhL
  b.shinR.rotation.x = kneeBase + kneeAmp * kneePhR
  b.footL.rotation.x = -(b.thighL.rotation.x * 0.55 + b.shinL.rotation.x * 0.42) + 0.05 * Math.sin(phase) * mb
  b.footR.rotation.x = -(b.thighR.rotation.x * 0.55 + b.shinR.rotation.x * 0.42) + 0.05 * Math.sin(phase + Math.PI) * mb

  // ── Arms: base locomotion / relaxed carrying pose ──────────────────────
  const armAmp = (0.24 + 0.42 * run) * mb
  const armSwing = Math.sin(phase) * armAmp
  const R = {
    ux: -armSwing * 0.55 - 0.12 - 0.2 * aim * 0, uy: 0, uz: -(0.075 + 0.07 * run + 0.03 * aim),
    fx: -(0.32 + 0.42 * mb * (0.5 + run * 0.6)) - 0.35 * aim * 0, fy: 0, fz: 0,
    hx: 0, hy: 0, hz: 0.05,
  }
  const L = {
    ux: armSwing + 0.04, uy: 0, uz: 0.075 + 0.07 * run + 0.03 * aim,
    fx: -(0.28 + 0.55 * mb * (0.5 + run * 0.6)), fy: 0, fz: 0,
    hx: 0, hy: 0, hz: -0.05,
  }
  // Idle sway of the hanging arms
  R.ux += idle * Math.sin(t * 0.9 + 0.4) * 0.025
  L.ux -= idle * Math.sin(t * 0.9 + 0.4) * 0.025

  // Aiming pose target blends in over the locomotion pose
  if (aim > 0.001) {
    const tgtR = { ux: -1.21, uy: 0.04, uz: 0.23, fx: -0.44, fy: 0.0, fz: 0.02, hx: 0.08, hy: 0.0, hz: -0.1 }
    const tgtL = { ux: -1.08, uy: 0.32, uz: -0.56, fx: -0.94, fy: 0.22, fz: 0.26, hx: 0.05, hy: 0.0, hz: 0.12 }
    for (const k of Object.keys(tgtR)) { R[k] = lerp(R[k], tgtR[k], aim); L[k] = lerp(L[k], tgtL[k], aim) }
  }
  // Recoil kick
  const recoil = clamp(a.recoilT / 0.16, 0, 1)
  if (recoil > 0) {
    R.ux += 0.14 * recoil; R.fx -= 0.07 * recoil; b.chest.rotation.x -= 0.032 * recoil; b.head.rotation.x -= 0.025 * recoil
  }
  // Pistol whip / punch
  let punchW = 0
  if (a.punchT > 0) {
    const prog = clamp(1 - a.punchT / 0.42, 0, 1)
    punchW = Math.sin(prog * Math.PI)
    const tgtR = { ux: -1.52, uy: 0.18, uz: 0.34, fx: -0.12, fy: 0.0, fz: 0.0, hx: 0.02, hy: 0.0, hz: 0.0 }
    for (const k of Object.keys(tgtR)) R[k] = lerp(R[k], tgtR[k], punchW)
    L.ux = lerp(L.ux, -0.85, punchW); L.fx = lerp(L.fx, -1.25, punchW); L.uz = lerp(L.uz, -0.35, punchW)
    b.chest.rotation.y -= 0.58 * punchW
    b.spine.rotation.y -= 0.24 * punchW
    b.hips.rotation.y -= 0.08 * punchW
    b.chest.rotation.x += 0.12 * punchW
  }
  // Hit flinch
  const hit = clamp(a.hitT / 0.4, 0, 1)
  if (hit > 0) {
    const f = Math.sin((1 - hit) * Math.PI) * (a.hitStrength || 1)
    b.chest.rotation.x -= 0.3 * f; b.spine.rotation.x -= 0.12 * f; b.head.rotation.x -= 0.2 * f
    b.chest.rotation.z += 0.11 * f; b.hips.rotation.x -= 0.06 * f
    R.ux += 0.28 * f; L.ux += 0.34 * f; L.uz += 0.22 * f
  }
  // Apply arms
  b.upperArmL.rotation.set(L.ux, L.uy, L.uz)
  b.forearmL.rotation.set(L.fx, L.fy, L.fz)
  b.handL.rotation.set(L.hx, L.hy, L.hz)
  b.upperArmR.rotation.set(R.ux, R.uy, R.uz)
  b.forearmR.rotation.set(R.fx, R.fy, R.fz)
  b.handR.rotation.set(R.hx, R.hy, R.hz)
  // tiny shoulder raise when aiming
  b.shoulderL.position.y = 0.15 + 0.012 * aim + 0.008 * punchW
  b.shoulderR.position.y = 0.15 + 0.018 * aim + 0.012 * punchW

  // ── Dead pose override ────────────────────────────────────────────────
  if (dead) {
    const k = clamp(a.deadT, 0, 1)
    b.hips.position.y = 1.0
    b.thighL.rotation.x = -0.2 * k; b.thighR.rotation.x = 0.25 * k
    b.shinL.rotation.x = 0.45 * k; b.shinR.rotation.x = 0.7 * k
    b.upperArmL.rotation.z = 0.85 * k; b.upperArmR.rotation.z = -0.95 * k
    b.upperArmL.rotation.x = -0.4 * k; b.upperArmR.rotation.x = 0.3 * k
    b.forearmL.rotation.x = -0.45 * k; b.forearmR.rotation.x = -0.3 * k
    b.chest.rotation.x = 0.08 * k; b.head.rotation.x = -0.25 * k; b.head.rotation.z = 0.3 * k
  }

  // ── Facial expression ────────────────────────────────────────────────
  let mood = s.mood
  if (!mood) {
    if (dead) mood = 'dead'
    else if (a.hitT > 0) mood = 'pain'
    else if (aim > 0.35 || a.punchT > 0) mood = 'combat'
    else if (a.sprintBlend > 0.35) mood = 'determined'
  }
  if (mood) setMood(char, mood)
  updateExpression(char, dt)
}
