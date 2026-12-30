import * as THREE from 'three';
import { createRig } from './rig.js';
import { buildBoss } from './boss_model.js';
import { animateBoss } from './animation.js';
import { Cloth } from './cloth.js';
import { groundHeight } from './world.js';
import { clamp, damp, dampAngle, resolveCircleCollisions } from './utils.js';

const yawTo = (ax, az, bx, bz) => Math.atan2(-(bx - ax), -(bz - az));
const rnd = (a, b) => a + Math.random() * (b - a);

const ARENA = { minX: -22.5, maxX: 22.5, minZ: -79.0, maxZ: -56.2 };

const _wb = new THREE.Vector3();
const _wt = new THREE.Vector3();

/* ================================================================== */
/*  ONI-GENERAL KUROGANE — armoured axe lord, two-phase boss           */
/*  states: dormant, roar, chase, cleave, slam, whirlwind, stagger,    */
/*          dead                                                       */
/* ================================================================== */
export class Boss {
  constructor(game) {
    this.game = game;
    this.isBoss = true;
    this.scale = 1.42;
    this.home = new THREE.Vector3(0, groundHeight(0, -69), -69);
    this.pos = this.home.clone();
    this.yaw = Math.PI;

    this.maxHp = 900; this.hp = this.maxHp;
    this.phase = 1; this.active = false; this.dead = false;
    this.maxStagger = 112; this.staggerDmg = 0; this.staggerDelay = 0;
    this.lastHitId = -1;
    this.attackCd = 0.8;

    this.state = 'dormant'; this.stateT = 0; this.dur = 1;
    this.animTime = 0; this.movePhase = 0;
    this.moving = false; this.invuln = false;
    this.telegraphActive = false;
    this.attackKind = ''; this.attackYaw = 0;
    this.impactX = 0; this.impactZ = 0; this.radius = 4.6;
    this.hitFlags = [];
    this.hitIdx = 0;
    this.introRoar = true; this.roarShock = false; this.shockDone = true;
    this.emberT = 0;
    this._tmp = new THREE.Vector3();

    this.rig = createRig();
    buildBoss(this.rig, game.chars, null);
    this.rig.root.scale.setScalar(this.scale);
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
    game.scene.add(this.rig.root);

    // tattered war cape (Verlet cloth), world-scaled
    const capeMat = new THREE.MeshStandardMaterial({
      map: game.mats.tex.bossCape, roughness: 0.94, metalness: 0.0,
      side: THREE.DoubleSide, envMapIntensity: 0.32,
    });
    capeMat.name = 'boss_cape';
    this.cloth = new Cloth(game.scene, {
      cols: this.rig.capeCols, rows: this.rig.capeRows,
      width: this.rig.capeWidth * this.scale, height: this.rig.capeHeight * this.scale,
      material: capeMat, gravity: -11.6, damping: 0.974, iterations: 4, windStrength: 5.8, name: 'boss_cape_cloth',
    });
    this._anchors = [];
    this._caps = [
      { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.42, pad: 0.03 },
      { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.34, pad: 0.03 },
    ];
    this._wind = new THREE.Vector3();

    this.trailR = game.vfx.addTrail({ color: [1.0, 0.44, 0.15], max: 26, life: 0.26, intensity: 2.6 });
    this.trailL = game.vfx.addTrail({ color: [1.0, 0.44, 0.15], max: 26, life: 0.26, intensity: 2.6 });

    this.syncVisual(0);
  }

  /* ---------------------------------------------------------------- */
  /*  Lifecycle                                                        */
  /* ---------------------------------------------------------------- */
  activate() {
    if (this.active || this.dead) return false;
    this.active = true;
    this.state = 'roar'; this.stateT = 0; this.dur = 2.0;
    this.invuln = true; this.introRoar = true; this.roarShock = false; this.shockDone = true;
    this.attackCd = 0.7; this.staggerDmg = 0;
    this.moving = false; this.rig.root.visible = true;
    this.yaw = yawTo(this.pos.x, this.pos.z, this.game.player.pos.x, this.game.player.pos.z);
    this.game.audio.bossRoar();
    this.game.onBossActivated(this);
    return true;
  }

