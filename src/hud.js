import * as THREE from 'three';
import { clamp, damp, projectToScreen } from './utils.js';

const $ = (id) => document.getElementById(id);
const _p = new THREE.Vector3();

const COMBO_RANKS = [
  [5, '疾風'], [10, '羅刹'], [16, '修羅'], [24, '鬼神'], [36, '剣聖'],
];

/* =====================================================================
   HUD — DOM overlay controller (vitals, objectives, boss bar, minimap,
   world-anchored health bars, floating combat text, banners & screens)
   ===================================================================== */
export class HUD {
  constructor() {
    this.el = {
      hud: $('hud'), worldUi: $('world-ui'), screenTitle: $('screen-title'), screenPause: $('screen-pause'),
      screenDefeat: $('screen-defeat'), screenVictory: $('screen-victory'), loading: $('loading'),
      objective: $('objective'), objChapter: $('obj-chapter'), objKanji: $('obj-kanji'),
      objTitleJp: $('obj-title-jp'), objText: $('obj-text'), objProgress: $('obj-progress'),
      bossBar: $('boss-bar'), bossFill: $('boss-fill'), bossLag: $('boss-lag'), bossPhase: $('boss-phase'), bossSub: $('boss-sub'),
      minimap: $('minimap'), combo: $('combo'), comboNum: $('combo-num'), comboRank: $('combo-rank'),
      vitals: $('vitals'), hpFill: $('hp-fill'), hpLag: $('hp-lag'), hpNum: $('hp-num'), stFill: $('st-fill'),
      kiFill: $('ki-fill'), kiNum: $('ki-num'), elixirs: $('elixirs'), stanceChip: $('stance-chip'),
      abSpecial: $('ab-special'), abSpecialState: $('ab-special-state'),
      abHeal: $('ab-heal'), abHealState: $('ab-heal-state'),
      abDodge: $('ab-dodge'), abDodgeState: $('ab-dodge-state'),
      keyhint: $('keyhint'), hintCard: $('hint-card'), stageCard: $('stage-card'),
      stageKanji: $('stage-kanji'), stageName: $('stage-name'), stageSub: $('stage-sub'),
      statusBanner: $('status-banner'), toast: $('toast'), enemyBars: $('enemy-bars'), floatTexts: $('float-texts'),
      lockReticle: $('lock-reticle'), bossTag: $('boss-tag'),
      fxDamage: $('fx-damage'), fxHeal: $('fx-heal'), fxSpeed: $('fx-speed'),
      touchUi: $('touch-ui'), rotateHint: $('rotate-hint'), victoryStats: $('victory-stats'),
      defeatText: $('defeat-text'), btnStart: $('btn-start'), btnStartLabel: $('btn-start-label'),
    };
    this.floaters = [];
    this.mctx = this.el.minimap ? this.el.minimap.getContext('2d') : null;
    this._timers = {};
    this._lastElixirs = -99;
    this._lastStance = '';
    this._lastSpecial = '';
    this._lastHeal = '';
    this._lastDodge = '';
    this._combo = 0;
    this._mapT = 0;
    this._objKey = '';
    this.damageFlash = 0; this.healFlash = 0; this.speedFx = 0; this.speedTarget = 0;
    this.hpLag = 120; this.bossHpLag = 1;
    this.isTouch = false;
    this.showHint('', 0, true); // ensure hidden
  }

  /* ---------------------------------------------------------------- */
  /*  Screen / overlay state                                           */
  /* ---------------------------------------------------------------- */
  hideAllScreens() {
    for (const k of ['screenTitle', 'screenPause', 'screenDefeat', 'screenVictory']) this.el[k].classList.add('hidden');
  }

  setLoading(pct, text) {
    const fill = $('loading-fill'); if (fill) fill.style.width = pct + '%';
    const t = $('loading-text'); if (t && text) t.textContent = text;
  }

