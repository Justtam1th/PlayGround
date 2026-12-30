import * as THREE from 'three';
import { createRig } from './rig.js';
import { buildSamurai } from './player_model.js';
import { animatePlayer } from './animation.js';
import { Cloth } from './cloth.js';
import { groundHeight, pathX } from './world.js';
import { clamp, damp, dampAngle, smoothstep, resolveCircleCollisions } from './utils.js';

const yawFromDir = (dx, dz) => Math.atan2(-dx, -dz);

/* ================================================================== */
/*  THE RONIN — player controller, combat state machine, haori cloth  */
/* ================================================================== */
export class Player {
  constructor(game, pos) {
    this.game = game;
    this.scale = 1;
    this.maxHp = 120;
    this.hp = this.maxHp;
    this.maxStamina = 100;
    this.stamina = 100;
    this.ki = 0;
    this.maxElixirs = 3;
    this.elixirs = 3;
    this.dodgeCd = 0;
    this.dodgeMaxCd = 0.6;

    this.pos = new THREE.Vector3(pos.x, pos.y, pos.z);
    this.yaw = 0;
    this.velX = 0; this.velZ = 0;
    this.state = 'idle';
    this.stateT = 0; this.dur = 1;
    this.dead = false;

    this.comboIndex = 0;        // katana chain 0..2 (3 = heavy)
    this.attackSeq = 0;
    this.attackId = 0;
    this.attackYaw = 0;
    this.attackHitP = 0.45;
    this.hitDone = true;
    this.heavy = false;
    this.bufferT = 0; this.bufferType = 1;
    this.specialTick = 0;
    this.specialHitPs = [0.2, 0.42, 0.64];
    this.dodgeDir = new THREE.Vector2(0, 1);
    this.dodgeFace = false;
    this.dodgeInvuln = 0;
    this.invuln = 0;
    this.staminaDelay = 0;
    this.runPhase = 0;
    this.animTime = 0;
    this.healed = false;
    this.sprinting = false;
    this.lastMoveX = 0; this.lastMoveZ = 0;
    this._tmp = new THREE.Vector3();

    // rig + armour
    this.rig = createRig();
    buildSamurai(this.rig, game.chars);
    this.rig.root.position.copy(this.pos);
    game.scene.add(this.rig.root);

    // woven haori (Verlet cloth)
    const capeMat = new THREE.MeshStandardMaterial({
      map: game.mats.tex.cape, roughness: 0.9, metalness: 0.0,
      side: THREE.DoubleSide, envMapIntensity: 0.35,
    });
    capeMat.name = 'ronin_haori';
    this.cloth = new Cloth(game.scene, {
      cols: this.rig.capeCols, rows: this.rig.capeRows, width: this.rig.capeWidth, height: this.rig.capeHeight,
      material: capeMat, gravity: -12.5, damping: 0.972, iterations: 4, windStrength: 5.2, name: 'haori_cloth',
    });
    this._anchors = [];
    this._caps = [
      { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.26, pad: 0.04 },
      { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.23, pad: 0.04 },
    ];
    this._wind = new THREE.Vector3();
    this._wb = new THREE.Vector3();
    this._wt = new THREE.Vector3();

    // weapon trails
    this.trail = game.vfx.addTrail({ color: [1.0, 0.86, 0.62], max: 22, life: 0.2, intensity: 2.3 });
    this.specialTrail = game.vfx.addTrail({ color: [0.5, 0.85, 1.0], max: 26, life: 0.26, intensity: 2.8 });
  }

