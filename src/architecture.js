import * as THREE from 'three';
import { addMesh, makeRoofGeometry, smoothstep } from './utils.js';

const PI = Math.PI;

/** Quick group child */
export function G(parent, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z); g.rotation.set(rx, ry, rz);
  parent.add(g);
  return g;
}

/* ================================================================== */
/*  CURVED JAPANESE ROOF                                               */
/*  eaveY = height of the eave line, apex = eaveY + rise.              */
/* ================================================================== */
export function addRoof(parent, mats, o) {
  const {
    W, D, rise, ridgeLen, eaveY = 3.3, lift = 0.35, curve = 1.35,
    gold = false, rafters = true, hips = true, x = 0, z = 0, rotY = 0, cap = true,
    segU = 16, segV = 6, fascia = true,
  } = o;
  const g = G(parent, x, eaveY + rise, z, rotY);
  addMesh(g, makeRoofGeometry(W, D, rise, ridgeLen, lift, curve, segU, segV), mats.roof, 0, 0, 0);
  // ridge beam
  addMesh(g, new THREE.BoxGeometry(ridgeLen + 0.55, 0.26, 0.34), mats.woodBeam, 0, 0.07, 0);
  addMesh(g, new THREE.BoxGeometry(ridgeLen + 0.35, 0.10, 0.42), gold ? mats.roofGold : mats.stoneDark, 0, 0.22, 0);
  if (cap) {
    for (const s of [-1, 1]) {
      // stylised shibi / onigawara finials at each end of the ridge
      addMesh(g, new THREE.ConeGeometry(0.17, 0.62, 5), gold ? mats.roofGold : mats.stoneDark, s * (ridgeLen / 2 + 0.24), 0.32, 0, 0, 0, -s * 0.72);
      addMesh(g, new THREE.SphereGeometry(0.115, 8, 6), gold ? mats.roofGold : mats.stoneDark, s * (ridgeLen / 2 + 0.1), 0.2, 0);
    }
  }
  if (fascia) {
    // eave fascia beams
    const fy = -rise - 0.03;
    addMesh(g, new THREE.BoxGeometry(W * 0.985, 0.16, 0.2), mats.woodBeam, 0, fy, D / 2 - 0.09);
    addMesh(g, new THREE.BoxGeometry(W * 0.985, 0.16, 0.2), mats.woodBeam, 0, fy, -D / 2 + 0.09);
    addMesh(g, new THREE.BoxGeometry(0.2, 0.16, D * 0.985), mats.woodBeam, W / 2 - 0.09, fy, 0);
    addMesh(g, new THREE.BoxGeometry(0.2, 0.16, D * 0.985), mats.woodBeam, -W / 2 + 0.09, fy, 0);
  }
  if (rafters) {
    const n = Math.max(6, Math.floor(W / 0.56));
    for (let i = 0; i <= n; i++) {
      const u = i / n, xx = (u - 0.5) * (W - 0.45);
      const uv = Math.abs(u * 2 - 1);
      const yy = -rise + lift * Math.pow(uv, 4.0) - 0.12;
      for (const s of [-1, 1]) {
        const r = addMesh(g, new THREE.BoxGeometry(0.1, 0.13, 0.5), mats.woodBeam, xx, yy, s * (D / 2 - 0.26), s * 0.18, 0, 0);
      }
    }
  }
  if (hips) {
    const tubeMat = gold ? mats.woodBeam : mats.woodBeam;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const curve3 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * (ridgeLen / 2 + 0.05), 0.05, 0),
        new THREE.Vector3(sx * (ridgeLen / 2 + (W / 2 - ridgeLen / 2) * 0.42), -rise * 0.38 + 0.1, sz * D * 0.19),
        new THREE.Vector3(sx * (ridgeLen / 2 + (W / 2 - ridgeLen / 2) * 0.78), -rise * 0.75 + lift * 0.22, sz * D * 0.38),
        new THREE.Vector3(sx * W * 0.485, -rise + lift + 0.1, sz * D * 0.485),
      ]);
      addMesh(g, new THREE.TubeGeometry(curve3, 12, 0.105, 6, false), tubeMat, 0, 0, 0);
      addMesh(g, new THREE.SphereGeometry(0.13, 7, 5), gold ? mats.roofGold : mats.stoneDark, sx * W * 0.485, -rise + lift + 0.12, sz * D * 0.485);
    }
  }
  return g;
}