  reset() {
    this.active = false; this.dead = false;
    this.hp = this.maxHp; this.phase = 1;
    this.state = 'dormant'; this.stateT = 0; this.dur = 1;
    this.invuln = false; this.moving = false;
    this.staggerDmg = 0; this.staggerDelay = 0; this.attackCd = 0.8; this.lastHitId = -1;
    this.introRoar = true; this.roarShock = false; this.shockDone = true;
    this.pos.copy(this.home); this.yaw = Math.PI;
    this.hideTelegraph();
    this.trailR.clear(); this.trailL.clear();
    this.rig.bossEmberMats.forEach(m => { m.emissiveIntensity = 3.2; });
    const gm = this.game.chars.glowEmber;
    if (gm && gm.color) gm.color.setRGB(3.6, 1.2, 0.25);
    this.rig.root.visible = true;
    this.rig.root.position.copy(this.pos); this.rig.root.rotation.y = this.yaw;
    this.rig.root.updateMatrixWorld(true);
    this.cloth.reset(this.rig.capeAnchor(this._anchors));
    this.syncVisual(0);
  }

  showTelegraphSector(radius, half, color) {
    const tg = this.game.vfx.telegraph;
    this.game.telegraphOwner = this; this.telegraphActive = true;
    tg.showSector(this.pos.x, this.pos.y + 0.07, this.pos.z, radius, half, this.yaw, color);
  }
  showTelegraphCircle(x, y, z, radius, color) {
    const tg = this.game.vfx.telegraph;
    this.game.telegraphOwner = this; this.telegraphActive = true;
    tg.showCircle(x, y, z, radius, color);
  }
  hideTelegraph() {
    if (this.telegraphActive) {
      if (this.game.telegraphOwner === this) { this.game.vfx.telegraph.hide(); this.game.telegraphOwner = null; }
      this.telegraphActive = false;
    }
  }

  /* ---------------------------------------------------------------- */
  /*  Damage intake                                                    */
  /* ---------------------------------------------------------------- */
  takeHit(dmg, poiseDmg, opts = {}) {
    const g = this.game;
    if (this.dead) return { dead: true, ignored: true };
    if (!this.active) return { ignored: true };
    this.lastHitId = opts.attackId;
    if (this.invuln || this.state === 'roar') return { blocked: true };

    const mult = this.state === 'stagger' ? 1.2 : 1.0;
    const dealt = Math.max(1, Math.round(dmg * mult));
    this.hp = Math.max(0, this.hp - dealt);
    this.staggerDmg += poiseDmg * (this.phase === 2 ? 0.8 : 1);
    this.staggerDelay = 2.6;

    if (this.hp <= 0) { this.die(); return { dead: true, dmg: dealt }; }
    if (this.phase === 1 && this.hp <= this.maxHp * 0.42) {
      this.enterPhase2();
      return { dmg: dealt, phase2: true };
    }
    if (this.staggerDmg >= this.maxStagger && this.state !== 'stagger') {
      this.staggerDmg = 0;
      this.hideTelegraph();
      this.state = 'stagger'; this.stateT = 0; this.dur = this.phase === 2 ? 1.2 : 1.65;
      this.moving = false; this.attackCd = 0.55;
      g.audio.clash();
      g.cam.trauma = Math.min(1, g.cam.trauma + 0.3);
      g.hud.float(this._tmp.set(this.pos.x, this.pos.y + 2.9, this.pos.z), '崩 ・ STAGGER', 'crit');
      return { dmg: dealt, staggered: true };
    }
    return { dmg: dealt };
  }

  enterPhase2() {
    const g = this.game;
    this.phase = 2;
    this.state = 'roar'; this.stateT = 0; this.dur = 1.75;
    this.invuln = true; this.introRoar = false; this.roarShock = true; this.shockDone = false;
    this.moving = false;
    this.hideTelegraph();
    this.rig.bossEmberMats.forEach(m => { m.emissiveIntensity = 7.0; });
    const gm = g.chars.glowEmber;
    if (gm && gm.color) gm.color.setRGB(4.8, 1.65, 0.34);
    g.audio.bossRoar();
    g.onBossPhase2(this);
  }