  /* ---------------------------------------------------------------- */
  /*  Lifecycle                                                        */
  /* ---------------------------------------------------------------- */
  spawn(pos, yaw = 0) {
    this.pos.copy(pos);
    this.pos.y = groundHeight(pos.x, pos.z);
    this.yaw = yaw;
    this.velX = this.velZ = 0;
    this.hp = this.maxHp; this.stamina = 100; this.ki = 0; this.elixirs = this.maxElixirs;
    this.dodgeCd = 0; this.dodgeInvuln = 0; this.invuln = 0;
    this.state = 'idle'; this.stateT = 0; this.dur = 1; this.dead = false;
    this.comboIndex = 0; this.hitDone = true; this.bufferT = 0; this.staminaDelay = 0;
    this.attackSeq = 0; this.specialTick = 0; this.sprinting = false;
    this.trail.clear(); this.specialTrail.clear();
    this.rig.root.position.copy(this.pos); this.rig.root.rotation.y = this.yaw;
    this.rig.root.updateMatrixWorld(true);
    this.cloth.inited = false;
    this.syncVisual(1 / 60);
  }

  revive(checkpoint) {
    const wasInited = this.cloth.inited;
    this.spawn(checkpoint.pos, checkpoint.yaw || 0);
    this.invuln = 1.4;
    this.elixirs = this.maxElixirs;
    if (!wasInited) this.cloth.inited = false;
    this.cloth.reset(this.rig.capeAnchor(this._anchors));
  }

  isInvulnerable() { return this.dead || this.invuln > 0 || this.dodgeInvuln > 0 || (this.state === 'special' && this.stateT / this.dur < 0.82); }
  isDodgeInvulnerable() { return this.dodgeInvuln > 0 && this.state === 'dodge'; }
  isAttacking() { return this.state === 'attack' || this.state === 'heavy' || this.state === 'special'; }
  isStaggered() { return false; }

  gainKi(n) { this.ki = clamp(this.ki + n, 0, 100); }

  /* ---------------------------------------------------------------- */
  /*  Input actions                                                    */
  /* ---------------------------------------------------------------- */
  handleActions(act) {
    if (this.dead || this.game.phase !== 'playing') return;
    if (act.dodge) this.startDodge();
    if (act.special) this.startSpecial();
    if (act.heal) this.startHeal();
    if (act.attack) this.requestAttack(false);
    if (act.heavy) this.requestAttack(true);
  }

  requestAttack(heavy) {
    if (this.dead) return;
    if (this.state === 'idle' || this.state === 'run') { this.startAttack(heavy, false); return; }
    if (this.state === 'attack' || this.state === 'heavy') {
      // buffer the next slash
      if (this.bufferT <= 0.12) { this.bufferT = 0.34; this.bufferType = heavy ? 2 : 1; }
    }
  }

