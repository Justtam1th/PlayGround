import * as THREE from 'three';
import { addMesh, addBeam, StaticBatch } from './utils.js';
import { G, addRoof } from './architecture.js';

const PI = Math.PI;

/* ================================================================== */
/*  TORII GATE (local plane XY, opening along Z)                       */
/* ================================================================== */
export function buildTorii(parent, mats, { pillarSpan = 3.3, height = 6.9, topW = 10.4 } = {}) {
  const g = G(parent, 0, 0, 0);
  // pillars
  for (const s of [-1, 1]) {
    const px = s * pillarSpan;
    addMesh(g, new THREE.CylinderGeometry(0.55, 0.68, 0.45, 14), mats.stoneDark, px, 0.22, 0);
    addMesh(g, new THREE.CylinderGeometry(0.29, 0.36, height, 14), mats.woodRed, px, 0.45 + (height - 0.45) / 2, 0);
    addMesh(g, new THREE.CylinderGeometry(0.34, 0.4, 0.26, 14), mats.lanternFrame, px, 0.55, 0);
    addMesh(g, new THREE.CylinderGeometry(0.32, 0.36, 0.24, 14), mats.lanternFrame, px, height - 0.35, 0);
    addMesh(g, new THREE.BoxGeometry(0.22, 0.9, 0.5), mats.stoneDark, px, 4.85 + 0.45, 0);
  }
  // nuki (lower tie beam)
  addMesh(g, new THREE.BoxGeometry(pillarSpan * 2 + 1.8, 0.34, 0.32), mats.woodRed, 0, height * 0.785, 0);
  for (const s of [-1, 1]) addMesh(g, new THREE.BoxGeometry(0.14, 0.56, 0.42), mats.lanternFrame, s * (pillarSpan + 0.82), height * 0.785, 0);
  // curved shimaki + kasagi top beams (segmented to curve upward at ends)
  const curveBeam = (W, thick, depth, yBase, lift, mat) => {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const x0 = -W / 2 + (i / n) * W, x1 = -W / 2 + ((i + 1) / n) * W;
      const y0 = yBase + lift * Math.pow(Math.abs(x0) / (W / 2), 2.6);
      const y1 = yBase + lift * Math.pow(Math.abs(x1) / (W / 2), 2.6);
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const len = Math.hypot(x1 - x0, y1 - y0) + 0.02;
      addMesh(g, new THREE.BoxGeometry(len, thick, depth), mat, cx, cy, 0, 0, 0, Math.atan2(y1 - y0, x1 - x0));
    }
  };
  curveBeam(pillarSpan * 2 + 1.5, 0.34, 0.52, height - 0.18, 0.42, mats.woodRed);
  curveBeam(topW, 0.4, 0.72, height + 0.13, 0.72, mats.woodBeam);
  curveBeam(topW + 0.4, 0.16, 0.86, height + 0.39, 0.78, mats.woodBeam);
  // end caps
  for (const s of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(0.25, 0.56, 0.9), mats.roofGold, s * (topW / 2 + 0.14), height + 0.34 + 0.74, 0, 0, 0, s * 0.45);
  }
  // centre strut + name plaque
  addMesh(g, new THREE.BoxGeometry(0.34, 1.05, 0.3), mats.woodRed, 0, height - 0.45, 0);
  addMesh(g, new THREE.BoxGeometry(1.05, 1.35, 0.16), mats.woodBeam, 0, height - 0.2, 0.28);
  addMesh(g, new THREE.PlaneGeometry(0.86, 1.14), mats.toriiPlaque, 0, height - 0.2, 0.37);
  addMesh(g, new THREE.PlaneGeometry(0.86, 1.14), mats.toriiPlaque, 0, height - 0.2, -0.37, 0, PI, 0);
  return g;
}

