import * as THREE from 'three';
import { createRig } from './rig.js';
import { buildNinja } from './ninja_model.js';
import { animateNinja } from './animation.js';
import { groundHeight, pathX } from './world.js';
import { clamp, damp, dampAngle, resolveCircleCollisions } from './utils.js';

const yawTo = (ax, az, bx, bz) => Math.atan2(-(bx - ax), -(bz - az));
const rnd = (a, b) => a + Math.random() * (b - a);

/* ================================================================== */
/*  SHADOW CLAN SHINOBI — melee stalker / elite with shuriken          */
/*  states: dormant, alert, chase, attack, stagger, stunned, return,   */
/*          dead                                                       */
/* ================================================================== */
export class Enemy {
  constructor(game, def) {
    this.game = game;
    this.def = def;
    this.isBoss = false;
    this.zone = def.zone || 'street';
    this.elite = !!def.elite;
    this.variant = def.variant || 0;
    this.scale = this.elite ? 1.14 : 1.0;
    this.radius = 0.42 * this.scale;

    this.home = new THREE.Vector3(def.x, groundHeight(def.x, def.z), def.z);
    this.homeYaw = def.yaw ?? Math.PI;
    this.pos = this.home.clone();
    this.yaw = this.homeYaw;

    this.maxHp = this.elite ? 128 : 68 + this.variant * 4;
    this.hp = this.maxHp;
    this.maxPoise = this.elite ? 74 : 44;
    this.poise = 0; this.poiseDelay = 0;
    this.damage = this.elite ? 20 : 13;
    this.aggro = this.elite ? 11.5 : 9.5;

    this.state = 'dormant';
    this.stateT = 0; this.dur = 1;
    this.animTime = Math.random() * 10;
    this.phase = 0;
    this.moving = false;
    this.dead = false; this.hiddenNow = false; this.deathT = 0;
    this.attackCd = rnd(0.4, 1.2);
    this.throwCd = rnd(1.4, 2.6);
    this.hitDone = true;
    this.kind = 'melee';
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = rnd(1.2, 2.8);
    this.lastHitId = -1;
    this._barLag = this.hp;
    this.telegraphActive = false;

    this.rig = createRig();
    buildNinja(this.rig, game.chars, this.variant);
    this.rig.root.scale.setScalar(this.scale);
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
    game.scene.add(this.rig.root);
    this.syncVisual(0);
  }

  /* ---------------------------------------------------------------- */
  /*  Reset / waking                                                   */
  /* ---------------------------------------------------------------- */
  reset() {
    this.pos.copy(this.home);
    this.yaw = this.homeYaw;
    this.hp = this.maxHp; this.maxHp = this.maxHp;
    this.poise = 0; this.poiseDelay = 0;
    this.dead = false; this.hiddenNow = false; this.deathT = 0;
    this.state = 'dormant'; this.stateT = 0; this.dur = 1;
    this.moving = false; this.hitDone = true;
    this.attackCd = rnd(0.4, 1.2);
    this.throwCd = rnd(1.4, 2.6);
    this.lastHitId = -1;
    this.phase = 0;
    this._barLag = this.hp;
    this.rig.root.visible = true;
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
    this.syncVisual(0);
  }