  die() {
    const g = this.game;
    this.dead = true; this.hp = 0;
    this.state = 'dead'; this.stateT = 0; this.dur = 2.0;
    this.moving = false; this.invuln = false;
    this.hideTelegraph();
    g.audio.bossDeath();
    g.onBossDefeated(this);
  }

  /* ---------------------------------------------------------------- */
  /*  Attacks                                                          */
  /* ---------------------------------------------------------------- */
  startAttack(kind) {
    const g = this.game, p = g.player, phase2 = this.phase === 2;
    this.attackKind = kind; this.state = kind; this.stateT = 0; this.moving = false;
    this.hitFlags = []; this.hitIdx = 0;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 1e-4;
    this.attackYaw = yawTo(this.pos.x, this.pos.z, p.pos.x, p.pos.z);
    this.yaw = this.attackYaw;

    if (kind === 'cleave') {
      this.dur = phase2 ? 1.14 : 1.32;
      this.showTelegraphSector(5.6, 0.86, phase2 ? [1.0, 0.4, 0.12] : [1.0, 0.3, 0.08]);
    } else if (kind === 'slam') {
      this.dur = phase2 ? 1.48 : 1.72;
      const ahead = Math.min(dist, 5.4);
      this.radius = phase2 ? 5.0 : 4.65;
      this.impactX = clamp(this.pos.x - Math.sin(this.attackYaw) * ahead, ARENA.minX - 1, ARENA.maxX + 1);
      this.impactZ = clamp(this.pos.z - Math.cos(this.attackYaw) * ahead, ARENA.minZ - 1, ARENA.maxZ + 1);
      this.showTelegraphCircle(this.impactX, groundHeight(this.impactX, this.impactZ) + 0.07, this.impactZ, this.radius, [1.0, 0.26, 0.06]);
    } else if (kind === 'whirlwind') {
      this.dur = phase2 ? 1.9 : 2.15;
      this.radius = phase2 ? 4.9 : 4.5;
      this.showTelegraphCircle(this.pos.x, this.pos.y + 0.07, this.pos.z, this.radius, [1.0, 0.5, 0.12]);
      g.audio.bossWhirl();
    }
  }

  endAttack(cd) {
    this.state = 'chase'; this.stateT = 0; this.attackCd = cd;
    this.moving = false; this.hitFlags = [];
    this.hideTelegraph();
  }

  applyPlayerHit(dmg, opts = {}) {
    const g = this.game, p = g.player;
    if (p.dead) return 'none';
    if (p.isDodgeInvulnerable()) {
      p.onPerfectDodge(this);
      g.audio.deflect();
      g.vfx.hitSparks(this._tmp.set(p.pos.x, p.pos.y + 1.1, p.pos.z), { x: 0, z: 0 }, 0.5, 2);
      return 'dodged';
    }
    if (!p.isInvulnerable()) {
      p.takeHit(dmg, this.pos, { heavy: opts.heavy ?? true, knockback: opts.knockback ?? 8.5 });
      return 'hit';
    }
    return 'none';
  }