/* ================================================================== */
/*  STONE LANTERN (tōrō)                                               */
/* ================================================================== */
export function buildStoneLantern(parent, mats, x, y, z, { scale = 1, lit = true } = {}) {
  const g = G(parent, x, y, z, 0);
  g.scale.setScalar(scale);
  addMesh(g, new THREE.CylinderGeometry(0.36, 0.46, 0.24, 6), mats.stone, 0, 0.12, 0);
  addMesh(g, new THREE.CylinderGeometry(0.24, 0.32, 0.14, 6), mats.stoneDark, 0, 0.31, 0);
  addMesh(g, new THREE.CylinderGeometry(0.13, 0.17, 0.95, 8), mats.stone, 0, 0.85, 0);
  addMesh(g, new THREE.CylinderGeometry(0.34, 0.24, 0.18, 6), mats.stone, 0, 1.4, 0);
  // light chamber: 4 posts around glowing paper
  addMesh(g, new THREE.BoxGeometry(0.34, 0.38, 0.34), lit ? mats.lanternAmber : mats.windowDark, 0, 1.7, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addMesh(g, new THREE.BoxGeometry(0.07, 0.42, 0.07), mats.stoneDark, sx * 0.19, 1.7, sz * 0.19);
  // little roof cap
  addMesh(g, new THREE.ConeGeometry(0.56, 0.34, 4), mats.stoneDark, 0, 2.08, 0, 0, PI / 4, 0);
  addMesh(g, new THREE.SphereGeometry(0.1, 8, 6), mats.stone, 0, 2.3, 0);
  addMesh(g, new THREE.ConeGeometry(0.07, 0.18, 6), mats.stone, 0, 2.42, 0);
  return g;
}

/* ================================================================== */
/*  HIGH TOWN WATCHTOWER (sumi-yagura)                                 */
/* ================================================================== */
export function buildWatchtower(parent, mats) {
  const g = G(parent, 0, 0, 0);
  addMesh(g, new THREE.BoxGeometry(7.2, 1.0, 7.2), mats.stoneDark, 0, 0.5, 0);
  addMesh(g, new THREE.BoxGeometry(6.0, 3.6, 6.0), mats.plaster, 0, 2.8, 0);
  // half-timbering
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(0.26, 3.6, 0.26), mats.woodBeam, sx * 2.9, 2.8, sz * 2.9);
  }
  for (const s of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(6.05, 0.22, 0.18), mats.woodBeam, 0, 1.3, s * 3.0);
    addMesh(g, new THREE.BoxGeometry(6.05, 0.22, 0.18), mats.woodBeam, 0, 4.3, s * 3.0);
    addMesh(g, new THREE.BoxGeometry(0.18, 0.22, 6.05), mats.woodBeam, s * 3.0, 1.3, 0);
    addMesh(g, new THREE.BoxGeometry(0.18, 0.22, 6.05), mats.woodBeam, s * 3.0, 4.3, 0);
    addMesh(g, new THREE.BoxGeometry(1.4, 1.0, 0.09), mats.shojiDim, 0, 3.0, s * 3.02);
  }
  addRoof(g, mats, { W: 8.6, D: 8.6, rise: 1.9, ridgeLen: 3.4, eaveY: 4.55, lift: 0.6, rafters: true, hips: true, cap: true });
  // upper lookout
  addMesh(g, new THREE.BoxGeometry(4.3, 2.3, 4.3), mats.plaster, 0, 6.8, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addMesh(g, new THREE.BoxGeometry(0.22, 2.3, 0.22), mats.woodBeam, sx * 2.05, 6.8, sz * 2.05);
  for (const s of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(1.7, 0.95, 0.09), mats.shoji, 0, 7.05, s * 2.16);
    addMesh(g, new THREE.BoxGeometry(0.09, 0.95, 1.7), mats.shojiDim, s * 2.16, 7.05, 0);
  }
  addRoof(g, mats, { W: 6.8, D: 6.8, rise: 1.7, ridgeLen: 2.2, eaveY: 7.9, lift: 0.65, rafters: true, hips: true, cap: true, gold: true });
  return g;
}

