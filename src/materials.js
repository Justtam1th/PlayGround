import * as THREE from 'three';
import { mulberry32, canvasTexture } from './utils.js';

const JP_FONT = '"Noto Serif JP", "Yu Mincho", "Hiragino Mincho ProN", "IPAGothic", "WenQuanYi Zen Hei", serif';

/* ------------------------------------------------------------------ */
/*  Procedural canvas textures (no external image assets required)     */
/* ------------------------------------------------------------------ */
function drawNoise(ctx, w, h, rng, amount, alpha = 0.08, size = 2) {
  for (let i = 0; i < amount; i++) {
    const x = rng() * w, y = rng() * h, s = 1 + rng() * size;
    const v = Math.floor(rng() * 255);
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * (0.4 + rng())})`;
    ctx.fillRect(x, y, s, s);
  }
}

function makeRoofTex() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rng = mulberry32(11);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#1b232e'); g.addColorStop(0.5, '#2d3948'); g.addColorStop(1, '#1b232e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const cols = 8, cw = w / cols;
    for (let c = 0; c < cols; c++) {
      // tile barrel highlight
      const x = c * cw;
      const hg = ctx.createLinearGradient(x, 0, x + cw, 0);
      hg.addColorStop(0, 'rgba(0,0,0,0.45)');
      hg.addColorStop(0.28, 'rgba(110,132,158,0.55)');
      hg.addColorStop(0.5, 'rgba(152,173,196,0.5)');
      hg.addColorStop(0.72, 'rgba(80,100,126,0.35)');
      hg.addColorStop(1, 'rgba(0,0,0,0.5)');
      ctx.fillStyle = hg; ctx.fillRect(x, 0, cw, h);
      // overlapping tile rows
      for (let r = 0; r < 4; r++) {
        const y = r * (h / 4);
        ctx.fillStyle = 'rgba(5,8,13,0.55)'; ctx.fillRect(x, y, cw, 3);
        ctx.fillStyle = 'rgba(170,190,210,0.22)'; ctx.fillRect(x + 2, y + 3, cw - 4, 2);
        ctx.beginPath(); ctx.ellipse(x + cw / 2, y + 22, cw * 0.28, 18, 0, 0, Math.PI); ctx.strokeStyle = 'rgba(8,12,18,0.4)'; ctx.lineWidth = 1.5; ctx.stroke();
      }
    }
    // weathering
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = `rgba(${70 + rng() * 30},${88 + rng() * 30},${70 + rng() * 20},0.08)`;
      ctx.beginPath(); ctx.ellipse(rng() * w, rng() * h, 10 + rng() * 25, 4 + rng() * 18, rng() * 3, 0, 7); ctx.fill();
    }
    // moss in the valleys
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = 'rgba(72,98,58,0.18)';
      ctx.beginPath(); ctx.ellipse(rng() * w, rng() * h, 4 + rng() * 8, 2 + rng() * 4, rng() * 3, 0, 7); ctx.fill();
    }
  });
}

function makePlasterTex() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rng = mulberry32(21);
    ctx.fillStyle = '#d7c8ae'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = rng() * w, y = rng() * h, r = 20 + rng() * 80;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dark = rng() > 0.5;
      g.addColorStop(0, dark ? 'rgba(90,76,58,0.10)' : 'rgba(255,245,222,0.12)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // rain streaks from the top
    for (let i = 0; i < 26; i++) {
      const x = rng() * w, len = 20 + rng() * 100;
      const g = ctx.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, 'rgba(60,50,40,0.16)'); g.addColorStop(1, 'rgba(60,50,40,0)');
      ctx.fillStyle = g; ctx.fillRect(x, 0, 1 + rng() * 3, len);
    }
    // hairline cracks
    ctx.strokeStyle = 'rgba(70,58,45,0.20)'; ctx.lineWidth = 0.8;
    for (let i = 0; i < 4; i++) {
      let x = rng() * w, y = rng() * h; ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (rng() - 0.5) * 26; y += rng() * 18; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    drawNoise(ctx, w, h, rng, 2500, 0.035, 2);
  });
}

function makeCobbleTex() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const rng = mulberry32(33);
    ctx.fillStyle = '#2c2822'; ctx.fillRect(0, 0, w, h);
    let y = 0, row = 0;
    while (y < h) {
      const rh = 46 + rng() * 26;
      let x = row % 2 === 0 ? -20 - rng() * 20 : -50 - rng() * 10;
      while (x < w) {
        const rw = 58 + rng() * 68;
        const inset = 2.5 + rng() * 2.5;
        const shade = 96 + rng() * 38;
        const warm = rng() * 14;
        ctx.fillStyle = `rgb(${shade + warm},${shade + warm * 0.4},${shade - 4})`;
        const rx = x + inset, ry = y + inset, rr = Math.max(4, rh - inset * 2), r2 = Math.max(4, rw - inset * 2);
        ctx.beginPath(); ctx.roundRect(rx, ry, r2, rr, 5 + rng() * 5); ctx.fill();
        // top-left bevel highlight
        ctx.strokeStyle = 'rgba(255,235,200,0.18)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(rx + 6, ry + 2); ctx.lineTo(rx + r2 - 6, ry + 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(rx + 5, ry + rr - 1); ctx.lineTo(rx + r2 - 5, ry + rr - 1); ctx.stroke();
        // speckles
        for (let k = 0; k < 9; k++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.10)';
          ctx.fillRect(rx + rng() * r2, ry + rng() * rr, 2 + rng() * 5, 1 + rng() * 3);
        }
        // occasional moss in the grout
        if (rng() < 0.28) { ctx.fillStyle = 'rgba(92,110,58,0.55)'; ctx.beginPath(); ctx.ellipse(rx + rng() * r2, ry + rr + 1, 5 + rng() * 10, 2 + rng() * 2, 0, 0, 7); ctx.fill(); }
        x += rw;
      }
      y += rh; row++;
    }
    drawNoise(ctx, w, h, rng, 3500, 0.06, 2);
  });
}

function makePathTex() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const rng = mulberry32(41);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#5e5140'); g.addColorStop(0.2, '#897762'); g.addColorStop(0.8, '#8c7a64'); g.addColorStop(1, '#5d5040');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // earthy speckles / gravel
    for (let i = 0; i < 4200; i++) {
      const x = rng() * w, y = rng() * h, s = 1 + rng() * 4;
      const v = 70 + rng() * 110;
      ctx.fillStyle = `rgba(${v},${v * 0.9},${v * 0.75},${0.15 + rng() * 0.35})`;
      ctx.beginPath(); ctx.ellipse(x, y, s, s * (0.5 + rng() * 0.5), rng() * 3, 0, 7); ctx.fill();
    }
    // irregular stepping flagstones
    for (let i = 0; i < 26; i++) {
      const cx = 70 + rng() * (w - 140), cy = rng() * h, rw = 34 + rng() * 42, rh = 22 + rng() * 26;
      const shade = 110 + rng() * 35;
      ctx.fillStyle = `rgba(${shade + 12},${shade + 4},${shade - 8},0.88)`;
      ctx.beginPath();
      const sides = 7;
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2, rad = 0.78 + rng() * 0.3;
        const px = cx + Math.cos(a) * rw * rad, py = cy + Math.sin(a) * rh * rad;
        k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(35,28,22,0.55)'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,215,0.18)'; ctx.lineWidth = 1.2; ctx.stroke();
    }
    drawNoise(ctx, w, h, rng, 1800, 0.06, 2);
  });
}

function makeWoodTex() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rng = mulberry32(52);
    ctx.fillStyle = '#6a4a2f'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const y = rng() * h;
      ctx.strokeStyle = rng() > 0.5 ? 'rgba(30,18,10,0.25)' : 'rgba(150,110,70,0.18)';
      ctx.lineWidth = 0.6 + rng() * 2;
      ctx.beginPath(); ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.05 + i) * 2.5 + (rng() - 0.5) * 2);
      ctx.stroke();
    }
    // plank seams (horizontal boards)
    ctx.fillStyle = 'rgba(15,9,5,0.55)';
    for (let y = 0; y < h; y += 64) ctx.fillRect(0, y, w, 2.5);
    // knots
    for (let i = 0; i < 4; i++) {
      const x = rng() * w, y = rng() * h;
      ctx.strokeStyle = 'rgba(30,18,10,0.4)'; ctx.lineWidth = 2;
      for (let r = 2; r < 12; r += 3) { ctx.beginPath(); ctx.ellipse(x, y, r * 1.7, r, 0.3, 0, 7); ctx.stroke(); }
    }
  });
}

function makeShojiTex() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffe2ac'); g.addColorStop(0.55, '#ffc878'); g.addColorStop(1, '#d98f4f');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // subtle paper fibre
    const rng = mulberry32(62);
    for (let i = 0; i < 500; i++) { ctx.fillStyle = 'rgba(255,255,235,0.08)'; ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 8, 1); }
    // kumiko lattice
    ctx.strokeStyle = '#2a1a10'; ctx.lineWidth = 7;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.lineWidth = 4.5;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo((i * w) / 4, 0); ctx.lineTo((i * w) / 4, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (i * h) / 4); ctx.lineTo(w, (i * h) / 4); ctx.stroke();
    }
    // soft shadow at floor
    const sg = ctx.createLinearGradient(0, h * 0.72, 0, h);
    sg.addColorStop(0, 'rgba(50,20,5,0)'); sg.addColorStop(1, 'rgba(50,20,5,0.35)');
    ctx.fillStyle = sg; ctx.fillRect(0, h * 0.72, w, h * 0.28);
  });
}

function makeNoiseTex() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const rng = mulberry32(71);
    ctx.fillStyle = '#b8b8b8'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const s = 2 + rng() * 12;
      const v = 120 + rng() * 110;
      ctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
      ctx.beginPath(); ctx.ellipse(rng() * w, rng() * h, s, s * 0.5, rng() * 3, 0, 7); ctx.fill();
    }
    for (let i = 0; i < 80; i++) {
      ctx.strokeStyle = 'rgba(70,70,70,0.16)'; ctx.lineWidth = 1 + rng();
      ctx.beginPath(); let x = rng() * w, y = rng() * h; ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (rng() - 0.5) * 40; y += rng() * 24; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
}

function makeSignTex(text, { bg = '#211711', fg = '#e7d3a4', border = '#b58a3d', vertical = true, seal = '刃' } = {}) {
  return canvasTexture(192, 384, (ctx, w, h) => {
    const rng = mulberry32(text.length * 71 + text.charCodeAt(0));
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // wood grain
    for (let i = 0; i < 50; i++) {
      ctx.strokeStyle = 'rgba(255,220,160,0.05)'; ctx.lineWidth = 1 + rng() * 2;
      const x = rng() * w; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (rng() - 0.5) * 10, h); ctx.stroke();
    }
    ctx.strokeStyle = border; ctx.lineWidth = 7; ctx.strokeRect(9, 9, w - 18, h - 18);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (vertical) {
      const chars = [...text];
      const size = Math.min(92, (h - 90) / chars.length);
      ctx.font = `900 ${size}px ${JP_FONT}`;
      chars.forEach((ch, i) => ctx.fillText(ch, w / 2, 62 + i * size * 1.03 + size / 2 - 10));
    } else {
      ctx.font = `900 ${Math.min(112, (w - 50) / [...text].length)}px ${JP_FONT}`;
      ctx.fillText(text, w / 2, h / 2);
    }
    // red seal
    if (seal) {
      ctx.fillStyle = '#a42a1f'; ctx.beginPath(); ctx.roundRect(w - 52, h - 58, 34, 34, 4); ctx.fill();
      ctx.fillStyle = '#f3dcb4'; ctx.font = `700 24px ${JP_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(seal, w - 35, h - 40);
    }
    drawNoise(ctx, w, h, rng, 500, 0.07, 2);
  }, { wrap: false });
}