  finishLoading(canStart) {
    this.el.loading.classList.add('done');
    if (canStart && this.el.btnStart) {
      this.el.btnStart.disabled = false;
      this.el.btnStartLabel.textContent = 'BEGIN DESCENT';
    }
  }

  showTitle() {
    this.hideAllScreens();
    this.el.screenTitle.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.el.worldUi.classList.add('hidden');
    this.el.touchUi.classList.add('hidden');
  }

  enterGame(isTouch) {
    this.isTouch = isTouch;
    this.hideAllScreens();
    this.el.hud.classList.remove('hidden');
    this.el.worldUi.classList.remove('hidden');
    this.el.touchUi.classList.toggle('hidden', !isTouch);
    this._resetRunUi();
  }

  showPause() { this.el.screenPause.classList.remove('hidden'); this.el.touchUi.classList.add('hidden'); }
  hidePause() { this.el.screenPause.classList.add('hidden'); this.el.touchUi.classList.toggle('hidden', !this.isTouch); }

  showDefeat() {
    this.el.screenDefeat.classList.remove('hidden');
    this.el.touchUi.classList.add('hidden');
    this.el.hud.classList.add('hidden');
  }
  hideDefeat() { this.el.screenDefeat.classList.add('hidden'); this.el.hud.classList.remove('hidden'); this.el.touchUi.classList.toggle('hidden', !this.isTouch); }

  showVictory(stats) {
    const s = stats;
    const fmtTime = (t) => { const m = Math.floor(t / 60); const sec = Math.floor(t % 60); return `${m}:${String(sec).padStart(2, '0')}`; };
    this.el.victoryStats.innerHTML = `
      <div class="stat wide"><div class="s-val">${fmtTime(s.time)}</div><div class="s-lab">TIME ON THE PATH</div></div>
      <div class="stat"><div class="s-val">${s.kills}</div><div class="s-lab">SHINOBI SLAIN</div></div>
      <div class="stat"><div class="s-val">${s.maxCombo}</div><div class="s-lab">BEST COMBO</div></div>
      <div class="stat"><div class="s-val">${s.deaths}</div><div class="s-lab">DEATHS</div></div>
      <div class="stat"><div class="s-val">${s.hits}</div><div class="s-lab">BLADES LANDED</div></div>
      <div class="stat"><div class="s-val">${s.elixirs}</div><div class="s-lab">ELIXIRS DRUNK</div></div>
      <div class="stat"><div class="s-val">${s.perfect}</div><div class="s-lab">PERFECT STEPS</div></div>`;
    this.el.screenVictory.classList.remove('hidden');
    this.el.touchUi.classList.add('hidden');
    this.el.bossBar.classList.add('hidden');
  }

  _resetRunUi() {
    this._combo = 0; this.el.combo.classList.add('hidden');
    this._lastElixirs = -99; this._lastStance = ''; this._lastSpecial = ''; this._lastHeal = ''; this._lastDodge = '';
    this._objKey = '';
    this.hpLag = 120; this.bossHpLag = 1;
    this.el.bossBar.classList.add('hidden'); this.el.bossBar.classList.remove('phase2');
    this.el.bossTag.classList.add('hidden'); this.el.lockReticle.classList.add('hidden');
    this.el.floatTexts.innerHTML = ''; this.floaters.length = 0;
    for (const el of this.el.enemyBars.children) el.style.display = 'none';
    this.el.hintCard.classList.add('hidden'); this.el.statusBanner.classList.add('hidden');
    this.el.stageCard.classList.add('hidden'); this.el.toast.classList.add('hidden');
  }

  setTouchHintVisible(on) {
    if (!this.isTouch) return;
    this.el.touchUi.classList.toggle('hidden', !on);
  }