/* ================================================================== */
/*  ROOF GLOW / helper for tiered towers                               */
/* ================================================================== */
function tierWalls(g, mats, w, d, h, baseY, { win = 3, wallMat = mats.plaster, lit = mats.shoji } = {}) {
  addMesh(g, new THREE.BoxGeometry(w, h, d), wallMat, 0, baseY + h / 2, 0);
  // corner + intermediate timber posts and horizontal beams on all faces
  const xs = w > 12 ? [-w / 2 + 0.12, -w / 4, 0, w / 4, w / 2 - 0.12] : [-w / 2 + 0.12, 0, w / 2 - 0.12];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(0.28, h, 0.28), mats.woodBeam, sx * (w / 2 - 0.12), baseY + h / 2, sz * (d / 2 - 0.12 + 0.03));
  }
  for (const s of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(w + 0.18, 0.26, 0.22), mats.woodBeam, 0, baseY + 0.3, s * (d / 2 + 0.05));
    addMesh(g, new THREE.BoxGeometry(w + 0.18, 0.24, 0.22), mats.woodBeam, 0, baseY + h - 0.28, s * (d / 2 + 0.05));
    addMesh(g, new THREE.BoxGeometry(0.22, 0.26, d + 0.18), mats.woodBeam, s * (w / 2 + 0.05), baseY + 0.3, 0);
    addMesh(g, new THREE.BoxGeometry(0.22, 0.24, d + 0.18), mats.woodBeam, s * (w / 2 + 0.05), baseY + h - 0.28, 0);
  }
  // posts on front + back
  for (let i = 1; i < xs.length - 1; i++) {
    const px = xs[i];
    for (const s of [-1, 1]) {
      addMesh(g, new THREE.BoxGeometry(0.22, h - 0.5, 0.2), mats.woodBeam, px, baseY + h / 2, s * (d / 2 + 0.05));
    }
  }
  // glowing windows front and back
  const spacing = w / (win + 1);
  for (let i = 0; i < win; i++) {
    const wx = -w / 2 + spacing * (i + 1);
    const ww = Math.min(1.15, spacing * 0.52), wh = Math.min(1.8, h * 0.5);
    for (const s of [-1, 1]) {
      addMesh(g, new THREE.BoxGeometry(ww, wh, 0.1), i % 2 === 0 ? lit : mats.shojiDim, wx, baseY + h * 0.54, s * (d / 2 + 0.07));
      for (const bx of [-ww / 2, 0, ww / 2]) addMesh(g, new THREE.BoxGeometry(0.07, wh + 0.08, 0.14), mats.woodBeam, wx + bx, baseY + h * 0.54, s * (d / 2 + 0.1));
      for (const by of [-wh / 2, 0, wh / 2]) addMesh(g, new THREE.BoxGeometry(ww + 0.1, 0.07, 0.14), mats.woodBeam, wx, baseY + h * 0.54 + by, s * (d / 2 + 0.1));
    }
  }
  // side windows
  const sideN = Math.max(1, Math.floor(win / 2));
  for (let i = 0; i < sideN; i++) {
    const wz = -d / 2 + (d / (sideN + 1)) * (i + 1);
    for (const s of [-1, 1]) {
      addMesh(g, new THREE.BoxGeometry(0.1, Math.min(1.6, h * 0.45), 1.05), lit, s * (w / 2 + 0.07), baseY + h * 0.54, wz);
    }
  }
}