/* ================================================================== */
/*  TOWN HOUSE (authored facing local +Z, then baked into the batch)   */
/* ================================================================== */
export function buildHouse(parent, mats, o) {
  const {
    w = 10, d = 8.2, twoStory = false, sign = '茶屋', noren = '茶', wallMat = mats.plaster, accent = null,
  } = o;
  const g = G(parent, 0, 0, 0);
  const fz = d / 2;
  const baseH = 0.38;
  const wallH = 2.92;
  const wallTop = baseH + wallH;

  // stone foundation + entrance steps
  addMesh(g, new THREE.BoxGeometry(w + 0.5, baseH, d + 0.5), mats.stoneDark, 0, baseH / 2, 0);
  addMesh(g, new THREE.BoxGeometry(w * 0.94, 0.15, 0.75), mats.stone, 0, 0.075, fz + 0.65);
  addMesh(g, new THREE.BoxGeometry(w * 0.6, 0.12, 0.5), mats.stone, 0, 0.06, fz + 1.15);

  // main body wall
  addMesh(g, new THREE.BoxGeometry(w, wallH, d), wallMat, 0, baseH + wallH / 2, 0);

  // dark timber wainscot all around
  const wainsH = 1.02;
  addMesh(g, new THREE.BoxGeometry(w + 0.06, wainsH, 0.1), mats.woodDark, 0, baseH + wainsH / 2, fz + 0.015);
  addMesh(g, new THREE.BoxGeometry(w + 0.06, wainsH, 0.1), mats.woodDark, 0, baseH + wainsH / 2, -fz - 0.015);
  addMesh(g, new THREE.BoxGeometry(0.1, wainsH, d + 0.04), mats.woodDark, w / 2 + 0.015, baseH + wainsH / 2, 0);
  addMesh(g, new THREE.BoxGeometry(0.1, wainsH, d + 0.04), mats.woodDark, -w / 2 - 0.015, baseH + wainsH / 2, 0);

  // timber frame (front)
  const postH = wallH;
  for (const px of [-w / 2 + 0.11, w / 2 - 0.11]) {
    addMesh(g, new THREE.BoxGeometry(0.22, postH, 0.18), mats.woodBeam, px, baseH + postH / 2, fz + 0.07);
  }
  addMesh(g, new THREE.BoxGeometry(w + 0.16, 0.22, 0.22), mats.woodBeam, 0, baseH + 1.12, fz + 0.08);
  addMesh(g, new THREE.BoxGeometry(w + 0.16, 0.24, 0.24), mats.woodBeam, 0, wallTop - 0.12, fz + 0.08);
  // side + back corner posts and beams
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMesh(g, new THREE.BoxGeometry(0.2, postH, 0.2), mats.woodBeam, sx * (w / 2 - 0.04), baseH + postH / 2, sz * (d / 2 - 0.04));
    }
    addMesh(g, new THREE.BoxGeometry(0.16, 0.18, d + 0.1), mats.woodBeam, sx * (w / 2 + 0.06), baseH + 1.12, 0);
    addMesh(g, new THREE.BoxGeometry(0.18, 0.2, d + 0.12), mats.woodBeam, sx * (w / 2 + 0.07), wallTop - 0.12, 0);
    // side shoji windows
    for (const zz of [-d * 0.2, d * 0.2]) {
      addMesh(g, new THREE.BoxGeometry(0.08, 1.35, 1.45), mats.shojiDim, sx * (w / 2 + 0.055), baseH + 1.95, zz);
      for (const zs of [-1, 1]) addMesh(g, new THREE.BoxGeometry(0.1, 1.5, 0.1), mats.woodBeam, sx * (w / 2 + 0.09), baseH + 1.95, zz + zs * 0.76);
    }
  }
  addMesh(g, new THREE.BoxGeometry(w + 0.1, 0.2, 0.2), mats.woodBeam, 0, wallTop - 0.12, -fz - 0.06);

  // front door + shoji windows + lattice
  const doorX = w * 0.245;
  const doorW = 1.55, doorH = 2.12;
  addMesh(g, new THREE.BoxGeometry(doorW, doorH, 0.08), mats.windowDark, doorX, baseH + doorH / 2, fz + 0.065);
  addMesh(g, new THREE.BoxGeometry(doorW - 0.22, doorH * 0.68, 0.06), mats.shojiDim, doorX, baseH + doorH * 0.35, fz + 0.1);
  addMesh(g, new THREE.BoxGeometry(0.14, doorH + 0.1, 0.22), mats.woodBeam, doorX - doorW / 2 - 0.08, baseH + doorH / 2, fz + 0.12);
  addMesh(g, new THREE.BoxGeometry(0.14, doorH + 0.1, 0.22), mats.woodBeam, doorX + doorW / 2 + 0.08, baseH + doorH / 2, fz + 0.12);
  // noren curtain
  const norenMat = mats.noren[noren] || mats.noren['茶'];
  const norenGeo = new THREE.PlaneGeometry(doorW + 0.05, 0.92, 6, 1);
  // gentle static undulation along the bottom
  const np = norenGeo.attributes.position;
  for (let i = 0; i < np.count; i++) {
    const yy = np.getY(i); np.setZ(i, Math.sin(np.getX(i) * 3.3) * 0.045 * smoothstep(0.46, -0.46, yy));
  }
  norenGeo.computeVertexNormals();
  addMesh(g, norenGeo, norenMat, doorX, baseH + doorH - 0.38, fz + 0.19);
  addMesh(g, new THREE.CylinderGeometry(0.035, 0.035, doorW + 0.3, 6), mats.woodBeam, doorX, baseH + doorH + 0.1, fz + 0.19, 0, 0, PI / 2);

  const winW = 1.72, winH = 1.42, winY = baseH + 1.96;
  const winXs = w > 10.6 ? [-w * 0.29, -w * 0.02, w * 0.45] : [-w * 0.27, w * 0.015];
  for (const wx of winXs) {
    if (Math.abs(wx - doorX) < doorW * 0.7) continue;
    addMesh(g, new THREE.BoxGeometry(winW, winH, 0.08), mats.shoji, wx, winY, fz + 0.06);
    // frames
    addMesh(g, new THREE.BoxGeometry(winW + 0.2, 0.11, 0.16), mats.woodBeam, wx, winY + winH / 2 + 0.05, fz + 0.1);
    addMesh(g, new THREE.BoxGeometry(winW + 0.2, 0.11, 0.16), mats.woodBeam, wx, winY - winH / 2 - 0.05, fz + 0.1);
    addMesh(g, new THREE.BoxGeometry(0.11, winH, 0.16), mats.woodBeam, wx - winW / 2 - 0.05, winY, fz + 0.1);
    addMesh(g, new THREE.BoxGeometry(0.11, winH, 0.16), mats.woodBeam, wx + winW / 2 + 0.05, winY, fz + 0.1);
    addMesh(g, new THREE.BoxGeometry(0.05, winH, 0.14), mats.woodBeam, wx, winY, fz + 0.11);
    // little sill
    addMesh(g, new THREE.BoxGeometry(winW + 0.35, 0.08, 0.3), mats.woodDark, wx, winY - winH / 2 - 0.15, fz + 0.15);
  }

  // hanging shop sign
  const signMat = mats.signs[sign] || mats.signs['茶屋'];
  addMesh(g, new THREE.PlaneGeometry(0.52, 1.18), signMat, doorX + doorW / 2 + 0.62, baseH + 2.2, fz + 0.2);
  addMesh(g, new THREE.BoxGeometry(0.66, 0.08, 0.14), mats.woodBeam, doorX + doorW / 2 + 0.62, baseH + 2.83, fz + 0.17);
  addMesh(g, new THREE.BoxGeometry(0.66, 0.08, 0.14), mats.woodBeam, doorX + doorW / 2 + 0.62, baseH + 1.57, fz + 0.17);
  addMesh(g, new THREE.BoxGeometry(0.07, 0.62, 0.1), mats.woodBeam, doorX + doorW / 2 + 0.92, baseH + 2.3, fz + 0.14);
  // paper lanterns flanking the door
  for (const s of [-1, 1]) {
    const lx = doorX + s * (doorW / 2 + 0.42);
    if (s === 1) continue; // sign occupies the right side
    addMesh(g, new THREE.CylinderGeometry(0.015, 0.015, 0.5, 5), mats.rope, lx, baseH + 2.72, fz + 0.42);
    addMesh(g, new THREE.SphereGeometry(0.2, 10, 8), mats.lanternPaperRed, lx, baseH + 2.28, fz + 0.42, 0, 0, 0, 1, 1.25, 1);
    addMesh(g, new THREE.CylinderGeometry(0.105, 0.12, 0.06, 8), mats.lanternFrame, lx, baseH + 2.5, fz + 0.42);
    addMesh(g, new THREE.CylinderGeometry(0.12, 0.105, 0.06, 8), mats.lanternFrame, lx, baseH + 2.06, fz + 0.42);
  }

  // tiny pent awning over the door (tile)
  addRoof(g, mats, {
    W: 3.2, D: 1.25, rise: 0.44, ridgeLen: 2.6, eaveY: baseH + doorH + 0.42,
    x: doorX, z: fz + 0.43, lift: 0.1, rafters: false, hips: false, cap: false, fascia: false, segU: 6, segV: 3,
  });

  let upperW = 0, upperD = 0;
  if (twoStory) {
    upperW = w * 0.8; upperD = d * 0.74;
    // skirt roof wrapping the lower storey
    addRoof(g, mats, {
      W: w + 1.9, D: d + 1.9, rise: 1.45, ridgeLen: Math.max(2.4, upperW - 0.3),
      eaveY: wallTop - 0.12, lift: 0.36, rafters: true, hips: true, cap: false,
    });
    const upH = 2.9, upBase = wallTop - 0.22, upTop = upBase + upH;
    // upper walls
    addMesh(g, new THREE.BoxGeometry(upperW, upH, upperD), wallMat, 0, upBase + upH / 2, 0);
    const ufz = upperD / 2;
    // timber posts and beams
    addMesh(g, new THREE.BoxGeometry(upperW + 0.14, 0.2, 0.2), mats.woodBeam, 0, upTop - 0.1, ufz + 0.06);
    addMesh(g, new THREE.BoxGeometry(upperW + 0.14, 0.16, 0.18), mats.woodBeam, 0, upBase + 0.16, ufz + 0.05);
    for (const px of [-upperW / 2 + 0.1, 0, upperW / 2 - 0.1]) {
      addMesh(g, new THREE.BoxGeometry(0.18, upH, 0.16), mats.woodBeam, px, upBase + upH / 2, ufz + 0.06);
    }
    const uw = Math.min(1.6, upperW * 0.22), uh = 1.25, uy = upBase + 1.62;
    for (const wx of [-upperW * 0.27, 0, upperW * 0.27]) {
      addMesh(g, new THREE.BoxGeometry(uw, uh, 0.08), mats.shoji, wx, uy, ufz + 0.055);
      addMesh(g, new THREE.BoxGeometry(uw + 0.16, 0.09, 0.14), mats.woodBeam, wx, uy + uh / 2 + 0.04, ufz + 0.09);
      addMesh(g, new THREE.BoxGeometry(uw + 0.16, 0.09, 0.14), mats.woodBeam, wx, uy - uh / 2 - 0.04, ufz + 0.09);
    }
    // upper window frames across
    addMesh(g, new THREE.BoxGeometry(upperW * 0.94, 0.1, 0.16), mats.woodBeam, 0, uy + uh / 2 + 0.18, ufz + 0.1);
    addMesh(g, new THREE.BoxGeometry(upperW * 0.94, 0.1, 0.16), mats.woodBeam, 0, uy - uh / 2 - 0.18, ufz + 0.1);
    // side shoji upper
    for (const sx of [-1, 1]) {
      addMesh(g, new THREE.BoxGeometry(0.08, 1.15, 1.3), mats.shojiDim, sx * (upperW / 2 + 0.055), upBase + 1.6, 0);
    }
    // balcony rail on the front
    addMesh(g, new THREE.BoxGeometry(upperW + 0.5, 0.1, 0.1), mats.woodDark, 0, upBase + 0.55, ufz + 0.46);
    addMesh(g, new THREE.BoxGeometry(upperW + 0.5, 0.08, 0.1), mats.woodDark, 0, upBase + 0.98, ufz + 0.46);
    for (let i = 0; i <= 8; i++) {
      const bx = -upperW / 2 - 0.15 + (i / 8) * (upperW + 0.3);
      addMesh(g, new THREE.BoxGeometry(0.08, 0.52, 0.08), mats.woodDark, bx, upBase + 0.74, ufz + 0.46);
    }
    // upper sign
    addMesh(g, new THREE.PlaneGeometry(0.56, 1.05), signMat, upperW * 0.5 + 0.03, upBase + 1.75, ufz + 0.22);
    addMesh(g, new THREE.BoxGeometry(0.62, 0.08, 0.14), mats.woodBeam, upperW * 0.5 + 0.03, upBase + 2.33, ufz + 0.19);
    // top roof
    addRoof(g, mats, {
      W: upperW + 2.0, D: upperD + 2.0, rise: 1.55, ridgeLen: Math.max(1.8, upperW - upperD * 0.42),
      eaveY: upTop - 0.05, lift: 0.42, rafters: true, hips: true, cap: true,
    });
  } else {
    addRoof(g, mats, {
      W: w + 2.0, D: d + 2.0, rise: 1.6, ridgeLen: Math.max(1.8, w - d * 0.5),
      eaveY: wallTop - 0.05, lift: 0.4, rafters: true, hips: true, cap: true,
    });
  }
  // a tied bundle of firewood / barrel beside the wall for lived-in detail
  addMesh(g, new THREE.CylinderGeometry(0.34, 0.3, 0.72, 10), mats.barrel, -w * 0.38, 0.36, fz + 0.55);
  addMesh(g, new THREE.TorusGeometry(0.33, 0.03, 5, 12), mats.barrelBand, -w * 0.38, 0.22, fz + 0.55, PI / 2, 0, 0);
  addMesh(g, new THREE.TorusGeometry(0.32, 0.03, 5, 12), mats.barrelBand, -w * 0.38, 0.54, fz + 0.55, PI / 2, 0, 0);
  addMesh(g, new THREE.BoxGeometry(0.62, 0.56, 0.62), mats.crate, -w * 0.38 - 0.86, 0.28, fz + 0.55, 0, 0.2, 0);
  return { totalHeight: twoStory ? 7.7 : 5.1 };
}