  /* ---------------------------------------------------------------- */
  /*  Transient messages                                               */
  /* ---------------------------------------------------------------- */
  showToast(text, ms = 1900) {
    const el = this.el.toast;
    el.textContent = text; el.classList.remove('hidden');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(this._timers.toast);
    this._timers.toast = setTimeout(() => el.classList.add('hidden'), ms);
  }

  showHint(html, ms = 4800, silent = false) {
    const el = this.el.hintCard;
    if (silent) { el.classList.add('hidden'); return; }
    el.innerHTML = html; el.classList.remove('hidden');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(this._timers.hint);
    this._timers.hint = setTimeout(() => el.classList.add('hidden'), ms);
  }

  showBanner(text, gold = false, ms = 1700) {
    const el = this.el.statusBanner;
    el.textContent = text; el.classList.toggle('gold', !!gold); el.classList.remove('hidden');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(this._timers.banner);
    this._timers.banner = setTimeout(() => el.classList.add('hidden'), ms);
  }

  showStageCard(kanji, name, sub) {
    const el = this.el.stageCard;
    this.el.stageKanji.textContent = kanji; this.el.stageName.textContent = name; this.el.stageSub.textContent = sub;
    el.classList.add('hidden'); void el.offsetWidth;
    el.classList.remove('hidden');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(this._timers.stage);
    this._timers.stage = setTimeout(() => el.classList.add('hidden'), 4800);
  }

  /* ---------------------------------------------------------------- */
  /*  Objective                                                        */
  /* ---------------------------------------------------------------- */
  setObjective(o) {
    const pips = [0, 1, 2].map(i => `<span class="pip${i < o.pips ? ' on' : ''}"></span>`).join('');
    const key = o.chapter + '|' + o.kanji + '|' + o.jp + '|' + o.text + '|' + o.pips;
    if (key === this._objKey) return;
    this._objKey = key;
    this.el.objChapter.textContent = o.chapter;
    this.el.objKanji.textContent = o.kanji;
    this.el.objTitleJp.textContent = o.jp;
    this.el.objText.textContent = o.text;
    this.el.objProgress.innerHTML = `<span class="pips">${pips}</span><span>${o.stage}</span>`;
  }

  /* ---------------------------------------------------------------- */
  /*  Combat feedback                                                  */
  /* ---------------------------------------------------------------- */
  float(pos, text, cls = '') {
    if (this.floaters.length > 34) {
      const old = this.floaters.shift(); if (old && old.el.parentNode) old.el.parentNode.removeChild(old.el);
    }
    const el = document.createElement('div');
    el.className = 'ft ' + cls; el.textContent = text;
    this.el.floatTexts.appendChild(el);
    this.floaters.push({ el, pos: pos.clone(), age: 0, life: cls === 'info' ? 1.15 : 0.9, dx: (Math.random() - 0.5) * 34, rise: cls === 'player-dmg' ? 40 : 62 });
  }

  addDamageFlash(v) { this.damageFlash = clamp(this.damageFlash + v, 0, 1); }
  addHealFlash(v) { this.healFlash = clamp(this.healFlash + v, 0, 1); }

  setCombo(count) {
    this._combo = count;
    const el = this.el.combo;
    if (count <= 0) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    this.el.comboNum.textContent = count;
    let rank = '';
    for (const [need, name] of COMBO_RANKS) if (count >= need) rank = name;
    this.el.comboRank.textContent = rank;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  }