function makeBannerTex(symbol, { bg = '#6e1b1c', fg = '#f1e2c4', sub = '', stripes = false } = {}) {
  return canvasTexture(256, 512, (ctx, w, h) => {
    const rng = mulberry32(symbol.charCodeAt(0) * 13 + 7);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // cloth weave / gradient
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, 'rgba(255,240,210,0.16)'); g.addColorStop(0.5, 'rgba(0,0,0,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { ctx.fillStyle = 'rgba(0,0,0,0.06)'; ctx.fillRect(0, y, w, 1); }
    if (stripes) {
      ctx.fillStyle = 'rgba(245,230,200,0.85)'; ctx.fillRect(0, 0, w, 30); ctx.fillRect(0, h - 30, w, 30);
    }
    // crest ring
    ctx.strokeStyle = fg; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(w / 2, h * 0.37, 82, 0, 7); ctx.stroke();
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 118px ${JP_FONT}`;
    ctx.fillText(symbol, w / 2, h * 0.375);
    if (sub) {
      ctx.font = `700 54px ${JP_FONT}`;
      [...sub].forEach((ch, i, arr) => ctx.fillText(ch, w / 2, h * 0.70 + i * 58 - (arr.length - 1) * 29));
    }
    drawNoise(ctx, w, h, rng, 700, 0.07, 2);
  }, { wrap: false });
}

function makeNorenTex(text, bg = '#1e2c49', fg = '#efe3c8') {
  return canvasTexture(512, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rng = mulberry32(text.charCodeAt(0) + 99);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // cloth gradient
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // vertical slits
    ctx.fillStyle = 'rgba(0,0,0,0.0)';
    ctx.clearRect(w / 4 - 3, h * 0.3, 6, h * 0.7); ctx.clearRect(w / 2 - 3, h * 0.26, 6, h * 0.74); ctx.clearRect((3 * w) / 4 - 3, h * 0.3, 6, h * 0.7);
    // top rod loop
    ctx.fillStyle = '#d6c6a4'; ctx.fillRect(0, 0, w, 24);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 22, w, 5);
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const chars = [...text];
    ctx.font = `900 ${Math.min(104, 400 / chars.length)}px ${JP_FONT}`;
    chars.forEach((ch, i) => ctx.fillText(ch, (w / (chars.length + 1)) * (i + 1), h * 0.56));
    drawNoise(ctx, w, h, rng, 500, 0.06, 2);
  }, { wrap: false });
}

function makeCapeTex() {
  return canvasTexture(512, 768, (ctx, w, h) => {
    const rng = mulberry32(101);
    ctx.fillStyle = '#7d1718'; ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,150,110,0.25)'); g.addColorStop(0.35, 'rgba(30,0,0,0.05)'); g.addColorStop(1, 'rgba(10,0,0,0.55)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 5) { ctx.fillStyle = 'rgba(0,0,0,0.07)'; ctx.fillRect(0, y, w, 1.5); }
    for (let x = 0; x < w; x += 6) { ctx.fillStyle = 'rgba(255,220,200,0.035)'; ctx.fillRect(x, 0, 2, h); }
    // gold hem
    ctx.fillStyle = '#c49a4c'; ctx.fillRect(0, h - 30, w, 10); ctx.fillRect(0, 0, w, 8);
    ctx.fillStyle = 'rgba(50,20,10,0.5)'; ctx.fillRect(0, h - 20, w, 20);
    // white clan crest — a broken ring with a blade
    const cx = w / 2, cy = h * 0.36, r = 96;
    ctx.strokeStyle = '#f2e6d0'; ctx.lineWidth = 15;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0.25, Math.PI * 1.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.72, Math.PI * 0.2, Math.PI * 1.15); ctx.lineWidth = 7; ctx.stroke();
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.55);
    ctx.fillStyle = '#f2e6d0';
    ctx.beginPath(); ctx.moveTo(0, -72); ctx.lineTo(13, -20); ctx.lineTo(7, 72); ctx.lineTo(-7, 72); ctx.lineTo(-13, -20); ctx.closePath(); ctx.fill();
    ctx.fillRect(-34, 22, 68, 9); ctx.restore();
    // weather + battle tears
    for (let i = 0; i < 36; i++) {
      const x = rng() * w, y = rng() * h, rr = 8 + rng() * 38;
      const gg = ctx.createRadialGradient(x, y, 0, x, y, rr);
      gg.addColorStop(0, rng() > 0.5 ? 'rgba(20,8,5,0.25)' : 'rgba(200,90,50,0.13)'); gg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    drawNoise(ctx, w, h, rng, 1200, 0.08, 2);
  }, { wrap: false });
}

function makeBossCapeTex() {
  return canvasTexture(512, 640, (ctx, w, h) => {
    const rng = mulberry32(150);
    ctx.fillStyle = '#2c0b11'; ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(140,30,20,0.35)'); g.addColorStop(0.5, 'rgba(10,2,4,0.2)'); g.addColorStop(1, 'rgba(150,28,15,0.45)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // demon crest
    const cx = w / 2, cy = h * 0.36;
    ctx.strokeStyle = '#b7853d'; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(cx, cy, 108, 0, 7); ctx.stroke();
    ctx.fillStyle = '#c6964a';
    ctx.beginPath();
    ctx.moveTo(cx - 82, cy - 26); ctx.quadraticCurveTo(cx - 58, cy - 86, cx - 24, cy - 30);
    ctx.quadraticCurveTo(cx, cy - 66, cx + 24, cy - 30); ctx.quadraticCurveTo(cx + 58, cy - 86, cx + 82, cy - 26);
    ctx.quadraticCurveTo(cx + 48, cy + 12, cx + 34, cy + 46); ctx.quadraticCurveTo(cx, cy + 76, cx - 34, cy + 46);
    ctx.quadraticCurveTo(cx - 48, cy + 12, cx - 82, cy - 26); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2c0b11';
    ctx.beginPath(); ctx.ellipse(cx - 30, cy + 2, 15, 7, -0.4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 30, cy + 2, 15, 7, 0.4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx - 24, cy + 38); ctx.quadraticCurveTo(cx, cy + 22, cx + 24, cy + 38); ctx.quadraticCurveTo(cx, cy + 58, cx - 24, cy + 38); ctx.fill();
    // ragged holes, embers
    for (let i = 0; i < 60; i++) {
      const x = rng() * w, y = h * (0.5 + rng() * 0.5), rr = 5 + rng() * 28;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(0,0,0,0.35)' : 'rgba(210,80,30,0.16)';
      ctx.beginPath(); ctx.ellipse(x, y, rr, rr * 0.5, rng() * 3, 0, 7); ctx.fill();
    }
    // torn tail — transparent bites out of the bottom
    ctx.globalCompositeOperation = 'destination-out';
    for (let x = 0; x < w; x += 14) {
      const cut = 12 + rng() * 72;
      ctx.beginPath(); ctx.moveTo(x - 8, h); ctx.lineTo(x + 8, h); ctx.lineTo(x + 14, h - cut); ctx.lineTo(x - 14, h - cut * (0.4 + rng() * 0.5)); ctx.closePath(); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = 'rgba(215,95,35,0.5)'; ctx.lineWidth = 3;
    for (let i = 0; i < 18; i++) {
      const x = rng() * w, y = h - 30 - rng() * 130;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rng() - 0.5) * 24, y - 10 - rng() * 25); ctx.stroke();
    }
  }, { wrap: false });
}

function makeNoiseCapeMask() { return canvasTexture(64, 64, (ctx, w, h) => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }, { wrap: false }); }

function makePetalTex() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(16, 12, 50, 54);
    g.addColorStop(0, '#fff0f5'); g.addColorStop(0.45, '#ffb7d2'); g.addColorStop(1, '#e77aa5');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(32, 58); ctx.bezierCurveTo(8, 42, 8, 18, 25, 8); ctx.bezierCurveTo(30, 18, 38, 20, 47, 14); ctx.bezierCurveTo(58, 30, 48, 50, 32, 58); ctx.fill();
    ctx.strokeStyle = 'rgba(170,60,105,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(32, 56); ctx.quadraticCurveTo(28, 34, 30, 14); ctx.stroke();
  }, { wrap: false, srgb: true });
}

function makeSoftDot() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { wrap: false });
}

function makeGlowTex() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,225,170,1)'); g.addColorStop(0.2, 'rgba(255,160,80,0.85)'); g.addColorStop(0.55, 'rgba(255,90,40,0.25)'); g.addColorStop(1, 'rgba(255,60,20,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { wrap: false });
}

function makeSlashTex() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2); ctx.rotate(-Math.PI / 4);
    const g = ctx.createLinearGradient(-60, 0, 60, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.25, 'rgba(255,225,170,0.5)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(0.75, 'rgba(255,225,170,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, 62, 6, 0, 0, 7); ctx.fill();
  }, { wrap: false });
}

function makeStallStripeTex() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const cols = ['#7c1f1f', '#e8d8b6'];
    for (let i = 0; i < 8; i++) { ctx.fillStyle = cols[i % 2]; ctx.fillRect((i * w) / 8, 0, w / 8 + 1, h); }
    for (let y = 0; y < h; y += 30) { ctx.fillStyle = 'rgba(0,0,0,0.07)'; ctx.fillRect(0, y, w, 6); }
  });
}

function makeOniMaskTex() { return canvasTexture(128, 128, (ctx, w, h) => { ctx.fillStyle = '#7a1e16'; ctx.fillRect(0, 0, w, h); }, { wrap: false }); }

/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/*  Procedural PBR map baking: height/luma → tangent-space normal map  */
/*  and micro-roughness map (no external image assets required).       */
/* ------------------------------------------------------------------ */
function noiseSampleCanvas(canvas, w, h) {
  // returns a closure reading luminance [0..1] at pixel (ix, iy) with wrap
  const ctx = canvas.getContext('2d');
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const sw = canvas.width, sh = canvas.height;
  return (ix, iy) => {
    const x = ((ix % sw) + sw) % sw, y = ((iy % sh) + sh) % sh;
    const i = (y * sw + x) * 4;
    return (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
  };
}

function makeNormalMapFromTexture(tex, strength = 2.2, { blur = 0 } = {}) {
  const src = tex.image;
  const sw = src.width, sh = src.height;
  const sample = noiseSampleCanvas(src, sw, sh);
  const c = document.createElement('canvas'); c.width = sw; c.height = sh;
  const ctx = c.getContext('2d');
  const out = ctx.createImageData(sw, sh);
  const d = out.data;
  const at = (x, y) => {
    if (!blur) return sample(x, y);
    let s = 0;
    for (let dy = -blur; dy <= blur; dy++) for (let dx = -blur; dx <= blur; dx++) s += sample(x + dx, y + dy);
    return s / ((blur * 2 + 1) * (blur * 2 + 1));
  };
  const sx = (strength * sw) / 256, sy = (strength * sh) / 256;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      // Sobel on luminance, wrap edges so maps tile seamlessly
      const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1);
      const l = at(x - 1, y), r = at(x + 1, y);
      const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1);
      const gx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const gy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      // note: canvas y grows downward; flip gy so +G points "up" in tangent space
      let nx = -gx * sx, ny = gy * sy, nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      const i = (y * sw + x) * 4;
      d[i] = Math.round((nx * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.NoColorSpace;
  map.anisotropy = tex.anisotropy || 4;
  map.needsUpdate = true;
  return map;
}

function makeRoughnessMapFromTexture(tex, { lo = 0.62, hi = 1.0, contrast = 1.4 } = {}) {
  const src = tex.image;
  const sw = src.width, sh = src.height;
  const sample = noiseSampleCanvas(src, sw, sh);
  const c = document.createElement('canvas'); c.width = sw; c.height = sh;
  const ctx = c.getContext('2d');
  const out = ctx.createImageData(sw, sh);
  const d = out.data;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      // local detail: difference between pixel and a blur reads as micro-relief
      const v = sample(x, y);
      const l = sample(x - 1, y), r = sample(x + 1, y), t = sample(x, y - 1), b = sample(x, y + 1);
      const detail = Math.min(1, Math.abs(v - (l + r + t + b) * 0.25) * contrast * 4 + v * 0.5);
      const g = Math.max(0, Math.min(1, lo + (hi - lo) * detail));
      const i = (y * sw + x) * 4;
      const val = Math.round(g * 255);
      d[i] = val; d[i + 1] = val; d[i + 2] = val; d[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.NoColorSpace;
  map.anisotropy = tex.anisotropy || 4;
  map.needsUpdate = true;
  return map;
}

function makeBlossomCardTex() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rng = mulberry32(4711);
    ctx.clearRect(0, 0, w, h);
    const drawPetal = (cx, cy, r, rot, c1, c2) => {
      for (let k = 0; k < 5; k++) {
        const a = rot + (k / 5) * Math.PI * 2;
        const px = cx + Math.cos(a) * r * 0.55, py = cy + Math.sin(a) * r * 0.55;
        const g = ctx.createRadialGradient(px, py, 0, px, py, r * 0.72);
        g.addColorStop(0, c1); g.addColorStop(0.72, c2); g.addColorStop(1, 'rgba(255,190,215,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(px, py, r * 0.62, r * 0.42, a, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(185,60,100,0.85)';
      ctx.beginPath(); ctx.arc(cx, cy, r * 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,225,150,0.85)';
      for (let k = 0; k < 5; k++) { const a = rot + k * 1.26; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r * 0.2, cy + Math.sin(a) * r * 0.2, r * 0.045, 0, Math.PI * 2); ctx.fill(); }
    };
    const cols = [
      ['rgba(255,236,243,0.95)', 'rgba(255,176,204,0.92)'],
      ['rgba(255,224,236,0.95)', 'rgba(242,139,180,0.92)'],
      ['rgba(255,246,248,0.95)', 'rgba(255,196,216,0.92)'],
      ['rgba(255,212,229,0.95)', 'rgba(228,120,165,0.92)'],
    ];
    // blossom clusters: a few large puffs + small satellite flowers and buds
    for (let i = 0; i < 24; i++) {
      const cx = 42 + rng() * (w - 84), cy = 42 + rng() * (h - 84);
      const r = 16 + rng() * 20;
      const c = cols[Math.floor(rng() * cols.length)];
      drawPetal(cx, cy, r, rng() * 6.28, c[0], c[1]);
      if (rng() < 0.6) {
        const a = rng() * 6.28, d = r * (1.2 + rng() * 0.7);
        const c2 = cols[Math.floor(rng() * cols.length)];
        drawPetal(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * 0.66, rng() * 6.28, c2[0], c2[1]);
      }
    }
    for (let i = 0; i < 26; i++) {
      const cx = 18 + rng() * (w - 36), cy = 18 + rng() * (h - 36);
      const c = cols[Math.floor(rng() * cols.length)];
      drawPetal(cx, cy, 7 + rng() * 9, rng() * 6.28, c[0], c[1]);
    }
  }, { wrap: false });
}

function makeLeafTex() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // stylised maple / broad leaf silhouette with veins
    ctx.translate(w / 2, h / 2); ctx.rotate(Math.PI / 4);
    const g = ctx.createLinearGradient(-w * 0.3, -h * 0.3, w * 0.3, h * 0.3);
    g.addColorStop(0, '#e7b25a'); g.addColorStop(0.5, '#c56b32'); g.addColorStop(1, '#8f3c22');
    ctx.fillStyle = g;
    ctx.beginPath();
    const lobes = 5;
    for (let i = 0; i < lobes * 2; i++) {
      const a = (i / (lobes * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? 52 : 22;
      const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.86;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(70,28,12,0.55)'; ctx.lineWidth = 2.4;
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 42, Math.sin(a) * 36); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(50,20,8,0.8)'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(0, 26); ctx.lineTo(0, 60); ctx.stroke();
  }, { wrap: false });
}

function makeSumiTex() { return canvasTexture(64, 64, (ctx, w, h) => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }, { wrap: false }); }

/*  Material library                                                   */
/* ------------------------------------------------------------------ */
export function createMaterials(renderer) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = {
    roof: makeRoofTex(), plaster: makePlasterTex(), cobble: makeCobbleTex(), path: makePathTex(),
    wood: makeWoodTex(), shoji: makeShojiTex(), noise: makeNoiseTex(), cape: makeCapeTex(), bossCape: makeBossCapeTex(),
    petal: makePetalTex(), softDot: makeSoftDot(), glow: makeGlowTex(), slash: makeSlashTex(),
    stall: makeStallStripeTex(), oni: makeOniMaskTex(), blossomCard: makeBlossomCardTex(), leaf: makeLeafTex(),
    sumi: makeSumiTex(),
  };
  tex.roof.anisotropy = aniso; tex.cobble.anisotropy = aniso; tex.path.anisotropy = aniso; tex.plaster.anisotropy = aniso;

  // ---- bake procedural PBR map set (normal + roughness + AO) -------
  const nrm = (t, s = 2.2, o = {}) => makeNormalMapFromTexture(t, s, o);
  const rgh = (t, o = {}) => makeRoughnessMapFromTexture(t, o);
  tex.nrmRoof = nrm(tex.roof, 2.8);
  tex.nrmPlaster = nrm(tex.plaster, 1.5, { blur: 1 });
  tex.nrmCobble = nrm(tex.cobble, 3.6);
  tex.nrmPath = nrm(tex.path, 2.8);
  tex.nrmWood = nrm(tex.wood, 2.0);
  tex.nrmStone = nrm(tex.noise, 3.0);
  tex.nrmBark = nrm(tex.noise, 3.6);
  tex.rghRoof = rgh(tex.roof, { lo: 0.55, hi: 1.0 });
  tex.rghCobble = rgh(tex.cobble, { lo: 0.6, hi: 1.0 });
  tex.rghPath = rgh(tex.path, { lo: 0.68, hi: 1.0 });
  tex.rghWood = rgh(tex.wood, { lo: 0.6, hi: 1.0 });
  tex.rghStone = rgh(tex.noise, { lo: 0.62, hi: 1.0 });
  tex.rghTerrain = rgh(tex.noise, { lo: 0.7, hi: 1.0 });
  // ambient-occlusion style cavity map derived from the noise texture (for terrain)
  tex.aoNoise = tex.rghStone;

  const std = (name, opts) => {
    const m = new THREE.MeshStandardMaterial(opts);
    m.name = name;
    return m;
  };
  const nScale = (s) => new THREE.Vector2(s, s);
  const pbr = (extra = {}) => ({ normalScale: nScale(1.0), ...extra });

  const mats = {
    /* architecture */
    roof: std('roof', { map: tex.roof, color: 0xb9c6d8, roughness: 0.62, metalness: 0.32, side: THREE.DoubleSide, envMapIntensity: 0.65, normalMap: tex.nrmRoof, roughnessMap: tex.rghRoof, ...pbr({ normalScale: nScale(1.25) }) }),
    roofGold: std('roofGold', { color: 0xc89a45, roughness: 0.3, metalness: 1.0, envMapIntensity: 1.2, emissive: 0x2a1704, emissiveIntensity: 0.35 }),
    plaster: std('plaster', { map: tex.plaster, color: 0xe7dcc8, roughness: 0.94, metalness: 0.0, normalMap: tex.nrmPlaster, roughnessMap: tex.rghStone, ...pbr({ normalScale: nScale(0.7) }) }),
    plasterShade: std('plasterShade', { map: tex.plaster, color: 0xa9a08e, roughness: 0.95, normalMap: tex.nrmPlaster, roughnessMap: tex.rghStone, ...pbr({ normalScale: nScale(0.7) }) }),
    woodDark: std('woodDark', { map: tex.wood, color: 0x5a4030, roughness: 0.82, metalness: 0.02, normalMap: tex.nrmWood, roughnessMap: tex.rghWood, ...pbr({ normalScale: nScale(1.1) }) }),
    woodBeam: std('woodBeam', { map: tex.wood, color: 0x3d2a1e, roughness: 0.78, normalMap: tex.nrmWood, roughnessMap: tex.rghWood, ...pbr({ normalScale: nScale(1.1) }) }),
    woodRed: std('woodRed', { map: tex.wood, color: 0xc14b2e, roughness: 0.6, metalness: 0.08, normalMap: tex.nrmWood, roughnessMap: tex.rghWood, ...pbr({ normalScale: nScale(0.9) }) }),
    woodLight: std('woodLight', { map: tex.wood, color: 0xb18a5e, roughness: 0.8, normalMap: tex.nrmWood, roughnessMap: tex.rghWood, ...pbr({ normalScale: nScale(1.0) }) }),
    stone: std('stone', { map: tex.noise, color: 0x9a958b, roughness: 0.96, metalness: 0, normalMap: tex.nrmStone, roughnessMap: tex.rghStone, ...pbr({ normalScale: nScale(1.2) }) }),
    stoneDark: std('stoneDark', { map: tex.noise, color: 0x655f57, roughness: 0.95, metalness: 0, normalMap: tex.nrmStone, roughnessMap: tex.rghStone, ...pbr({ normalScale: nScale(1.2) }) }),
    stoneMoss: std('stoneMoss', { map: tex.noise, color: 0x6f7a5e, roughness: 1, normalMap: tex.nrmStone, roughnessMap: tex.rghStone, ...pbr({ normalScale: nScale(1.3) }) }),
    cobble: std('cobble', { map: tex.cobble, color: 0xd5c8b8, roughness: 0.9, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, normalMap: tex.nrmCobble, roughnessMap: tex.rghCobble, ...pbr({ normalScale: nScale(1.5) }) }),
    path: std('path', { map: tex.path, color: 0xdccbb4, roughness: 0.96, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, normalMap: tex.nrmPath, roughnessMap: tex.rghPath, ...pbr({ normalScale: nScale(1.3) }) }),
    shoji: std('shoji', { map: tex.shoji, color: 0xffe4b8, emissive: 0xffa45a, emissiveMap: tex.shoji, emissiveIntensity: 1.65, roughness: 0.85 }),
    shojiDim: std('shojiDim', { map: tex.shoji, color: 0xc8a27a, emissive: 0xff9a4a, emissiveMap: tex.shoji, emissiveIntensity: 0.75, roughness: 0.9 }),
    windowDark: std('windowDark', { color: 0x17120f, roughness: 0.6, metalness: 0.1 }),
    lanternGlow: std('lanternGlow', { color: 0xff8e42, emissive: 0xff6a20, emissiveIntensity: 4.2, roughness: 0.5 }),
    lanternAmber: std('lanternAmber', { color: 0xffc46b, emissive: 0xffa23c, emissiveIntensity: 4.8, roughness: 0.5 }),
    lanternPaperRed: std('lanternPaperRed', { color: 0xd33825, emissive: 0xff4a1a, emissiveIntensity: 2.2, roughness: 0.7 }),
    lanternPaperCream: std('lanternPaperCream', { color: 0xffe2aa, emissive: 0xffb45a, emissiveIntensity: 2.0, roughness: 0.75 }),
    lanternFrame: std('lanternFrame', { color: 0x17110d, roughness: 0.5, metalness: 0.4 }),
    rope: std('rope', { color: 0xb29565, roughness: 0.95 }),
    bannerRed: std('bannerRed', { map: makeBannerTex('鬼', { bg: '#6b1719', fg: '#f0e0c2', sub: '黒鉄' }), side: THREE.DoubleSide, roughness: 0.9 }),
    bannerIndigo: std('bannerIndigo', { map: makeBannerTex('刃', { bg: '#16233b', fg: '#eee2ca', sub: '侍', stripes: true }), side: THREE.DoubleSide, roughness: 0.9 }),
    bannerBlack: std('bannerBlack', { map: makeBannerTex('武', { bg: '#191716', fg: '#d8b16b', sub: '影衆', stripes: true, }), side: THREE.DoubleSide, roughness: 0.9 }),
    bannerCream: std('bannerCream', { map: makeBannerTex('茶', { bg: '#d9c7a2', fg: '#4a2c1c', sub: '茶屋' }), side: THREE.DoubleSide, roughness: 0.9 }),
    stallCloth: std('stallCloth', { map: tex.stall, side: THREE.DoubleSide, roughness: 0.95 }),
    crate: std('crate', { map: tex.wood, color: 0x9a744c, roughness: 0.85 }),
    barrel: std('barrel', { map: tex.wood, color: 0x6f4e34, roughness: 0.8 }),
    barrelBand: std('barrelBand', { color: 0x2b2622, roughness: 0.5, metalness: 0.7 }),
    ceramic: std('ceramic', { color: 0x3f4b58, roughness: 0.25, metalness: 0.15 }),
    straw: std('straw', { color: 0xc7a565, roughness: 0.95 }),
    bark: std('bark', { map: tex.noise, color: 0x4a392d, roughness: 0.95, normalMap: tex.nrmBark, roughnessMap: tex.rghStone, ...pbr({ normalScale: nScale(1.6) }) }),
    barkDark: std('barkDark', { color: 0x2c2620, roughness: 0.95, normalMap: tex.nrmBark, ...pbr({ normalScale: nScale(1.5) }) }),
    bamboo: std('bamboo', { color: 0x6f843f, roughness: 0.6, metalness: 0.0 }),
    /* misc */
    tex,
    bannerTex: {
      gate: makeSignTex('黒鉄門', { bg: '#20140c', fg: '#e9c36b', border: '#caa04a' }),
    },
  };

  // Vertical shop signs with a dedicated texture each
  const signDefs = [
    ['茶屋', { bg: '#241911', fg: '#f0ddb6' }],
    ['酒蔵', { bg: '#2a1512', fg: '#f3d8b0' }],
    ['武具', { bg: '#171a22', fg: '#e5c887', border: '#b08b45' }],
    ['薬師', { bg: '#1c2a22', fg: '#e6dcc0' }],
    ['宿場', { bg: '#2a2116', fg: '#ead6ad' }],
    ['刀鍛冶', { bg: '#1d1714', fg: '#f0d39a', border: '#b8893e' }],
  ];
  mats.signs = {};
  for (const [text, o] of signDefs) {
    mats.signs[text] = std('sign_' + text, { map: makeSignTex(text, o), roughness: 0.75, emissive: 0x231408, emissiveIntensity: 0.3 });
  }
  // noren curtain materials (alpha-tested slits)
  mats.noren = {};
  for (const [text, bg] of [['茶', '#21304f'], ['酒', '#5a1b1d'], ['宿', '#1d2a25'], ['湯', '#3d2a54'], ['武', '#1a1a20']]) {
    mats.noren[text] = std('noren_' + text, { map: makeNorenTex(text, bg), transparent: false, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 });
  }
  // gate plaque (kanji: Kurogane Mon)
  mats.gatePlaque = std('gatePlaque', { map: makeSignTex('黒鉄門', { bg: '#1c120b', fg: '#f2cc7a', border: '#caa04a' }), roughness: 0.6, metalness: 0.15, emissive: 0x241305, emissiveIntensity: 0.35 });
  mats.gatePlaqueBack = std('gatePlaqueBack', { map: makeSignTex('黒鉄門', { bg: '#1c120b', fg: '#f2cc7a', border: '#caa04a' }), roughness: 0.6, metalness: 0.15, emissive: 0x241305, emissiveIntensity: 0.35 });
  mats.toriiPlaque = std('toriiPlaque', { map: makeSignTex('稲荷', { bg: '#1b120c', fg: '#f0cf8c', border: '#c59a4b' }), roughness: 0.55, metalness: 0.2, emissive: 0x1c1006, emissiveIntensity: 0.4 });
  return mats;
}