  pickAimYaw() {
    const game = this.game;
    const lock = game.lockTarget;
    if (lock && !lock.dead) {
      const dx = lock.pos.x - this.pos.x, dz = lock.pos.z - this.pos.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.01) return yawFromDir(dx, dz);
    }
    // soft aim assist toward the most central nearby foe
    let best = null, bestScore = Infinity;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const targets = game.enemies.concat(game.boss && game.boss.active && !game.boss.dead ? [game.boss] : []);
    for (const t of targets) {
      if (t.dead || t.hiddenNow) continue;
      const dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 5.0 + (t.isBoss ? 1.4 : 0)) continue;
      const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      if (dot < 0.25) continue;
      const score = d - dot * 1.6;
      if (score < bestScore) { bestScore = score; best = t; }
    }
    if (best) return yawFromDir(best.pos.x - this.pos.x, best.pos.z - this.pos.z);
    if (Math.hypot(this.lastMoveX, this.lastMoveZ) > 0.15) return yawFromDir(this.lastMoveX, this.lastMoveZ);
    return this.yaw;
  }

  startAttack(heavy, chained) {
    const game = this.game;
    if (this.dead || this.state === 'dodge' || this.state === 'heal' || this.state === 'hit' || this.state === 'special') return false;
    if (heavy) {
      if (this.stamina < 16) {
        game.hud.float(this._headPos(), 'EXHAUSTED', 'info');
        return false;
      }
      this.stamina -= 16; this.staminaDelay = 0.75;
      this.state = 'heavy'; this.dur = 0.88; this.comboIndex = 3;
      const w = 0.42, he = 0.58;
      this.attackHitP = w + (he - w) * 0.42;
      this.heavy = true;
      game.audio.swing(true);
    } else {
      const idx = chained && this.comboIndex < 3 ? (this.comboIndex + 1) % 3 : 0;
      this.state = 'attack'; this.comboIndex = idx; this.dur = [0.5, 0.5, 0.66][idx];
      const w = idx === 2 ? 0.36 : 0.30, he = idx === 2 ? 0.56 : 0.50;
      this.attackHitP = w + (he - w) * 0.42;
      this.heavy = false;
      game.audio.swing(false);
    }
    this.stateT = 0; this.hitDone = false; this.attackId = ++this.attackSeq;
    this.attackYaw = this.pickAimYaw();
    this.bufferT = 0;
    game.hud.speedTarget = Math.max(game.hud.speedTarget, heavy ? 0.25 : 0.12);
    return true;
  }

  startDodge() {
    const game = this.game;
    if (this.dead || this.state === 'dodge' || this.state === 'heal' || this.state === 'special') return false;
    if (this.dodgeCd > 0 || this.stamina < 20) {
      if (this.stamina < 20) game.hud.float(this._headPos(), 'LOW 力', 'info');
      return false;
    }
    // direction: current move input, otherwise backstep
    let dx = this.lastMoveX, dz = this.lastMoveZ;
    const len = Math.hypot(dx, dz);
    if (len > 0.12) { dx /= len; dz /= len; this.dodgeFace = true; }
    else { dx = Math.sin(this.yaw); dz = Math.cos(this.yaw); this.dodgeFace = false; }
    this.dodgeDir.set(dx, dz);
    this.state = 'dodge'; this.stateT = 0; this.dur = 0.42;
    this.dodgeCd = this.dodgeMaxCd; this.dodgeInvuln = 0.3;
    this.stamina -= 20; this.staminaDelay = 0.7;
    this.invuln = Math.max(this.invuln, 0.05);
    this.bufferT = 0; this.hitDone = true;
    game.audio.dodge();
    const gy = groundHeight(this.pos.x, this.pos.z);
    game.vfx.dust(this._tmp.set(this.pos.x, gy, this.pos.z), 7, 0.35, [0.62, 0.54, 0.45], 0.7);
    game.hud.speedTarget = Math.max(game.hud.speedTarget, 0.85);
    return true;
  }

  startSpecial() {
    const game = this.game;
    if (this.dead || this.state === 'dodge' || this.state === 'heal' || this.state === 'special') return false;
    if (this.ki < 100) { game.hud.float(this._headPos(), '気 NOT FULL', 'info'); return false; }
    this.ki = 0;
    this.state = 'special'; this.stateT = 0; this.dur = 1.36; this.specialTick = 0;
    this.bufferT = 0; this.hitDone = true;
    this.attackId = ++this.attackSeq;
    this.velX = 0; this.velZ = 0;
    game.audio.special();
    game.hud.showBanner('奥義 ・ IAI WHIRLWIND', true, 1250);
    game.hud.speedTarget = 1;
    game.cam.trauma = Math.min(1, game.cam.trauma + 0.45);
    game.slowT = Math.max(game.slowT, 0.22);
    const p = this.pos;
    game.vfx.ring(p.x, p.y + 0.08, p.z, 0.5, 4.4, 0.55, 0x9adfff, 0.9);
    game.vfx.embers(this._tmp.set(p.x, p.y + 0.6, p.z), 26, 1.5, [0.55, 1.25, 2.0], 3.2);
    return true;
  }

  startHeal() {
    const game = this.game;
    if (this.dead || (this.state !== 'idle' && this.state !== 'run')) return false;
    if (this.elixirs <= 0) { game.hud.showToast('No elixirs remain'); return false; }
    if (this.hp >= this.maxHp) { game.hud.showToast('Vitality already full'); return false; }
    this.elixirs--;
    game.stats.elixirs++;
    this.state = 'heal'; this.stateT = 0; this.dur = 0.95; this.healed = false;
    this.bufferT = 0;
    this.velX = 0; this.velZ = 0;
    game.audio.elixir();
    game.hud.float(this._headPos(), '霊薬', 'heal');
    return true;
  }

  _headPos() { return this._tmp.set(this.pos.x, this.pos.y + 2.15, this.pos.z); }

  /* ---------------------------------------------------------------- */
  /*  Damage / death                                                   */
  /* ---------------------------------------------------------------- */
  takeHit(dmg, srcPos, opts = {}) {
    const game = this.game;
    if (this.dead) return;
    this.hp = Math.max(0, this.hp - dmg);
    this.invuln = Math.max(this.invuln, 0.42);
    game.hud.addDamageFlash(clamp(0.45 + dmg / 45, 0, 1));
    game.hud.float(this._headPos(), '-' + Math.round(dmg), 'player-dmg');
    game.audio.hurt();
    game.cam.trauma = Math.min(1, game.cam.trauma + 0.36 + (dmg > 22 ? 0.22 : 0));
    // knockback
    if (srcPos) {
      let dx = this.pos.x - srcPos.x, dz = this.pos.z - srcPos.z;
      const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      const kb = opts.knockback ?? (opts.heavy ? 7.5 : 4.2);
      this.velX = dx * kb; this.velZ = dz * kb;
    }
    game.vfx.inkBurst(this._tmp.set(this.pos.x, this.pos.y + 1.25, this.pos.z), { x: 0, z: 0 }, 0.7, [0.35, 0.04, 0.05]);
    if (this.hp <= 0) { this.die(); return; }
    // interrupt unless in a committed cinematic state
    if (this.state !== 'special' && !(this.state === 'dodge' && this.dodgeInvuln > 0)) {
      this.state = 'hit'; this.stateT = 0; this.dur = 0.36;
      this.hitDone = true; this.bufferT = 0; this.comboIndex = 0;
      this.dispatchHitUpdate();
    }
    game.resetCombo();
  }

  dispatchHitUpdate() { if (this.game.phase === 'playing') this.game.hud.addDamageFlash(0.08); }

  die() {
    const game = this.game;
    this.dead = true; this.hp = 0;
    this.state = 'dead'; this.stateT = 0; this.dur = 1.5; this.hitDone = true;
    this.velX = 0; this.velZ = 0;
    game.audio.playerDeath();
    game.cam.trauma = 1;
    game.deathDelay = 1.45;
    game.resetCombo();
    game.vfx.inkBurst(this._tmp.set(this.pos.x, this.pos.y + 1.1, this.pos.z), { x: 0, z: 0 }, 1.5, [0.3, 0.03, 0.05]);
  }

  onPerfectDodge(attack) {
    const game = this.game;
    this.gainKi(18);
    game.slowT = Math.max(game.slowT, 0.55);
    game.hud.float(this._headPos(), 'PERFECT STEP', 'dodge');
    game.hud.speedTarget = 1;
    game.audio.perfectDodge();
    game.stats.perfect++;
    game.cam.trauma = Math.min(1, game.cam.trauma + 0.2);
    const p = this.pos;
    game.vfx.ring(p.x, p.y + 0.06, p.z, 0.4, 2.8, 0.5, 0x8fdcff, 0.85);
    game.vfx.embers(this._tmp.set(p.x, p.y + 1.0, p.z), 12, 0.6, [0.55, 1.35, 2.0], 2.2);
  }

  /* ---------------------------------------------------------------- */
  /*  Per-frame update                                                 */
  /* ---------------------------------------------------------------- */
  update(dt, move) {
    const game = this.game;
    this.invuln = Math.max(0, this.invuln - dt);
    this.dodgeInvuln = Math.max(0, this.dodgeInvuln - dt);
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.bufferT = Math.max(0, this.bufferT - dt);
    if (this.staminaDelay > 0) this.staminaDelay -= dt;
    this.animTime += dt;
    this.sprinting = false;

    if (this.dead) {
      this.stateT += dt;
      this.velX = damp(this.velX, 0, 9, dt); this.velZ = damp(this.velZ, 0, 9, dt);
      this.pos.x += this.velX * dt; this.pos.z += this.velZ * dt;
      this.pos.y = damp(this.pos.y, groundHeight(this.pos.x, this.pos.z), 12, dt);
      this.syncVisual(dt);
      return;
    }

    const moveLen = Math.hypot(move.x, move.z);
    this.lastMoveX = moveLen > 0.08 ? move.x : 0;
    this.lastMoveZ = moveLen > 0.08 ? move.z : 0;
    const lock = game.lockTarget && !game.lockTarget.dead ? game.lockTarget : null;
    const lockYaw = lock ? yawFromDir(lock.pos.x - this.pos.x, lock.pos.z - this.pos.z) : 0;

    let velTargetX = 0, velTargetZ = 0, velLambda = 14;
    let nextState = this.state;

    if (this.state === 'attack' || this.state === 'heavy') {
      this.stateT += dt;
      const p = this.stateT / this.dur;
      if (p < 0.4) this.yaw = dampAngle(this.yaw, this.attackYaw, 24, dt);
      const lungeSpeed = this.state === 'heavy' ? 2.7 : 2.15;
      const lunge = Math.sin(clamp(p / 0.72, 0, 1) * Math.PI) * lungeSpeed;
      velTargetX = -Math.sin(this.yaw) * lunge; velTargetZ = -Math.cos(this.yaw) * lunge; velLambda = 24;
      if (!this.hitDone && p >= this.attackHitP) { this.hitDone = true; this.doStrike(); }
      // cancel recovery into a buffered follow-up
      if (this.bufferT > 0 && p > 0.68) {
        const heavy = this.bufferType === 2;
        this.bufferT = 0;
        this.velX = velTargetX; this.velZ = velTargetZ;
        this.movePos(dt);
        this.startAttack(heavy, this.state === 'attack' && !heavy);
        this.syncVisual(dt);
        return;
      }
      if (p >= 1) { nextState = 'idle'; this.stateT = 0; }
    } else if (this.state === 'special') {
      this.stateT += dt;
      const p = this.stateT / this.dur;
      let sx = 0, sz = 0;
      if (lock) { const dx = lock.pos.x - this.pos.x, dz = lock.pos.z - this.pos.z; const d = Math.hypot(dx, dz) || 1; sx = dx / d; sz = dz / d; }
      else if (moveLen > 0.1) { sx = move.x / moveLen; sz = move.z / moveLen; }
      const sp = 1.7 * Math.sin(clamp(p / 0.82, 0, 1) * Math.PI);
      velTargetX = sx * sp; velTargetZ = sz * sp; velLambda = 18;
      while (this.specialTick < this.specialHitPs.length && p >= this.specialHitPs[this.specialTick]) {
        this.doSpecialTick(this.specialTick); this.specialTick++;
      }
      if (p >= 1) { nextState = 'idle'; this.stateT = 0; }
    } else if (this.state === 'dodge') {
      this.stateT += dt;
      const p = this.stateT / this.dur;
      const sp = 19 * (1 - smoothstep(0.42, 1, p));
      velTargetX = this.dodgeDir.x * sp; velTargetZ = this.dodgeDir.y * sp; velLambda = 40;
      if (this.dodgeFace && p < 0.55) this.yaw = dampAngle(this.yaw, yawFromDir(this.dodgeDir.x, this.dodgeDir.y), 24, dt);
      if (p >= 1) { nextState = 'idle'; this.stateT = 0; }
    } else if (this.state === 'heal') {
      this.stateT += dt;
      const p = this.stateT / this.dur;
      velLambda = 18;
      if (!this.healed && p >= 0.55) {
        this.healed = true;
        const healAmt = Math.min(65, this.maxHp - this.hp);
        this.hp += healAmt;
        game.hud.addHealFlash(0.85);
        game.hud.float(this._headPos(), '+' + Math.round(healAmt), 'heal');
        game.vfx.healBurst(this._tmp.set(this.pos.x, this.pos.y + 0.2, this.pos.z));
      }
      if (p >= 1) { nextState = 'idle'; this.stateT = 0; }
    } else if (this.state === 'hit') {
      this.stateT += dt;
      velLambda = 7;
      if (this.stateT >= this.dur) { nextState = 'idle'; this.stateT = 0; }
    } else {
      // idle / run
      if (this.bufferT > 0) {
        const heavy = this.bufferType === 2; this.bufferT = 0;
        this.movePos(dt);
        this.startAttack(heavy, false);
        this.syncVisual(dt);
        return;
      }
      if (moveLen > 0.06) {
        const nx = move.x / Math.max(1, moveLen), nz = move.z / Math.max(1, moveLen);
        const wantSprint = !!move.sprint && this.stamina > 0.5 && moveLen > 0.3;
        this.sprinting = wantSprint;
        const speed = wantSprint ? 7.15 : 4.65;
        if (wantSprint) { this.stamina = Math.max(0, this.stamina - 13 * dt); this.staminaDelay = 0.45; }
        if (lock) this.yaw = dampAngle(this.yaw, lockYaw, 14, dt);
        else this.yaw = dampAngle(this.yaw, yawFromDir(nx, nz), 13, dt);
        velTargetX = nx * speed; velTargetZ = nz * speed; velLambda = 15;
        this.runPhase += dt * (wantSprint ? 10.4 : 8.2);
        nextState = 'run';
      } else {
        nextState = 'idle';
        if (lock) this.yaw = dampAngle(this.yaw, lockYaw, 9, dt);
        else if (moveLen > 0.12) this.yaw = dampAngle(this.yaw, yawFromDir(move.x, move.z), 9, dt);
      }
      if (this.state !== 'idle' && this.state !== 'run') this.stateT = 0;
    }

    this.state = nextState;
    this.velX = damp(this.velX, velTargetX, velLambda, dt);
    this.velZ = damp(this.velZ, velTargetZ, velLambda, dt);
    this.movePos(dt);

    // stamina regeneration is disabled by recent spending or sprinting
    if (this.staminaDelay <= 0 && !this.sprinting) this.stamina = Math.min(100, this.stamina + 27 * dt);

    this.syncVisual(dt);
  }

  movePos(dt) {
    const game = this.game;
    this.pos.x += this.velX * dt;
    this.pos.z += this.velZ * dt;
    resolveCircleCollisions(this.pos, 0.42, game.world.colliders);
    this.clampBounds();
    this.pos.y = damp(this.pos.y, groundHeight(this.pos.x, this.pos.z), 16, dt);
  }

  clampBounds() {
    const pos = this.pos, game = this.game;
    pos.z = clamp(pos.z, -80.3, 95.5);
    if (pos.z > 14.4) {
      const px = pathX(Math.min(pos.z, 98));
      pos.x = clamp(pos.x, px - 23, px + 23);
    } else {
      pos.x = clamp(pos.x, -32.4, 32.4);
    }
    if (game.boss && game.boss.active && !game.boss.dead) pos.z = Math.min(pos.z, -53.45);
  }

  /* ---------------------------------------------------------------- */
  /*  Strikes                                                          */
  /* ---------------------------------------------------------------- */
  doStrike() {
    const game = this.game;
    const heavy = this.state === 'heavy';
    const combo = this.comboIndex;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const range = heavy ? 3.15 : [2.75, 2.75, 3.05][combo];
    const half = heavy ? 0.98 : [1.22, 1.22, 1.12][combo];
    const baseDmg = heavy ? 38 : [15, 17, 25][combo];
    const poiseDmg = heavy ? 48 : [16, 18, 28][combo];
    const hits = game.playerStrike({
      fx, fz, range, half, baseDmg, poiseDmg,
      kind: heavy ? 'heavy' : 'light', attackId: this.attackId, fromPos: this.pos,
    });
    if (hits > 0) {
      game.hitStopT = Math.max(game.hitStopT, heavy ? 0.075 : 0.05);
    }
  }

  doSpecialTick(tick) {
    const game = this.game;
    const hits = game.playerStrike({
      fx: 0, fz: 0, range: 4.05, half: Math.PI, full: true,
      baseDmg: 27, poiseDmg: 26, kind: 'special',
      attackId: this.attackId + ':' + tick, fromPos: this.pos,
    });
    const p = this.pos;
    game.vfx.ring(p.x, p.y + 0.08, p.z, 0.5, 4.3, 0.42, 0x9adfff, 0.75);
    if (hits > 0) game.hitStopT = Math.max(game.hitStopT, 0.025);
  }

  /* ---------------------------------------------------------------- */
  /*  Rig, cloth and trail sync                                        */
  /* ---------------------------------------------------------------- */
  syncVisual(dt) {
    const game = this.game;
    const rig = this.rig;
    rig.root.position.set(this.pos.x, this.pos.y, this.pos.z);
    rig.root.rotation.y = this.yaw;

    let animState = this.state;
    if (animState === 'special') animState = 'special';
    animatePlayer(rig, {
      state: animState, t: this.stateT, dur: this.dur,
      phase: this.runPhase, combo: this.comboIndex,
      moving: this.state === 'run', sprint: this.sprinting,
      time: this.animTime, dt,
    });

    // weapon ribbon
    const p = clamp(this.stateT / this.dur, 0, 1);
    if (this.state === 'attack' || this.state === 'heavy') {
      const w = this.state === 'heavy' ? 0.42 : (this.comboIndex === 2 ? 0.36 : 0.30);
      const he = this.state === 'heavy' ? 0.58 : (this.comboIndex === 2 ? 0.56 : 0.50);
      if (p > w - 0.07 && p < he + 0.14) {
        const k = clamp((p - (w - 0.07)) / (he - w + 0.21), 0, 1);
        const strength = Math.pow(Math.sin(k * Math.PI), 0.7) * (this.state === 'heavy' ? 1.2 : 1.0);
        game.vfx.worldToScreenTrailPoints(rig.weaponR, this.trail, 0.12, -1.08, 0.12, strength, this._wb, this._wt);
      }
    } else if (this.state === 'special') {
      if (p > 0.05 && p < 0.8) {
        const strength = 0.85 + 0.35 * Math.sin(clamp(p / 0.8, 0, 1) * Math.PI);
        game.vfx.worldToScreenTrailPoints(rig.weaponR, this.specialTrail, 0.12, -1.12, 0.14, strength, this._wb, this._wt);
      }
    }

    rig.root.updateMatrixWorld(true);

    // Verlet haori
    const anchors = rig.capeAnchor(this._anchors);
    const caps = this._caps;
    rig.chest.localToWorld(caps[0].a.set(0, 0.16, 0.02));
    rig.hips.localToWorld(caps[0].b.set(0, -0.02, 0.02));
    caps[0].r = this.state === 'dodge' ? 0.22 : 0.26;
    rig.hips.localToWorld(caps[1].a.set(0, -0.04, 0.02));
    rig.hips.localToWorld(caps[1].b.set(0, -0.62, 0.06));
    caps[1].r = 0.22;
    const t = this.animTime;
    this._wind.set(0.62 + 0.34 * Math.sin(t * 0.43), 0.08, 0.3 + 0.22 * Math.sin(t * 0.31 + 1.2));
    this.cloth.update(dt, anchors, caps, this._wind, groundHeight(this.pos.x, this.pos.z));
  }
}