/* ================================================================== */
/*  CASTLE KEEP (tenshu) — the skyline landmark                        */
/* ================================================================== */
export function buildCastleKeep(parent, mats) {
  const g = G(parent, 0, 0, 0);
  // massive battered stone base
  addMesh(g, new THREE.BoxGeometry(29, 3.2, 18), mats.stoneDark, 0, 1.6, 0);
  addMesh(g, new THREE.BoxGeometry(27, 2.4, 16.5), mats.stone, 0, 4.4, 0);
  addMesh(g, new THREE.BoxGeometry(25.2, 1.0, 15), mats.stoneDark, 0, 6.1, 0);
  addMesh(g, new THREE.BoxGeometry(23.4, 0.45, 13.6), mats.stone, 0, 6.7, 0);

  // tier definitions: [w, d, h, baseY, roofRise, roofOverW, roofOverD, ridgeLen, lift, gold]
  const tiers = [
    [21.6, 12.0, 5.2, 6.8, 2.7, 5.0, 5.2, 12.6, 0.9, false, 5],
    [16.0, 9.0, 4.3, 12.6, 2.5, 5.0, 4.6, 9.0, 0.85, false, 3],
    [11.2, 6.4, 3.8, 17.6, 2.45, 4.6, 4.2, 6.0, 0.85, true, 2],
    [7.0, 4.2, 3.2, 21.8, 2.95, 3.8, 3.8, 3.7, 1.0, true, 1],
  ];
  let topApex = 0;
  for (const [w, d, h, baseY, rise, ow, od, ridge, lift, gold, win] of tiers) {
    tierWalls(g, mats, w, d, h, baseY, { win });
    // wrap-around balcony rail on the top two tiers
    if (baseY > 17) {
      for (const s of [-1, 1]) {
        addMesh(g, new THREE.BoxGeometry(w + 1.1, 0.09, 0.09), mats.woodBeam, 0, baseY + 0.62, s * (d / 2 + 0.55));
        addMesh(g, new THREE.BoxGeometry(0.09, 0.09, d + 1.1), mats.woodBeam, s * (w / 2 + 0.55), baseY + 0.62, 0);
      }
    }
    addRoof(g, mats, {
      W: w + ow, D: d + od, rise, ridgeLen: ridge, eaveY: baseY + h - 0.1, lift,
      gold, rafters: true, hips: true, cap: true, segU: 24, segV: 7,
    });
    topApex = baseY + h - 0.1 + rise;
  }
  // golden shachihoko (mythical carp) crowning the highest ridge
  const ty = topApex + 0.25;
  for (const s of [-1, 1]) {
    addMesh(g, new THREE.ConeGeometry(0.26, 1.7, 6), mats.roofGold, s * 2.25, ty + 0.75, 0, 0, 0, -s * 0.72);
    addMesh(g, new THREE.SphereGeometry(0.3, 10, 8), mats.roofGold, s * 2.15, ty + 0.15, 0);
    addMesh(g, new THREE.ConeGeometry(0.12, 0.9, 5), mats.roofGold, s * 2.95, ty + 1.25, 0, 0, 0, -s * 1.1);
  }
  // golden crest on the top gable
  addMesh(g, new THREE.TorusGeometry(0.55, 0.1, 7, 20), mats.roofGold, 0, topApex + 0.5, 3.55);
  addMesh(g, new THREE.ConeGeometry(0.26, 1.1, 5), mats.roofGold, 0, topApex + 0.85, 3.55);

  // broad stone stairs ascending the front (toward +Z, the courtyard)
  for (let i = 0; i < 9; i++) {
    addMesh(g, new THREE.BoxGeometry(8.2, 0.36, 0.62), mats.stone, 0, 6.15 - i * 0.66, 8.3 + i * 0.56);
  }
  return { topY: topApex + 1.7 };
}

/* ================================================================== */
/*  FIVE-STOREY PAGODA                                                 */
/* ================================================================== */
export function buildPagoda(parent, mats) {
  const g = G(parent, 0, 0, 0);
  addMesh(g, new THREE.BoxGeometry(8.2, 0.8, 8.2), mats.stoneDark, 0, 0.4, 0);
  addMesh(g, new THREE.BoxGeometry(7.0, 0.55, 7.0), mats.stone, 0, 1.05, 0);
  let baseY = 1.32;
  const widths = [5.9, 5.3, 4.7, 4.1, 3.5];
  const heights = [2.75, 2.45, 2.35, 2.25, 2.15];
  for (let i = 0; i < widths.length; i++) {
    const w = widths[i], h = heights[i];
    tierWalls(g, mats, w, w, h, baseY, { win: i === 0 ? 2 : 1, lit: i % 2 === 0 ? mats.shoji : mats.shojiDim });
    // red corner pillars
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      addMesh(g, new THREE.CylinderGeometry(0.13, 0.15, h, 8), mats.woodRed, sx * (w / 2 + 0.08), baseY + h / 2, sz * (w / 2 + 0.08));
    }
    // balcony with railing
    addMesh(g, new THREE.BoxGeometry(w + 1.5, 0.14, w + 1.5), mats.woodDark, 0, baseY + 0.5, 0);
    for (const s of [-1, 1]) {
      addMesh(g, new THREE.BoxGeometry(w + 1.6, 0.1, 0.1), mats.woodRed, 0, baseY + 1.0, s * (w / 2 + 0.78));
      addMesh(g, new THREE.BoxGeometry(0.1, 0.1, w + 1.6), mats.woodRed, s * (w / 2 + 0.78), baseY + 1.0, 0);
      for (let k = -2; k <= 2; k++) {
        addMesh(g, new THREE.BoxGeometry(0.09, 0.5, 0.09), mats.woodRed, k * (w / 4 + 0.2), baseY + 0.78, s * (w / 2 + 0.78));
        addMesh(g, new THREE.BoxGeometry(0.09, 0.5, 0.09), mats.woodRed, s * (w / 2 + 0.78), baseY + 0.78, k * (w / 4 + 0.2));
      }
    }
    addRoof(g, mats, {
      W: w + 3.3, D: w + 3.3, rise: 1.32, ridgeLen: w * 0.3, eaveY: baseY + h - 0.06,
      lift: 0.72, gold: i === 4, rafters: true, hips: true, cap: i === 4, segU: 14, segV: 6, curve: 1.25,
    });
    baseY += h + 0.28;
  }
  // sōrin finial — stacked rings and a spire
  const fy = baseY + 0.55;
  addMesh(g, new THREE.CylinderGeometry(0.09, 0.13, 4.2, 8), mats.roofGold, 0, fy + 1.9, 0);
  for (let i = 0; i < 7; i++) {
    const r = 0.62 - i * 0.055;
    addMesh(g, new THREE.TorusGeometry(r, 0.06, 6, 16), mats.roofGold, 0, fy + 0.55 + i * 0.36, 0, PI / 2, 0, 0);
  }
  addMesh(g, new THREE.SphereGeometry(0.22, 10, 8), mats.roofGold, 0, fy + 0.2, 0);
  addMesh(g, new THREE.SphereGeometry(0.17, 10, 8), mats.roofGold, 0, fy + 3.1, 0);
  addMesh(g, new THREE.ConeGeometry(0.13, 0.7, 6), mats.roofGold, 0, fy + 4.15, 0);
  return { height: fy + 4.5 };
}

