// rodlab engine "xpbd": inertial elastic rod, position-based dynamics with small substeps.
// See xpbd.NOTES.md. One self-contained block: const makeRod = (function(){ ... })();
const makeRod = (function () {
'use strict';
const PI = Math.PI, HALF_PI = PI / 2;
const SS = new Float64Array(6), AG = 9;                    // segSeg result: d^2, u, v, (Q-P) x,y,z

// closest points of segments [a0,a1] and [b0,b1] (vertex indices into x) -> SS
function segSeg(x, a0, a1, b0, b1) {
  const p = 3 * a0, p1 = 3 * a1, q = 3 * b0, q1 = 3 * b1;
  const px = x[p], py = x[p + 1], pz = x[p + 2], qx = x[q], qy = x[q + 1], qz = x[q + 2];
  const d1x = x[p1] - px, d1y = x[p1 + 1] - py, d1z = x[p1 + 2] - pz;
  const d2x = x[q1] - qx, d2y = x[q1 + 1] - qy, d2z = x[q1 + 2] - qz;
  const rx = px - qx, ry = py - qy, rz = pz - qz;
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz;
  let s, t;
  if (a <= 1e-300 && e <= 1e-300) { s = 0; t = 0; }
  else if (a <= 1e-300) { s = 0; t = f / e; t = t < 0 ? 0 : t > 1 ? 1 : t; }
  else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= 1e-300) { t = 0; s = -c / a; s = s < 0 ? 0 : s > 1 ? 1 : s; }
    else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
      if (den > 1e-12 * a * e) { s = (b * f - c * e) / den; s = s < 0 ? 0 : s > 1 ? 1 : s; } else s = 0.5;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = -c / a; s = s < 0 ? 0 : s > 1 ? 1 : s; }
      else if (t > 1) { t = 1; s = (b - c) / a; s = s < 0 ? 0 : s > 1 ? 1 : s; }
    }
  }
  const dx = -rx + t * d2x - s * d1x, dy = -ry + t * d2y - s * d1y, dz = -rz + t * d2z - s * d1z;
  SS[0] = dx * dx + dy * dy + dz * dz; SS[1] = s; SS[2] = t; SS[3] = dx; SS[4] = dy; SS[5] = dz;
}
function sReq(a, s) { return a >= HALF_PI * s ? s : s * Math.sin(a / s); }

// symmetric cyclic tridiagonal system (diag dg, off[i] couples i and i+1, off[n-1] couples n-1 and 0), n >= 3.
// factor: fills cp, ip, z; returns the Sherman-Morrison denominator. Then cycSolve(r,stride,...) solves in place.
function cycFactor(n, dg, off, cp, ip, z) {
  const gam = -dg[0], al = off[n - 1];
  ip[0] = 1 / (dg[0] - gam);
  for (let j = 1; j < n; j++) {
    cp[j] = off[j - 1] * ip[j - 1];
    ip[j] = 1 / ((j === n - 1 ? dg[j] - al * al / gam : dg[j]) - off[j - 1] * cp[j]);
  }
  z[0] = gam * ip[0];
  for (let j = 1; j < n; j++) z[j] = ((j === n - 1 ? al : 0) - off[j - 1] * z[j - 1]) * ip[j];
  for (let j = n - 2; j >= 0; j--) z[j] -= cp[j + 1] * z[j + 1];
  return 1 / (1 + z[0] + al * z[n - 1] / gam);
}
function cycSolve(n, r, o, st, dg0, off, cp, ip, z, fden) {     // r[o + st*j], in place
  const gam = -dg0, al = off[n - 1];
  r[o] *= ip[0];
  for (let j = 1, k = o + st; j < n; j++, k += st) r[k] = (r[k] - off[j - 1] * r[k - st]) * ip[j];
  for (let j = n - 2, k = o + st * (n - 2); j >= 0; j--, k -= st) r[k] -= cp[j + 1] * r[k + st];
  const f = (r[o] + al * r[o + st * (n - 1)] / gam) * fden;
  for (let j = 0, k = o; j < n; j++, k += st) r[k] -= f * z[j];
}