/* ================================================================== */
/*  GREAT TOWN WALL SEGMENT (local X = length)                         */
/* ================================================================== */
export function buildWall(parent, mats, length, height = 4.25, thick = 1.15, openings = 0) {
  const g = G(parent, 0, 0, 0);
  const L = length;
  addMesh(g, new THREE.BoxGeometry(L, 0.95, thick + 0.35), mats.stoneDark, 0, 0.475, 0);
  addMesh(g, new THREE.BoxGeometry(L, height - 0.95, thick), mats.plaster, 0, 0.95 + (height - 0.95) / 2, 0);
  for (const s of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(L + 0.02, 0.2, 0.12), mats.woodBeam, 0, 1.08, s * (thick / 2 + 0.03));
    addMesh(g, new THREE.BoxGeometry(L + 0.02, 0.26, 0.14), mats.woodBeam, 0, height - 0.2, s * (thick / 2 + 0.03));
    const n = Math.max(2, Math.round(L / 3.6));
    for (let i = 0; i <= n; i++) {
      const x = -L / 2 + (i / n) * L;
      addMesh(g, new THREE.BoxGeometry(0.24, height - 1.0, 0.16), mats.woodBeam, x, 0.95 + (height - 0.95) / 2, s * (thick / 2 + 0.04));
      // loophole windows (sama) between posts
      if (i < n) {
        const mx = x + L / n / 2;
        for (const off of [-0.34, 0, 0.34]) {
          addMesh(g, new THREE.BoxGeometry(0.15, 0.62, 0.08), mats.windowDark, mx + off, 2.72, s * (thick / 2 + 0.045));
        }
        addMesh(g, new THREE.BoxGeometry(1.22, 0.13, 0.1), mats.woodBeam, mx, 3.06, s * (thick / 2 + 0.06));
        addMesh(g, new THREE.BoxGeometry(1.22, 0.13, 0.1), mats.woodBeam, mx, 2.37, s * (thick / 2 + 0.06));
      }
    }
  }
  addRoof(g, mats, {
    W: L + 0.45, D: thick + 1.2, rise: 0.74, ridgeLen: L + 0.2, eaveY: height - 0.16,
    lift: 0.12, rafters: false, hips: false, cap: false, fascia: false, segU: Math.max(4, Math.round(L / 2.2)), segV: 3,
  });
  return g;
}