/* ================================================================== */
/*  HILLTOP SHRINE                                                     */
/* ================================================================== */
export function buildShrine(parent, mats) {
  const g = G(parent, 0, 0, 0);
  addMesh(g, new THREE.BoxGeometry(5.0, 0.7, 4.2), mats.stoneDark, 0, 0.35, 0);
  addMesh(g, new THREE.BoxGeometry(4.4, 0.25, 3.6), mats.stone, 0, 0.82, 0);
  addMesh(g, new THREE.BoxGeometry(3.4, 2.5, 2.8), mats.woodDark, 0, 2.2, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addMesh(g, new THREE.CylinderGeometry(0.13, 0.15, 2.8, 10), mats.woodRed, sx * 1.66, 2.35, sz * 1.36);
  }
  // lattice doors
  for (const x of [-0.75, 0.75]) {
    addMesh(g, new THREE.BoxGeometry(1.15, 1.75, 0.08), mats.windowDark, x, 2.05, 1.44);
    for (let k = 0; k < 5; k++) addMesh(g, new THREE.BoxGeometry(0.05, 1.75, 0.13), mats.woodLight, x - 0.48 + k * 0.24, 2.05, 1.48);
    for (let k = 0; k < 5; k++) addMesh(g, new THREE.BoxGeometry(1.15, 0.05, 0.13), mats.woodLight, x, 1.25 + k * 0.4, 1.48);
  }
  addMesh(g, new THREE.BoxGeometry(3.8, 0.22, 0.26), mats.woodRed, 0, 3.25, 1.44);
  addMesh(g, new THREE.BoxGeometry(3.8, 0.22, 0.26), mats.woodRed, 0, 0.98, 1.44);
  // shimenawa rope + paper shide
  addMesh(g, new THREE.CylinderGeometry(0.09, 0.13, 3.2, 8), mats.straw, 0, 3.02, 1.66, 0, 0, PI / 2);
  for (const x of [-1.0, -0.35, 0.35, 1.0]) {
    addMesh(g, new THREE.BoxGeometry(0.14, 0.42, 0.03), mats.plaster, x, 2.78, 1.68, 0, 0, 0.22);
  }
  addRoof(g, mats, { W: 5.4, D: 4.3, rise: 1.65, ridgeLen: 2.2, eaveY: 3.55, lift: 0.55, rafters: true, hips: true, cap: true, segU: 12, segV: 5 });
  // offering box
  addMesh(g, new THREE.BoxGeometry(1.1, 0.55, 0.6), mats.woodDark, 0, 1.25, 2.25);
  for (let k = -2; k <= 2; k++) addMesh(g, new THREE.BoxGeometry(0.06, 0.05, 0.55), mats.woodLight, k * 0.2, 1.55, 2.25);
  return g;
}