  hitSector(range, half, dmg) {
    const p = this.game.player;
    if (p.dead) return false;
    if (Math.abs(p.pos.y - this.pos.y) > 3.2) return false;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz) || 1e-4;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const dot = (dx * fx + dz * fz) / d;
    const tol = half + Math.atan2(0.5, Math.max(d, 0.5)) * 0.6;
    if (d <= range + 0.55 && dot >= Math.cos(tol)) {
      this.applyPlayerHit(dmg, { heavy: true });
      return true;
    }
    return false;
  }

  /* ---------------------------------------------------------------- */
  /*  Frame update                                                     */
  /* ---------------------------------------------------------------- */
  update(dt) {
    if (dt <= 0) return;
    const g = this.game, p = g.player;
    this.animTime += dt;

    if (this.dead) {
      this.stateT += dt;
      this.syncVisual(dt);
      return;
    }

    const inRun = g.phase === 'playing' || g.phase === 'cinematic';
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 1e-4;
    const nx = dx / dist, nz = dz / dist;
    const faceYaw = yawTo(this.pos.x, this.pos.z, p.pos.x, p.pos.z);

    if (!this.active) {
      // brooding in the courtyard — turns to watch the ronin approach
      if (inRun && !p.dead && dist < 34) this.yaw = dampAngle(this.yaw, faceYaw, 1.2, dt);
      this.syncVisual(dt);
      return;
    }

    this.attackCd = Math.max(0, this.attackCd - dt);
    this.staggerDelay = Math.max(0, this.staggerDelay - dt);
    if (this.staggerDelay <= 0) this.staggerDmg = Math.max(0, this.staggerDmg - 16 * dt);

    // phase-two ember aura
    if (this.phase === 2) {
      this.emberT -= dt;
      if (this.emberT <= 0) {
        this.emberT = rnd(0.05, 0.12);
        g.vfx.embers(this._tmp.set(this.pos.x + rnd(-0.9, 0.9), this.pos.y + rnd(0.2, 2.6), this.pos.z + rnd(-0.9, 0.9)), 1, 0.18, [2.2, 0.72, 0.22], 1.9);
      }
    }

    let vx = 0, vz = 0;
    this.moving = false;
    const phase2 = this.phase === 2;

    if (this.state === 'roar') {
      this.stateT += dt;
      if (!p.dead) this.yaw = dampAngle(this.yaw, faceYaw, this.introRoar ? 1.6 : 0.9, dt);
      if (this.roarShock && !this.shockDone && this.stateT >= this.dur * 0.42) {
        this.shockDone = true;
        g.vfx.shockwave(this._tmp.set(this.pos.x, this.pos.y, this.pos.z), 8.2, 0xff6a2a, 0.72);
        g.vfx.embers(this._tmp.set(this.pos.x, this.pos.y + 1.2, this.pos.z), 52, 2.4, [2.0, 0.78, 0.25], 4.4);
        g.vfx.dust(this._tmp.set(this.pos.x, this.pos.y, this.pos.z), 18, 3.4, [0.55, 0.4, 0.34], 1.4);
        g.cam.trauma = Math.min(1, g.cam.trauma + 0.75);
        const dp = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) || 1;
        if (dp < 8.0 && !p.dead) {
          if (p.isDodgeInvulnerable()) { p.onPerfectDodge(this); }
          else if (!p.isInvulnerable()) p.takeHit(10, this.pos, { heavy: true, knockback: 12 });
          else { p.velX += ((p.pos.x - this.pos.x) / dp) * 9; p.velZ += ((p.pos.z - this.pos.z) / dp) * 9; }
        }
      }
      if (this.stateT >= this.dur) {
        this.invuln = false;
        this.state = 'chase'; this.stateT = 0;
        this.attackCd = phase2 ? 0.35 : 0.55;
      }
    } else if (this.state === 'chase') {
      this.stateT += dt;
      if (!p.dead) {
        this.yaw = dampAngle(this.yaw, faceYaw, phase2 ? 3.9 : 3.0, dt);
        const speed = phase2 ? 3.25 : 2.65;
        if (dist > 3.6) {
          vx = nx * speed; vz = nz * speed;
          this.moving = true;
          this.movePhase += dt * 5.4;
        }
        if (this.attackCd <= 0 && dist < 10.5) {
          let kind;
          if (dist < 4.8) {
            const r = Math.random();
            if (phase2) kind = r < 0.42 ? 'cleave' : r < 0.72 ? 'slam' : 'whirlwind';
            else kind = r < 0.5 ? 'cleave' : r < 0.82 ? 'slam' : 'whirlwind';
          } else {
            kind = Math.random() < (phase2 ? 0.55 : 0.68) ? 'slam' : 'whirlwind';
          }
          this.startAttack(kind);
        }
      }
    } else if (this.state === 'cleave') {
      this.stateT += dt;
      const pr = this.stateT / this.dur;
      if (pr < 0.44 && !p.dead) this.yaw = dampAngle(this.yaw, faceYaw, phase2 ? 2.6 : 2.0, dt);
      if (pr > 0.36 && pr < 0.58) {
        const sp = (phase2 ? 4.3 : 3.6) * Math.sin(clamp((pr - 0.36) / 0.22, 0, 1) * Math.PI);
        vx = -Math.sin(this.yaw) * sp; vz = -Math.cos(this.yaw) * sp;
      }
      if (!this.hitFlags[0] && pr >= 0.5) {
        this.hitFlags[0] = true;
        this.hideTelegraph();
        g.cam.trauma = Math.min(1, g.cam.trauma + 0.28);
        g.audio.swing(true);
        const cx = this.pos.x - Math.sin(this.yaw) * 2.7, cz = this.pos.z - Math.cos(this.yaw) * 2.7;
        g.vfx.dust(this._tmp.set(cx, this.pos.y, cz), 10, 2.0, [0.5, 0.38, 0.3], 0.9);
        if (phase2) g.vfx.embers(this._tmp.set(cx, this.pos.y + 0.8, cz), 16, 2.0, [2.0, 0.75, 0.25], 2.4);
        this.hitSector(5.4, 0.9, phase2 ? 34 : 26);
      }
      if (pr >= 0.62) this.hideTelegraph();
      if (pr >= 1) this.endAttack(phase2 ? rnd(0.62, 1.05) : rnd(1.1, 1.75));
    } else if (this.state === 'slam') {
      this.stateT += dt;
      const pr = this.stateT / this.dur;
      this.yaw = dampAngle(this.yaw, this.attackYaw, 12, dt);
      if (pr > 0.34 && pr < 0.56) {
        const sp = (phase2 ? 6.2 : 5.4) * Math.sin(clamp((pr - 0.34) / 0.22, 0, 1) * Math.PI);
        vx = -Math.sin(this.yaw) * sp; vz = -Math.cos(this.yaw) * sp;
      }
      if (!this.hitFlags[0] && pr >= 0.5) {
        this.hitFlags[0] = true;
        const iy = groundHeight(this.impactX, this.impactZ);
        g.audio.bossSlam();
        g.vfx.shockwave(this._tmp.set(this.impactX, iy, this.impactZ), this.radius + 0.5, 0xff7a30, 0.6);
        g.vfx.embers(this._tmp.set(this.impactX, iy + 0.3, this.impactZ), phase2 ? 44 : 30, this.radius * 0.6, [2.1, 0.8, 0.26], 3.4);
        g.vfx.dust(this._tmp.set(this.impactX, iy, this.impactZ), 16, this.radius * 0.7, [0.56, 0.42, 0.34], 1.2);
        g.cam.trauma = Math.min(1, g.cam.trauma + 0.8);
        if (!p.dead && Math.abs(p.pos.y - iy) < 3.2) {
          const pd = Math.hypot(p.pos.x - this.impactX, p.pos.z - this.impactZ);
          if (pd <= this.radius + 0.35) this.applyPlayerHit(phase2 ? 42 : 32, { heavy: true, knockback: 11 });
        }
      }
      if (pr >= 0.66) this.hideTelegraph();
      if (pr >= 1) this.endAttack(phase2 ? rnd(0.7, 1.1) : rnd(1.05, 1.6));
    } else if (this.state === 'whirlwind') {
      this.stateT += dt;
      const pr = this.stateT / this.dur;
      if (!p.dead && pr < 0.86) this.yaw = dampAngle(this.yaw, faceYaw, 1.9, dt);
      const sp = (phase2 ? 3.15 : 2.5) * Math.sin(clamp((pr - 0.06) / 0.82, 0, 1) * Math.PI);
      vx = -Math.sin(this.yaw) * sp; vz = -Math.cos(this.yaw) * sp;
      if (this.telegraphActive && g.telegraphOwner === this) {
        g.vfx.telegraph.group.position.set(this.pos.x, this.pos.y + 0.07, this.pos.z);
      }
      const hitTimes = [0.2, 0.38, 0.56, 0.74];
      while (this.hitIdx < hitTimes.length && pr >= hitTimes[this.hitIdx]) {
        this.hitIdx++;
        g.audio.swing(true);
        if (!p.dead && Math.abs(p.pos.y - this.pos.y) < 3.2) {
          const pd = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
          if (pd <= this.radius + 0.4) this.applyPlayerHit(phase2 ? 22 : 16, { heavy: false, knockback: 6.5 });
        }
      }
      if (pr >= 0.9) this.hideTelegraph();
      if (pr >= 1) this.endAttack(phase2 ? rnd(0.72, 1.08) : rnd(1.0, 1.5));
    } else if (this.state === 'stagger') {
      this.stateT += dt;
      if (this.stateT >= this.dur) { this.state = 'chase'; this.stateT = 0; this.attackCd = 0.5; }
    }

    // apply movement clamped to the arena
    if (vx !== 0 || vz !== 0) {
      this.pos.x += vx * dt; this.pos.z += vz * dt;
      resolveCircleCollisions(this.pos, 0.95, g.world.colliders);
      this.pos.x = clamp(this.pos.x, ARENA.minX, ARENA.maxX);
      this.pos.z = clamp(this.pos.z, ARENA.minZ, ARENA.maxZ);
    }
    this.pos.y = damp(this.pos.y, groundHeight(this.pos.x, this.pos.z), 12, dt);

    this.syncVisual(dt);
  }

  /* ---------------------------------------------------------------- */
  /*  Visual sync: rig, axe trails, cape cloth                         */
  /* ---------------------------------------------------------------- */
  pushTrails() {
    const g = this.game, rig = this.rig;
    const st = this.state, pr = this.stateT / this.dur;
    let strength = 0;
    if (st === 'cleave' && pr > 0.36 && pr < 0.66) strength = Math.sin(clamp((pr - 0.36) / 0.3, 0, 1) * Math.PI) * 1.15;
    else if (st === 'slam' && pr > 0.34 && pr < 0.64) strength = Math.sin(clamp((pr - 0.34) / 0.3, 0, 1) * Math.PI) * 1.15;
    else if (st === 'whirlwind' && pr > 0.06 && pr < 0.94) strength = 0.75 + 0.35 * Math.abs(Math.sin(pr * Math.PI * 4));
    else if (st === 'roar' && pr < 0.7) strength = 0;
    if (strength <= 0) return;
    for (const [weapon, trail] of [[rig.weaponR, this.trailR], [rig.weaponL, this.trailL]]) {
      if (!weapon) continue;
      _wb.set(0.14, 0.6, 0); _wt.set(0.98, 1.24, 0);
      weapon.localToWorld(_wb); weapon.localToWorld(_wt);
      trail.push(_wb, _wt, strength);
    }
  }

  updateCape(dt) {
    const rig = this.rig;
    const anchors = rig.capeAnchor(this._anchors);
    const caps = this._caps;
    rig.chest.localToWorld(caps[0].a.set(0, 0.16, 0.03));
    rig.hips.localToWorld(caps[0].b.set(0, -0.03, 0.03));
    caps[0].r = 0.29 * this.scale;
    rig.hips.localToWorld(caps[1].a.set(0, -0.05, 0.04));
    rig.hips.localToWorld(caps[1].b.set(0, -0.6, 0.07));
    caps[1].r = 0.24 * this.scale;
    const t = this.animTime;
    this._wind.set(0.64 + 0.3 * Math.sin(t * 0.37), 0.06, 0.32 + 0.24 * Math.sin(t * 0.29 + 0.4));
    this.cloth.update(dt, anchors, caps, this._wind, groundHeight(this.pos.x, this.pos.z));
  }

  syncVisual(dt) {
    const rig = this.rig;
    rig.root.position.copy(this.pos);
    rig.root.rotation.y = this.yaw;
    let astate = this.state;
    if (astate === 'dormant' || astate === 'idle') astate = 'idle';
    else if (astate === 'chase') astate = this.moving ? 'walk' : 'idle';
    animateBoss(rig, {
      state: astate, t: this.stateT, dur: this.dur, phase: this.movePhase,
      phase2: this.phase === 2, time: this.animTime, dt,
    });
    rig.root.updateMatrixWorld(true);
    this.pushTrails();
    this.updateCape(dt);
  }
}