  /* ---------------------------------------------------------------- */
  /*  Vitals / abilities / overlays                                    */
  /* ---------------------------------------------------------------- */
  updateVitals(p, state, realDt, dtGame) {
    const e = this.el;
    const hpF = clamp(p.hp / p.maxHp, 0, 1);
    if (this.hpLag < hpF) this.hpLag = hpF;
    else this.hpLag = damp(this.hpLag, hpF, 2.6, realDt);
    e.hpFill.style.transform = `scaleX(${hpF.toFixed(4)})`;
    e.hpLag.style.transform = `scaleX(${clamp(this.hpLag, 0, 1).toFixed(4)})`;
    const hpTxt = String(Math.max(0, Math.ceil(p.hp)));
    if (e.hpNum.textContent !== hpTxt) e.hpNum.textContent = hpTxt;
    e.vitals.classList.toggle('low', p.hp < p.maxHp * 0.3 && !p.dead);
    e.stFill.style.transform = `scaleX(${clamp(p.stamina / 100, 0, 1).toFixed(4)})`;
    e.kiFill.style.transform = `scaleX(${clamp(p.ki / 100, 0, 1).toFixed(4)})`;
    const kiTxt = Math.round(p.ki) + '%'; if (e.kiNum.textContent !== kiTxt) e.kiNum.textContent = kiTxt;

    if (this._lastElixirs !== p.elixirs) {
      this._lastElixirs = p.elixirs;
      let html = '';
      for (let i = 0; i < 3; i++) html += `<span class="elixir${i < p.elixirs ? '' : ' empty'}"></span>`;
      e.elixirs.innerHTML = html;
    }
    const stance = state.combo > 0 ? `COMBO <b>${state.combo}</b>` : 'COMBO 0';
    if (stance !== this._lastStance) { this._lastStance = stance; e.stanceChip.innerHTML = stance; }

    // abilities
    const spReady = p.ki >= 100;
    const sp = spReady ? 'READY' : Math.round(p.ki) + '%';
    if (sp !== this._lastSpecial) {
      this._lastSpecial = sp; e.abSpecialState.textContent = sp;
      e.abSpecial.classList.toggle('ready', spReady); e.abSpecial.classList.toggle('dim', !spReady);
    }
    e.abHeal.classList.toggle('ready', p.elixirs > 0 && p.hp < p.maxHp);
    e.abHeal.classList.toggle('dim', p.elixirs <= 0);
    const heal = '×' + p.elixirs;
    if (heal !== this._lastHeal) { this._lastHeal = heal; e.abHealState.textContent = heal; }

    const dodgeReady = p.dodgeCd <= 0 && p.stamina >= 20;
    e.abDodge.classList.toggle('ready', dodgeReady);
    e.abDodge.classList.toggle('dim', !dodgeReady);
    const dodge = p.dodgeCd > 0 ? p.dodgeCd.toFixed(1) + 's' : (p.stamina < 20 ? 'LOW 力' : 'READY');
    if (dodge !== this._lastDodge) {
      this._lastDodge = dodge; e.abDodgeState.textContent = dodge;
      const tb = document.querySelector('.tbtn[data-act="dodge"]'); if (tb) tb.classList.toggle('cooling', !dodgeReady);
    }
    const tbS = document.querySelector('.tbtn[data-act="special"]'); if (tbS) tbS.classList.toggle('cooling', !spReady);
    const tbH = document.querySelector('.tbtn[data-act="heal"]'); if (tbH) tbH.classList.toggle('cooling', p.elixirs <= 0);

    // overlays
    this.damageFlash = Math.max(0, this.damageFlash - realDt * 2.6);
    this.healFlash = Math.max(0, this.healFlash - realDt * 2.2);
    e.fxDamage.style.opacity = this.damageFlash.toFixed(3);
    e.fxHeal.style.opacity = this.healFlash.toFixed(3);
    this.speedFx = damp(this.speedFx, this.speedTarget, 9, realDt);
    e.fxSpeed.style.opacity = (this.speedFx * 0.9).toFixed(3);
  }