/* ================================================================== */
/*  MARKET STALL                                                       */
/* ================================================================== */
export function buildStall(parent, mats, o = {}) {
  const g = G(parent, 0, 0, 0);
  const w = o.w || 2.8, d = 1.7;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addMesh(g, new THREE.CylinderGeometry(0.055, 0.07, 2.55, 6), mats.woodDark, sx * (w / 2 - 0.08), 1.275, sz * (d / 2 - 0.08));
  }
  addMesh(g, new THREE.BoxGeometry(w + 0.1, 0.12, d + 0.1), mats.woodDark, 0, 2.56, 0);
  // gently peaked striped awning
  const awn = new THREE.PlaneGeometry(w + 0.7, d + 0.75, 6, 4);
  const ap = awn.attributes.position;
  for (let i = 0; i < ap.count; i++) {
    const x = ap.getX(i), y = ap.getY(i);
    ap.setZ(i, 0.38 - Math.abs(x) * 0.18 + Math.sin(y * 2.2) * 0.03);
  }
  awn.computeVertexNormals();
  addMesh(g, awn, mats.stallCloth, 0, 2.72, 0, -PI / 2, 0, 0);
  // table + wares
  addMesh(g, new THREE.BoxGeometry(w * 0.88, 0.12, d * 0.56), mats.woodLight, 0, 0.92, 0.12);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addMesh(g, new THREE.BoxGeometry(0.09, 0.9, 0.09), mats.woodDark, sx * (w * 0.4), 0.45, 0.12 + sz * (d * 0.24));
  // ceramics / jars
  for (let i = 0; i < 5; i++) {
    const xx = -w * 0.32 + i * w * 0.16;
    addMesh(g, new THREE.CylinderGeometry(0.11, 0.15, 0.26, 8), i % 2 ? mats.ceramic : mats.straw, xx, 1.12, 0.16 + (i % 2) * 0.16);
    addMesh(g, new THREE.SphereGeometry(0.09, 8, 6), mats.ceramic, xx, 1.3, 0.16 + (i % 2) * 0.16);
  }
  // crates below
  addMesh(g, new THREE.BoxGeometry(0.7, 0.5, 0.55), mats.crate, -w * 0.28, 0.25, -0.42);
  addMesh(g, new THREE.BoxGeometry(0.55, 0.4, 0.5), mats.crate, -w * 0.28 + 0.05, 0.7, -0.42, 0, 0.2, 0);
  addMesh(g, new THREE.CylinderGeometry(0.26, 0.22, 0.55, 9), mats.barrel, w * 0.3, 0.275, -0.38);
  return g;
}

/* ================================================================== */
/*  IRON BRAZIER (fire basin for the boss courtyard)                   */
/* ================================================================== */
export function buildBrazier(parent, mats) {
  const g = G(parent, 0, 0, 0);
  addMesh(g, new THREE.CylinderGeometry(0.5, 0.68, 0.22, 8), mats.stoneDark, 0, 0.11, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI * 2;
    addMesh(g, new THREE.CylinderGeometry(0.06, 0.08, 1.15, 6), mats.lanternFrame, Math.cos(a) * 0.3, 0.75, Math.sin(a) * 0.3);
  }
  addMesh(g, new THREE.CylinderGeometry(0.62, 0.38, 0.42, 10), mats.lanternFrame, 0, 1.42, 0);
  addMesh(g, new THREE.TorusGeometry(0.62, 0.06, 6, 16), mats.roofGold, 0, 1.63, 0, PI / 2, 0, 0);
  // coals and stylised flame tongues
  addMesh(g, new THREE.SphereGeometry(0.5, 10, 6), mats.lanternGlow, 0, 1.62, 0, 0, 0, 0, 1, 0.35, 1);
  for (const [x, z, h, r] of [[0, 0, 1.2, 0.3], [0.22, 0.1, 0.85, 0.22], [-0.2, -0.12, 0.95, 0.24], [0.02, -0.22, 0.75, 0.18]]) {
    addMesh(g, new THREE.ConeGeometry(r, h, 6), mats.lanternAmber, x, 1.75 + h * 0.4, z, 0, 0, x * 0.4);
  }
  return g;
}