function makeRod(cfg) {
  const opts = cfg.opts || {};
  const O = {
    omega: opts.omega !== undefined ? opts.omega : 0.8,        // h * (largest bending frequency)
    zeta: opts.zeta !== undefined ? opts.zeta : 2.2,           // Laplacian velocity damping coefficient c1
    gamma0: opts.gamma0 !== undefined ? opts.gamma0 : 0,       // uniform velocity damping
    nSub: opts.nSub !== undefined ? opts.nSub : 12,            // max substeps per step
    capL0: opts.capL0 !== undefined ? opts.capL0 : 0.4,        // displacement per step <= capL0*L0
    capFar: opts.capFar !== undefined ? opts.capFar : 0.45,    // ... and <= capFar*(smallest far distance)
    grow: opts.grow !== undefined ? opts.grow : 0.06,          // swelling per step
    growThin: opts.growThin !== undefined ? opts.growThin : 0.4,
    eqSteps: opts.eqSteps !== undefined ? opts.eqSteps : 20,   // edge equalisation steps
    eqPre: opts.eqPre !== undefined ? opts.eqPre : 150,        // ... at most this many of them inside the constructor
    restRes: opts.restRes !== undefined ? opts.restRes : 0.01, // rest: projected force residual in ring-force units
    restSteps: opts.restSteps !== undefined ? opts.restSteps : 3, nSubMax: opts.nSubMax !== undefined ? opts.nSubMax : 96,
    thetaCap: opts.thetaCap !== undefined ? opts.thetaCap : 2.6,
    boost: opts.boost !== undefined ? opts.boost : 4,          // long-wave mobility gain g (0 = plain XPBD)
    cg: opts.cg !== undefined ? opts.cg : 5, cc: opts.cc !== undefined ? opts.cc : 1.9, ce: opts.ce !== undefined ? opts.ce : 0.25,
    sigma: opts.sigma !== undefined ? opts.sigma : 10, minSpan: opts.minSpan !== undefined ? opts.minSpan : 6,
    holdSteps: opts.holdSteps !== undefined ? opts.holdSteps : 400, actTol: opts.actTol !== undefined ? opts.actTol : 2.5e-3, kktIters: opts.kktIters !== undefined ? opts.kktIters : 1500,
    restRel: opts.restRel !== undefined ? opts.restRel : 4e-4, altTol: 1e-6, stallSteps: opts.stallSteps !== undefined ? opts.stallSteps : 250, altIt: opts.altIt !== undefined ? opts.altIt : 3, pin: opts.pin !== undefined ? opts.pin : 0, freeFrac: opts.freeFrac !== undefined ? opts.freeFrac : 0,
    form: opts.form === 'cos' ? 'cos' : 'theta2'
  };
  // ---------------- input
  let N;
  const src = cfg.x;
  if (src.length && typeof src[0] !== 'number') N = src.length; else N = (src.length / 3) | 0;
  const n3 = 3 * N, x = new Float64Array(n3);
  if (src.length && typeof src[0] !== 'number') for (let i = 0; i < N; i++) { x[3 * i] = src[i][0]; x[3 * i + 1] = src[i][1]; x[3 * i + 2] = src[i][2] || 0; }
  else for (let i = 0; i < n3; i++) x[i] = src[i];
  const rest = new Float64Array(N), rest0 = new Float64Array(N), len = new Float64Array(N), tng = new Float64Array(n3);
  let per = 0, lmin = Infinity, lmax = 0;
  for (let i = 0; i < N; i++) {
    const j = i + 1 === N ? 0 : i + 1, dx = x[3 * j] - x[3 * i], dy = x[3 * j + 1] - x[3 * i + 1], dz = x[3 * j + 2] - x[3 * i + 2];
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz); rest0[i] = l; per += l; if (l < lmin) lmin = l; if (l > lmax) lmax = l;
  }
  const L0 = per / N;
  let eqAlpha = (lmax - lmin) <= 1e-3 * L0 ? 1 : 0;       // nearly equal edges (e.g. a Float32 round trip): plain projection
  for (let i = 0; i < N; i++) rest[i] = eqAlpha === 1 ? L0 : rest0[i];
  let maxRest = eqAlpha === 1 ? L0 : lmax;

  // ---------------- state
  const w = new Float64Array(n3), xb = new Float64Array(n3), wb = new Float64Array(n3), bend = new Float64Array(n3), cc = new Float64Array(n3);
  const kap = new Float64Array(N), mul = new Float64Array(N).fill(1);
  const dgL = new Float64Array(N).fill(2), offL = new Float64Array(N), cpL = new Float64Array(N), ipL = new Float64Array(N), zL = new Float64Array(N), mu = new Float64Array(N);
  const dgD = new Float64Array(N), offD = new Float64Array(N), cpD = new Float64Array(N), ipD = new Float64Array(N), zD = new Float64Array(N);
  let fdenD = 0, hD = -1, dg0D = 0;
  let sTarget = +cfg.sTarget, sEff = 0, grow = O.grow, trust = 1, stepNo = 0, done = false, reason = '';
  let accTot = 0, kapMax = 1, restCount = 0, hasMul = false, swellDone = false;
  const info = { step: 0, moved: 0, movedMean: 0, sEff: 0, E: 0, contacts: 0, dt: 0, done: false, reason: '', dFar: Infinity, sub: 0, rej: 0 };

  // ---------------- contact lists
  let capP = 1024, np = 0, pI = new Int32Array(capP), pJ = new Int32Array(capP), pD = new Float64Array(capP), pA = new Float64Array(capP);
  let capV = 256, nv = 0, vI = new Int32Array(capV), vJ = new Int32Array(capV), vC = new Int32Array(capV), vD = new Float64Array(capV), vA = new Float64Array(capV);
  let capAct = 1024, nAct = 0, act = new Int32Array(capAct), pLam = new Float64Array(capP), vLam = new Float64Array(capV);
  let sBuild = -1, accBuild = 0, skinBuild = 0, listValid = false;
  const mid = new Float64Array(n3), cellOf = new Int32Array(n3), cellItems = new Int32Array(N);
  let hashSize = 16; while (hashSize < 2 * N) hashSize <<= 1;
  const cellStart = new Int32Array(hashSize + 1), cellFill = new Int32Array(hashSize);
  let sqTab = new Float64Array(4), mRamp = 1, sqFor = -1;
  // sq[cd] = s_req(cd*L0, s) for vertex pairs cd = 2..mRamp; mRamp = last ramp cd + 1 (first "far" one), so that
  // every vertex pair not listed here is implied by a segment pair whose points are all "far" (a >= pi*s/2)
  function rampTable(s) {
    if (s === sqFor) return;
    sqFor = s; mRamp = Math.max(2, Math.min(Math.ceil(HALF_PI * s / L0), ((N - 1) / 2) | 0));
    if (mRamp + 1 > sqTab.length) sqTab = new Float64Array(2 * (mRamp + 1));
    for (let c = 2; c <= mRamp; c++) sqTab[c] = sReq(c * L0, s);
  }
  function growPairs() { capP *= 2; const a = new Int32Array(capP), b = new Int32Array(capP), c = new Float64Array(capP), d = new Float64Array(capP); a.set(pI); b.set(pJ); c.set(pD); d.set(pA); pI = a; pJ = b; pD = c; pA = d; pLam = new Float64Array(capP); }
  // all segment pairs (cd >= cdMin) closer than cut, and ramp vertex pairs closer than their s_req + skin
  function buildLists(sFor, skin) {
    const cut = sFor + skin, cell = cut + maxRest * 1.001, inv = 1 / cell;
    let mnx = Infinity, mny = Infinity, mnz = Infinity;
    for (let i = 0; i < N; i++) {
      const j = i + 1 === N ? 0 : i + 1, a = 3 * i, b = 3 * j;
      const mx = 0.5 * (x[a] + x[b]), my = 0.5 * (x[a + 1] + x[b + 1]), mz = 0.5 * (x[a + 2] + x[b + 2]);
      mid[a] = mx; mid[a + 1] = my; mid[a + 2] = mz; if (mx < mnx) mnx = mx; if (my < mny) mny = my; if (mz < mnz) mnz = mz;
    }
    const mask = hashSize - 1; cellStart.fill(0);
    for (let i = 0; i < N; i++) {
      const a = 3 * i, cx = Math.floor((mid[a] - mnx) * inv), cy = Math.floor((mid[a + 1] - mny) * inv), cz = Math.floor((mid[a + 2] - mnz) * inv);
      cellOf[a] = cx; cellOf[a + 1] = cy; cellOf[a + 2] = cz;
      cellStart[((Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & mask) + 1]++;
    }
    for (let k = 0; k < hashSize; k++) { cellStart[k + 1] += cellStart[k]; cellFill[k] = cellStart[k]; }
    for (let i = 0; i < N; i++) { const a = 3 * i, hk = (Math.imul(cellOf[a], 73856093) ^ Math.imul(cellOf[a + 1], 19349663) ^ Math.imul(cellOf[a + 2], 83492791)) & mask; cellItems[cellFill[hk]++] = i; }
    // segment pairs: every pair that contains points with arc distance >= pi*s/2 (others are covered by ramp vertex pairs)
    const cdMin = Math.max(2, Math.ceil(HALF_PI * sFor / L0) - 1), l1 = 1.7320508 * (cut + maxRest), cut2 = cut * cut;
    np = 0;
    for (let i = 0; i < N; i++) {
      const a = 3 * i, cx = cellOf[a], cy = cellOf[a + 1], cz = cellOf[a + 2], mx = mid[a], my = mid[a + 1], mz = mid[a + 2], i1 = i + 1 === N ? 0 : i + 1;
      for (let ex = -1; ex <= 1; ex++) for (let ey = -1; ey <= 1; ey++) for (let ez = -1; ez <= 1; ez++) {
        const qx = cx + ex, qy = cy + ey, qz = cz + ez, hk = (Math.imul(qx, 73856093) ^ Math.imul(qy, 19349663) ^ Math.imul(qz, 83492791)) & mask;
        for (let k = cellStart[hk], ke = cellStart[hk + 1]; k < ke; k++) {
          const j = cellItems[k]; if (j <= i) continue;
          const b = 3 * j; if (cellOf[b] !== qx || cellOf[b + 1] !== qy || cellOf[b + 2] !== qz) continue;
          const dj = j - i, cd = dj < N - dj ? dj : N - dj; if (cd < cdMin) continue;
          // cheap coordinate prefilter (|dx|+|dy|+|dz| of the midpoints), then the exact distance
          const ax = mid[b] - mx, ay = mid[b + 1] - my, az = mid[b + 2] - mz;
          if ((ax < 0 ? -ax : ax) + (ay < 0 ? -ay : ay) + (az < 0 ? -az : az) >= l1) continue;
          segSeg(x, i, i1, j, j + 1 === N ? 0 : j + 1);
          if (SS[0] >= cut2) continue;
          if (np === capP) growPairs();
          pI[np] = i; pJ[np] = j; pD[np] = Math.sqrt(SS[0]); pA[np] = accTot; np++;
        }
      }
    }
    // ramp vertex pairs
    rampTable(sFor); nv = 0;
    for (let c = 2; c <= mRamp; c++) {
      const lim = sqTab[c] + skin, lim2 = lim * lim;
      for (let i = 0; i < N; i++) {
        let j = i + c; if (j >= N) j -= N;
        const dx = x[3 * j] - x[3 * i], dy = x[3 * j + 1] - x[3 * i + 1], dz = x[3 * j + 2] - x[3 * i + 2];
        if (dx * dx + dy * dy + dz * dz < lim2) {
          if (nv === capV) { capV *= 2; const a = new Int32Array(capV), b = new Int32Array(capV), d = new Int32Array(capV), e = new Float64Array(capV), f = new Float64Array(capV); a.set(vI); b.set(vJ); d.set(vC); e.set(vD); f.set(vA); vI = a; vJ = b; vC = d; vD = e; vA = f; vLam = new Float64Array(capV); }
          vI[nv] = i; vJ[nv] = j; vC[nv] = c; vD[nv] = Math.sqrt(dx * dx + dy * dy + dz * dz); vA[nv] = accTot; nv++;
        }
      }
    }
    sBuild = sFor; skinBuild = skin; accBuild = accTot; listValid = true;
    pLam.fill(0); vLam.fill(0);                        // multipliers of the rest test (warm start) belong to the old lists
  }
  function skinFor(s) { const a = 0.3 * s, lo = 0.8 * L0, hi = 2 * L0; return a < lo ? lo : a > hi ? hi : a; }
  let actHorizon = -1, dMinLB = Infinity, mRampBuild = -1;
  function needRebuild() {
    if (!listValid) return true;
    rampTable(sEff);
    return mRamp !== mRampBuild || 2 * (accTot - accBuild) + (sEff - sBuild) > 0.999 * skinBuild;
  }
  // active = pairs that can be violated before the vertices travel margin/2; also the lower bound of the smallest distance
  function refreshActive(margin) {
    let dmin = sBuild + skinBuild - 2 * (accTot - accBuild); const lim = sEff + margin;
    nAct = 0;
    for (let p = 0; p < np; p++) {
      let d = pD[p] - 2 * (accTot - pA[p]);
      if (d < lim) {
        const i = pI[p], j = pJ[p];
        segSeg(x, i, i + 1 === N ? 0 : i + 1, j, j + 1 === N ? 0 : j + 1);
        d = Math.sqrt(SS[0]); pD[p] = d; pA[p] = accTot;
        if (d < lim) { if (nAct === capAct) { capAct *= 2; const a = new Int32Array(capAct); a.set(act); act = a; } act[nAct++] = p; }
      }
      if (d < dmin) dmin = d;
    }
    actHorizon = accTot + 0.5 * margin; dMinLB = dmin;
    const ho = accBuild + 0.5 * (0.999 * skinBuild - (sEff - sBuild));     // the outer list itself expires here
    if (ho < actHorizon) actHorizon = ho;
  }
  function ensureLists(margin) {
    if (needRebuild()) { buildLists(sEff, skinFor(sEff)); mRampBuild = mRamp; refreshActive(margin); }
    else if (accTot > actHorizon) refreshActive(margin);
  }

  // ---------------- constraints
  const dsp = new Float64Array(N);
  let nTouch = 0, lenErr = 0;
  // one Gauss-Seidel sweep over the active contacts (frictionless: correction along the line of closest points).
  // mode 0: project; mode 1: only measure. Returns the smallest d/s_req seen (1 if nothing is closer than s_req).
  function contactPass(measure) {
    let clr = 1, pm = 0; nTouch = 0;
    if (!measure) dsp.fill(0);
    const s = sEff, far = HALF_PI * s;
    for (let k = 0; k < nAct; k++) {
      const p = act[k];
      if (pD[p] - 2 * (accTot + pm - pA[p]) >= s) continue;
      const i = pI[p], j = pJ[p], i1 = i + 1 === N ? 0 : i + 1, j1 = j + 1 === N ? 0 : j + 1;
      segSeg(x, i, i1, j, j1);
      const d = Math.sqrt(SS[0]), u = SS[1], v = SS[2]; pD[p] = d; pA[p] = accTot + pm;
      let dl = (j + v) - (i + u); if (dl > N - dl) dl = N - dl;
      const a = dl * L0, sr = a >= far ? s : s * Math.sin(a / s);
      if (d >= sr) continue;
      const c = d / sr; if (c < clr) clr = c; nTouch++;
      if (measure || d < 1e-14 * L0) continue;
      const u1 = 1 - u, v1 = 1 - v, lam = (sr - d) / ((u1 * u1 + u * u + v1 * v1 + v * v) * d);
      const nx = SS[3] * lam, ny = SS[4] * lam, nz = SS[5] * lam, g = (sr - d) / (u1 * u1 + u * u + v1 * v1 + v * v);
      let a3 = 3 * i; x[a3] -= u1 * nx; x[a3 + 1] -= u1 * ny; x[a3 + 2] -= u1 * nz;
      a3 = 3 * i1; x[a3] -= u * nx; x[a3 + 1] -= u * ny; x[a3 + 2] -= u * nz;
      a3 = 3 * j; x[a3] += v1 * nx; x[a3 + 1] += v1 * ny; x[a3 + 2] += v1 * nz;
      a3 = 3 * j1; x[a3] += v * nx; x[a3 + 1] += v * ny; x[a3 + 2] += v * nz;
      let q = (dsp[i] += u1 * g); if (q > pm) pm = q; q = (dsp[i1] += u * g); if (q > pm) pm = q;
      q = (dsp[j] += v1 * g); if (q > pm) pm = q; q = (dsp[j1] += v * g); if (q > pm) pm = q;
      anch[i] = AG; anch[i1] = AG; anch[j] = AG; anch[j1] = AG;
    }
    for (let k = 0; k < nv; k++) {
      const sr = sqTab[vC[k]];
      if (vD[k] - 2 * (accTot + pm - vA[k]) >= sr) continue;
      const i = vI[k], j = vJ[k], a3 = 3 * i, b3 = 3 * j;
      const dx = x[b3] - x[a3], dy = x[b3 + 1] - x[a3 + 1], dz = x[b3 + 2] - x[a3 + 2], d2 = dx * dx + dy * dy + dz * dz;
      const d = Math.sqrt(d2); vD[k] = d; vA[k] = accTot + pm;
      if (d >= sr) continue;
      const c = d / sr; if (c < clr) clr = c; nTouch++;
      if (measure || d < 1e-14 * L0) continue;
      const g = 0.5 * (sr - d), lam = g / d;
      x[a3] -= dx * lam; x[a3 + 1] -= dy * lam; x[a3 + 2] -= dz * lam; x[b3] += dx * lam; x[b3 + 1] += dy * lam; x[b3 + 2] += dz * lam;
      let q = (dsp[i] += g); if (q > pm) pm = q; q = (dsp[j] += g); if (q > pm) pm = q;
      anch[i] = AG; anch[j] = AG;
    }
    accTot += pm;
    return clr;
  }
  // exact projection onto the edge lengths: Newton iterations, each a cyclic tridiagonal solve (order independent)
  function projectLengths(iters, tol) {
    let err = 0;
    for (let it = 0; ; it++) {
      err = 0;
      let px = 0, py = 0, pz = 0;
      for (let i = 0; i < N; i++) {
        const a = 3 * i, b = i + 1 === N ? 0 : a + 3;
        const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz), il = l > 1e-300 ? 1 / l : 0;
        const tx = dx * il, ty = dy * il, tz = dz * il;
        tng[a] = tx; tng[a + 1] = ty; tng[a + 2] = tz; len[i] = l;
        if (i > 0) offL[i - 1] = -(px * tx + py * ty + pz * tz);
        px = tx; py = ty; pz = tz;
        const c = l - rest[i]; mu[i] = -c; if (c > err) err = c; else if (-c > err) err = -c;
      }
      if (err <= tol || it >= iters) break;
      offL[N - 1] = -(px * tng[0] + py * tng[1] + pz * tng[2]);
      const fden = cycFactor(N, dgL, offL, cpL, ipL, zL);
      cycSolve(N, mu, 0, 1, 2, offL, cpL, ipL, zL, fden);
      let m2 = 0;
      for (let i = 0; i < N; i++) {                      // dx_i = t_{i-1} mu_{i-1} - t_i mu_i
        const a = 3 * i, pi = i === 0 ? N - 1 : i - 1, b = 3 * pi, m0 = mu[pi], m1 = mu[i];
        const cx = tng[b] * m0 - tng[a] * m1, cy = tng[b + 1] * m0 - tng[a + 1] * m1, cz = tng[b + 2] * m0 - tng[a + 2] * m1;
        cc[a] = cx; cc[a + 1] = cy; cc[a + 2] = cz; const q = cx * cx + cy * cy + cz * cz; if (q > m2) m2 = q;
      }
      let sc = 1; const m = Math.sqrt(m2), lim = 0.3 * L0; if (m > lim) sc = lim / m;
      for (let k = 0; k < n3; k++) x[k] += sc * cc[k];
      accTot += sc * m;
    }
    lenErr = err;
    return err;
  }
  function setDamp(h) {
    if (h === hD) return;
    hD = h; const b = h * O.zeta; dg0D = 1 + O.gamma0 * h + 2 * b;
    for (let i = 0; i < N; i++) { dgD[i] = dg0D; offD[i] = -b; }
    fdenD = cycFactor(N, dgD, offD, cpD, ipD, zD);
  }
  // stiffness per joint (kap) from the current tangents; returns sum(theta^2)
  function bendCoef() {
    let E = 0, km = 0; const cap = O.thetaCap, t2 = O.form === 'theta2';
    for (let i = 0; i < N; i++) {
      const a = 3 * i, b = i === 0 ? 3 * (N - 1) : a - 3;
      let c = tng[a] * tng[b] + tng[a + 1] * tng[b + 1] + tng[a + 2] * tng[b + 2]; if (c > 1) c = 1; else if (c < -1) c = -1;
      const th = Math.acos(c); E += th * th;
      let k = mul[i] > 1 ? 1 : mul[i];
      if (t2 && th > 1e-4) { const tc = th > cap ? cap : th; k *= tc / Math.sin(tc); }
      kap[i] = k; if (k > km) km = k;
    }
    kapMax = km > 1e-12 ? km : 1e-12;
    return E;
  }
  // ---------------- dynamics
  const xs = new Float64Array(n3), xa = new Float64Array(n3), anch = new Uint8Array(N), spanL = new Int32Array(N);
  const dgB = new Float64Array(N), offB = new Float64Array(N).fill(-1), cpB = new Float64Array(N), ipB = new Float64Array(N), zB = new Float64Array(N);
  let hLast = 0, hPrev = 0, eMax = 0, nFree = 0, boostOn = false, bTrust = 1, nBoostRej = 0, guardOn = false, eGuard = 0, eStep0 = 0, nGuard = 0, guardHit = 0, hScale = 1;
  // free spans: runs of vertices not touched by a contact; spanL[i] = length of the run of i (0 for anchored vertices)
  function spans() {
    let first = -1; nFree = 0;
    for (let i = 0; i < N; i++) if (anch[i]) { first = i; break; }
    if (first < 0) { for (let i = 0; i < N; i++) spanL[i] = N; nFree = N; return; }
    let i = first, cnt = 0;
    do {                                               // walk the ring once starting at an anchored vertex
      let j = i + 1 === N ? 0 : i + 1, run = 0, k = j;
      while (!anch[k]) { run++; k = k + 1 === N ? 0 : k + 1; }
      const val = run >= O.minSpan ? run : 0; if (val) nFree += run;
      for (let q = j, c = 0; c < run; c++) { spanL[q] = val; q = q + 1 === N ? 0 : q + 1; }
      spanL[i] = 0; cnt += run + 1; i = k;
    } while (i !== first && cnt <= N);
  }
  // momentum filter D = [diag(1 + gamma0_i h) + h * D1' diag(c_e) D1]^-1 ; coefficients per span (critical damping of
  // the lowest boosted mode of the span), base Laplacian coefficient zeta elsewhere
  let dampH = -1, dampMode = -1, boostFac = false, fdB = 0, coolDown = 0, coolLen = 200, thrashN = 0, thrashAt = 0, subNo = 0;
  // boost with contacts present is an optimisation that can thrash (rejected boosts, energy guard): when that happens
  // often it is switched off for a while (then the boost runs only on a contact-free rod)
  function thrash(withContacts) {
    if (!withContacts) return;
    if (subNo - thrashAt > 50) { thrashN = 0; thrashAt = subNo; }
    if (++thrashN >= 8) { coolDown = coolLen; if (coolLen < 20000) coolLen *= 2; thrashN = 0; bTrust = 1; }
  }
  function setDampVar(h) {
    const g = O.boost, zb = O.zeta;
    const mode = !boostOn ? 0 : nFree === N ? 1 : 2;
    if (mode !== 2 && mode === dampMode && h === dampH) return;
    dampMode = mode; dampH = h;
    for (let i = 0; i < N; i++) dgD[i] = 1;
    for (let i = 0; i < N; i++) {
      const j = i + 1 === N ? 0 : i + 1; let c = zb;
      const n = spanL[i] < spanL[j] ? spanL[i] : spanL[j];
      if (n > 0 && boostOn) {
        const q = n >= N ? 2 * PI / N : PI / n, sg = Math.sqrt(g);     // sqrt of the lowest eigenvalue of the span
        c += O.cc * sg / q; const g0 = 0.5 * O.cg * sg * q * h; dgD[i] += g0; dgD[j] += g0;
      }
      c *= h; offD[i] = -c; dgD[i] += c; dgD[j] += c;
      if (mode === 2 && spanL[i] === 0) dgD[i] += O.pin;         // momentum pinned at contact vertices
    }
    dg0D = dgD[0]; fdenD = cycFactor(N, dgD, offD, cpD, ipD, zD);
  }
  // One substep. Plain path: x <- Proj(x + D w + h^2 f) (damped momentum + explicit Jacobi bending impulse, projection
  // on lengths and contacts). Boosted path (free spans exist): the momentum is projected first, x_a = Proj(x + D w);
  // then the force, x_b = Proj(x_a + h^2 f), which gives the realised (constraint-consistent) force displacement
  // e = x_b - x_a; e is replayed with long waves amplified, x_c = Proj(x_b + g (L + eps + sigma*anch)^-1 e).
  // budget = largest allowed predicted displacement; returns the predicted displacement used.
  function substep(budget) {
    const g = boostOn ? O.boost : 0, accS = accTot; subNo++;
    const h = hScale * O.omega / Math.sqrt(16 * kapMax + 4 * g), h2 = h * h; hLast = h;
    if (hPrev > 0 && h !== hPrev) { const r = h / hPrev; for (let k = 0; k < n3; k++) w[k] *= r; }
    hPrev = h; hStiff = h;
    setDampVar(h);
    cycSolve(N, w, 0, 3, dg0D, offD, cpD, ipD, zD, fdenD);
    cycSolve(N, w, 1, 3, dg0D, offD, cpD, ipD, zD, fdenD);
    cycSolve(N, w, 2, 3, dg0D, offD, cpD, ipD, zD, fdenD);
    let sx = 0, sy = 0, sz = 0;
    for (let a = 0; a < n3; a += 3) { sx += w[a]; sy += w[a + 1]; sz += w[a + 2]; }
    sx /= N; sy /= N; sz /= N;
    for (let i = 0; i < N; i++) {
      const a = 3 * i, p = i === 0 ? n3 - 3 : a - 3, q = i + 1 === N ? 0 : a + 3, k = kap[i];
      cc[a] = k * (x[p] - 2 * x[a] + x[q]); cc[a + 1] = k * (x[p + 1] - 2 * x[a + 1] + x[q + 1]); cc[a + 2] = k * (x[p + 2] - 2 * x[a + 2] + x[q + 2]);
    }
    for (let a = 0; a < n3; a += 3) { w[a] -= sx; w[a + 1] -= sy; w[a + 2] -= sz; }
    noSpin(w);
    let mw2 = 0, mf2 = 0, mt2 = 0;
    for (let i = 0; i < N; i++) {
      const a = 3 * i, p = i === 0 ? n3 - 3 : a - 3, q = i + 1 === N ? 0 : a + 3;
      const wx = w[a], wy = w[a + 1], wz = w[a + 2];
      const fx = -h2 * (cc[p] - 2 * cc[a] + cc[q]), fy = -h2 * (cc[p + 1] - 2 * cc[a + 1] + cc[q + 1]), fz = -h2 * (cc[p + 2] - 2 * cc[a + 2] + cc[q + 2]);
      bend[a] = fx; bend[a + 1] = fy; bend[a + 2] = fz;
      let r = wx * wx + wy * wy + wz * wz; if (r > mw2) mw2 = r;
      r = fx * fx + fy * fy + fz * fz; if (r > mf2) mf2 = r;
      r = (wx + fx) * (wx + fx) + (wy + fy) * (wy + fy) + (wz + fz) * (wz + fz); if (r > mt2) mt2 = r;
    }
    const tolL = 1e-12 * L0;
    let m;
    for (let i = 0; i < N; i++) { const a = anch[i]; anch[i] = a > 1 ? a - 1 : 0; }
    if (g === 0) {
      let sc = 1; m = Math.sqrt(mt2); if (m > budget) { sc = budget / m; m = budget; }
      for (let k = 0; k < n3; k++) { xs[k] = x[k]; x[k] += sc * (w[k] + bend[k]); }
      accTot += m; project(tolL, O.altIt, O.altTol);
      let e2 = 0;
      for (let a = 0; a < n3; a += 3) {
        const ex = x[a] - xs[a] - sc * w[a], ey = x[a + 1] - xs[a + 1] - sc * w[a + 1], ez = x[a + 2] - xs[a + 2] - sc * w[a + 2], r = ex * ex + ey * ey + ez * ez;
        if (r > e2) e2 = r;
      }
      eMax = Math.sqrt(e2) / (h2 * sc);
    } else {
      let sc = 1; m = Math.sqrt(mw2); if (m > budget) { sc = budget / m; m = budget; }
      for (let k = 0; k < n3; k++) { xs[k] = x[k]; x[k] += sc * w[k]; }
      accTot += m; project(tolL, O.altIt, O.altTol);
      let sf = 1, mf = Math.sqrt(mf2), room = budget - m; if (room < 0) room = 0; if (mf > room) { sf = room / mf; mf = room; }
      for (let k = 0; k < n3; k++) { xa[k] = x[k]; x[k] += sf * bend[k]; }
      accTot += mf; m += mf; project(tolL, O.altIt, O.altTol);
      let e2 = 0;
      for (let a = 0; a < n3; a += 3) {
        const ex = x[a] - xa[a], ey = x[a + 1] - xa[a + 1], ez = x[a + 2] - xa[a + 2], r = ex * ex + ey * ey + ez * ez;
        bend[a] = ex; bend[a + 1] = ey; bend[a + 2] = ez; if (r > e2) e2 = r;
      }
      eMax = sf > 0 ? Math.sqrt(e2) / (h2 * sf) : Infinity;
      spans();
      const eps = O.ce * 4 * PI * PI / (N * N), sig = O.sigma * g;
      if (nFree !== N || !boostFac) {
        for (let i = 0; i < N; i++) dgB[i] = 2 + eps + (spanL[i] ? 0 : sig);
        fdB = cycFactor(N, dgB, offB, cpB, ipB, zB); boostFac = nFree === N;
      }
      const fd = fdB, d0 = dgB[0];
      cycSolve(N, bend, 0, 3, d0, offB, cpB, ipB, zB, fd); cycSolve(N, bend, 1, 3, d0, offB, cpB, ipB, zB, fd); cycSolve(N, bend, 2, 3, d0, offB, cpB, ipB, zB, fd);
      noSpin(bend);
      let b2 = 0;
      for (let a = 0; a < n3; a += 3) { const r = bend[a] * bend[a] + bend[a + 1] * bend[a + 1] + bend[a + 2] * bend[a + 2]; if (r > b2) b2 = r; }
      let bm = g * Math.sqrt(b2), bs = g; room = budget - m; if (room < 0) room = 0;
      if (bm > room) { bs *= room / bm; bm = room; }
      bs *= bTrust; bm *= bTrust;
      if (bs > 0) {
        // the boost may only lower the bending energy: otherwise it is discarded and its trust factor halved
        const e0 = energyFast(), accB = accTot;
        for (let k = 0; k < n3; k++) { xa[k] = x[k]; x[k] += bs * bend[k]; }
        accTot += bm; project(tolL, O.altIt, O.altTol);
        if (energyFast() > e0) { for (let k = 0; k < n3; k++) x[k] = xa[k]; accTot += accTot - accB; projectLengths(0, 0); bTrust *= 0.5; if (bTrust < 1e-6) bTrust = 1e-6; nBoostRej++; thrash(nFree < N); }
        else { m += bm; bTrust *= 1.25; if (bTrust > 1) bTrust = 1; }
      }
    }
    let kill = false;
    if (O.boost > 0) {
      spans();
      const on = nFree >= (coolDown > 0 ? 1 : O.freeFrac) * N && nFree > 0; if (boostOn && !on) kill = true; boostOn = on;
      if (coolDown > 0) coolDown--;
    }
    if (guardOn) {
      // dissipativity guard: a substep may not raise the bending energy (momentum is dropped, the substep undone)
      const e1 = energyFast();
      if (e1 > eStep0 * (1 + 3e-7)) {
        for (let k = 0; k < n3; k++) x[k] = xs[k];
        accTot += accTot - accS; projectLengths(0, 0); w.fill(0); nGuard++; guardHit++; thrash(g > 0 && nFree < N);
        if (guardHit > 1) { hScale *= 0.5; if (hScale < 1e-4) hScale = 1e-4; }
        return 0;
      }
      eGuard = e1; guardHit = 0; if (hScale < 1) { hScale *= 1.5; if (hScale > 1) hScale = 1; }
    }
    if (kill) w.fill(0); else for (let k = 0; k < n3; k++) w[k] = x[k] - xs[k];
    return m;
  }
  // sum of theta^2 (or 2(1-cos)) from the current unit tangents; series for small angles (no acos in the hot path)
  function energyFast() {
    let E = 0; const t2 = O.form === 'theta2';
    for (let i = 0; i < N; i++) {
      const a = 3 * i, b = i === 0 ? n3 - 3 : a - 3;
      const y = 1 - (tng[a] * tng[b] + tng[a + 1] * tng[b + 1] + tng[a + 2] * tng[b + 2]);
      if (!t2) E += 2 * y * mul[i];
      else if (y < 0.3) E += mul[i] * y * (2 + y * (0.3333333333333333 + y * (0.08888888888888889 + y * (0.02857142857142857 + y * (0.010158730158730159 + y * (0.003848003848003848 + y * 0.0015223665223665224))))));
      else { const th = Math.acos(y > 2 ? -1 : 1 - y); E += mul[i] * th * th; }
    }
    return E;
  }
  // alternate contact sweeps (frictionless, local) and exact length projections until the contacts are satisfied
  // remove the rigid translation and rotation from a displacement field v (rotation about the centroid of the vertices)
  function noSpin(v) {
    let cx = 0, cy = 0, cz = 0;
    for (let a = 0; a < n3; a += 3) { cx += x[a]; cy += x[a + 1]; cz += x[a + 2]; }
    cx /= N; cy /= N; cz /= N;
    let mx = 0, my = 0, mz = 0;
    for (let a = 0; a < n3; a += 3) { mx += v[a]; my += v[a + 1]; mz += v[a + 2]; }
    mx /= N; my /= N; mz /= N;
    let lx = 0, ly = 0, lz = 0, ixx = 0, iyy = 0, izz = 0, ixy = 0, ixz = 0, iyz = 0;
    for (let a = 0; a < n3; a += 3) {
      const rx = x[a] - cx, ry = x[a + 1] - cy, rz = x[a + 2] - cz, vx = (v[a] -= mx), vy = (v[a + 1] -= my), vz = (v[a + 2] -= mz);
      lx += ry * vz - rz * vy; ly += rz * vx - rx * vz; lz += rx * vy - ry * vx;
      ixx += ry * ry + rz * rz; iyy += rx * rx + rz * rz; izz += rx * rx + ry * ry; ixy -= rx * ry; ixz -= rx * rz; iyz -= ry * rz;
    }
    const reg = 1e-9 * (ixx + iyy + izz) + 1e-300; ixx += reg; iyy += reg; izz += reg;
    const c00 = iyy * izz - iyz * iyz, c01 = ixz * iyz - ixy * izz, c02 = ixy * iyz - ixz * iyy;
    const det = ixx * c00 + ixy * c01 + ixz * c02; if (!(Math.abs(det) > 0)) return;
    const c11 = ixx * izz - ixz * ixz, c12 = ixy * ixz - ixx * iyz, c22 = ixx * iyy - ixy * ixy;
    const ox = (c00 * lx + c01 * ly + c02 * lz) / det, oy = (c01 * lx + c11 * ly + c12 * lz) / det, oz = (c02 * lx + c12 * ly + c22 * lz) / det;
    for (let a = 0; a < n3; a += 3) {
      const rx = x[a] - cx, ry = x[a + 1] - cy, rz = x[a + 2] - cz;
      v[a] -= oy * rz - oz * ry; v[a + 1] -= oz * rx - ox * rz; v[a + 2] -= ox * ry - oy * rx;
    }
  }
  // stiff joints (stiffMul > 1): the stiffness above 1 is an XPBD compliant constraint C = x[i-1] - 2x[i] + x[i+1] = 0
  // with compliance 1/((mul-1) h^2), multipliers accumulated over the sweeps of one projection
  let nStiff = 0, stiffI = new Int32Array(16), stiffL = new Float64Array(48), hStiff = 0.2;
  function stiffPass(first) {
    let pm = 0; const h2 = hStiff * hStiff;
    for (let k = 0; k < nStiff; k++) {
      const i = stiffI[k], a = 3 * i, p = i === 0 ? n3 - 3 : a - 3, q = i + 1 === N ? 0 : a + 3, al = 1 / ((mul[i] - 1) * h2), dn = 1 / (6 + al);
      for (let c = 0; c < 3; c++) {
        const lam0 = first ? 0 : stiffL[3 * k + c], dl = -((x[p + c] - 2 * x[a + c] + x[q + c]) + al * lam0) * dn;
        stiffL[3 * k + c] = lam0 + dl; x[p + c] += dl; x[q + c] += dl; x[a + c] -= 2 * dl; const m = dl < 0 ? -2 * dl : 2 * dl; if (m > pm) pm = m;
      }
    }
    accTot += 3 * pm;
  }
  // Frictionless KKT residual of the current shape in the lab unit (ring force (2 pi/N)^3/L0): the bending force
  // projected on the cone of admissible velocities {edge lengths kept, active contacts not closing}. Dual block
  // iteration: exact projection on the lengths (one tridiagonal factorisation), projected Gauss-Seidel with
  // accumulated non-negative multipliers on the contacts (pairs closer than s_req (1 + actTol), like lab.kkt).
  let rcCap = 256, rcN = 0, rcI = new Int32Array(4 * rcCap), rcW = new Float64Array(4 * rcCap), rcNrm = new Float64Array(3 * rcCap), rcLam = new Float64Array(rcCap), rcSrc = new Int32Array(rcCap);
  function rcPush(i0, i1, j0, j1, w0, w1, w2, w3, nx, ny, nz) {
    if (rcN === rcCap) { rcCap *= 2; const a = new Int32Array(4 * rcCap), b = new Float64Array(4 * rcCap), c = new Float64Array(3 * rcCap); const d = new Int32Array(rcCap); a.set(rcI); b.set(rcW); c.set(rcNrm); d.set(rcSrc); rcI = a; rcW = b; rcNrm = c; rcSrc = d; rcLam = new Float64Array(rcCap); }
    const k = 4 * rcN; rcI[k] = i0; rcI[k + 1] = i1; rcI[k + 2] = j0; rcI[k + 3] = j1; rcW[k] = w0; rcW[k + 1] = w1; rcW[k + 2] = w2; rcW[k + 3] = w3;
    rcNrm[3 * rcN] = nx; rcNrm[3 * rcN + 1] = ny; rcNrm[3 * rcN + 2] = nz; rcN++;
  }
  function linLen(v, fden) {                            // v <- v - J'(JJ')^-1 J v with the current tangents
    for (let i = 0; i < N; i++) { const a = 3 * i, b = i + 1 === N ? 0 : a + 3; mu[i] = tng[a] * (v[b] - v[a]) + tng[a + 1] * (v[b + 1] - v[a + 1]) + tng[a + 2] * (v[b + 2] - v[a + 2]); }
    cycSolve(N, mu, 0, 1, 2, offL, cpL, ipL, zL, fden);
    for (let i = 0; i < N; i++) {
      const a = 3 * i, pi = i === 0 ? N - 1 : i - 1, b = 3 * pi, m0 = mu[pi], m1 = mu[i];
      v[a] -= tng[b] * m0 - tng[a] * m1; v[a + 1] -= tng[b + 1] * m0 - tng[a + 1] * m1; v[a + 2] -= tng[b + 2] * m0 - tng[a + 2] * m1;
    }
  }
  function residual() {
    const v = bend, s = sEff, far = HALF_PI * s, tolA = 1 + O.actTol;
    for (let i = 0; i < N; i++) {
      const a = 3 * i, p = i === 0 ? n3 - 3 : a - 3, q = i + 1 === N ? 0 : a + 3, k = kap[i];
      cc[a] = k * (x[p] - 2 * x[a] + x[q]); cc[a + 1] = k * (x[p + 1] - 2 * x[a + 1] + x[q + 1]); cc[a + 2] = k * (x[p + 2] - 2 * x[a + 2] + x[q + 2]);
    }
    for (let i = 0; i < N; i++) {
      const a = 3 * i, p = i === 0 ? n3 - 3 : a - 3, q = i + 1 === N ? 0 : a + 3;
      v[a] = -(cc[p] - 2 * cc[a] + cc[q]); v[a + 1] = -(cc[p + 1] - 2 * cc[a + 1] + cc[q + 1]); v[a + 2] = -(cc[p + 2] - 2 * cc[a + 2] + cc[q + 2]);
    }
    rcN = 0;
    for (let k = 0; k < nAct; k++) {
      const p = act[k]; if (pD[p] - 2 * (accTot - pA[p]) >= s * tolA) continue;
      const i = pI[p], j = pJ[p], i1 = i + 1 === N ? 0 : i + 1, j1 = j + 1 === N ? 0 : j + 1;
      segSeg(x, i, i1, j, j1);
      const d = Math.sqrt(SS[0]), u = SS[1], t = SS[2]; pD[p] = d; pA[p] = accTot;
      let dl = (j + t) - (i + u); if (dl > N - dl) dl = N - dl;
      const a = dl * L0, sr = a >= far ? s : s * Math.sin(a / s);
      if (d >= sr * tolA || d < 1e-14 * L0) continue;
      rcPush(i, i1, j, j1, -(1 - u), -u, 1 - t, t, SS[3] / d, SS[4] / d, SS[5] / d); rcSrc[rcN - 1] = p;
    }
    for (let k = 0; k < nv; k++) {
      const i = vI[k], j = vJ[k], sr = sqTab[vC[k]], a3 = 3 * i, b3 = 3 * j;
      const dx = x[b3] - x[a3], dy = x[b3 + 1] - x[a3 + 1], dz = x[b3 + 2] - x[a3 + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d >= sr * tolA || d < 1e-14 * L0) continue;
      rcPush(i, i, j, j, -1, 0, 1, 0, dx / d, dy / d, dz / d); rcSrc[rcN - 1] = -1 - k;
    }
    for (let i = 0; i < N; i++) { const a = 3 * i, b = i + 1 === N ? 0 : a + 3; offL[i] = -(tng[a] * tng[b] + tng[a + 1] * tng[b + 1] + tng[a + 2] * tng[b + 2]); }
    const fden = cycFactor(N, dgL, offL, cpL, ipL, zL);
    const unit = 8 * PI * PI * PI * L0 / (2 * N * N * N);
    const f = xa; for (let k = 0; k < n3; k++) f[k] = v[k];
    const gmax = maxNorm(v); resUnit = unit; resG = gmax > unit ? gmax : unit;
    // goal: the rest thresholds (contact-free: restRes ring forces; pushing contacts: restRel of the largest bending force)
    const goalFree = 0.5 * O.restRes * unit, goalPush = 0.5 * O.restRel * resG, goal = goalFree < goalPush ? goalFree : goalPush;
    linLen(v, fden);
    let r = maxNorm(v); resPush = false;
    if (rcN === 0 || r < goal) return r / unit;
    // accelerated projected gradient (FISTA with restart) on the dual: min over lam >= 0 of |P (f + Jc' lam)|^2 / 2
    if (rcY.length < rcCap) { rcY = new Float64Array(rcCap); rcP = new Float64Array(rcCap); rcG = new Float64Array(rcCap); }
    // step 1/L: L = largest eigenvalue of Jc Jc' (power iteration), an upper bound for Jc P Jc'
    for (let c = 0; c < rcN; c++) rcY[c] = 1;
    let Lip = 1;
    for (let it = 0; it < 10; it++) {
      v.fill(0); jcT(v, rcY); jc(v, rcG);
      let nrm = 0; for (let c = 0; c < rcN; c++) nrm += rcG[c] * rcG[c]; nrm = Math.sqrt(nrm); if (!(nrm > 0)) break;
      let ny = 0; for (let c = 0; c < rcN; c++) ny += rcY[c] * rcY[c]; Lip = nrm / Math.sqrt(ny);
      for (let c = 0; c < rcN; c++) rcY[c] = rcG[c] / nrm;
    }
    const alpha = 1 / (1.15 * Lip);
    for (let c = 0; c < rcN; c++) { const l = rcSrc[c] >= 0 ? pLam[rcSrc[c]] : vLam[-1 - rcSrc[c]]; rcLam[c] = l; rcY[c] = l; rcP[c] = l; }   // warm start
    let tk = 1, best = r;
    for (let it = 0; it < O.kktIters; it++) {
      for (let k = 0; k < n3; k++) v[k] = f[k];
      jcT(v, rcY); linLen(v, fden); jc(v, rcG);
      let dot = 0;
      for (let c = 0; c < rcN; c++) { let ln = rcY[c] - alpha * rcG[c]; if (ln < 0) ln = 0; dot += (rcY[c] - ln) * (ln - rcLam[c]); rcP[c] = rcLam[c]; rcLam[c] = ln; }
      if (dot > 0) { tk = 1; for (let c = 0; c < rcN; c++) rcY[c] = rcLam[c]; }          // restart of the momentum
      else { const tn = 0.5 * (1 + Math.sqrt(1 + 4 * tk * tk)), be = (tk - 1) / tn; tk = tn; for (let c = 0; c < rcN; c++) rcY[c] = rcLam[c] + be * (rcLam[c] - rcP[c]); }
      if ((it & 7) === 7) {
        for (let k = 0; k < n3; k++) v[k] = f[k];
        jcT(v, rcLam); linLen(v, fden); r = maxNorm(v); if (r < best) best = r;
        if (best < goal) break;
      }
    }
    let lm = 0; for (let c = 0; c < rcN; c++) if (rcLam[c] > lm) lm = rcLam[c];
    for (let c = 0; c < rcN; c++) { const l = rcLam[c]; if (l > 1e-9 * lm) resPush = true; if (rcSrc[c] >= 0) pLam[rcSrc[c]] = l; else vLam[-1 - rcSrc[c]] = l; }
    return best / unit;
  }
  let resUnit = 1, resG = 1, resPush = false;
  function atRest(res, lim) { return resPush ? res * resUnit <= lim * O.restRel * resG : res <= lim * O.restRes; }
  let rcY = new Float64Array(rcCap), rcP = new Float64Array(rcCap), rcG = new Float64Array(rcCap);
  function maxNorm(v) { let r2 = 0; for (let a = 0; a < n3; a += 3) { const q = v[a] * v[a] + v[a + 1] * v[a + 1] + v[a + 2] * v[a + 2]; if (q > r2) r2 = q; } return Math.sqrt(r2); }
  function jcT(v, lam) {                                // v += Jc' lam
    for (let c = 0; c < rcN; c++) {
      const l = lam[c]; if (l === 0) continue; const k = 4 * c, nx = rcNrm[3 * c] * l, ny = rcNrm[3 * c + 1] * l, nz = rcNrm[3 * c + 2] * l;
      for (let q = 0; q < 4; q++) { const wq = rcW[k + q]; if (wq === 0) continue; const a = 3 * rcI[k + q]; v[a] += wq * nx; v[a + 1] += wq * ny; v[a + 2] += wq * nz; }
    }
  }
  function jc(v, out) {                                 // out = Jc v (relative normal velocities)
    for (let c = 0; c < rcN; c++) {
      const k = 4 * c, nx = rcNrm[3 * c], ny = rcNrm[3 * c + 1], nz = rcNrm[3 * c + 2]; let vn = 0;
      for (let q = 0; q < 4; q++) { const wq = rcW[k + q]; if (wq === 0) continue; const a = 3 * rcI[k + q]; vn += wq * (nx * v[a] + ny * v[a + 1] + nz * v[a + 2]); }
      out[c] = vn;
    }
  }
  function project(tolL, maxIt, tolC) {
    if (nStiff) stiffPass(true);
    projectLengths(3, tolL);
    for (let it = 0; it < maxIt; it++) {
      if (accTot > actHorizon) ensureLists(actMargin);
      const clr = contactPass(false);
      if (nTouch === 0 && !nStiff) break;
      if (nStiff) stiffPass(false);
      projectLengths(3, tolL);
      if (clr > 1 - tolC && !nStiff) break;
    }
  }

  // ---------------- initial thickness
  let actMargin = 2 * O.capL0 * L0;
  function clearAt(s) {                                 // exact clear(x, s) restricted to pairs closer than s_req (>= 1 otherwise)
    const keep = sEff; sEff = s; rampTable(s);
    buildLists(s, 0); mRampBuild = mRamp; refreshActive(0);
    const c = contactPass(true); sEff = keep; listValid = false; return c;
  }
  (function initThickness() {
    let s = Math.min(sTarget, 2 * maxRest), c = clearAt(s);
    if (c >= 1 && s < sTarget) { const s1 = s; s = sTarget; c = clearAt(s); for (let it = 0; it < 40 && c < 0.97; it++) { s = Math.max(s1, 0.98 * s * c); if (s === s1) break; c = clearAt(s); } }
    else for (let it = 0; it < 60 && c < (s === sTarget ? 0.97 : 1); it++) { s = 0.98 * s * c; if (!(s > 1e-9 * L0)) { s = 1e-9 * L0; break; } c = clearAt(s); }
    if (eqAlpha < 1 && s > 0.999 * sTarget) s = 0.999 * sTarget;
    sEff = s; swellDone = sEff >= sTarget; rampTable(sEff);
  })();
  let lastClr = 1, capNow = 0, nSubNow = O.nSub, stallBest = Infinity, stallAt = 0, hold = false, probeAt = 0, probeGrow = false, idleSum = 0, idleN = 0, nStepRej = 0, holdSteps = 0;
  const idleBuf = new Float64Array(240);
  projectLengths(0, 0); info.E = bendCoef(); info.sEff = sEff;

  function step() {
    if (done) { info.moved = 0; info.movedMean = 0; return info; }
    stepNo++;
    const sPrev = sEff;
    let probing = false;
    if (sEff < sTarget && hold) {                        // jammed so far: settle first, then probe the growth once more
      if (probeGrow || stepNo % 10 === 0) { probing = probeGrow; probeGrow = false; sEff = Math.min(sTarget, sEff * (1 + 2e-3)); }
    } else if (sEff < sTarget && lastClr >= 1 - 2e-3) {
      let gm = 0.25 * L0 / sEff; if (gm < O.grow) gm = O.grow; else if (gm > O.growThin) gm = O.growThin;
      const g = (grow < gm ? grow : gm) * trust;
      sEff = Math.min(sTarget, sEff * (1 + g));
      if (eqAlpha < 1 && sEff > 0.999 * sTarget) sEff = Math.max(sPrev, 0.999 * sTarget);   // the last bit after the edges are equal
    }
    const sTry = sEff;
    if (needRebuild()) { buildLists(sEff, skinFor(sEff)); mRampBuild = mRamp; }
    refreshActive(actMargin);
    const dMin0 = dMinLB;
    let cap = O.capL0 * L0; if (O.capFar * dMin0 < cap) cap = O.capFar * dMin0; cap *= trust; capNow = cap;
    if (eqAlpha < 1) {                                   // edge equalisation: rest lengths move towards L0
      let dev = 0; for (let i = 0; i < N; i++) { const d = Math.abs(L0 - rest0[i]); if (d > dev) dev = d; }
      let da = 1 / O.eqSteps; if (da * dev > 0.4 * cap) da = 0.4 * cap / dev;
      eqAlpha += da; if (eqAlpha > 1 - 1e-12) eqAlpha = 1;
      maxRest = 0; for (let i = 0; i < N; i++) { const r = eqAlpha === 1 ? L0 : rest0[i] + (L0 - rest0[i]) * eqAlpha; rest[i] = r; if (r > maxRest) maxRest = r; }
    }
    xb.set(x); wb.set(w);
    let used = 0, nsub = 0, dt = 0;
    guardOn = (swellDone || hold) && sTry === sPrev && eqAlpha === 1 && lastClr >= (hold ? 1 - 1e-4 : 1 - 1e-5) && !hasMul;
    if (guardOn) eStep0 = eGuard = energyFast();
    const stepGuard = swellDone && sTry === sPrev && eqAlpha === 1 && !hasMul, eStepX = info.E;
    const nsMax = hasMul ? O.nSub : nSubNow;
    while (nsub < nsMax && used < 0.75 * cap) { used += substep(cap - used); nsub++; dt += hLast; }
    projectLengths(4, 1e-11 * L0);
    if (accTot > actHorizon) ensureLists(actMargin);
    let clr = contactPass(true); const nCont = nTouch;
    if (clr < 1 - 1e-7 && clr > 0.9) {                   // finish the contact projection
      for (let it = 0; it < (sTry >= sTarget && sTry > sPrev ? 12 : 3) && clr < 1 - 1e-7; it++) { project(1e-12 * L0, 12, 1e-9); projectLengths(4, 1e-11 * L0); if (accTot > actHorizon) ensureLists(actMargin); clr = contactPass(true); }
    }
    let mv2 = 0, mean = 0, bad = false;
    for (let i = 0; i < N; i++) {
      const a = 3 * i, dx = x[a] - xb[a], dy = x[a + 1] - xb[a + 1], dz = x[a + 2] - xb[a + 2], r = dx * dx + dy * dy + dz * dz;
      if (!(r < Infinity)) bad = true; if (r > mv2) mv2 = r; mean += Math.sqrt(r);
    }
    const moved = Math.sqrt(mv2); mean /= N;
    let hard = 0.55 * L0; if (0.49 * dMin0 < hard) hard = 0.49 * dMin0;
    // swelling step that could not make all the room: keep the part of the growth that the contacts did allow
    let growFail = false;
    if (sTry > sPrev && clr < (sTry >= sTarget ? 1 - 1e-6 : 1 - 1e-4)) {
      let sOk = sTry; if (clr >= 1 - 1e-4) clr = 1 - 1.0001e-4;
      for (let it = 0; it < 4 && clr < 1 - 1e-4; it++) { sOk *= 0.9999 * clr; if (sOk <= sPrev) break; sEff = sOk; rampTable(sEff); clr = contactPass(true); }
      if (sOk <= sPrev || clr < 1 - 1e-4) { growFail = true; sEff = sTry; rampTable(sEff); }
      else {
        if (hold && sOk > sPrev * (1 + 1e-4)) holdSteps = 0;
        if (sOk - sPrev < 0.25 * (sTry - sPrev)) { grow *= 0.5; if (grow < 1e-6) grow = 1e-6; if (grow < 2e-3 && !hold) { hold = true; restCount = 0; stallAt = stepNo; } }
      }
    }
    const sGot = sEff;
    if (growFail) {
      grow *= 0.5; if (grow < 1e-6) grow = 1e-6;
      if (probing) { x.set(xb); w.fill(0); sEff = sPrev; rampTable(sEff); accTot += moved; projectLengths(0, 0); done = true; reason = 'jammed'; info.step = stepNo; info.moved = 0; info.movedMean = 0; info.done = true; info.reason = reason; info.sEff = sEff; return info; }
      if (grow < 2e-3) { hold = true; restCount = 0; stallBest = Infinity; stallAt = stepNo; }
    }
    if (bad || growFail || (clr < 0.9 && clr < lastClr - 0.01) || moved > hard) {             // reject: restore, kill momentum, shrink the trust factor
      x.set(xb); w.fill(0); sEff = sPrev; rampTable(sEff); if (!growFail) { grow *= 0.5; trust *= 0.5; if (trust < 1e-9) trust = 1e-9; }
      accTot += bad ? 1e300 : moved; if (bad) listValid = false;
      projectLengths(0, 0); if (!bad) { if (needRebuild()) { buildLists(sEff, skinFor(sEff)); mRampBuild = mRamp; } refreshActive(actMargin); lastClr = contactPass(true); }
      info.rej++; info.step = stepNo; info.moved = 0; info.movedMean = 0; info.sub = nsub; info.dt = 0;
      return info;
    }
    const E = bendCoef();
    if (stepGuard && lastClr >= 1 - 1e-5 && E > eStepX * (1 + 5e-7) && nStepRej < 8) {   // G4: no step may raise the energy
      x.set(xb); w.fill(0); accTot += moved; projectLengths(0, 0); bendCoef(); nStepRej++; nGuard++; hScale *= 0.5; if (hScale < 1e-3) hScale = 1e-3;
      info.step = stepNo; info.moved = 0; info.movedMean = 0; info.sub = nsub; info.dt = 0; return info;
    }
    nStepRej = 0;
    trust = trust * 1.5; if (trust > 1) trust = 1;
    lastClr = clr;
    if (sGot >= sTry && sTry > sPrev) { grow *= 1.3; if (grow > O.growThin) grow = O.growThin; if (hold) { hold = false; grow = 4e-3; holdSteps = 0; } }
    if (!swellDone && sEff >= sTarget) { swellDone = true; w.fill(0); }
    // rest
    // rest: the realised force displacement of the last substep is the projected bending force; in the lab unit
    // (ring force theta^3/L0) the residual is res = 2 eMax N^3 / (8 pi^3 L0)
    const res = 2 * eMax * N * N * N / (8 * PI * PI * PI * L0);
    const slow = res < O.restRes && nsub > 0 && moved < 0.25 * cap;
    restCount = slow ? restCount + 1 : 0;
    const nsCap = idleN > 40 && idleSum < 4e-4 * L0 * Math.min(idleN, idleBuf.length) ? 4 * O.nSubMax : O.nSubMax;
    if (mean < 3e-4 * L0 && moved < 0.2 * cap) { nSubNow *= 2; if (nSubNow > nsCap) nSubNow = nsCap; }
    else if (moved > 0.5 * cap && nSubNow > O.nSub) nSubNow = nSubNow >> 1;
    info.res = res;
    // G7 mirror: the mean of the largest displacement over the last idleWin steps
    idleSum += moved - idleBuf[stepNo % idleBuf.length]; idleBuf[stepNo % idleBuf.length] = moved; idleN++;
    const idle = idleN >= idleBuf.length && idleSum < 1.3e-4 * L0 * idleBuf.length;
    const settled = eqAlpha === 1 && lastClr >= 0.999 && (sEff >= sTarget || hold) && !hasMul;
    if (hold) { if (++holdSteps > O.holdSteps && lastClr >= 0.999) { done = true; reason = 'jammed'; w.fill(0); } } else holdSteps = 0;
    // rest is confirmed by the frictionless KKT residual of the current shape (residual(), nothing is moved)
    if (!done && settled && (restCount >= O.restSteps || idle || (moved < 2e-3 * L0 && stepNo - probeAt >= 8))) {
      probeAt = stepNo;
      const res2 = residual(); info.res = res2;
      if (atRest(res2, 1) || idle) {
        w.fill(0);
        if (sEff >= sTarget) { done = true; reason = atRest(res2, 2) ? 'equilibrium' : 'stalled'; }
        else if (probing || idle) { done = true; reason = 'jammed'; }
        else probeGrow = true;                            // settled below the target: the next step probes the growth
      } else restCount = 0;
    }
    info.step = stepNo; info.moved = moved; info.movedMean = mean; info.sEff = sEff; info.E = E; info.contacts = nCont;
    info.dt = dt; info.done = done; info.reason = reason; info.dFar = dMinLB; info.sub = nsub; info.boostRej = nBoostRej; info.bTrust = bTrust; info.guard = nGuard; info.cool = coolDown; info.boostOn = boostOn; info.nFree = nFree;
    return info;
  }

  const rod = {
    N: N, L0: L0, energyForm: O.form, x: x, info: info, step: step,
    get sTarget() { return sTarget; }, get sEff() { return sEff; }, get done() { return done; }, get reason() { return reason; },
    kktResidual: function () { if (needRebuild()) { buildLists(sEff, skinFor(sEff)); mRampBuild = mRamp; } refreshActive(actMargin); projectLengths(0, 0); bendCoef(); const r = residual(); return { res: r, nActive: rcN }; },
    setStiffMul: function (arr) {
      hasMul = false; nStiff = 0;
      for (let i = 0; i < N; i++) {
        let m = arr ? +arr[i] : 1; if (!(m >= 0)) m = 0; mul[i] = m; if (m !== 1) hasMul = true;
        if (m > 1) { if (nStiff === stiffI.length) { const a = new Int32Array(2 * nStiff), b = new Float64Array(6 * nStiff); a.set(stiffI); stiffI = a; stiffL = b; } stiffI[nStiff++] = i; }
      }
      w.fill(0); stallBest = Infinity;
      bendCoef(); done = false; reason = ''; restCount = 0; info.done = false; info.reason = ''; stallAt = stepNo;
    },
    setTarget: function (s) {
      sTarget = +s; if (sEff > sTarget) { sEff = sTarget; rampTable(sEff); }
      swellDone = sEff >= sTarget; done = false; reason = ''; restCount = 0; info.done = false; info.reason = ''; info.sEff = sEff; stallBest = Infinity; stallAt = stepNo; grow = O.grow; hold = false;
    }
  };
  // unequal input edges: the equalisation (constrained dynamics with moving rest lengths, see step) runs here, so
  // that the first visible step already has equal edges
  if (eqAlpha < 1) {
    for (let k = 0; k < O.eqPre && eqAlpha < 1; k++) step();
    stepNo = 0; info.step = 0; info.rej = 0; idleN = 0; idleSum = 0; idleBuf.fill(0); probeAt = 0; stallAt = 0; restCount = 0;
  }
  if (cfg.stiffMul) rod.setStiffMul(cfg.stiffMul);
  return rod;
}
return makeRod;
})();
if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'xpbd', makeRod: makeRod };
