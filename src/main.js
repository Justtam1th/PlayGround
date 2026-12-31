import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { createMaterials } from './materials.js';
import { createCharacterMaterials } from './rig.js';
import { buildWorld, pathX, terrainHeight, groundHeight } from './world.js';
import { loadShowcaseModels } from './models.js';
import { HUD } from './hud.js';
import { VFX, createEmberBarrier } from './vfx.js';
import { AudioEngine } from './audio.js';
import { Player } from './player.js';
import { Enemy } from './enemy.js';
import { Boss } from './boss.js';
import { clamp, damp, dampAngle, circleHitsAny } from './utils.js';

const $ = (id) => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

/* Display-referred cinematic grade: teal shadows, warm highlights, gentle
   contrast, radial chromatic aberration, vignette and animated film grain. */
const ColorGradeShader = {
  name: 'KuroganeColorGrade',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    varying vec2 vUv;
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 ca = c * r2 * 0.016;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - ca).b;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, col * vec3(0.92, 1.0, 1.11), smoothstep(0.38, 0.0, l) * 0.34);
      col = mix(col, col * vec3(1.07, 1.0, 0.91), smoothstep(0.52, 1.0, l) * 0.30);
      col = (col - 0.5) * 1.045 + 0.5;
      float vig = smoothstep(1.02, 0.26, length(c * vec2(1.0, 0.92)));
      col *= mix(0.68, 1.0, vig);
      vec2 gp = gl_FragCoord.xy / max(uResolution, vec2(1.0)) * uResolution;
      float grain = fract(sin(dot(gp + vec2(uTime * 61.7, uTime * 37.3), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      col += grain * (0.030 + 0.030 * (1.0 - l));
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

const BARRIER_Z = -53.6;
const ZERO_MOVE = { x: 0, z: 0, sprint: false };
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _focus = new THREE.Vector3();

const ENEMY_DEFS = [
  // --- mountain path (optional encounters on the descent) -----------
  { zone: 'path', x: pathX(72) + 1.4, z: 72.0, variant: 0 },
  { zone: 'path', x: pathX(62) - 1.8, z: 62.0, variant: 2, yaw: Math.PI },
  { zone: 'path', x: pathX(52) + 1.9, z: 52.0, variant: 1, yaw: Math.PI },
  { zone: 'path', x: pathX(43) - 1.5, z: 43.0, variant: 3, yaw: Math.PI },
  { zone: 'path', x: pathX(34) + 1.6, z: 34.0, variant: 4, yaw: Math.PI },
  { zone: 'path', x: pathX(26) - 1.6, z: 26.0, variant: 0, elite: true, yaw: Math.PI },
  // --- Kurogane-machi main street -----------------------------------
  { zone: 'street', x: -3.3, z: 7.4, variant: 2, yaw: Math.PI },
  { zone: 'street', x: 4.0, z: 0.6, variant: 0, yaw: Math.PI },
  { zone: 'street', x: -2.2, z: -8.2, variant: 3, yaw: Math.PI },
  { zone: 'street', x: 3.6, z: -16.4, variant: 1, elite: true, yaw: Math.PI },
  { zone: 'street', x: -3.8, z: -24.2, variant: 4, yaw: Math.PI },
  { zone: 'street', x: 2.8, z: -33.0, variant: 0, yaw: Math.PI },
  { zone: 'street', x: -2.6, z: -42.6, variant: 2, yaw: Math.PI },
  // --- Ember Court guards -------------------------------------------
  { zone: 'court', x: -6.4, z: -59.0, variant: 3, yaw: Math.PI },
  { zone: 'court', x: 6.4, z: -59.0, variant: 1, yaw: Math.PI },
  { zone: 'court', x: -4.8, z: -63.6, variant: 0, elite: true, yaw: Math.PI },
  { zone: 'court', x: 4.8, z: -63.6, variant: 2, elite: true, yaw: Math.PI },
];

/* ================================================================== */
/*  BOOT                                                               */
/* ================================================================== */
async function boot() {
  const hud = new HUD();
  const canvas = $('game-canvas');
  if (!canvas) throw new Error('Game canvas missing');

  hud.setLoading(6, 'Lighting the lanterns…');
  await nextFrame();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  let glInfo = '';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    glInfo = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
  } catch (_) { /* ignore */ }
  const isSoftware = /swiftshader|llvmpipe|software|basic render/i.test(glInfo);
  const pixelRatioCap = isSoftware ? 1 : 1.75;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 1400);

  hud.setLoading(16, 'Mixing ink, lacquer and emberlight…');
  await nextFrame();
  const mats = createMaterials(renderer);
  const chars = createCharacterMaterials();

  hud.setLoading(34, 'Raising the black gates of Kurogane-machi…');
  await nextFrame();
  const world = buildWorld(scene, renderer, mats);

  hud.setLoading(58, 'Waking the gate guardians…');
  await nextFrame();
  await loadShowcaseModels(scene, world, (p) => {
    hud.setLoading(58 + Math.round(p * 12), 'Waking the gate guardians…');
  });

  hud.setLoading(72, 'Summoning the Shadow Clan…');
  await nextFrame();

  const vfx = new VFX(scene);
  const audio = new AudioEngine();
  const isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints || 0) > 0;

  const cam = { yaw: 0, pitch: 0.29, dist: 6.1, curDist: 6.1, trauma: 0, target: new THREE.Vector3() };

  const CHECKPOINTS = [
    { pos: new THREE.Vector3(world.spawnPos.x, world.spawnPos.y, world.spawnPos.z), yaw: 0, name: '山道の頂', en: 'the mountain pass', banner: '山道の頂 ・ THE MOUNTAIN PASS' },
    { pos: new THREE.Vector3(0, 0, 21.2), yaw: 0, name: '黒鉄門', en: 'the Black Gate', banner: '黒鉄門 ・ THE BLACK GATE' },
    { pos: new THREE.Vector3(0, 0, -8.0), yaw: 0, name: '本通り', en: 'the Main Street', banner: '本通り ・ THE MAIN STREET' },
    { pos: new THREE.Vector3(0, 0, -50.0), yaw: 0, name: '鬼の庭', en: 'the Ember Court', banner: '鬼の庭 ・ THE EMBER COURT' },
  ];

  const freshStats = () => ({ time: 0, kills: 0, maxCombo: 0, deaths: 0, hits: 0, elixirs: 0, perfect: 0 });

  /* ---------------------------------------------------------------- */
  /*  GAME CONTEXT                                                    */
  /* ---------------------------------------------------------------- */
  const game = {
    phase: 'loading',
    scene, camera, renderer, mats, chars, world, hud, vfx, audio,
    cam, stats: freshStats(),
    enemies: [], boss: null, player: null, lockTarget: null,
    checkpoint: 0, clearedZones: new Set(),
    combo: 0, comboT: 0, maxCombo: 0,
    slowT: 0, hitStopT: 0, deathDelay: 0, victoryT: 0,
    telegraphOwner: null,
    isSoftware, isTouch,
    state: { chapter: 0, beacon: null, phase: 'title' },
    barrierTarget: 0, barrierStrength: 0,
    hintsShown: {}, renderHold: false,
  };

  // boss + enemies before player so player soft-aim sees them
  const boss = new Boss(game);
  game.boss = boss;
  for (const def of ENEMY_DEFS) {
    const en = new Enemy(game, def);
    // nudge away from any static collider at spawn
    game.enemies.push(en);
  }

  hud.setLoading(84, 'Forging the ronin\'s blade…');
  await nextFrame();
  const player = new Player(game, world.spawnPos);
  game.player = player;
  player.yaw = 0;

  // Ember barrier across the courtyard approach
  const barrier = createEmberBarrier(scene, 68, 5.2, 1);
  barrier.set(0, BARRIER_Z);
  const barrierLight = new THREE.PointLight(0xff5a22, 0, 24, 2);
  barrierLight.position.set(0, 2.6, BARRIER_Z + 1.0);
  scene.add(barrierLight);

  /* ---------------------------------------------------------------- */
  /*  SHURIKEN POOL                                                   */
  /* ---------------------------------------------------------------- */
  const shurikenGeo = (() => {
    const shape = new THREE.Shape();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? 0.17 : 0.055;
      const a = (i / 8) * Math.PI * 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.024, bevelEnabled: false });
    g.center();
    return g;
  })();
  const shurikenMat = new THREE.MeshStandardMaterial({ color: 0xb9c2d6, metalness: 0.95, roughness: 0.22, emissive: 0x3a3f8a, emissiveIntensity: 0.4 });
  const shurikens = [];
  for (let i = 0; i < 14; i++) {
    const mesh = new THREE.Mesh(shurikenGeo, shurikenMat);
    mesh.rotation.x = Math.PI / 2;
    mesh.visible = false; mesh.castShadow = true;
    scene.add(mesh);
    shurikens.push({ mesh, active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0 });
  }
  function clearShurikens() {
    for (const s of shurikens) { s.active = false; s.mesh.visible = false; }
  }
  function spawnShuriken(en) {
    const s = shurikens.find((q) => !q.active);
    if (!s) return;
    const ox = en.pos.x, oy = en.pos.y + 1.25, oz = en.pos.z;
    const tx = player.pos.x + player.velX * 0.18, ty = player.pos.y + 1.05, tz = player.pos.z + player.velZ * 0.18;
    let dx = tx - ox, dy = ty - oy, dz = tz - oz;
    const d = Math.hypot(dx, dy, dz) || 1;
    dx = dx / d + rnd(-0.035, 0.035); dy = dy / d; dz = dz / d + rnd(-0.035, 0.035);
    const l = Math.hypot(dx, dy, dz) || 1;
    const sp = 16.5;
    s.active = true; s.life = 2.6;
    s.x = ox + (dx / l) * 0.55; s.y = oy; s.z = oz + (dz / l) * 0.55;
    s.vx = (dx / l) * sp; s.vy = (dy / l) * sp - 0.3; s.vz = (dz / l) * sp;
    s.mesh.visible = true; s.mesh.position.set(s.x, s.y, s.z);
  }
  function updateShurikens(dt) {
    if (dt <= 0) return;
    for (const s of shurikens) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) { s.active = false; s.mesh.visible = false; continue; }
      s.vy -= 2.4 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.rotation.z += dt * 26;
      const gy = groundHeight(s.x, s.z);
      if (s.y <= gy + 0.12) {
        s.active = false; s.mesh.visible = false;
        vfx.dust(_v1.set(s.x, gy, s.z), 3, 0.2, [0.5, 0.45, 0.4], 0.5);
        continue;
      }
      if (s.y < gy + 5.6 && circleHitsAny(s.x, s.z, 0.12, world.colliders)) {
        s.active = false; s.mesh.visible = false;
        vfx.hitSparks(_v1.set(s.x, s.y, s.z), { x: -s.vx * 0.05, z: -s.vz * 0.05 }, 0.35, 1);
        audio.clash();
        continue;
      }
      if (!player.dead) {
        const dx = s.x - player.pos.x, dz = s.z - player.pos.z;
        const dy = s.y - (player.pos.y + 1.05);
        if (dx * dx + dz * dz < 0.64 * 0.64 && Math.abs(dy) < 1.3) {
          s.active = false; s.mesh.visible = false;
          if (player.isDodgeInvulnerable()) {
            vfx.hitSparks(_v1.set(s.x, s.y, s.z), { x: 0, z: 0 }, 0.5, 2);
            audio.deflect();
            player.onPerfectDodge(en);
            player.gainKi(4);
          } else if (!player.isInvulnerable()) {
            player.takeHit(11, { x: s.x - s.vx * 0.2, z: s.z - s.vz * 0.2 }, { heavy: false, knockback: 3 });
          }
        }
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /*  COMBAT RESOLUTION                                               */
  /* ---------------------------------------------------------------- */
  game.resetCombo = function () {
    if (game.combo !== 0) { game.combo = 0; hud.setCombo(0); }
    game.comboT = 0;
  };
  game.addCombo = function (n, crit) {
    game.combo += n; game.comboT = 2.75;
    if (game.combo > game.maxCombo) { game.maxCombo = game.combo; game.stats.maxCombo = game.maxCombo; }
    hud.setCombo(game.combo);
  };
  game.enemyCanAggro = function (en) {
    if (en.zone === 'court') return player.pos.z < -50.5 || game.clearedZones.has('street');
    return true;
  };
  game.spawnShuriken = spawnShuriken;

  game.playerStrike = function (args) {
    const targets = game.enemies.slice();
    if (boss.active && !boss.dead) targets.push(boss);
    let hits = 0;
    for (const t of targets) {
      if (t.dead || t.hiddenNow) continue;
      if (t.lastHitId === args.attackId) continue;
      const dx = t.pos.x - args.fromPos.x, dz = t.pos.z - args.fromPos.z;
      const dist = Math.hypot(dx, dz);
      const tr = t.isBoss ? 1.25 : 0.44 * t.scale;
      if (Math.abs(t.pos.y - args.fromPos.y) > 3.0) continue;
      const dirx = dx / (dist || 1), dirz = dz / (dist || 1);
      if (args.full) {
        if (dist > args.range + tr) continue;
      } else {
        if (dist > args.range + tr) continue;
        const dot = dirx * args.fx + dirz * args.fz;
        const tol = args.half + Math.atan2(tr, Math.max(dist, 0.3)) * 0.75;
        if (dot < Math.cos(Math.min(Math.PI, tol))) continue;
      }
      const crit = Math.random() < (args.kind === 'heavy' ? 0.22 : args.kind === 'special' ? 0.1 : 0.12);
      let dmg = args.baseDmg * (crit ? 1.6 : 1) * rnd(0.92, 1.08);
      if (t.state === 'stunned' || t.state === 'stagger') dmg *= 1.15;
      if (args.kind === 'special') dmg *= 1.0;
      dmg = Math.max(1, Math.round(dmg));
      const hitPos = _v1.set(t.pos.x - dirx * tr * 0.55, t.pos.y + (t.isBoss ? 1.95 : 1.32 * t.scale), t.pos.z - dirz * tr * 0.55).clone();
      const res = t.takeHit(dmg, args.poiseDmg, { kind: args.kind, attackId: args.attackId, dir: { x: dirx, z: dirz }, crit, from: args.fromPos });

      if (res && res.ignored) {
        t.lastHitId = args.attackId;
        hitPos.set(t.pos.x, t.pos.y + 2.2, t.pos.z);
        hud.float(hitPos, '弾', 'info');
        audio.clash();
        vfx.hitSparks(hitPos, { x: dirx, z: dirz }, 0.5, 1);
        continue;
      }
      if (res && res.blocked) {
        t.lastHitId = args.attackId;
        hud.float(hitPos, '無効', 'info');
        audio.deflect();
        vfx.hitSparks(hitPos, { x: dirx, z: dirz }, 0.6, 1);
        continue;
      }
      t.lastHitId = args.attackId;
      hits++;
      const heavy = args.kind === 'heavy' || args.kind === 'special';
      const killed = !!(res && res.dead);
      audio.hit(heavy, crit || killed);
      vfx.hitSparks(hitPos, { x: dirx, z: dirz }, heavy ? 1.3 : 0.9, args.kind === 'special' ? 2 : 0);
      vfx.inkBurst(hitPos, { x: dirx, z: dirz }, heavy ? 0.9 : 0.5, [0.32, 0.035, 0.045]);
      const cls = crit ? 'crit' : args.kind === 'special' ? 'special' : heavy ? 'heavy' : '';
      hud.float(hitPos, (crit ? '✦ ' : '') + Math.round(res && res.dmg ? res.dmg : dmg), cls);
      player.gainKi(t.isBoss ? (heavy ? 5 : 4) : (heavy ? 10 : 6));
      cam.trauma = Math.min(1, cam.trauma + (heavy ? 0.16 : 0.07));
      if (!t.isBoss) game.addCombo(1, crit);
    }
    if (hits > 0) game.stats.hits += hits;
    return hits;
  };

  game.onEnemyKilled = function (en) {
    game.stats.kills++;
    player.gainKi(en.elite ? 14 : 7);
    vfx.soulBurst(_v1.set(en.pos.x, en.pos.y + 0.8, en.pos.z));
    vfx.inkBurst(_v2.set(en.pos.x, en.pos.y + 1.2, en.pos.z), { x: 0, z: 0 }, 1.0, [0.24, 0.03, 0.05]);
    hud.float(_v1.set(en.pos.x, en.pos.y + 2.05, en.pos.z), en.elite ? '討 ・ ELITE SLAIN' : '討', 'boss');
    audio.hit(true, true);
    cam.trauma = Math.min(1, cam.trauma + 0.22);
    game.hitStopT = Math.max(game.hitStopT, 0.07);
    if (game.lockTarget === en) game.lockTarget = null;
    const zone = en.zone;
    if (zone && !game.clearedZones.has(zone)) {
      const all = game.enemies.filter((e) => e.zone === zone);
      if (all.every((e) => e.dead)) {
        game.clearedZones.add(zone);
        onZoneCleared(zone);
      }
    }
    updateObjective();
  };

  function onZoneCleared(zone) {
    if (zone === 'street') {
      hud.showBanner('街道制圧 ・ STREET CLEARED', true, 2200);
      audio.checkpoint();
      showHintOnce('street', 'The way to the Ember Gate lies open. <b>Q</b> unleashes <b>Iai Whirlwind</b> once your 気 is full.');
    } else if (zone === 'court') {
      hud.showBanner('門番討伐 ・ THE GUARDS FALL', true, 2200);
      audio.checkpoint();
      player.gainKi(12);
    } else if (zone === 'path') {
      hud.showBanner('山道制圧 ・ PATH CLEARED', false, 1700);
      player.gainKi(20);
    }
    updateObjective();
  }

  game.onBossActivated = function (b) {
    hud.showStageCard('鬼将', 'ONI-GENERAL KUROGANE', 'Lord of the Ember Gate');
    hud.showBanner('鬼将 黒鉄 ・ THE EMBER GATE AWAKENS', true, 2300);
    game.barrierTarget = 1;
    game.lockTarget = boss;
    cam.trauma = Math.min(1, cam.trauma + 0.5);
    showHintOnce('boss', '<b>SPACE</b> at the last instant for a <b>Perfect Step</b> — it slows time and restores 気. Heavy cleaves (<b>RMB / K</b>) break his guard.');
    updateObjective();
  };
  game.onBossPhase2 = function () {
    hud.showBanner('鬼炎覚醒 ・ EMBER AWAKENED', true, 2300);
    game.slowT = Math.max(game.slowT, 0.5);
    game.barrierTarget = 1.35;
    updateObjective();
  };
  game.onBossDefeated = function (b) {
    game.phase = 'cinematic';
    game.victoryT = 3.5;
    game.hitStopT = 0.16; game.slowT = 1.9;
    game.barrierTarget = 0;
    game.lockTarget = null;
    keys.clear();
    vfx.soulBurst(_v1.set(b.pos.x, b.pos.y + 1.9, b.pos.z));
    vfx.embers(_v1.set(b.pos.x, b.pos.y + 1.4, b.pos.z), 70, 2.6, [2.2, 0.85, 0.3], 4.8);
    vfx.shockwave(_v1.set(b.pos.x, b.pos.y, b.pos.z), 9.0, 0xff7a30, 0.85);
    vfx.inkBurst(_v2.set(b.pos.x, b.pos.y + 2.0, b.pos.z), { x: 0, z: 0 }, 1.6, [0.24, 0.03, 0.05]);
    cam.trauma = 1;
    hud.showBanner('鬼将、討ち取ったり ・ ONI-GENERAL SLAIN', true, 2900);
    updateObjective();
  };

  /* ---------------------------------------------------------------- */
  /*  OBJECTIVE + BEACON                                              */
  /* ---------------------------------------------------------------- */
  function updateObjective() {
    const streetAll = game.enemies.filter((e) => e.zone === 'street');
    const courtAll = game.enemies.filter((e) => e.zone === 'court');
    const streetDead = streetAll.filter((e) => e.dead).length;
    const courtDead = courtAll.filter((e) => e.dead).length;
    const streetCleared = game.clearedZones.has('street');
    const courtCleared = game.clearedZones.has('court');
    const inTown = game.checkpoint >= 1 || player.pos.z < 18.8;
    let o, b = null, chapter = 0;

    if (boss.dead) {
      o = { chapter: 'FINALE', kanji: '静寂', jp: '夜明け', text: 'The Ember Gate is silent. Dawn breaks over Kurogane-machi.', pips: 3, stage: 'DAWN' };
      chapter = 3;
    } else if (boss.active) {
      chapter = 3;
      o = {
        chapter: 'CHAPTER IV', kanji: '鬼将', jp: '鬼将 黒鉄', pips: 3, stage: 'ONI-GENERAL',
        text: boss.phase === 2 ? 'The ember awakens. Endure his fury and strike him down.' : 'Slay Oni-General Kurogane.',
      };
    } else if (streetCleared && !courtCleared) {
      chapter = 2;
      o = {
        chapter: 'CHAPTER III', kanji: '鬼門', jp: '鬼の庭', pips: 2, stage: 'THE EMBER GATE',
        text: `Break through the Ember Gate — shadow guards slain ${courtDead}/${courtAll.length}.`,
      };
      const t = courtAll.find((e) => !e.dead);
      b = t ? { x: t.pos.x, z: t.pos.z, visible: true } : { x: 0, z: -57, visible: true };
    } else if (streetCleared) {
      chapter = 2;
      o = {
        chapter: 'CHAPTER III', kanji: '鬼門', jp: '鬼の庭', pips: 2, stage: 'THE EMBER GATE',
        text: 'Step beneath the crimson torii and face the Oni-General.',
      };
      b = { x: 0, z: -64, visible: true };
    } else if (inTown) {
      chapter = 1;
      o = {
        chapter: 'CHAPTER II', kanji: '黒鉄町', jp: '本通り', pips: 1, stage: 'KUROGANE-MACHI',
        text: `Break the Shadow Clan's hold on the main street — ${streetDead}/${streetAll.length} slain.`,
      };
      const t = streetAll.find((e) => !e.dead);
      b = t ? { x: t.pos.x, z: t.pos.z, visible: true } : { x: 0, z: -30, visible: true };
    } else {
      chapter = 0;
      o = {
        chapter: 'CHAPTER I', kanji: '参道', jp: '山道', pips: 0, stage: 'MOUNTAIN PATH',
        text: 'Descend the mountain path to the black gate of Kurogane-machi.',
      };
      b = { x: 0, z: 15.5, visible: true };
    }
    game.state.chapter = chapter;
    game.state.beacon = b;
    hud.setObjective(o);
  }

  function showHintOnce(key, html, ms = 6500) {
    if (game.hintsShown[key]) return;
    game.hintsShown[key] = true;
    hud.showHint(html, ms);
  }

  /* ---------------------------------------------------------------- */
  /*  RUN / CHECKPOINT / PAUSE FLOW                                   */
  /* ---------------------------------------------------------------- */
  const keys = new Set();
  const touchMove = { x: 0, y: 0 };
  const actions = { attack: false, heavy: false, dodge: false, special: false, heal: false };
  let lastT = performance.now();
  let timeNow = 0, lastLookInput = -10, objT = 0, wasLocked = false, booted = false;

  function requestLock() {
    if (isTouch || !canvas.requestPointerLock) return;
    if (document.pointerLockElement === canvas) return;
    try {
      const r = canvas.requestPointerLock();
      if (r && r.catch) r.catch(() => {});
    } catch (_) { /* ignore */ }
  }
  function releaseLock() {
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (_) { /* ignore */ }
    }
  }

  function resetRunState() {
    keys.clear(); touchMove.x = 0; touchMove.y = 0;
    game.combo = 0; game.comboT = 0; game.maxCombo = 0;
    game.slowT = 0; game.hitStopT = 0; game.deathDelay = 0; game.victoryT = 0;
    game.lockTarget = null; game.telegraphOwner = null;
    vfx.telegraph.hide();
    clearShurikens();
    cam.trauma = 0; cam.curDist = cam.dist;
  }

  function startRun() {
    game.stats = freshStats();
    game.clearedZones.clear();
    game.checkpoint = 0;
    game.hintsShown = {};
    resetRunState();
    for (const en of game.enemies) en.reset();
    boss.reset();
    game.barrierTarget = 0; game.barrierStrength = 0;
    barrier.update(0, timeNow, 0); barrierLight.intensity = 0;
    player.spawn(CHECKPOINTS[0].pos, 0);
    cam.yaw = 0; cam.pitch = 0.29;
    game.phase = 'playing';
    audio.setIntensity(0);
    hud.enterGame(isTouch);
    updateCamera(0.016, true);
    updateObjective();
    hud.showStageCard('参道', 'THE MOUNTAIN PATH', 'A dusk-lit descent begins');
    hud.showHint('<b>WASD</b> move · <b>MOUSE</b> look · <b>LMB / J</b> katana · <b>RMB / K</b> heavy<br><b>SPACE</b> dodge · <b>SHIFT</b> sprint · <b>Q</b> whirlwind · <b>E</b> elixir · <b>TAB</b> lock', 8500);
  }

  function pauseGame() {
    if (game.phase !== 'playing') return;
    game.phase = 'paused';
    keys.clear(); touchMove.x = 0; touchMove.y = 0;
    hud.showPause();
    releaseLock();
  }
  function resumeGame() {
    if (game.phase !== 'paused') return;
    game.phase = 'playing';
    hud.hidePause();
    lastT = performance.now();
    audio.resume();
    requestLock();
  }
  function togglePause() {
    if (game.phase === 'playing') pauseGame();
    else if (game.phase === 'paused') resumeGame();
  }
  function toggleMute() {
    audio.muted = !audio.muted;
    if (audio.master) audio.setMuted(audio.muted);
    hud.showToast(audio.muted ? 'Audio muted' : 'Audio on', 1200);
  }

  function enterDefeat() {
    game.phase = 'defeat';
    releaseLock();
    keys.clear(); touchMove.x = 0; touchMove.y = 0;
    audio.setIntensity(0);
    audio.defeat();
    game.lockTarget = null;
    const cp = CHECKPOINTS[game.checkpoint];
    const dt = $('defeat-text');
    if (dt) dt.textContent = `The ronin falls before ${cp.en}. The Shadow Clan still holds Kurogane-machi — but a samurai's oath does not end at death. Rise again at the last ember.`;
    hud.el.worldUi.classList.add('hidden');
    hud.showDefeat();
  }

  function retryFromCheckpoint() {
    if (game.phase !== 'defeat') return;
    game.stats.deaths++;
    hud.hideDefeat();
    hud.enterGame(isTouch);       // resets run UI + restores HUD visibility
    game.phase = 'playing';
    resetRunState();
    for (const en of game.enemies) {
      if (game.clearedZones.has(en.zone)) {
        en.dead = true; en.hp = 0; en.hiddenNow = true; en.state = 'dead'; en.rig.root.visible = false; en.hideTelegraph && en.hideTelegraph();
      } else {
        en.reset();
      }
    }
    boss.reset();
    game.barrierTarget = 0; game.barrierStrength = 0;
    barrier.update(0, timeNow, 0); barrierLight.intensity = 0;
    const cp = CHECKPOINTS[game.checkpoint];
    player.revive({ pos: cp.pos, yaw: cp.yaw });
    cam.yaw = cp.yaw; cam.pitch = 0.29;
    updateCamera(0.016, true);
    audio.resume();
    audio.checkpoint();
    audio.setIntensity(game.checkpoint >= 1 ? 1 : 0);
    hud.showBanner(`再起 ・ ${cp.banner}`, false, 1900);
    updateObjective();
    requestLock();
  }

  function restartRun() {
    audio.init(); audio.resume();
    startRun();
    requestLock();
  }

  function startBossFight() {
    if (!boss.active && !boss.dead) boss.activate();
  }

  function setCheckpoint(i) {
    if (i <= game.checkpoint) return;
    game.checkpoint = i;
    const cp = CHECKPOINTS[i];
    player.elixirs = player.maxElixirs;
    player.hp = Math.min(player.maxHp, player.hp + 35);
    player.gainKi(15);
    hud.showBanner(`篝火 ・ ${cp.banner}`, false, 2000);
    audio.checkpoint();
    vfx.ring(player.pos.x, player.pos.y + 0.1, player.pos.z, 0.4, 2.6, 0.7, 0xffcf7a, 0.8);
    vfx.embers(_v1.set(player.pos.x, player.pos.y + 0.4, player.pos.z), 18, 0.9, [1.8, 1.1, 0.4], 2.4);
    updateObjective();
  }

  function tryStart() {
    if (game.phase !== 'title' || !booted) return;
    audio.init(); audio.resume(); audio.ui();
    startRun();
    requestLock();
  }

  function enterVictory() {
    game.phase = 'victory';
    releaseLock();
    keys.clear(); touchMove.x = 0; touchMove.y = 0;
    hud.el.hud.classList.add('hidden');
    hud.el.worldUi.classList.add('hidden');
    hud.showVictory({
      time: game.stats.time, kills: game.stats.kills, maxCombo: game.maxCombo,
      deaths: game.stats.deaths, hits: game.stats.hits, elixirs: game.stats.elixirs, perfect: game.stats.perfect,
    });
    audio.setIntensity(0);
    audio.victory();
  }

  function toggleLock() {
    if (game.phase !== 'playing' || player.dead) return;
    if (game.lockTarget) {
      game.lockTarget = null;
      audio.ui();
      return;
    }
    const cands = [];
    for (const en of game.enemies) {
      if (en.dead || en.hiddenNow) continue;
      if (en.zone === 'court' && !game.clearedZones.has('street') && !game.enemyCanAggro(en)) continue;
      cands.push(en);
    }
    if (boss.active && !boss.dead) cands.push(boss);
    if (!cands.length) { audio.ui(); return; }
    const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
    let best = null, bestScore = Infinity;
    for (const t of cands) {
      const dx = t.pos.x - player.pos.x, dz = t.pos.z - player.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 26) continue;
      const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      let score = d * (1.55 - 0.55 * dot);
      if (t.isBoss) score *= 0.75;
      if (t.state === 'dormant') score *= 1.35;
      if (score < bestScore) { bestScore = score; best = t; }
    }
    if (best) { game.lockTarget = best; audio.ui(); }
  }

  /* ---------------------------------------------------------------- */
  /*  CAMERA                                                          */
  /* ---------------------------------------------------------------- */
  function titleCamera(t) {
    const sp = CHECKPOINTS[0].pos;
    const ang = 0.4 + Math.sin(t * 0.085) * 0.42;
    const cx = sp.x + Math.sin(ang) * 6.2;
    const cz = sp.z + Math.cos(ang) * 7.4;
    const cy = Math.max(terrainHeight(cx, cz) + 1.9, sp.y + 3.8 + Math.sin(t * 0.15) * 0.45);
    camera.position.set(cx, cy, cz);
    camera.lookAt(sp.x - 0.5, sp.y + 1.35, sp.z - 12);
    if (Math.abs(camera.fov - 52) > 0.01) { camera.fov = 52; camera.updateProjectionMatrix(); }
  }

  function orbitCamera(center, radius, height, speed, offset, realDt) {
    const a = timeNow * speed + offset;
    const x = center.x + Math.sin(a) * radius;
    const z = center.z + Math.cos(a) * radius;
    const y = Math.max(center.y + height, terrainHeight(x, z) + 1.2);
    camera.position.set(x, y, z);
    camera.lookAt(center.x, center.y + 1.5, center.z);
    const f = damp(camera.fov, 52, 2.5, realDt);
    if (Math.abs(f - camera.fov) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); vfx.setViewport(window.innerHeight * renderer.getPixelRatio(), camera.fov); }
  }

  function updateCamera(realDt, snap = false) {
    const dt = snap ? 0.016 : realDt;
    const p = player;
    const lt = game.lockTarget && !game.lockTarget.dead && game.lockTarget.hp > 0 ? game.lockTarget : null;
    const desired = _v1.set(p.pos.x, p.pos.y + 1.72, p.pos.z);
    if (snap) cam.target.copy(desired);
    else cam.target.lerp(desired, 1 - Math.exp(-10 * dt));

    if (lt && !snap && (timeNow - lastLookInput) > 0.85) {
      const dx = lt.pos.x - p.pos.x, dz = lt.pos.z - p.pos.z;
      if (Math.hypot(dx, dz) > 0.6) cam.yaw = dampAngle(cam.yaw, Math.atan2(-dx, -dz), 1.85, dt);
    }

    const wantDist = (boss.active && !boss.dead) ? 7.6 : (p.sprinting ? 6.8 : 6.1);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const ox = Math.sin(cam.yaw) * cp, oz = Math.cos(cam.yaw) * cp;
    let allowed = wantDist * 0.3, found = false;
    for (let i = 0; i <= 12; i++) {
      const d = wantDist * (1 - i * 0.055);
      const cx = cam.target.x + ox * d, cz = cam.target.z + oz * d, cy = cam.target.y + sp * d;
      if (!circleHitsAny(cx, cz, 0.3, world.colliders) && cy > groundHeight(cx, cz) + 0.45) { allowed = d; found = true; break; }
    }
    if (!found) allowed = wantDist * 0.3;
    if (snap) cam.curDist = allowed;
    else if (allowed < cam.curDist) cam.curDist = damp(cam.curDist, allowed, 24, dt);
    else cam.curDist = damp(cam.curDist, allowed, 4.5, dt);

    const d = cam.curDist;
    let px = cam.target.x + ox * d, py = cam.target.y + sp * d, pz = cam.target.z + oz * d;
    const minY = groundHeight(px, pz) + 0.42;
    if (py < minY) py = minY;

    cam.trauma = Math.max(0, cam.trauma - dt * 1.55);
    const sh = cam.trauma * cam.trauma;
    const sx = (Math.sin(timeNow * 53.1) + Math.sin(timeNow * 31.7 + 1.3)) * 0.5 * sh * 0.38;
    const sy = (Math.sin(timeNow * 47.3 + 1.7) + Math.sin(timeNow * 29.1)) * 0.5 * sh * 0.32;
    const sr = Math.sin(timeNow * 41.3 + 0.5) * sh * 0.035;
    camera.position.set(px + sx, py + sy, pz + sx * 0.6);
    camera.lookAt(cam.target.x, cam.target.y + 0.14, cam.target.z);
    camera.rotation.z += sr;

    const fovT = 56 + (p.sprinting ? 3 : 0) + (p.state === 'special' ? 2.5 : 0);
    const f = damp(camera.fov, fovT, 5, dt);
    if (Math.abs(f - camera.fov) > 0.01) {
      camera.fov = f; camera.updateProjectionMatrix();
      vfx.setViewport(window.innerHeight * renderer.getPixelRatio(), camera.fov);
    }
  }

  /* ---------------------------------------------------------------- */
  /*  INPUT                                                           */
  /* ---------------------------------------------------------------- */
  function fire(act) {
    if (game.phase !== 'playing') return;
    player.handleActions({ [act]: true });
  }

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(code);
    switch (code) {
      case 'Escape': case 'KeyP': togglePause(); break;
      case 'KeyM': toggleMute(); break;
      case 'Enter':
        if (game.phase === 'title') tryStart();
        else if (game.phase === 'defeat') retryFromCheckpoint();
        else if (game.phase === 'victory') restartRun();
        break;
      case 'Tab': case 'KeyT': toggleLock(); break;
      case 'KeyJ': case 'KeyL': fire('attack'); break;
      case 'KeyK': fire('heavy'); break;
      case 'Space': fire('dodge'); break;
      case 'KeyQ': fire('special'); break;
      case 'KeyE': fire('heal'); break;
      default: break;
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); touchMove.x = 0; touchMove.y = 0; });

  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    if (!locked && wasLocked && game.phase === 'playing' && !isTouch) pauseGame();
    wasLocked = locked;
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (e) => {
    if (game.phase !== 'playing' || isTouch) return;
    e.preventDefault();
    if (e.button === 0) {
      if (document.pointerLockElement !== canvas) requestLock();
      fire('attack');
    } else if (e.button === 2) {
      fire('heavy');
    }
  });
  window.addEventListener('mousemove', (e) => {
    if (game.phase !== 'playing' || document.pointerLockElement !== canvas) return;
    cam.yaw -= e.movementX * 0.0022;
    cam.pitch = clamp(cam.pitch + e.movementY * 0.0019, -0.08, 0.95);
    lastLookInput = timeNow;
  });

  // ----- touch: virtual stick, look-drag, action buttons -----------
  const joy = $('joystick'), joyKnob = $('joystick-knob');
  let joyPid = null, joyCx = 0, joyCy = 0;
  function updateJoy(e) {
    const dx = e.clientX - joyCx, dy = e.clientY - joyCy;
    const max = 46; const len = Math.hypot(dx, dy);
    const k = len > max ? max / len : 1;
    const ox = dx * k, oy = dy * k;
    if (joyKnob) joyKnob.style.transform = `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px)`;
    touchMove.x = ox / max; touchMove.y = oy / max;
  }
  if (joy) {
    joy.addEventListener('pointerdown', (e) => {
      if (game.phase !== 'playing') return;
      e.preventDefault(); e.stopPropagation();
      joyPid = e.pointerId;
      try { joy.setPointerCapture(joyPid); } catch (_) { /* ignore */ }
      const r = joy.getBoundingClientRect();
      joyCx = r.left + r.width / 2; joyCy = r.top + r.height / 2;
      updateJoy(e);
    });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyPid) { e.preventDefault(); updateJoy(e); } });
    const endJoy = (e) => {
      if (e.pointerId !== joyPid) return;
      joyPid = null; touchMove.x = 0; touchMove.y = 0;
      if (joyKnob) joyKnob.style.transform = 'translate(0px, 0px)';
    };
    joy.addEventListener('pointerup', endJoy);
    joy.addEventListener('pointercancel', endJoy);
  }

  let lookPid = null, lookX = 0, lookY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || game.phase !== 'playing') return;
    if (lookPid !== null) return;
    lookPid = e.pointerId; lookX = e.clientX; lookY = e.clientY;
    try { canvas.setPointerCapture(lookPid); } catch (_) { /* ignore */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch' || e.pointerId !== lookPid) return;
    const dx = e.clientX - lookX, dy = e.clientY - lookY;
    lookX = e.clientX; lookY = e.clientY;
    cam.yaw -= dx * 0.0044;
    cam.pitch = clamp(cam.pitch + dy * 0.0032, -0.06, 0.9);
    lastLookInput = timeNow;
  });
  const endLook = (e) => { if (e.pointerId === lookPid) lookPid = null; };
  canvas.addEventListener('pointerup', endLook);
  canvas.addEventListener('pointercancel', endLook);

  document.querySelectorAll('.tbtn').forEach((btn) => {
    const act = btn.dataset.act;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (game.phase !== 'playing') return;
      btn.classList.add('down');
      if (act === 'lock') toggleLock(); else fire(act);
    });
    const up = () => btn.classList.remove('down');
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
  });

  // ----- buttons ----------------------------------------------------
  $('btn-start')?.addEventListener('click', tryStart);
  $('btn-resume')?.addEventListener('click', resumeGame);
  $('btn-restart-pause')?.addEventListener('click', restartRun);
  $('btn-retry')?.addEventListener('click', retryFromCheckpoint);
  $('btn-restart-defeat')?.addEventListener('click', restartRun);
  $('btn-again')?.addEventListener('click', restartRun);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.phase === 'playing') pauseGame();
  });

  /* ---------------------------------------------------------------- */
  /*  RENDER PIPELINE                                                 */
  /* ---------------------------------------------------------------- */
  let composer = null;
  let gradePass = null, fxaaPass = null;
  // Software rasterizers skip the post stack by default (bloom is expensive),
  // but ?postfx lets automation exercise the full pipeline.
  const allowPost = !isTouch && (!isSoftware || /[?&]postfx\b/.test(window.location.search));
  if (allowPost) {
    try {
      composer = new EffectComposer(renderer);
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(window.innerWidth, window.innerHeight);
      composer.addPass(new RenderPass(scene, camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.42, 0.62, 0.86);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      gradePass = new ShaderPass(ColorGradeShader);
      composer.addPass(gradePass);
      fxaaPass = new ShaderPass(FXAAShader);
      composer.addPass(fxaaPass);
    } catch (err) {
      console.warn('[postfx] falling back to direct render', err);
      composer = null; gradePass = null; fxaaPass = null;
    }
  }
  const render = () => {
    if (composer) {
      if (gradePass) gradePass.uniforms.uTime.value = timeNow;
      composer.render();
    } else renderer.render(scene, camera);
  };

  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
    }
    if (fxaaPass) {
      const pr = renderer.getPixelRatio();
      fxaaPass.material.uniforms.resolution.value.set(1 / Math.max(1, w * pr), 1 / Math.max(1, h * pr));
      if (gradePass) gradePass.uniforms.uResolution.value.set(w * pr, h * pr);
    }
    vfx.setViewport(h * renderer.getPixelRatio(), camera.fov);
    hud.updateRotateHint(!!(isTouch && h > w && w < 820));
  }
  window.addEventListener('resize', onResize);
  onResize();

  /* ---------------------------------------------------------------- */
  /*  FRAME LOOP                                                      */
  /* ---------------------------------------------------------------- */
  let fpsAcc = 0, fpsN = 0;
  game.fps = 60;

  function frame(now) {
    requestAnimationFrame(frame);
    if (game.renderHold) { lastT = now; return; }
    let rawDt = (now - lastT) / 1000; lastT = now;
    if (!(rawDt > 0)) rawDt = 1 / 60;
    const realDt = Math.min(rawDt, 0.05);
    timeNow += realDt;
    fpsAcc += rawDt; fpsN++;
    if (fpsAcc >= 0.5) { game.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
    game.state.phase = game.phase;
    if (game.phase === 'paused' || game.phase === 'loading') { render(); return; }

    const active = game.phase === 'playing' || game.phase === 'cinematic';

    if (game.phase === 'title') {
      player.update(realDt, ZERO_MOVE);
      for (const en of game.enemies) en.update(realDt);
      boss.update(realDt);
      vfx.update(realDt, timeNow);
      barrier.update(realDt, timeNow, game.barrierStrength);
      titleCamera(timeNow);
      world.update(realDt, timeNow, player.pos, camera);
      render();
      return;
    }

    if (active) {
      // ---- time dilation / hit-stop --------------------------------
      let simDt;
      if (game.hitStopT > 0) { game.hitStopT -= realDt; simDt = 0; }
      else simDt = realDt * (game.slowT > 0 ? 0.3 : 1);
      if (game.slowT > 0) game.slowT = Math.max(0, game.slowT - realDt);
      game.stats.time += realDt;

      // ---- movement input ------------------------------------------
      let ix = 0, iz = 0;
      if (game.phase === 'playing') {
        if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
        if (keys.has('KeyW') || keys.has('ArrowUp')) iz += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) iz -= 1;
        ix += touchMove.x; iz -= touchMove.y;
      }
      let il = Math.hypot(ix, iz);
      if (il > 1) { ix /= il; iz /= il; il = 1; }
      const fwdX = -Math.sin(cam.yaw), fwdZ = -Math.cos(cam.yaw);
      const rightX = Math.cos(cam.yaw), rightZ = -Math.sin(cam.yaw);
      const move = {
        x: rightX * ix + fwdX * iz,
        z: rightZ * ix + fwdZ * iz,
        sprint: (keys.has('ShiftLeft') || keys.has('ShiftRight')) && il > 0.2 && game.phase === 'playing',
      };

      // ---- simulation ----------------------------------------------
      if (simDt > 0) {
        player.update(simDt, move);
        for (const en of game.enemies) en.update(simDt);
        boss.update(simDt);
        updateShurikens(simDt);

        // combo decay
        if (game.combo > 0) {
          game.comboT -= simDt;
          if (game.comboT <= 0) game.resetCombo();
        }
        // lock validity
        const lt = game.lockTarget;
        if (lt && (lt.dead || lt.hiddenNow || lt.hp <= 0 || (lt.isBoss && !lt.active))) game.lockTarget = null;

        // checkpoint crossings
        if (!player.dead) {
          if (game.checkpoint < 1 && player.pos.z < 20.4) {
            setCheckpoint(1);
            showHintOnce('town', 'The Shadow Clan patrols the main street. Fill 気 with clean hits, then press <b>Q</b> to unleash <b>Iai Whirlwind</b>.');
          }
          if (game.checkpoint < 2 && game.clearedZones.has('street') && player.pos.z < -16) setCheckpoint(2);
          if (game.checkpoint < 3 && game.clearedZones.has('court') && player.pos.z < -50) setCheckpoint(3);

          // town music intensity
          const inTown = game.checkpoint >= 1;
          if (!game.hintsShown.townWarn && inTown && player.pos.z < 10.5) {
            game.hintsShown.townWarn = true;
            hud.showStageCard('黒鉄町', 'KUROGANE-MACHI', 'The Gate of Black Iron');
          }
          // boss awakening
          if (!boss.active && !boss.dead && game.clearedZones.has('court') && player.pos.z < -56.2) startBossFight();
        }
      }

      // ---- death / victory timers ----------------------------------
      if (player.dead && game.phase === 'playing') {
        game.deathDelay -= realDt;
        if (game.deathDelay <= 0) enterDefeat();
      }
      if (game.phase === 'cinematic' && game.victoryT > 0) {
        game.victoryT -= realDt;
        if (game.victoryT <= 0) enterVictory();
      }

      // ---- ambient FX / barrier / camera ---------------------------
      const targetLevel = (boss.active && !boss.dead) ? 2 : (game.state.chapter >= 1 ? 1 : 0);
      if (audio.intensity !== targetLevel) audio.setIntensity(targetLevel);
      audio.update();

      game.barrierStrength = damp(game.barrierStrength, game.barrierTarget, 2.2, realDt);
      barrier.update(realDt, timeNow, game.barrierStrength);
      barrierLight.intensity = game.barrierStrength * 62;

      if (game.phase === 'playing' || game.phase === 'cinematic') updateCamera(realDt);

      _focus.set(player.pos.x, player.pos.y + 1.2, player.pos.z);
      if (boss.active && !boss.dead) _focus.lerp(_v2.set(boss.pos.x, boss.pos.y + 1.2, boss.pos.z), 0.3);
      world.update(simDt, timeNow, _focus, camera);
      vfx.update(realDt, timeNow);

      // beacon placement
      const bp = game.state.beacon;
      if (bp && bp.visible && !boss.active) {
        world.waypoint.group.visible = true;
        world.waypoint.group.position.set(bp.x, groundHeight(bp.x, bp.z) + 2.75 + Math.sin(timeNow * 2.1) * 0.16, bp.z);
        world.waypoint.diamond.rotation.y = timeNow * 1.4;
        world.waypoint.ring.rotation.z = timeNow * 0.8;
      } else world.waypoint.group.visible = false;

      // periodic objective refresh (kill counts etc.)
      objT -= realDt;
      if (objT <= 0) { objT = 0.2; updateObjective(); }

      // ---- HUD -----------------------------------------------------
      hud.speedTarget = Math.max(0, hud.speedTarget - realDt * 1.7);
      hud.updateVitals(player, { combo: game.combo }, realDt, simDt);
      hud.updateWorld(player, boss, game.enemies, game.lockTarget, camera, game.state, realDt, simDt);
      if (isTouch) hud.updateRotateHint(!!(isTouch && window.innerHeight > window.innerWidth && window.innerWidth < 820));
      render();
      return;
    }

    // ---- defeat / victory screens: slow cinematic backdrop ---------
    const focusCenter = game.phase === 'victory' ? boss.pos : player.pos;
    _focus.set(focusCenter.x, focusCenter.y + 1.2, focusCenter.z);
    world.update(realDt * 0.4, timeNow, _focus, camera);
    vfx.update(realDt * 0.4, timeNow);
    barrier.update(realDt, timeNow, game.barrierStrength);
    world.waypoint.group.visible = false;
    if (game.phase === 'victory') orbitCamera(_v2.set(boss.pos.x, boss.pos.y, boss.pos.z), 9.2, 4.4, 0.11, 0.6, realDt);
    else orbitCamera(_v2.set(player.pos.x, player.pos.y, player.pos.z), 7.4, 3.9, 0.12, 1.2, realDt);
    render();
  }

  /* ---------------------------------------------------------------- */
  /*  FINALIZE BOOT                                                   */
  /* ---------------------------------------------------------------- */
  hud.setLoading(94, 'Waking the Shadow Clan…');
  await nextFrame();
  hud.setLoading(100, 'The gate opens.');
  await nextFrame();

  game.phase = 'title';
  game.state.phase = 'title';
  booted = true;
  hud.finishLoading(true);
  hud.showTitle();
  updateObjective();

  // debug / automation hooks
  game.api = {
    start: tryStart, startRun, restartRun, retryFromCheckpoint, togglePause, toggleLock,
    teleport(x, z, yaw) {
      player.pos.set(x, groundHeight(x, z), z);
      if (yaw !== undefined) { player.yaw = yaw; cam.yaw = yaw; }
      player.rig.root.position.copy(player.pos);
      cam.target.set(player.pos.x, player.pos.y + 1.72, player.pos.z);
      updateCamera(0.016, true); updateObjective();
    },
    killAllInZone(zone) { for (const e of game.enemies) if (e.zone === zone && !e.dead) { e.hp = 1; e.takeHit(9999, 9999, { kind: 'heavy', dir: { x: 0, z: 0 }, attackId: 'debug' + Math.random() }); } },
    activateBoss() { startBossFight(); },
    hold(on) { game.renderHold = !!on; if (!on) lastT = performance.now(); },
    fps: () => game.fps,
  };
  window.__KUROGANE__ = game;

  // start title scene immediately, then return to RAF-driven clock
  lastT = performance.now();
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error('[KUROGANE] boot failed', err);
  const t = document.getElementById('loading-text');
  if (t) t.textContent = 'Failed to forge the world: ' + (err && err.message ? err.message : String(err));
});