/* ================================================================== */
/*  GRAND GATEHOUSE (yagura-mon)                                       */
/* ================================================================== */
export function buildGate(parent, mats) {
  const g = G(parent, 0, 0, 0);

  // stone plinths and massive vermilion pillars
  for (const s of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(2.3, 0.95, 2.7), mats.stone, s * 6.05, 0.475, 0);
    addMesh(g, new THREE.BoxGeometry(1.5, 0.3, 1.8), mats.stoneDark, s * 6.05, 1.05, 0);
    addMesh(g, new THREE.CylinderGeometry(0.55, 0.66, 6.3, 16), mats.woodRed, s * 6.05, 1.15 + 3.15, 0);
    // iron bands on pillars
    for (const yy of [1.7, 4.4, 6.9]) {
      addMesh(g, new THREE.CylinderGeometry(0.63, 0.63, 0.18, 16), mats.lanternFrame, s * 6.05, yy, 0);
    }
    // secondary front pillars
    addMesh(g, new THREE.BoxGeometry(1.2, 0.7, 1.9), mats.stone, s * 10.3, 0.35, 1.25);
    addMesh(g, new THREE.CylinderGeometry(0.4, 0.46, 5.6, 14), mats.woodRed, s * 10.3, 0.7 + 2.8, 1.25);
    for (const yy of [2.0, 5.2]) addMesh(g, new THREE.CylinderGeometry(0.45, 0.45, 0.14, 14), mats.lanternFrame, s * 10.3, yy, 1.25);
    // side tie beams
    addMesh(g, new THREE.BoxGeometry(0.34, 0.42, 2.2), mats.woodRed, s * 6.05, 5.35, 0);
    addMesh(g, new THREE.BoxGeometry(4.8, 0.32, 0.32), mats.woodBeam, s * 8.2, 5.45, 1.25);
  }
  // great lintels
  addMesh(g, new THREE.BoxGeometry(12.9, 0.5, 0.62), mats.woodRed, 0, 5.8, 0);
  addMesh(g, new THREE.BoxGeometry(15.4, 0.55, 0.72), mats.woodBeam, 0, 6.5, 0);
  addMesh(g, new THREE.BoxGeometry(21.6, 0.3, 0.4), mats.woodBeam, 0, 5.65, 1.25);
  // plaque with kanji, both faces
  addMesh(g, new THREE.PlaneGeometry(2.4, 1.2), mats.gatePlaque, 0, 6.22, 0.42);
  addMesh(g, new THREE.BoxGeometry(2.65, 1.4, 0.16), mats.woodBeam, 0, 6.22, 0.33);
  addMesh(g, new THREE.PlaneGeometry(2.4, 1.2), mats.gatePlaqueBack, 0, 6.22, -0.42, 0, PI, 0);
  // bracket complexes above each pillar
  for (const s of [-1, 1]) {
    const bx = s * 6.05;
    addMesh(g, new THREE.BoxGeometry(2.2, 0.2, 0.65), mats.woodBeam, bx, 6.95, 0);
    addMesh(g, new THREE.BoxGeometry(1.2, 0.2, 1.9), mats.woodBeam, bx, 7.13, 0);
    addMesh(g, new THREE.BoxGeometry(2.8, 0.22, 0.55), mats.woodBeam, bx, 7.3, 0);
    addMesh(g, new THREE.BoxGeometry(0.36, 0.36, 0.36), mats.roofGold, bx - 0.9, 7.32, 0.34);
    addMesh(g, new THREE.BoxGeometry(0.36, 0.36, 0.36), mats.roofGold, bx + 0.9, 7.32, 0.34);
    // rafters / struts under lower roof
    for (const dz of [-1.65, 1.65]) {
      addMesh(g, new THREE.BoxGeometry(0.3, 0.36, 2.0), mats.woodBeam, bx + s * 0.45, 7.14, dz);
    }
  }
  for (const x of [-2.3, 2.3]) {
    addMesh(g, new THREE.BoxGeometry(0.34, 0.34, 0.85), mats.woodBeam, x, 6.9, 0);
  }

  // lower tiled roof
  addRoof(g, mats, {
    W: 16.2, D: 6.4, rise: 1.95, ridgeLen: 8.8, eaveY: 7.25, lift: 0.85,
    gold: false, rafters: true, hips: true, cap: false, segU: 22, segV: 7,
  });

  // upper guard tower
  const upY0 = 9.15, upH = 2.35;
  addMesh(g, new THREE.BoxGeometry(8.9, upH, 2.9), mats.plaster, 0, upY0 + upH / 2, 0);
  addMesh(g, new THREE.BoxGeometry(9.15, 0.26, 3.1), mats.woodBeam, 0, upY0 + 0.16, 0);
  addMesh(g, new THREE.BoxGeometry(9.1, 0.24, 3.1), mats.woodBeam, 0, upY0 + upH - 0.05, 0);
  for (const x of [-4.35, -1.45, 1.45, 4.35]) {
    for (const z of [-1.53, 1.53]) {
      addMesh(g, new THREE.BoxGeometry(0.24, upH, 0.2), mats.woodBeam, x, upY0 + upH / 2, z);
    }
  }
  for (const x of [-3.0, 0, 3.0]) {
    for (const z of [-1.51, 1.51]) {
      addMesh(g, new THREE.BoxGeometry(1.95, 1.28, 0.08), mats.shoji, x, upY0 + 1.32, z);
      // mullions
      for (const k of [-0.65, 0, 0.65]) addMesh(g, new THREE.BoxGeometry(0.07, 1.3, 0.12), mats.woodBeam, x + k, upY0 + 1.32, z);
      addMesh(g, new THREE.BoxGeometry(2.05, 0.1, 0.14), mats.woodBeam, x, upY0 + 0.62, z);
    }
  }
  // upper roof — the crown of the gate
  addRoof(g, mats, {
    W: 12.4, D: 5.2, rise: 2.05, ridgeLen: 6.4, eaveY: 11.42, lift: 0.95,
    gold: true, rafters: true, hips: true, cap: true, segU: 20, segV: 7,
  });

  // huge open doors with iron studs
  for (const s of [-1, 1]) {
    const door = new THREE.Group();
    door.position.set(s * 6.25, 0.55, 0.55);
    door.rotation.y = s * 1.82;
    g.add(door);
    const dir = -s; // panel extends toward the opening from each hinge
    const px = dir * 2.1;
    addMesh(door, new THREE.BoxGeometry(4.2, 5.4, 0.24), mats.woodDark, px, 2.85, 0);
    for (const yy of [0.6, 2.3, 4.0, 5.1]) {
      addMesh(door, new THREE.BoxGeometry(4.24, 0.22, 0.3), mats.lanternFrame, px, yy, 0);
    }
    // iron studs (both faces)
    for (const zf of [-0.16, 0.16]) {
      for (const yy of [0.6, 2.3, 4.0, 5.1]) {
        for (let k = 0; k < 6; k++) {
          addMesh(door, new THREE.SphereGeometry(0.075, 7, 5), mats.roofGold, px + dir * (-1.75 + k * 0.7), yy, zf, 0, 0, 0, 1, 1, 0.6);
        }
      }
      // vertical iron straps
      for (const xx of [-1.5, 0, 1.5]) addMesh(door, new THREE.BoxGeometry(0.16, 5.3, 0.3), mats.lanternFrame, px + xx, 2.85, 0);
      // ring handle
      addMesh(door, new THREE.TorusGeometry(0.24, 0.055, 6, 14), mats.roofGold, px + dir * 1.1, 2.05, zf + (zf > 0 ? 0.08 : -0.08));
      addMesh(door, new THREE.SphereGeometry(0.12, 8, 6), mats.roofGold, px + dir * 1.1, 2.36, zf + (zf > 0 ? 0.06 : -0.06));
    }
  }

  // great hanging lanterns
  for (const s of [-1, 1]) {
    addMesh(g, new THREE.CylinderGeometry(0.03, 0.03, 1.2, 5), mats.lanternFrame, s * 3.7, 5.5, 2.15);
    addMesh(g, new THREE.CylinderGeometry(0.3, 0.3, 0.8, 12), mats.lanternAmber, s * 3.7, 4.58, 2.15);
    addMesh(g, new THREE.CylinderGeometry(0.2, 0.34, 0.16, 12), mats.lanternFrame, s * 3.7, 5.08, 2.15);
    addMesh(g, new THREE.CylinderGeometry(0.34, 0.2, 0.16, 12), mats.lanternFrame, s * 3.7, 4.08, 2.15);
    // tassel
    addMesh(g, new THREE.CylinderGeometry(0.04, 0.08, 0.4, 6), mats.woodRed, s * 3.7, 3.78, 2.15);
  }
  return g;
}