  wake(quiet = false, extraDelay = 0) {
    if (this.dead) return;
    this.state = 'alert'; this.stateT = 0; this.dur = 0.36 + extraDelay;
    this.moving = false;
    if (!quiet) {
      const g = this.game;
      const dx = g.player.pos.x - this.pos.x, dz = g.player.pos.z - this.pos.z;
      if (Math.hypot(dx, dz) < 22) g.audio.alert();
      this.rig.root.updateMatrixWorld(true);
      g.vfx.dust(this._v3().set(this.pos.x, this.pos.y, this.pos.z), 4, 0.5, [0.5, 0.42, 0.36], 0.5);
      // rouse nearby allies
      for (const o of g.enemies) {
        if (o === this || o.dead || o.hiddenNow || o.state !== 'dormant') continue;
        if (Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) < 7.5 && g.enemyCanAggro(o)) o.wake(true, 0.18);
      }
    }
  }

  _v3() { return this._tv || (this._tv = new THREE.Vector3()); }

  showTelegraph(kind, a, b, c, d) {
    const g = this.game;
    g.telegraphOwner = this; this.telegraphActive = true;
    if (kind === 'sector') g.vfx.telegraph.showSector(a, b, c, d);
    else g.vfx.telegraph.showCircle(a, b, c, d, this.elite ? [0.78, 0.42, 1.0] : [1.0, 0.32, 0.08]);
  }

  hideTelegraph() {
    if (this.telegraphActive) {
      if (this.game.telegraphOwner === this) { this.game.vfx.telegraph.hide(); this.game.telegraphOwner = null; }
      this.telegraphActive = false;
    }
  }

  /* ---------------------------------------------------------------- */
  /*  Attack setup                                                     */
  /* ---------------------------------------------------------------- */
  beginMelee() {
    const g = this.game, p = g.player;
    this.state = 'attack'; this.kind = 'melee'; this.stateT = 0; this.dur = this.elite ? 0.78 : 0.88;
    this.hitDone = false; this.moving = false;
    this.yaw = yawTo(this.pos.x, this.pos.z, p.pos.x, p.pos.z);
    const range = 3.0 * this.scale;
    g.vfx.telegraph.showSector(this.pos.x, this.pos.y + 0.07, this.pos.z, range, 0.88, this.yaw, this.elite ? [0.78, 0.42, 1.0] : [1.0, 0.32, 0.08]);
    g.telegraphOwner = this; this.telegraphActive = true;
  }

  beginThrow() {
    this.state = 'attack'; this.kind = 'throw'; this.stateT = 0; this.dur = 0.74;
    this.hitDone = false; this.moving = false;
  }

  endAttack(cd, alsoThrow = 0) {
    this.state = 'chase'; this.stateT = 0; this.attackCd = cd; this.moving = false;
    this.hideTelegraph();
    if (alsoThrow > 0) this.throwCd = alsoThrow;
  }

  /* ---------------------------------------------------------------- */
  /*  Damage intake                                                    */
  /* ---------------------------------------------------------------- */
  takeHit(dmg, poiseDmg, opts = {}) {
    const g = this.game;
    if (this.dead) return { dead: true, ignored: true };
    this.lastHitId = opts.attackId;
    if (this.state === 'dormant' || this.state === 'return') this.wake(true);

    this.hp -= dmg;
    this.poise += poiseDmg;
    this.poiseDelay = 2.4;
    const dir = opts.dir || { x: 0, z: 0 };
    const kb = opts.kind === 'heavy' ? 0.6 : opts.kind === 'special' ? 0.4 : 0.22;
    if (dir.x || dir.z) {
      this.pos.x += dir.x * kb; this.pos.z += dir.z * kb;
      this.bounds();
    }

    if (this.hp <= 0) {
      this.hp = 0;
      this.die(dir);
      return { dead: true, dmg };
    }
    if (this.poise >= this.maxPoise) {
      this.poise = 0; this.hideTelegraph();
      this.state = 'stunned'; this.stateT = 0; this.dur = this.elite ? 1.3 : 1.65;
      this.moving = false; this.hitDone = true;
      return { dmg, staggered: true };
    }
    if (opts.kind === 'heavy' || opts.kind === 'special') {
      if (this.state !== 'stunned') {
        this.hideTelegraph();
        this.state = 'stagger'; this.stateT = 0; this.dur = 0.4; this.moving = false;
      }
    } else if (this.state === 'alert' || this.state === 'return') {
      this.state = 'chase'; this.stateT = 0; this.attackCd = Math.max(this.attackCd, 0.3);
    }
    return { dmg };
  }

  die(dir) {
    this.dead = true; this.hp = 0;
    this.state = 'dead'; this.stateT = 0; this.dur = 1.15; this.deathT = 0;
    this.moving = false; this.hideTelegraph();
    if (dir && (dir.x || dir.z)) { this.pos.x += dir.x * 0.35; this.pos.z += dir.z * 0.35; this.bounds(); }
    this.game.onEnemyKilled(this);
  }

  /* ---------------------------------------------------------------- */
  /*  Frame update                                                     */
  /* ---------------------------------------------------------------- */
  update(dt) {
    if (dt <= 0) return;
    const g = this.game, p = g.player;
    this.animTime += dt;

    if (this.dead) {
      this.deathT += dt; this.stateT += dt;
      this.syncVisual(dt);
      if (this.deathT > 5.2) { this.hiddenNow = true; this.rig.root.visible = false; }
      return;
    }

    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 1e-4;
    const nx = dx / dist, nz = dz / dist;
    const faceYaw = yawTo(this.pos.x, this.pos.z, p.pos.x, p.pos.z);
    let vx = 0, vz = 0;
    this.moving = false;

    if (this.state === 'dormant') {
      const inRun = g.phase === 'playing' || g.phase === 'cinematic';
      if (inRun && !p.dead && dist < this.aggro && Math.abs(p.pos.y - this.pos.y) < 5 && g.enemyCanAggro(this)) {
        this.wake(false);
      }
      this.syncVisual(dt);
      return;
    }

    this.attackCd = Math.max(0, this.attackCd - dt);
    this.throwCd = Math.max(0, this.throwCd - dt);
    this.poiseDelay = Math.max(0, this.poiseDelay - dt);
    if (this.poiseDelay <= 0 && this.poise > 0 && this.state !== 'stunned') {
      this.poise = Math.max(0, this.poise - 15 * dt);
    }

    if (this.state === 'alert') {
      this.stateT += dt;
      if (!p.dead) this.yaw = dampAngle(this.yaw, faceYaw, 12, dt);
      if (this.stateT >= this.dur) {
        if (!p.dead && dist < this.aggro * 2.4) { this.state = 'chase'; this.stateT = 0; }
        else this.state = 'return';
      }
    } else if (this.state === 'chase') {
      this.stateT += dt;
      if (p.dead || dist > this.aggro * 2.35) {
        this.state = 'return'; this.stateT = 0;
      } else {
        this.yaw = dampAngle(this.yaw, faceYaw, this.elite ? 9.5 : 10.5, dt);
        const preferred = this.elite ? 2.45 : 2.0;
        const speed = this.elite ? 4.7 : 4.25;
        if (dist > preferred) { vx += nx * speed; vz += nz * speed; }
        else if (dist < preferred - 0.65) { vx -= nx * speed * 0.45; vz -= nz * speed * 0.45; }

        this.strafeT -= dt;
        if (this.strafeT <= 0) { this.strafeT = rnd(1.2, 2.8); this.strafeDir = Math.random() < 0.5 ? -1 : 1; }
        const orbit = this.strafeDir * speed * (dist < preferred + 1.1 ? 0.42 : 0.16);
        vx += -nz * orbit; vz += nx * orbit;

        // keep distance from other shinobi
        for (const o of g.enemies) {
          if (o === this || o.dead || o.hiddenNow) continue;
          const ox = this.pos.x - o.pos.x, oz = this.pos.z - o.pos.z;
          const od = Math.hypot(ox, oz);
          if (od > 0.001 && od < 1.55) {
            const push = ((1.55 - od) / 1.55) * 3.0;
            vx += (ox / od) * push; vz += (oz / od) * push;
          }
        }
        const ml = Math.hypot(vx, vz);
        if (ml > speed) { vx = (vx / ml) * speed; vz = (vz / ml) * speed; }
        this.moving = ml > 0.5;

        if (dist < 2.35 + this.scale * 0.22 && this.attackCd <= 0) {
          this.beginMelee();
        } else if (this.elite && dist > 4.2 && dist < 15.5 && this.throwCd <= 0 && this.attackCd <= 0.65) {
          this.beginThrow();
        }
      }
    } else if (this.state === 'attack') {
      this.stateT += dt;
      const pr = this.stateT / this.dur;
      if (this.kind === 'melee') {
        if (pr < 0.34 && !p.dead) this.yaw = dampAngle(this.yaw, faceYaw, 11, dt);
        if (pr > 0.3 && pr < 0.56) {
          const sp = 7.2 * Math.sin(clamp((pr - 0.3) / 0.26, 0, 1) * Math.PI);
          vx = -Math.sin(this.yaw) * sp; vz = -Math.cos(this.yaw) * sp;
          this.moving = true;
        }
        if (!this.hitDone && pr >= 0.44) {
          this.hitDone = true;
          this.doMeleeHit();
          this.hideTelegraph();
        }
        if (pr >= 0.62) this.hideTelegraph();
        if (pr >= 1) this.endAttack(rnd(1.15, 2.0) * (this.elite ? 0.8 : 1));
      } else {
        // shuriken throw — brief aim then release
        if (pr < 0.36 && !p.dead) this.yaw = dampAngle(this.yaw, faceYaw, 12, dt);
        if (!this.hitDone && pr >= 0.42) {
          this.hitDone = true;
          g.spawnShuriken(this);
          g.audio.shuriken();
        }
        if (pr >= 0.84) this.endAttack(rnd(0.4, 0.75), rnd(3.2, 5.4));
      }
    } else if (this.state === 'stagger') {
      this.stateT += dt;
      if (this.stateT >= this.dur) { this.state = 'chase'; this.stateT = 0; this.attackCd = Math.max(this.attackCd, 0.35); }
    } else if (this.state === 'stunned') {
      this.stateT += dt;
      if (this.stateT >= this.dur) { this.state = 'chase'; this.stateT = 0; this.attackCd = 0.25; this.poise = 0; }
    } else if (this.state === 'return') {
      this.stateT += dt;
      let hx = this.home.x - this.pos.x, hz = this.home.z - this.pos.z;
      const hd = Math.hypot(hx, hz);
      if (hd < 0.7 || this.stateT > 7) {
        this.pos.copy(this.home); this.yaw = this.homeYaw;
        this.hp = this.maxHp; this.poise = 0;
        this.state = 'dormant'; this.stateT = 0; this.moving = false;
      } else {
        const sp = 3.9;
        vx = (hx / hd) * sp; vz = (hz / hd) * sp;
        this.yaw = dampAngle(this.yaw, yawTo(this.pos.x, this.pos.z, this.home.x, this.home.z), 9, dt);
        this.moving = true;
      }
    }

    if (vx !== 0 || vz !== 0) {
      this.pos.x += vx * dt; this.pos.z += vz * dt;
      resolveCircleCollisions(this.pos, this.radius * 0.8, g.world.colliders);
      this.bounds();
      this.phase += dt * (this.state === 'return' ? 9.0 : 11.2);
    }
    this.pos.y = damp(this.pos.y, groundHeight(this.pos.x, this.pos.z), 16, dt);

    this.syncVisual(dt);
  }

  bounds() {
    const z = clamp(this.pos.z, -80.2, 94.8);
    this.pos.z = z;
    if (z > 14.4) {
      const px = pathX(Math.min(z, 98));
      this.pos.x = clamp(this.pos.x, px - 21, px + 21);
    } else {
      this.pos.x = clamp(this.pos.x, -32.2, 32.2);
    }
  }

  doMeleeHit() {
    const g = this.game, p = g.player;
    if (p.dead) return;
    if (Math.abs(p.pos.y - this.pos.y) > 2.8) return;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz) || 1e-4;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const dot = (dx * fx + dz * fz) / d;
    const range = 2.8 * this.scale + 0.42;
    if (d > range || dot < Math.cos(0.95)) return;

    const hitP = this._v3().set(p.pos.x, p.pos.y + 1.1, p.pos.z);
    if (p.isDodgeInvulnerable()) {
      p.onPerfectDodge(this);
      g.audio.deflect();
      g.vfx.hitSparks(hitP, { x: 0, z: 0 }, 0.5, 2);
    } else if (!p.isInvulnerable()) {
      p.takeHit(this.damage, this.pos, { heavy: this.elite });
    }
  }

  /* ---------------------------------------------------------------- */
  /*  Visual sync                                                      */
  /* ---------------------------------------------------------------- */
  animState() {
    switch (this.state) {
      case 'dormant': case 'alert': return 'guard';
      case 'chase': return this.moving ? 'chase' : 'guard';
      case 'attack': return 'attack';
      case 'stagger': return 'stagger';
      case 'stunned': return 'stunned';
      case 'dead': return 'dead';
      case 'return': return this.moving ? 'chase' : 'guard';
      default: return 'guard';
    }
  }

  syncVisual(dt) {
    const rig = this.rig;
    rig.root.position.copy(this.pos);
    rig.root.rotation.y = this.yaw;
    rig.root.visible = !this.hiddenNow;
    animateNinja(rig, {
      state: this.animState(), t: this.stateT, dur: this.dur,
      phase: this.phase, time: this.animTime, dt,
    });
  }
}
