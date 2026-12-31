/* ================================================================== */
/*  POISSON-DISK SAMPLING (Bridson 2007)                               */
/*  Blue-noise point distribution: dense, even spacing with no ugly   */
/*  clumps or visible grid, used for grass, rocks, canopy puffs and   */
/*  fallen petals.                                                     */
/* ================================================================== */
export function poissonDiskSampling({
  x0, z0, x1, z1, radius, k = 24, rng = Math.random, maxPoints = 24000, reject = null,
}) {
  const cell = radius / Math.SQRT2;
  const gw = Math.max(1, Math.ceil((x1 - x0) / cell));
  const gh = Math.max(1, Math.ceil((z1 - z0) / cell));
  const grid = new Int32Array(gw * gh).fill(-1);
  const px = [], pz = [];
  const active = [];
  const rad2 = radius * radius;

  const addPoint = (x, z) => {
    const i = px.length;
    px.push(x); pz.push(z);
    active.push(i);
    grid[Math.floor((x - x0) / cell) + Math.floor((z - z0) / cell) * gw] = i;
  };

  const fits = (x, z) => {
    if (x < x0 || x >= x1 || z < z0 || z >= z1) return false;
    if (reject && reject(x, z)) return false;
    const gx = Math.floor((x - x0) / cell), gz = Math.floor((z - z0) / cell);
    for (let dz = -2; dz <= 2; dz++) {
      const iz = gz + dz;
      if (iz < 0 || iz >= gh) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const ix = gx + dx;
        if (ix < 0 || ix >= gw) continue;
        const j = grid[ix + iz * gw];
        if (j !== -1) {
          const ddx = px[j] - x, ddz = pz[j] - z;
          if (ddx * ddx + ddz * ddz < rad2) return false;
        }
      }
    }
    return true;
  };

  // seed point — search for one accepted by the rejection mask
  let sx = x0 + rng() * (x1 - x0), sz = z0 + rng() * (z1 - z0);
  if (reject) {
    for (let i = 0; i < 80; i++) {
      sx = x0 + rng() * (x1 - x0); sz = z0 + rng() * (z1 - z0);
      if (!reject(sx, sz)) break;
    }
  }
  addPoint(sx, sz);

  while (active.length && px.length < maxPoints) {
    const ai = Math.floor(rng() * active.length);
    const pi = active[ai];
    const cx = px[pi], cz = pz[pi];
    let placed = false;
    for (let t = 0; t < k; t++) {
      const a = rng() * Math.PI * 2;
      const r = radius * (1 + rng());
      const nx = cx + Math.cos(a) * r, nz = cz + Math.sin(a) * r;
      if (fits(nx, nz)) { addPoint(nx, nz); placed = true; break; }
    }
    if (!placed) {
      // swap-remove from active list
      active[ai] = active[active.length - 1];
      active.pop();
    }
  }
  return px.map((x, i) => [x, pz[i]]);
}