  /* ---------------------------------------------------------------- */
  /*  World UI: boss bar, tags, lock reticle, enemy bars, floats       */
  /* ---------------------------------------------------------------- */
  updateWorld(player, boss, enemies, lockTarget, camera, state, realDt, dtGame) {
    const e = this.el, W = window.innerWidth, H = window.innerHeight;

    // --- boss bar ---------------------------------------------------
    const showBoss = boss.active && !boss.dead && state.phase === 'playing';
    e.bossBar.classList.toggle('hidden', !showBoss);
    if (showBoss) {
      const f = clamp(boss.hp / boss.maxHp, 0, 1);
      if (this.bossHpLag < f) this.bossHpLag = f; else this.bossHpLag = damp(this.bossHpLag, f, 2.2, realDt);
      e.bossFill.style.transform = `scaleX(${f.toFixed(4)})`;
      e.bossLag.style.transform = `scaleX(${clamp(this.bossHpLag, 0, 1).toFixed(4)})`;
      const ph = boss.phase === 2 ? 'PHASE II' : 'PHASE I';
      if (e.bossPhase.textContent !== ph) {
        e.bossPhase.textContent = ph;
        e.bossBar.classList.toggle('phase2', boss.phase === 2);
        e.bossSub.textContent = boss.phase === 2 ? 'Ember Awakened ・ 鬼炎' : '黒鉄院 ・ Lord of the Ember Gate';
      }
    }

    // --- lock reticle ------------------------------------------------
    const lockAlive = lockTarget && !lockTarget.dead && lockTarget.hp > 0;
    if (lockAlive && state.phase === 'playing') {
      const isBoss = lockTarget === boss;
      _p.set(lockTarget.pos.x, lockTarget.pos.y + (isBoss ? 2.45 : 1.45 * lockTarget.scale), lockTarget.pos.z);
      const s = projectToScreen(_p, camera, W, H);
      if (s.visible) {
        e.lockReticle.classList.remove('hidden');
        e.lockReticle.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0)`;
      } else e.lockReticle.classList.add('hidden');
    } else e.lockReticle.classList.add('hidden');

    // --- boss tag ----------------------------------------------------
    if (showBoss) {
      _p.set(boss.pos.x, boss.pos.y + 4.35, boss.pos.z);
      const s = projectToScreen(_p, camera, W, H);
      if (s.visible) {
        e.bossTag.classList.remove('hidden');
        e.bossTag.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
        e.bossTag.textContent = boss.phase === 2 ? '鬼将 ・ EMBER AWAKENED' : '鬼将 ・ ONI-GENERAL KUROGANE';
      } else e.bossTag.classList.add('hidden');
    } else e.bossTag.classList.add('hidden');

    // --- enemy health bars -------------------------------------------
    for (const en of enemies) {
      let b = en._bar;
      const dist = Math.hypot(en.pos.x - player.pos.x, en.pos.z - player.pos.z);
      const show = state.phase === 'playing' && !en.dead && !en.hiddenNow && en.state !== 'dormant' && (dist < 28 || lockTarget === en);
      if (!show) { if (b) b.el.style.display = 'none'; continue; }
      if (!b) {
        const d = document.createElement('div');
        d.className = 'ebar' + (en.elite ? ' elite' : '');
        d.innerHTML = `<div class="ebar-name">${en.elite ? 'SHADOW ELITE' : 'SHINOBI'}</div>
          <div class="ebar-track"><div class="ebar-lag"></div><div class="ebar-fill"></div></div>
          <div class="ebar-poise"><i></i></div>`;
        e.enemyBars.appendChild(d);
        b = en._bar = { el: d, fill: d.querySelector('.ebar-fill'), lag: d.querySelector('.ebar-lag'), poise: d.querySelector('.ebar-poise i') };
        en._barLag = en.hp;
      }
      b.el.style.display = '';
      _p.set(en.pos.x, en.pos.y + 2.02 * en.scale + 0.28, en.pos.z);
      const s = projectToScreen(_p, camera, W, H);
      if (!s.visible) { b.el.style.display = 'none'; continue; }
      b.el.style.left = s.x.toFixed(1) + 'px'; b.el.style.top = s.y.toFixed(1) + 'px';
      const f = clamp(en.hp / en.maxHp, 0, 1);
      if (en._barLag < f) en._barLag = f; else en._barLag = damp(en._barLag, f, 2.4, realDt);
      b.fill.style.transform = `scaleX(${f.toFixed(3)})`;
      b.lag.style.transform = `scaleX(${clamp(en._barLag, 0, 1).toFixed(3)})`;
      b.poise.style.transform = `scaleX(${clamp(en.poise / en.maxPoise, 0, 1).toFixed(3)})`;
    }

    // --- floating combat text ---------------------------------------
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.age += realDt;
      if (f.age >= f.life) {
        if (f.el.parentNode) f.el.parentNode.removeChild(f.el);
        this.floaters.splice(i, 1); continue;
      }
      const k = f.age / f.life;
      const ease = 1 - Math.pow(1 - k, 2.2);
      _p.set(f.pos.x, f.pos.y + ease * 1.0, f.pos.z);
      const s = projectToScreen(_p, camera, W, H);
      if (!s.visible) { f.el.style.opacity = '0'; continue; }
      const pop = 1 + 0.35 * Math.max(0, 1 - f.age * 8);
      f.el.style.opacity = String(clamp((1 - k) * 2.2, 0, 1));
      f.el.style.transform = `translate3d(${(s.x + f.dx * k).toFixed(1)}px, ${(s.y - ease * f.rise).toFixed(1)}px, 0) translate(-50%, -50%) scale(${pop.toFixed(3)})`;
    }

    // --- minimap ------------------------------------------------------
    this._mapT -= realDt;
    if (this._mapT <= 0) { this._mapT = 0.085; this.drawMinimap(player, boss, enemies, state); }
  }

  /* ---------------------------------------------------------------- */
  /*  Minimap                                                          */
  /* ---------------------------------------------------------------- */
  drawMinimap(player, boss, enemies, state) {
    const ctx = this.mctx; if (!ctx) return;
    const S = 220, C = S / 2, sc = 1.04;
    const mx = (x) => C + x * sc;
    const my = (z) => C + (z - 6) * sc;
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath(); ctx.arc(C, C, C - 1, 0, Math.PI * 2); ctx.clip();
    // backdrop
    const bg = ctx.createRadialGradient(C, C, 10, C, C, C);
    bg.addColorStop(0, 'rgba(34,25,19,0.92)'); bg.addColorStop(1, 'rgba(10,8,7,0.96)');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, S, S);

    // town ground
    ctx.fillStyle = 'rgba(84,66,50,0.38)';
    ctx.fillRect(mx(-34), my(-82), 68 * sc, 96 * sc);

    // courtyard
    ctx.fillStyle = 'rgba(120,76,52,0.30)';
    ctx.fillRect(mx(-21), my(-82), 42 * sc, 29 * sc);

    // main street
    ctx.fillStyle = 'rgba(190,160,120,0.26)';
    ctx.fillRect(mx(-5.4), my(-53), 10.8 * sc, 67 * sc);

    // house blocks
    ctx.fillStyle = 'rgba(30,22,17,0.62)';
    const blocks = [
      [-18.5, -14, 9, 32], [9.5, -14, 9, 32], [-30, -19, 8, 32], [22, -19, 8, 32],
      [-18.5, -53, 9, 14], [9.5, -53, 9, 14],
    ];
    for (const [x, z, w, d] of blocks) ctx.fillRect(mx(x), my(z), w * sc, d * sc);

    // hill path
    ctx.strokeStyle = 'rgba(214,182,128,0.52)'; ctx.lineWidth = 4.2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let z = 95; z >= 14; z -= 2) {
      const px = (z <= 14) ? 0 : Math.sin((z - 14) * 0.071) * 5.4 * Math.min(1, (z - 14) / 12);
      if (z === 95) ctx.moveTo(mx(px), my(z)); else ctx.lineTo(mx(px), my(z));
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(196,160,104,0.40)'; ctx.lineWidth = 5.2;
    ctx.beginPath(); ctx.moveTo(mx(0), my(14)); ctx.lineTo(mx(0), my(-53)); ctx.stroke();

    // town wall with gate + back opening
    ctx.strokeStyle = 'rgba(236,200,138,0.85)'; ctx.lineWidth = 3.4; ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(mx(-34), my(14)); ctx.lineTo(mx(-6.6), my(14));
    ctx.moveTo(mx(6.6), my(14)); ctx.lineTo(mx(34), my(14));
    ctx.lineTo(mx(34), my(-82)); ctx.lineTo(mx(-34), my(-82)); ctx.lineTo(mx(-34), my(14));
    ctx.stroke();
    // torii markers
    ctx.strokeStyle = 'rgba(255,96,64,0.9)'; ctx.lineWidth = 2.4;
    for (const z of [78.2, 41.0]) {
      const px = Math.sin((z - 14) * 0.071) * 5.4;
      ctx.beginPath(); ctx.moveTo(mx(px - 4.2), my(z)); ctx.lineTo(mx(px + 4.2), my(z)); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(mx(-5.6), my(-52.3)); ctx.lineTo(mx(5.6), my(-52.3)); ctx.stroke();

    // enemy markers
    for (const en of enemies) {
      if (en.dead || en.hiddenNow) continue;
      if (en.pos.z > 16) continue;
      ctx.beginPath();
      ctx.arc(mx(en.pos.x), my(en.pos.z), en.elite ? 4.1 : 3.1, 0, Math.PI * 2);
      ctx.fillStyle = en.elite ? 'rgba(202,132,255,0.95)' : (en.state === 'dormant' ? 'rgba(232,78,54,0.55)' : 'rgba(255,88,58,0.98)');
      ctx.fill();
      if (en.elite) { ctx.strokeStyle = 'rgba(32,12,42,0.9)'; ctx.lineWidth = 1.2; ctx.stroke(); }
    }

    // boss marker
    if (!boss.dead && (state.chapter >= 1)) {
      const bx = mx(boss.pos.x), by = my(boss.pos.z);
      const pulse = 0.75 + 0.25 * Math.sin(performance.now() * 0.006);
      ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = `rgba(255,70,40,${(0.55 + 0.4 * pulse).toFixed(2)})`;
      ctx.fillRect(-4.6, -4.6, 9.2, 9.2);
      ctx.strokeStyle = 'rgba(255,214,150,0.95)'; ctx.lineWidth = 1.5; ctx.strokeRect(-4.6, -4.6, 9.2, 9.2);
      ctx.restore();
    }

    // objective beacon
    if (state.beacon && state.beacon.visible) {
      const bx = mx(state.beacon.x), by = my(state.beacon.z);
      const r = 4 + 2.2 * Math.sin(performance.now() * 0.005);
      ctx.strokeStyle = 'rgba(255,214,120,0.9)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(bx, by, r + 2, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,226,160,0.95)'; ctx.beginPath(); ctx.arc(bx, by, 2.2, 0, Math.PI * 2); ctx.fill();
    }

    // player arrow
    ctx.save();
    ctx.translate(mx(player.pos.x), my(player.pos.z));
    ctx.rotate(-player.yaw);
    // view cone
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 24);
    g.addColorStop(0, 'rgba(255,228,170,0.34)'); g.addColorStop(1, 'rgba(255,228,170,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 24, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe6b0'; ctx.strokeStyle = 'rgba(28,16,8,0.95)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, -7.4); ctx.lineTo(5.2, 5.6); ctx.lineTo(0, 2.8); ctx.lineTo(-5.2, 5.6); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();

    // inner vignette ring
    const vg = ctx.createRadialGradient(C, C, C * 0.72, C, C, C);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, S, S);
    ctx.restore();
  }

  updateRotateHint(show) {
    this.el.rotateHint.classList.toggle('hidden', !show);
  }
}
