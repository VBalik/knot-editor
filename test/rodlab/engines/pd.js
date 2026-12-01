// rodlab engine "pd" — elastic inextensible frictionless rope; displacement-controlled implicit (backward Euler) steps.
// Coupled step: bending + edge lengths by a direct cyclic banded LDL^T of the KKT matrix (4 unknowns per vertex),
// contacts by ADMM (local half-space projections, global solves with the same factor). See pd.NOTES.md.
const makeRod = (function () {
'use strict';
const PI = Math.PI, HPI = Math.PI / 2, SQ3 = Math.sqrt(3);
const DEF = {
  cap: 0.4,          // trust radius cap, units of L0
  capPair: 0.36,     // trust radius cap, units of the smallest distance between non-adjacent pieces (< 0.5: no tunnelling)
  pushK: 1.0,        // a violated pair is opened by at most pushK*delta per step (each strand moves half of it)
  swell: 0.35,       // largest relative growth of the working clearance per accepted step
  dt0: 1e-2, dtMax: 1e13,
  slackK: 2.6,       // contact candidates: gap < slackK * delta
  actK: 0.5,         // candidates enter the solve when gap < actK*delta (or they carry a force already)
  admm: 6,           // ADMM iterations per solve (max)
  mDirect: -1,       // up to this many contact candidates the contact problem is solved directly (Schur complement + LCP);
                     // -1: by cost, max(12, min(48, 12000/N))
  mDirectBig: -1,    // ... and up to this many when the ADMM steps of an endgame are rejected for energy; -1: max(48, min(400, 64000/N))
  actKd: 0.2,        // activation band (units of delta) when the direct contact solve is in use
  warm: 1,           // ADMM starts from the displacement field of the previous accepted step
  aa: 5,             // Anderson acceleration depth of the ADMM iteration (0: plain ADMM with over-relaxation), <= 8
  relax: 1.6,        // ADMM over-relaxation
  proj: 3,           // position-level clean-up sweeps of residual contact violations per trial
  rhoK: 10,          // ADMM penalty in units of the point stiffness of the rod at the current dt
  soc: 2,            // second-order correction rounds per trial (nonlinear contact error fed back into the solve)
  eqRate: 0.7,       // edge equalisation may use this fraction of delta per step
  tries: 6,          // trial steps per step() before giving up (delta is halved after each failure)
  relTol: 4e-4,      // rest with contacts: residual below relTol * (largest bending force of the shape)
  restTolFree: 0.003, // ... the same when no contact carries force
  restTol: 0.02,     // rest: max KKT force residual, units of the ring force (2*pi/N)^3/L0
  certEvery: 5,      // the rest certificate is tried at most every certEvery steps (only when a step struggled or barely moved)
  restGap: 3e-3,     // rest test: contacts with a relative gap below this count as closed
  accTol: 5e-4,      // accepted relative clearance deficit
  cgeo: 0,           // contact rotation stiffness in the step matrix (experimental; 0: off)
  geo: 1,            // geometric (tension) stiffness of the edge constraints in the step matrix
  admmTol: 2e-3,     // ADMM stops when the multipliers move less than admmTol*delta
  creepTol: 1e-4,    // 'no progress': relative energy decrease below this within stallWin steps
  stallWin: 120      // length of the progress window, steps
};

// closest points of segments [a0,a1], [b0,b1] (offsets into X) -> SS = [d^2, u, v]
const SS = new Float64Array(3);
function segSeg(X, a0, a1, b0, b1) {
  const px = X[a0], py = X[a0 + 1], pz = X[a0 + 2], ux = X[a1] - px, uy = X[a1 + 1] - py, uz = X[a1 + 2] - pz;
  const qx = X[b0], qy = X[b0 + 1], qz = X[b0 + 2], vx = X[b1] - qx, vy = X[b1 + 1] - qy, vz = X[b1 + 2] - qz;
  const rx = px - qx, ry = py - qy, rz = pz - qz;
  const a = ux * ux + uy * uy + uz * uz, e = vx * vx + vy * vy + vz * vz, f = vx * rx + vy * ry + vz * rz;
  let s = 0, t = 0;
  if (a > 1e-300 && e > 1e-300) {
    const c = ux * rx + uy * ry + uz * rz, b = ux * vx + uy * vy + uz * vz, den = a * e - b * b;
    if (den > 1e-12 * a * e) { s = (b * f - c * e) / den; s = s < 0 ? 0 : s > 1 ? 1 : s; }
    t = (b * s + f) / e;
    if (t < 0) { t = 0; s = -c / a; s = s < 0 ? 0 : s > 1 ? 1 : s; }
    else if (t > 1) { t = 1; s = (b - c) / a; s = s < 0 ? 0 : s > 1 ? 1 : s; }
  } else if (e > 1e-300) { t = f / e; t = t < 0 ? 0 : t > 1 ? 1 : t; }
  else if (a > 1e-300) { s = -(ux * rx + uy * ry + uz * rz) / a; s = s < 0 ? 0 : s > 1 ? 1 : s; }
  const wx = rx + s * ux - t * vx, wy = ry + s * uy - t * vy, wz = rz + s * uz - t * vz;
  SS[0] = wx * wx + wy * wy + wz * wz; SS[1] = s; SS[2] = t;
}
// required distance for two points a apart along the rope
function sReq(a, s) { const t = a / s; return t >= HPI ? s : s * Math.sin(t); }
// thickness of a pair: Infinity for d >= a; d for d <= 2a/pi; otherwise the root of s*sin(a/s) = d
function tauPair(d, a) {
  if (!(d < a)) return Infinity;
  if (d <= 2 * a / PI) return d;
  const r = d / a; let lo = 0, hi = HPI;
  for (let k = 0; k < 50; k++) { const m = 0.5 * (lo + hi); if (Math.sin(m) > r * m) lo = m; else hi = m; }
  return a / hi;
}
// Cyclic banded symmetric quasi-definite solver. Unknowns: vertex i -> (dx, dy, dz, lambda_i), n = 4N; couplings only
// between vertices at cyclic index distance <= 2 (scalar half-bandwidth 8). Vertices N-2, N-1 are a dense border, so
// the wrap-around needs no pivoting: M = [[B, F^T], [F, C]], B = L D L^T (banded), border rows W = F L^-T D^-1.
function makeBand(N) {
  const n = 4 * N, n1 = n - 8;
  const Mb = new Float64Array(9 * n1), Fb = new Float64Array(8 * n1), Cb = new Float64Array(64), iD = new Float64Array(n1);
  const V = new Float64Array(9), yb = new Float64Array(8);
  const S = { n: n, n1: n1, Mb: Mb, Fb: Fb, Cb: Cb, bad: 0 };
  S.clear = function () { Mb.fill(0); Fb.fill(0); Cb.fill(0); };
  S.add = function (g1, g2, v) {
    let r = g1, c = g2; if (r < c) { r = g2; c = g1; }
    if (r < n1) Mb[r * 9 + r - c] += v; else if (c < n1) Fb[c * 8 + r - n1] += v; else Cb[(r - n1) * 8 + c - n1] += v;
  };
  // factor in place; S.bad = number of pivots with the wrong sign (lambda rows must be negative, the others positive)
  S.factor = function () {
    let bad = 0;
    for (let r = 0; r < n1; r++) {
      const rb = r * 9, km = r > 8 ? r - 8 : 0, nk = r - km;
      for (let q = 0; q < nk; q++) {
        const k = km + q, kb = k * 9 + k - km; let s = Mb[rb + r - k];
        for (let m = 0; m < q; m++) s -= V[m] * Mb[kb - m];
        V[q] = s;
      }
      let d = Mb[rb];
      for (let q = 0; q < nk; q++) { const v = V[q], l = v * iD[km + q]; d -= l * v; Mb[rb + nk - q] = l; }
      if ((r & 3) === 3) { if (!(d < -1e-300)) { bad++; d = -1e-12; } } else if (!(d > 1e-300)) { bad++; d = 1e-12; }
      Mb[rb] = d; iD[r] = 1 / d;
    }
    for (let k = 0; k < n1; k++) {
      const kb = k * 9, k8 = k * 8, km = k > 8 ? k - 8 : 0;
      let f0 = Fb[k8], f1 = Fb[k8 + 1], f2 = Fb[k8 + 2], f3 = Fb[k8 + 3], f4 = Fb[k8 + 4], f5 = Fb[k8 + 5], f6 = Fb[k8 + 6], f7 = Fb[k8 + 7];
      for (let m = km; m < k; m++) {
        const l = Mb[kb + k - m]; if (l === 0) continue; const m8 = m * 8;
        f0 -= l * Fb[m8]; f1 -= l * Fb[m8 + 1]; f2 -= l * Fb[m8 + 2]; f3 -= l * Fb[m8 + 3];
        f4 -= l * Fb[m8 + 4]; f5 -= l * Fb[m8 + 5]; f6 -= l * Fb[m8 + 6]; f7 -= l * Fb[m8 + 7];
      }
      Fb[k8] = f0; Fb[k8 + 1] = f1; Fb[k8 + 2] = f2; Fb[k8 + 3] = f3; Fb[k8 + 4] = f4; Fb[k8 + 5] = f5; Fb[k8 + 6] = f6; Fb[k8 + 7] = f7;
      const id = iD[k];
      for (let b = 0; b < 8; b++) { const w = Fb[k8 + b] * id; if (w === 0) continue; const cb = b * 8; for (let c = 0; c <= b; c++) Cb[cb + c] -= w * Fb[k8 + c]; }
    }
    for (let j = 0; j < 8; j++) {            // dense LDL^T of the corner (lower triangle, in place)
      for (let k = 0; k < j; k++) { let s = Cb[j * 8 + k]; for (let m = 0; m < k; m++) s -= V[m] * Cb[k * 8 + m]; V[k] = s; }
      let d = Cb[j * 9];
      for (let k = 0; k < j; k++) { const l = V[k] / Cb[k * 9]; d -= l * V[k]; Cb[j * 8 + k] = l; }
      if ((j & 3) === 3) { if (!(d < -1e-300)) { bad++; d = -1e-12; } } else if (!(d > 1e-300)) { bad++; d = 1e-12; }
      Cb[j * 9] = d;
    }
    S.bad = bad; return bad;
  };
  // solve M x = b in place
  S.solve = function (b) {
    for (let r = 1; r < n1; r++) {
      const rb = r * 9 + r, km = r > 8 ? r - 8 : 0; let s = b[r];
      for (let m = km; m < r; m++) s -= Mb[rb - m] * b[m];
      b[r] = s;
    }
    let y0 = b[n1], y1 = b[n1 + 1], y2 = b[n1 + 2], y3 = b[n1 + 3], y4 = b[n1 + 4], y5 = b[n1 + 5], y6 = b[n1 + 6], y7 = b[n1 + 7];
    for (let k = 0; k < n1; k++) {
      const z = b[k] * iD[k], k8 = k * 8; b[k] = z;
      y0 -= Fb[k8] * z; y1 -= Fb[k8 + 1] * z; y2 -= Fb[k8 + 2] * z; y3 -= Fb[k8 + 3] * z;
      y4 -= Fb[k8 + 4] * z; y5 -= Fb[k8 + 5] * z; y6 -= Fb[k8 + 6] * z; y7 -= Fb[k8 + 7] * z;
    }
    yb[0] = y0; yb[1] = y1; yb[2] = y2; yb[3] = y3; yb[4] = y4; yb[5] = y5; yb[6] = y6; yb[7] = y7;
    for (let j = 1; j < 8; j++) { let s = yb[j]; for (let k = 0; k < j; k++) s -= Cb[j * 8 + k] * yb[k]; yb[j] = s; }
    for (let j = 0; j < 8; j++) yb[j] /= Cb[j * 9];
    for (let j = 6; j >= 0; j--) { let s = yb[j]; for (let k = j + 1; k < 8; k++) s -= Cb[k * 8 + j] * yb[k]; yb[j] = s; }
    y0 = yb[0]; y1 = yb[1]; y2 = yb[2]; y3 = yb[3]; y4 = yb[4]; y5 = yb[5]; y6 = yb[6]; y7 = yb[7];
    for (let j = 0; j < 8; j++) b[n1 + j] = yb[j];
    for (let k = n1 - 1; k >= 0; k--) {
      const k8 = k * 8;
      let s = b[k] - iD[k] * (Fb[k8] * y0 + Fb[k8 + 1] * y1 + Fb[k8 + 2] * y2 + Fb[k8 + 3] * y3 + Fb[k8 + 4] * y4 + Fb[k8 + 5] * y5 + Fb[k8 + 6] * y6 + Fb[k8 + 7] * y7);
      const re = k + 8 < n1 ? k + 8 : n1 - 1;
      for (let r = k + 1; r <= re; r++) s -= Mb[r * 9 + r - k] * b[r];
      b[k] = s;
    }
  };
  return S;
}
function makeRod(cfg) {
  const o = Object.assign({}, DEF, cfg.opts || {});
  if (o.mDirectBig < 0) o.mDirectBig = Math.max(48, Math.min(400, Math.floor(64000 / (cfg.x.length / (typeof cfg.x[0] === 'number' ? 3 : 1)))));
  if (o.mDirect < 0) o.mDirect = Math.max(12, Math.min(48, Math.floor(12000 / (cfg.x.length / (typeof cfg.x[0] === 'number' ? 3 : 1)))));
  // ------------------------------------------------------------------ input, units, equalisation
  let xin = cfg.x;
  if (!(xin instanceof Float64Array)) {
    if (xin.length && typeof xin[0] !== 'number') { const f = new Float64Array(3 * xin.length); for (let i = 0; i < xin.length; i++) { const p = xin[i]; if (p.length !== undefined) { f[3 * i] = p[0]; f[3 * i + 1] = p[1]; f[3 * i + 2] = p[2] || 0; } else { f[3 * i] = p.x; f[3 * i + 1] = p.y; f[3 * i + 2] = p.z || 0; } } xin = f; }
    else xin = Float64Array.from(xin);
  }
  const N = (xin.length / 3) | 0, N3 = 3 * N;
  if (N < 12) throw new Error('rod: at least 12 vertices required');
  const c0 = [0, 0, 0];
  for (let i = 0; i < N; i++) { c0[0] += xin[3 * i] / N; c0[1] += xin[3 * i + 1] / N; c0[2] += xin[3 * i + 2] / N; }
  const X = new Float64Array(N3), Xn = new Float64Array(N3), DX = new Float64Array(N3), G = new Float64Array(N3), TG = new Float64Array(N3);
  const LEN = new Float64Array(N), LAM = new Float64Array(N), D2 = new Float64Array(N3), RES = new Float64Array(N3);
  const MUL = new Float64Array(N).fill(1), Kd = new Float64Array(N), K1 = new Float64Array(N), K2 = new Float64Array(N);
  const xw = new Float64Array(N3);                         // world coordinates (rod.x)
  let L0 = 1, eqOn = false;
  const LT = new Float64Array(N).fill(1);                  // edge length targets of the current trial (1 after equalisation)
  (function init() {
    let per = 0, mn = Infinity, mx = 0;
    for (let i = 0; i < N; i++) { const j = (i + 1) % N, d = Math.hypot(xin[3 * j] - xin[3 * i], xin[3 * j + 1] - xin[3 * i + 1], xin[3 * j + 2] - xin[3 * i + 2]); per += d; if (d < mn) mn = d; if (d > mx) mx = d; }
    const src = xin; eqOn = mx - mn > 1e-6 * (per / N);
    L0 = per / N;
    for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) X[3 * i + c] = (src[3 * i + c] - c0[c]) / L0;
  })();
  const band = makeBand(N), RH = new Float64Array(4 * N), R0 = new Float64Array(4 * N);
  let sT = cfg.sTarget / L0;                               // all lengths below are in units of L0
  const Fring = Math.pow(2 * PI / N, 3);
  function toWorld() { for (let i = 0; i < N; i++) { xw[3 * i] = c0[0] + L0 * X[3 * i]; xw[3 * i + 1] = c0[1] + L0 * X[3 * i + 1]; xw[3 * i + 2] = c0[2] + L0 * X[3 * i + 2]; } }
  function setMul(arr) {
    for (let i = 0; i < N; i++) MUL[i] = arr ? Math.max(0, +arr[i]) : 1;
    for (let i = 0; i < N; i++) { const a = MUL[(i + N - 1) % N], b = MUL[i], c = MUL[(i + 1) % N]; Kd[i] = 2 * (a + 4 * b + c); K1[i] = -4 * (b + c); K2[i] = 2 * c; }
  }
  setMul(cfg.stiffMul || null);
  let mulUni0 = true, mulSum0 = 0; for (let i = 0; i < N; i++) { mulSum0 += MUL[i]; if (MUL[i] !== 1) mulUni0 = false; }
  // bending energy sum m_i |x_{i-1} - 2 x_i + x_{i+1}|^2 ( = sum m_i 2(1 - cos theta_i) for unit edges)
  function energy(A) {
    let e = 0, pa = 3 * (N - 1), pb = 0;
    for (let i = 0; i < N; i++) { const c = 3 * i, n = i + 1 < N ? c + 3 : 0; const a0 = A[pa] - 2 * A[c] + A[n], a1 = A[pa + 1] - 2 * A[c + 1] + A[n + 1], a2 = A[pa + 2] - 2 * A[c + 2] + A[n + 2]; e += MUL[i] * (a0 * a0 + a1 * a1 + a2 * a2); pa = c; }
    return e;
  }
  function theta2(A) {
    let e = 0, p = 3 * (N - 1);
    for (let i = 0; i < N; i++) { const c = 3 * i, n = i + 1 < N ? c + 3 : 0; const ax = A[c] - A[p], ay = A[c + 1] - A[p + 1], az = A[c + 2] - A[p + 2], bx = A[n] - A[c], by = A[n + 1] - A[c + 1], bz = A[n + 2] - A[c + 2];
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, th = Math.atan2(Math.sqrt(cx * cx + cy * cy + cz * cz), ax * bx + ay * by + az * bz); e += th * th; p = c; }
    return e;
  }
  // gradient G = K x, tangents, lengths at X; gMax = largest bending force
  let gMax = 0;
  function gradient() {
    let p = 3 * (N - 1);
    for (let i = 0; i < N; i++) { const c = 3 * i, n = i + 1 < N ? c + 3 : 0, m = MUL[i]; D2[c] = m * (X[p] - 2 * X[c] + X[n]); D2[c + 1] = m * (X[p + 1] - 2 * X[c + 1] + X[n + 1]); D2[c + 2] = m * (X[p + 2] - 2 * X[c + 2] + X[n + 2]);
      const ex = X[n] - X[c], ey = X[n + 1] - X[c + 1], ez = X[n + 2] - X[c + 2], l = Math.sqrt(ex * ex + ey * ey + ez * ez); LEN[i] = l; TG[c] = ex / l; TG[c + 1] = ey / l; TG[c + 2] = ez / l; p = c; }
    p = 3 * (N - 1); let g2 = 0;
    for (let i = 0; i < N; i++) { const c = 3 * i, n = i + 1 < N ? c + 3 : 0; const a = 2 * (D2[p] - 2 * D2[c] + D2[n]), b = 2 * (D2[p + 1] - 2 * D2[c + 1] + D2[n + 1]), d = 2 * (D2[p + 2] - 2 * D2[c + 2] + D2[n + 2]); G[c] = a; G[c + 1] = b; G[c + 2] = d; const q = a * a + b * b + d * d; if (q > g2) g2 = q; p = c; }
    gMax = Math.sqrt(g2);
  }
  // exact retraction of A onto the edge-length manifold: Newton on |e_i| = 1 with the minimum-norm correction
  // (J J^T) y = c, dx = -J^T y (targets LT); J J^T is cyclic tridiagonal (diag 2, off-diagonal -t_i.t_{i+1}). Order independent.
  const rc = new Float64Array(N), ro = new Float64Array(N), rd = new Float64Array(N), rl = new Float64Array(N), rw = new Float64Array(N), rt = new Float64Array(N3);
  function retract(A, tol) {
    let err = 0;
    for (let it = 0; it < 12; it++) {
      err = 0;
      for (let i = 0; i < N; i++) { const c = 3 * i, n = i + 1 < N ? c + 3 : 0, ex = A[n] - A[c], ey = A[n + 1] - A[c + 1], ez = A[n + 2] - A[c + 2], l = Math.sqrt(ex * ex + ey * ey + ez * ez);
        rt[c] = ex / l; rt[c + 1] = ey / l; rt[c + 2] = ez / l; rc[i] = l - LT[i]; const a = Math.abs(l - LT[i]); if (a > err) err = a; }
      if (err <= tol) break;
      for (let i = 0; i < N; i++) { const c = 3 * i, n = i + 1 < N ? c + 3 : 0; ro[i] = -(rt[c] * rt[n] + rt[c + 1] * rt[n + 1] + rt[c + 2] * rt[n + 2]); }
      // cyclic tridiagonal LDL^T with the last unknown as border
      const M = N - 1; let fb = ro[M], last = 2;
      rd[0] = 2; rw[0] = fb / 2; last -= fb * rw[0];
      for (let i = 1; i < M; i++) { const l = ro[i - 1] / rd[i - 1]; rl[i] = l; rd[i] = 2 - l * ro[i - 1]; fb = -fb * l; if (i === M - 1) fb += ro[M - 1]; rw[i] = fb / rd[i]; last -= fb * rw[i]; }
      for (let i = 1; i < M; i++) rc[i] -= rl[i] * rc[i - 1];
      let yl = rc[M]; for (let i = 0; i < M; i++) yl -= rw[i] * rc[i];
      yl /= last; rc[M] = yl;
      for (let i = M - 1; i >= 0; i--) { let s = rc[i] / rd[i] - rw[i] * yl; if (i < M - 1) s -= rl[i + 1] * rc[i + 1]; rc[i] = s; }
      let p = N - 1;
      for (let i = 0; i < N; i++) { const c = 3 * i, q = 3 * p, yi = rc[i], yp = rc[p]; A[c] += yi * rt[c] - yp * rt[q]; A[c + 1] += yi * rt[c + 1] - yp * rt[q + 1]; A[c + 2] += yi * rt[c + 2] - yp * rt[q + 2]; p = i; }
    }
    return err;
  }
  // ------------------------------------------------------------------ clearance model, pair search
  // Near pairs (cyclic index distance cd <= cdS): short index loops with the ramp s*sin(min(a/s, pi/2)).
  // Far pairs (cd > cdS, always s_req = s): Verlet list built from a hashed uniform grid of segment midpoints.
  let sW = 0, sE = 0, cdS = 2, sq = new Float64Array(4), skipOn = false, cdSkip = 1, cosSafe = 1, cdCorner = 0;
  let MU = new Float64Array(0), offS = 0, offF = 0;
  let lI = new Int32Array(256), lJ = new Int32Array(256), lD = new Float64Array(256), lA = new Float64Array(256), nL = 0, rcL = 0, accB = 0, listOK = false;
  let fc = new Int32Array(256), nFC = 0;
  let aP = new Int32Array(256), aQ = new Int32Array(256), aRef = new Int32Array(256), aU = new Float64Array(256), aV = new Float64Array(256),
    aN = new Float64Array(768), aG = new Float64Array(256), aO = new Float64Array(256), aYP = new Float64Array(256), aYQ = new Float64Array(256), aSig = new Float64Array(256), aD = new Float64Array(256), nA = 0;
  const XB = new Float64Array(N3), lowF = new Uint8Array(N), runN = new Int32Array(N), MID = new Float64Array(N3), cellOf = new Int32Array(N3);
  let H = 1; while (H < 2 * N) H <<= 1;
  const cnt = new Int32Array(H + 1), ord = new Int32Array(N), keyOf = new Int32Array(N);
  let dmin2 = 1, dFar = Infinity, tauMin = 0, builds = 0;
  function growA() {
    const g = (a, C) => { const b = new C(a.length * 2); b.set(a); return b; };
    aP = g(aP, Int32Array); aQ = g(aQ, Int32Array); aRef = g(aRef, Int32Array); aU = g(aU, Float64Array); aV = g(aV, Float64Array);
    aN = g(aN, Float64Array); aG = g(aG, Float64Array); aO = g(aO, Float64Array); aYP = g(aYP, Float64Array); aYQ = g(aYQ, Float64Array); aSig = g(aSig, Float64Array); aD = g(aD, Float64Array);
  }
  function setTables() {          // after a change of sW or sT
    const c = Math.max(2, Math.min((N - 1) >> 1, Math.ceil(HPI * sT) + 1));
    if (c !== cdS || MU.length === 0) {
      const old = MU, oS = offS, oc = cdS;
      cdS = c; offS = (cdS + 1) * N; offF = 2 * offS; MU = new Float64Array(offF + lI.length);
      if (old.length) { const m = Math.min(oc, cdS); for (let cd = 2; cd <= m; cd++) for (let i = 0; i < N; i++) { MU[cd * N + i] = old[cd * N + i]; MU[offS + cd * N + i] = old[oS + cd * N + i]; } }
      listOK = false; nL = 0; sq = new Float64Array(cdS + 2);
    }
    for (let cd = 0; cd <= cdS + 1; cd++) sq[cd] = sReq(cd, sW);
    // curvature-run skip: inside a run of joints with turning angle <= thS nothing can be violated (chord-arc bound)
    const thS = 0.9 / sW; skipOn = 1.02 * sq[2] >= 1 && thS < 1; cdSkip = 1; cdCorner = 0;
    if (skipOn) {
      cosSafe = Math.cos(thS);
      for (let cd = 2; cd <= cdS; cd++) { if ((cd - 1) * thS >= PI || cd * Math.cos(0.5 * (cd - 1) * thS) < 1.02 * sq[cd]) break; cdSkip = cd; }
      cdCorner = Math.min(cdS, Math.ceil(HPI / thS) - 1);
    }
  }
  // true gap of active contact a in configuration A
  function pairGap(A, a) {
    const ref = aRef[a], i = 3 * aP[a], j = 3 * aQ[a];
    if (ref < offS) { const dx = A[j] - A[i], dy = A[j + 1] - A[i + 1], dz = A[j + 2] - A[i + 2]; return Math.sqrt(dx * dx + dy * dy + dz * dz) - sq[(ref / N) | 0]; }
    segSeg(A, i, i + 3 < N3 ? i + 3 : 0, j, j + 3 < N3 ? j + 3 : 0);
    if (ref < offF) return Math.sqrt(SS[0]) - sReq((((ref - offS) / N) | 0) + SS[2] - SS[1], sW);
    return Math.sqrt(SS[0]) - sW;
  }
  // position-level clean-up of the trial A: active pairs whose true gap is below -tol are pushed apart along their
  // current normal (averaged Jacobi sweep: independent of the order of the pairs). Returns the number of pairs moved.
  const PJ = new Float64Array(N3), PC = new Float64Array(N);
  function projectActive(A, tol) {
    let cntv = 0;
    for (let a = 0; a < nA; a++) {
      const ref = aRef[a], i = 3 * aP[a], j = 3 * aQ[a], i1 = i + 3 < N3 ? i + 3 : 0, j1 = j + 3 < N3 ? j + 3 : 0; let u = 0, v = 0, req = sW;
      if (ref < offS) req = sq[(ref / N) | 0]; else { segSeg(A, i, i1, j, j1); u = SS[1]; v = SS[2]; if (ref < offF) req = sReq((((ref - offS) / N) | 0) + v - u, sW); }
      const nx = A[j] + v * (A[j1] - A[j]) - A[i] - u * (A[i1] - A[i]), ny = A[j + 1] + v * (A[j1 + 1] - A[j + 1]) - A[i + 1] - u * (A[i1 + 1] - A[i + 1]), nz = A[j + 2] + v * (A[j1 + 2] - A[j + 2]) - A[i + 2] - u * (A[i1 + 2] - A[i + 2]);
      const d = Math.sqrt(nx * nx + ny * ny + nz * nz), gap = d - req;
      if (!(gap < -tol) || !(d > 1e-12)) continue;
      if (cntv === 0) { PJ.fill(0); PC.fill(0); } cntv++;
      const k = -gap * 1.02 / (d * ((1 - u) * (1 - u) + u * u + (1 - v) * (1 - v) + v * v)), ax = k * nx, ay = k * ny, az = k * nz;
      let w = 1 - u; PJ[i] -= w * ax; PJ[i + 1] -= w * ay; PJ[i + 2] -= w * az; PC[i / 3]++;
      if (u > 0) { PJ[i1] -= u * ax; PJ[i1 + 1] -= u * ay; PJ[i1 + 2] -= u * az; PC[i1 / 3]++; }
      w = 1 - v; PJ[j] += w * ax; PJ[j + 1] += w * ay; PJ[j + 2] += w * az; PC[j / 3]++;
      if (v > 0) { PJ[j1] += v * ax; PJ[j1 + 1] += v * ay; PJ[j1 + 2] += v * az; PC[j1 / 3]++; }
    }
    if (cntv) for (let i = 0; i < N; i++) { const c = PC[i]; if (c > 0) { const f = c > 1 ? 1 / c : 1; A[3 * i] += f * PJ[3 * i]; A[3 * i + 1] += f * PJ[3 * i + 1]; A[3 * i + 2] += f * PJ[3 * i + 2]; } }
    return cntv;
  }
  function pushA(p, q, u, v, nx, ny, nz, gap, d, ref) {
    if (nA === aP.length) growA();
    aP[nA] = p; aQ[nA] = q; aU[nA] = u; aV[nA] = v; aN[3 * nA] = nx; aN[3 * nA + 1] = ny; aN[3 * nA + 2] = nz; aG[nA] = gap; aO[nA] = 0; aD[nA] = d; aRef[nA] = ref; nA++;
  }
  // mode 0: X before the step -> active contacts (pushA), dmin2, dFar, far candidates.
  // mode 1: trial A -> tauMin (largest feasible clearance <= sW); pairs at the limit are marked (MU > 0) for the next solve.
  function scan(A, mode, slack, gActFar) {
    const bnd = mode ? 1 + 1e-3 : 1 + 2e-3, sWb2 = sW * bnd * sW * bnd;
    let p = 3 * (N - 1), pp = 3 * (N - 2), q2 = 4;
    const useSkip = skipOn && !eqOn;                       // the chord-arc bound assumes unit edges
    for (let i = 0; i < N; i++) { const c = 3 * i, dx = A[c] - A[pp], dy = A[c + 1] - A[pp + 1], dz = A[c + 2] - A[pp + 2], d2 = dx * dx + dy * dy + dz * dz;   // |x_i - x_{i-2}|^2 = 2 + 2 cos(theta_{i-1})
      lowF[i > 0 ? i - 1 : N - 1] = (useSkip && d2 >= 2 + 2 * cosSafe) ? 1 : 0; if (d2 < q2) q2 = d2; pp = p; p = c; }
    let dm2 = mode ? 1 : Math.min(1, q2);
    // unequal edges (equalisation phase): a short edge l is itself a pair "ends of the neighbouring segments" at arc 1
    if (mode === 1 && eqOn) { let q = 3 * (N - 1); for (let i = 0; i < N; i++) { const c = 3 * i, dx = A[c] - A[q], dy = A[c + 1] - A[q + 1], dz = A[c + 2] - A[q + 2], l2 = dx * dx + dy * dy + dz * dz;
      if (l2 < 1) { const t = tauPair(Math.sqrt(l2), 1); if (t < tauMin) tauMin = t; } q = c; } }
    if (useSkip) { let r = 0; for (let pass = 0; pass < 2; pass++) for (let i = N - 1; i >= 0; i--) { r = lowF[i + 1 < N ? i + 1 : 0] ? (r <= cdS ? r + 1 : r) : 0; runN[i] = r; } }
    for (let i = 0; i < N; i++) {
      const c = 3 * i, xi = A[c], yi = A[c + 1], zi = A[c + 2], rn = useSkip ? runN[i] : 0;
      let cst = (rn + 1 < cdSkip ? rn + 1 : cdSkip) + 1; if (cst < 2) cst = 2;
      for (let cd = cst; cd <= cdS; cd++) {               // vertex pairs
        let j = i + cd; if (j >= N) j -= N;
        const dx = A[3 * j] - xi, dy = A[3 * j + 1] - yi, dz = A[3 * j + 2] - zi, d2 = dx * dx + dy * dy + dz * dz, r = sq[cd] * bnd, ref = cd * N + i;
        if (mode === 0) {
          if (d2 < dm2) dm2 = d2;
          if (d2 < r * r || MU[ref] > 0) { const d = Math.sqrt(d2); if (d > 1e-12) pushA(i, j, 0, 0, dx / d, dy / d, dz / d, d - sq[cd], d, ref); }
        } else if (d2 < r * r) { const d = Math.sqrt(d2); if (d < sq[cd]) { const t = tauPair(d, cd); if (t < tauMin) tauMin = t; } if (MU[ref] === 0) MU[ref] = 1e-300; }
      }
      let cs2 = (rn < cdCorner ? rn : cdCorner) + 1; if (cs2 < 2) cs2 = 2;
      const i1 = i + 1 < N ? c + 3 : 0, ex = A[i1] - xi, ey = A[i1 + 1] - yi, ez = A[i1 + 2] - zi;
      for (let cd = cs2; cd <= cdS; cd++) {               // segment pairs whose closest points are not the facing ends
        let j = i + cd; if (j >= N) j -= N; const j0 = 3 * j, j1 = j + 1 < N ? j0 + 3 : 0;
        const wx = A[j0] - A[i1], wy = A[j0 + 1] - A[i1 + 1], wz = A[j0 + 2] - A[i1 + 2];
        if (wx * ex + wy * ey + wz * ez >= 0 && wx * (A[j1] - A[j0]) + wy * (A[j1 + 1] - A[j0 + 1]) + wz * (A[j1 + 2] - A[j0 + 2]) >= 0) continue;
        segSeg(A, c, i1, j0, j1);
        const d2 = SS[0], u = SS[1], v = SS[2], a = cd + v - u, r0 = sReq(a, sW), r = r0 * bnd, ref = offS + cd * N + i;
        if (mode === 0) {
          if (d2 < dm2) dm2 = d2;
          if (d2 < r * r || MU[ref] > 0) { const d = Math.sqrt(d2); if (d > 1e-12) pushA(i, j, u, v, (A[j0] + v * (A[j1] - A[j0]) - xi - u * ex) / d, (A[j0 + 1] + v * (A[j1 + 1] - A[j0 + 1]) - yi - u * ey) / d, (A[j0 + 2] + v * (A[j1 + 2] - A[j0 + 2]) - zi - u * ez) / d, d - r0, d, ref); }
        } else if (d2 < r * r) { const d = Math.sqrt(d2); if (d < r0) { const t = tauPair(d, a); if (t < tauMin) tauMin = t; } if (MU[ref] === 0) MU[ref] = 1e-300; }
      }
    }
    if (mode === 0) {                                      // far pairs: Verlet list with a displacement-budget skip
      const lim = sW + slack; let df = Infinity; nFC = 0;
      for (let k = 0; k < nL; k++) {
        if (lD[k] - 2 * (accB - lA[k]) > lim) { if (lD[k] - 2 * (accB - lA[k]) < df) df = lD[k] - 2 * (accB - lA[k]); continue; }
        const i = lI[k], j = lJ[k], i0 = 3 * i, i1 = i + 1 < N ? i0 + 3 : 0, j0 = 3 * j, j1 = j + 1 < N ? j0 + 3 : 0;
        segSeg(A, i0, i1, j0, j1);
        const d2 = SS[0], d = Math.sqrt(d2), gap = d - sW; lD[k] = d; lA[k] = accB;
        if (d < df) df = d; if (d2 < dm2) dm2 = d2;
        if (gap < slack) {
          if (nFC === fc.length) { const b = new Int32Array(2 * nFC); b.set(fc); fc = b; }
          fc[nFC++] = k;
          if ((gap < gActFar || MU[offF + k] > 0) && d > 1e-12) { const u = SS[1], v = SS[2];
            pushA(i, j, u, v, (A[j0] + v * (A[j1] - A[j0]) - A[i0] - u * (A[i1] - A[i0])) / d, (A[j0 + 1] + v * (A[j1 + 1] - A[j0 + 1]) - A[i0 + 1] - u * (A[i1 + 1] - A[i0 + 1])) / d, (A[j0 + 2] + v * (A[j1 + 2] - A[j0 + 2]) - A[i0 + 2] - u * (A[i1 + 2] - A[i0 + 2])) / d, gap, d, offF + k); }
        }
      }
      dFar = df; dmin2 = dm2;
    } else {
      for (let q = 0; q < nFC; q++) { const k = fc[q], i = lI[k], j = lJ[k];
        segSeg(A, 3 * i, i + 1 < N ? 3 * i + 3 : 0, 3 * j, j + 1 < N ? 3 * j + 3 : 0);
        if (SS[0] < sWb2) { const d = Math.sqrt(SS[0]); if (d < tauMin) tauMin = d; if (MU[offF + k] === 0) MU[offF + k] = 1e-300; } }
    }
  }
  // Verlet list of far segment pairs within rcL. Broad phase: hashed grid of segment midpoints, cell = rcL + 1; cheap
  // prefilter |dx|+|dy|+|dz| > sqrt(3)*R (then certainly farther than R) before the exact segment distance.
  function buildList(slackMax) {
    const keep = new Map(); for (let k = 0; k < nL; k++) if (MU[offF + k] > 0) keep.set(lI[k] * N + lJ[k], MU[offF + k]);
    rcL = Math.min(sT, sW * 1.3) + slackMax + 1.5 + 0.2 * sW; XB.set(X); const R = rcL + 1.001, R2 = R * R, RL1 = SQ3 * R, h = R, rc2 = rcL * rcL;
    let mnx = Infinity, mny = Infinity, mnz = Infinity;
    for (let i = 0; i < N; i++) { const c = 3 * i, n = i + 1 < N ? c + 3 : 0; const a = 0.5 * (X[c] + X[n]), b = 0.5 * (X[c + 1] + X[n + 1]), d = 0.5 * (X[c + 2] + X[n + 2]); MID[c] = a; MID[c + 1] = b; MID[c + 2] = d; if (a < mnx) mnx = a; if (b < mny) mny = b; if (d < mnz) mnz = d; }
    cnt.fill(0);
    for (let i = 0; i < N; i++) { const c = 3 * i, ix = ((MID[c] - mnx) / h) | 0, iy = ((MID[c + 1] - mny) / h) | 0, iz = ((MID[c + 2] - mnz) / h) | 0; cellOf[c] = ix; cellOf[c + 1] = iy; cellOf[c + 2] = iz;
      const key = (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & (H - 1); keyOf[i] = key; cnt[key + 1]++; }
    for (let k = 0; k < H; k++) cnt[k + 1] += cnt[k];
    for (let i = N - 1; i >= 0; i--) ord[--cnt[keyOf[i] + 1]] = i;        // cnt[key+1] becomes the start of bucket key... see below
    nL = 0;
    for (let i = 0; i < N; i++) {
      const c = 3 * i, ix = cellOf[c], iy = cellOf[c + 1], iz = cellOf[c + 2], mx = MID[c], my = MID[c + 1], mz = MID[c + 2], i1 = i + 1 < N ? c + 3 : 0;
      for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const cx = ix + dx, cy = iy + dy, cz = iz + dz; if (cx < 0 || cy < 0 || cz < 0) continue;
        const key = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & (H - 1);
        for (let q = cnt[key + 1], qe = key + 2 <= H ? cnt[key + 2] : N; q < qe; q++) {
          const j = ord[q]; if (j <= i) continue; const jc = 3 * j;
          if (cellOf[jc] !== cx || cellOf[jc + 1] !== cy || cellOf[jc + 2] !== cz) continue;
          let cd = j - i; if (cd > N - cd) cd = N - cd; if (cd <= cdS) continue;
          const ax = Math.abs(MID[jc] - mx), ay = Math.abs(MID[jc + 1] - my), az = Math.abs(MID[jc + 2] - mz);
          if (ax + ay + az > RL1 || ax * ax + ay * ay + az * az > R2) continue;
          segSeg(X, c, i1, jc, j + 1 < N ? jc + 3 : 0);
          if (SS[0] > rc2) continue;
          if (nL === lI.length) { const g = (a, C) => { const b = new C(a.length * 2); b.set(a); return b; }; lI = g(lI, Int32Array); lJ = g(lJ, Int32Array); lD = g(lD, Float64Array); lA = g(lA, Float64Array); const m = new Float64Array(offF + lI.length); m.set(MU.subarray(0, offF)); MU = m; }
          lI[nL] = i; lJ[nL] = j; lD[nL] = Math.sqrt(SS[0]); lA[nL] = 0; nL++;
        }
      }
    }
    MU.fill(0, offF); if (keep.size) for (let k = 0; k < nL; k++) { const m = keep.get(lI[k] * N + lJ[k]); if (m !== undefined) MU[offF + k] = m; }
    accB = 0; listOK = true; builds++;
  }
  function dispSinceBuild() {
    let m2 = 0; for (let i = 0; i < N3; i += 3) { const a = X[i] - XB[i], b = X[i + 1] - XB[i + 1], c = X[i + 2] - XB[i + 2], q = a * a + b * b + c * c; if (q > m2) m2 = q; }
    return Math.sqrt(m2);
  }
  // ------------------------------------------------------------------ the coupled implicit step
  // (1/dt + K + Kgeo + rho B^T B) D + J^T nu = -g + rho B^T (y - p),  J D = 1 - |e|   (banded, exact)
  // y = projection of (B D + p) on {eta_Q - eta_P >= -gap} per contact, p = scaled multiplier (ADMM).
  const lamK = new Float64Array(N); for (let q = 0; q < N; q++) { const c = 2 - 2 * Math.cos(2 * PI * q / N); lamK[q] = 2 * c * c; }
  const NU = new Float64Array(N), DXP = new Float64Array(N3); let haveP = false;
  let nFact = 0, nSolve = 0, rhoCur = 1, mulMean = 1;
  function addNN(va, vb, k, nx, ny, nz) {
    const a = 4 * va, b = 4 * vb;
    if (va === vb) { band.add(a, a, k * nx * nx); band.add(a + 1, a, k * ny * nx); band.add(a + 1, a + 1, k * ny * ny); band.add(a + 2, a, k * nz * nx); band.add(a + 2, a + 1, k * nz * ny); band.add(a + 2, a + 2, k * nz * nz); }
    else { band.add(a, b, k * nx * nx); band.add(a, b + 1, k * nx * ny); band.add(a, b + 2, k * nx * nz); band.add(a + 1, b, k * ny * nx); band.add(a + 1, b + 1, k * ny * ny); band.add(a + 1, b + 2, k * ny * nz); band.add(a + 2, b, k * nz * nx); band.add(a + 2, b + 1, k * nz * ny); band.add(a + 2, b + 2, k * nz * nz); }
  }
  function pointStiff(invdt) { let g = 0; for (let q = 1; q < N; q++) g += 1 / (invdt + mulMean * lamK[q]); return N / (2 * g); }
  function factorize(invdt, rho) {
    band.clear();
    for (let i = 0; i < N; i++) {
      const i1 = i + 1 < N ? i + 1 : 0, i2 = i1 + 1 < N ? i1 + 1 : 0, g = 4 * i, g1 = 4 * i1, g2 = 4 * i2, c = 3 * i, d = invdt + Kd[i], k1 = K1[i], k2 = K2[i];
      band.add(g, g, d); band.add(g + 1, g + 1, d); band.add(g + 2, g + 2, d);
      band.add(g, g1, k1); band.add(g + 1, g1 + 1, k1); band.add(g + 2, g1 + 2, k1);
      band.add(g, g2, k2); band.add(g + 1, g2 + 1, k2); band.add(g + 2, g2 + 2, k2);
      const tx = TG[c], ty = TG[c + 1], tz = TG[c + 2];
      band.add(g + 3, g, -tx); band.add(g + 3, g + 1, -ty); band.add(g + 3, g + 2, -tz); band.add(g + 3, g1, tx); band.add(g + 3, g1 + 1, ty); band.add(g + 3, g1 + 2, tz);
      const kg = o.geo ? LAM[i] : 0;
      if (kg > 0) {                                        // tension stiffness nu*(I - t t^T) on the edge difference
        const xx = kg * (1 - tx * tx), yy = kg * (1 - ty * ty), zz = kg * (1 - tz * tz), xy = -kg * tx * ty, xz = -kg * tx * tz, yz = -kg * ty * tz;
        band.add(g, g, xx); band.add(g + 1, g, xy); band.add(g + 1, g + 1, yy); band.add(g + 2, g, xz); band.add(g + 2, g + 1, yz); band.add(g + 2, g + 2, zz);
        band.add(g1, g1, xx); band.add(g1 + 1, g1, xy); band.add(g1 + 1, g1 + 1, yy); band.add(g1 + 2, g1, xz); band.add(g1 + 2, g1 + 1, yz); band.add(g1 + 2, g1 + 2, zz);
        band.add(g, g1, -xx); band.add(g, g1 + 1, -xy); band.add(g, g1 + 2, -xz); band.add(g + 1, g1, -xy); band.add(g + 1, g1 + 1, -yy); band.add(g + 1, g1 + 2, -yz); band.add(g + 2, g1, -xz); band.add(g + 2, g1 + 1, -yz); band.add(g + 2, g1 + 2, -zz);
      }
    }
    if (rho > 0) for (let a = 0; a < nA; a++) {
      const nx = aN[3 * a], ny = aN[3 * a + 1], nz = aN[3 * a + 2], u = aU[a], v = aV[a], p0 = aP[a], q0 = aQ[a];
      if (u > 0) { const p1 = p0 + 1 < N ? p0 + 1 : 0; addNN(p0, p0, rho * (1 - u) * (1 - u), nx, ny, nz); addNN(p0, p1, rho * u * (1 - u), nx, ny, nz); addNN(p1, p1, rho * u * u, nx, ny, nz); } else addNN(p0, p0, rho, nx, ny, nz);
      if (v > 0) { const q1 = q0 + 1 < N ? q0 + 1 : 0; addNN(q0, q0, rho * (1 - v) * (1 - v), nx, ny, nz); addNN(q0, q1, rho * v * (1 - v), nx, ny, nz); addNN(q1, q1, rho * v * v, nx, ny, nz); } else addNN(q0, q0, rho, nx, ny, nz);
    }
    // Contact rotation stiffness (part of the Hessian of the Lagrangian): the closest point of a force-carrying
    // contact slides along a segment when that segment turns towards the other strand, so the distance falls as
    // -theta^2 d/(2 sin^2 phi); the force mu makes this a stiffness mu*d/sin^2(phi) of the normal component of the
    // segment's end-point difference. In-band, positive semi-definite; without it the model is too soft in tight knots.
    if (o.cgeo > 0) for (let a = 0; a < nA; a++) {
      const mu = MU[aRef[a]]; if (!(mu > 1e-200)) continue; const u = aU[a], v = aV[a], iu = u > 0 && u < 1, iv = v > 0 && v < 1; if (!iu && !iv) continue;
      const p0 = aP[a], q0 = aQ[a], p1 = p0 + 1 < N ? p0 + 1 : 0, q1 = q0 + 1 < N ? q0 + 1 : 0, nx = aN[3 * a], ny = aN[3 * a + 1], nz = aN[3 * a + 2];
      const ct = TG[3 * p0] * TG[3 * q0] + TG[3 * p0 + 1] * TG[3 * q0 + 1] + TG[3 * p0 + 2] * TG[3 * q0 + 2], s2 = 1 - ct * ct, f = s2 > 0.25 ? 1 / s2 : 4, k = o.cgeo * mu * aD[a];
      if (iu) { const kk = iv ? k * f : k; addNN(p0, p0, kk, nx, ny, nz); addNN(p1, p1, kk, nx, ny, nz); addNN(p0, p1, -kk, nx, ny, nz); }
      if (iv) { const kk = iu ? k * f : k; addNN(q0, q0, kk, nx, ny, nz); addNN(q1, q1, kk, nx, ny, nz); addNN(q0, q1, -kk, nx, ny, nz); }
    }
    nFact++; rhoCur = rho > 0 ? rho : 1;
    return band.factor();
  }
  // ADMM iterations with the current factor. push: violated gaps are closed (up to pushCap); otherwise only held.
  let admmIts = 0, dsigLast = 0, pvLast = 0;
  let gC = new Float64Array(0), uC = gC, rP = gC, gP = gC, DR = gC, DG = gC; const aaH = new Float64Array(64), aaB = new Float64Array(8);
  function solveStep(iters, pushCap, kap, tolAbs) {
    const rho = rhoCur;
    for (let i = 0; i < N; i++) { const g = 4 * i, c = 3 * i; R0[g] = -G[c]; R0[g + 1] = -G[c + 1]; R0[g + 2] = -G[c + 2]; R0[g + 3] = kap * (1 - LEN[i]); }
    for (let a = 0; a < nA; a++) { const m = MU[aRef[a]]; aSig[a] = m > 1e-200 ? m / rho : 0; }
    let it = 0, dsig = 0, pv = 0; const mAA = o.aa, rlx = mAA > 0 ? 1 : o.relax, tolA = tolAbs > 0 ? tolAbs : o.admmTol * delta, warm = o.warm && haveP, n3 = 3 * nA;
    if (gC.length < n3) { const c = 3 * aP.length; gC = new Float64Array(c); uC = new Float64Array(c); rP = new Float64Array(c); gP = new Float64Array(c); DR = new Float64Array(Math.max(1, mAA) * c); DG = new Float64Array(Math.max(1, mAA) * c); }
    let hist = 0, head = 0, rBest = Infinity;
    for (; ; it++) {
      // local step: projection of every contact pair, new multipliers -> g = F(u)
      dsig = 0; pv = 0;
      for (let a = 0; a < nA; a++) {
        const nx = aN[3 * a], ny = aN[3 * a + 1], nz = aN[3 * a + 2], u = aU[a], v = aV[a];
        let eP = 0, eQ = 0;
        if (it > 0 || warm) { const a0 = 3 * aP[a], a1 = a0 + 3 < N3 ? a0 + 3 : 0, b0 = 3 * aQ[a], b1 = b0 + 3 < N3 ? b0 + 3 : 0, V = it > 0 ? DX : DXP;
          eP = (1 - u) * (nx * V[a0] + ny * V[a0 + 1] + nz * V[a0 + 2]) + u * (nx * V[a1] + ny * V[a1 + 1] + nz * V[a1 + 2]);
          eQ = (1 - v) * (nx * V[b0] + ny * V[b0 + 1] + nz * V[b0 + 2]) + v * (nx * V[b1] + ny * V[b1 + 1] + nz * V[b1 + 2]); }
        let g = aG[a] + aO[a]; if (g < -pushCap) g = -pushCap;
        const pvv = -g - (eQ - eP); if (it > 0 && pvv > pv) pv = pvv;
        if (it > 0 && rlx !== 1) { eP = rlx * eP + (1 - rlx) * aYP[a]; eQ = rlx * eQ + (1 - rlx) * aYQ[a]; }     // over-relaxation
        const so = aSig[a], viol = -g - (eQ - eP) + 2 * so, sn = viol > 0 ? 0.5 * viol : 0;
        aYP[a] = eP + so - sn; aYQ[a] = eQ - so + sn;
        const ds = Math.abs(sn - so); if (ds > dsig) dsig = ds;
        gC[3 * a] = eP + so - 2 * sn; gC[3 * a + 1] = eQ - so + 2 * sn; gC[3 * a + 2] = sn;
      }
      if (o.dbgAdmm && nA) console.log('    admm it', it, 'pv/delta', (pv / delta).toExponential(2), 'dsig/delta', (dsig / delta).toExponential(2), 'nA', nA, 'rho', rho.toExponential(2));
      if (it > 0 && (nA === 0 || it >= iters || (pv <= tolA && dsig <= tolA))) { for (let a = 0; a < nA; a++) aSig[a] = gC[3 * a + 2]; break; }
      // Anderson acceleration of the fixed-point map u -> F(u) (history of mAA differences, restarted when it diverges)
      if (mAA > 0 && it >= 1 && nA > 0) {
        let rn = 0; for (let k = 0; k < n3; k++) { const r = gC[k] - uC[k]; rn += r * r; }
        if (rn > 4 * rBest) hist = 0; if (rn < rBest) rBest = rn;
        if (it >= 2 && hist >= 0) { const o3 = head * n3; for (let k = 0; k < n3; k++) { const r = gC[k] - uC[k]; DR[o3 + k] = r - rP[k]; DG[o3 + k] = gC[k] - gP[k]; } head = (head + 1) % mAA; if (hist < mAA) hist++; }
        for (let k = 0; k < n3; k++) { rP[k] = gC[k] - uC[k]; gP[k] = gC[k]; }
        uC.set(gC.subarray(0, n3));
        if (hist > 0) {
          let tr = 0;
          for (let j = 0; j < hist; j++) { const oj = j * n3; let bj = 0; for (let k = 0; k < n3; k++) bj += DR[oj + k] * rP[k]; aaB[j] = bj;
            for (let l = j; l < hist; l++) { const ol = l * n3; let h = 0; for (let k = 0; k < n3; k++) h += DR[oj + k] * DR[ol + k]; aaH[j * 8 + l] = h; aaH[l * 8 + j] = h; } tr += aaH[j * 9]; }
          for (let j = 0; j < hist; j++) aaH[j * 9] += 1e-10 * tr + 1e-300;
          for (let j = 0; j < hist; j++) {                   // Gauss elimination (SPD, tiny)
            const d = aaH[j * 9]; for (let l = j + 1; l < hist; l++) { const f = aaH[l * 8 + j] / d; if (f === 0) continue; for (let q = j; q < hist; q++) aaH[l * 8 + q] -= f * aaH[j * 8 + q]; aaB[l] -= f * aaB[j]; } }
          for (let j = hist - 1; j >= 0; j--) { let t = aaB[j]; for (let q = j + 1; q < hist; q++) t -= aaH[j * 8 + q] * aaB[q]; aaB[j] = t / aaH[j * 9]; }
          for (let j = 0; j < hist; j++) { const gm = aaB[j], oj = j * n3; if (gm === gm) for (let k = 0; k < n3; k++) uC[k] -= gm * DG[oj + k]; }
        }
      } else uC.set(gC.subarray(0, n3));
      // right-hand side of the global solve from the (mixed) state
      RH.set(R0);
      for (let a = 0; a < nA; a++) {
        const nx = aN[3 * a], ny = aN[3 * a + 1], nz = aN[3 * a + 2], u = aU[a], v = aV[a], p0 = 4 * aP[a], q0 = 4 * aQ[a], p1 = p0 + 4 < 4 * N ? p0 + 4 : 0, q1 = q0 + 4 < 4 * N ? q0 + 4 : 0;
        const tP = rho * uC[3 * a], tQ = rho * uC[3 * a + 1]; aSig[a] = uC[3 * a + 2];
        let w = (1 - u) * tP; RH[p0] += w * nx; RH[p0 + 1] += w * ny; RH[p0 + 2] += w * nz;
        if (u > 0) { w = u * tP; RH[p1] += w * nx; RH[p1 + 1] += w * ny; RH[p1 + 2] += w * nz; }
        w = (1 - v) * tQ; RH[q0] += w * nx; RH[q0 + 1] += w * ny; RH[q0 + 2] += w * nz;
        if (v > 0) { w = v * tQ; RH[q1] += w * nx; RH[q1 + 1] += w * ny; RH[q1 + 2] += w * nz; }
      }
      // global step
      band.solve(RH); nSolve++;
      for (let i = 0; i < N; i++) { const g = 4 * i, c = 3 * i; DX[c] = RH[g]; DX[c + 1] = RH[g + 1]; DX[c + 2] = RH[g + 2]; NU[i] = RH[g + 3]; }
    }
    for (let a = 0; a < nA; a++) if (aSig[a] < 0) aSig[a] = 0;
    admmIts = it; dsigLast = dsig; pvLast = pv;
    let m2 = 0; for (let i = 0; i < N3; i += 3) { const q = DX[i] * DX[i] + DX[i + 1] * DX[i + 1] + DX[i + 2] * DX[i + 2]; if (q > m2) m2 = q; }
    return Math.sqrt(m2);
  }
  // largest displacement of the pure edge-equalisation response (J D = 1 - |e|, no forces), current factor
  function eqResponse() {
    for (let i = 0; i < N; i++) { const g = 4 * i; RH[g] = 0; RH[g + 1] = 0; RH[g + 2] = 0; RH[g + 3] = 1 - LEN[i]; }
    band.solve(RH); nSolve++;
    let m2 = 0; for (let g = 0; g < 4 * N; g += 4) { const q = RH[g] * RH[g] + RH[g + 1] * RH[g + 1] + RH[g + 2] * RH[g + 2]; if (q > m2) m2 = q; }
    return Math.sqrt(m2);
  }
  // Direct contact solve for a small active set (factor without contact terms): columns W_a = M^-1 c_a, the dense
  // Schur complement S = C M^-1 C^T and the LCP  w = S mu + q >= 0, mu >= 0, mu.w = 0  by projected Gauss-Seidel.
  // The result is the exact linearised step for these contacts. reuse: same contacts as the previous call (only q changed).
  let WC = new Float64Array(0), WN = new Float64Array(0), SM = new Float64Array(0), QV = new Float64Array(0), mD = 0;
  const D0 = new Float64Array(N3), NU0 = new Float64Array(N); let lcF = new Uint8Array(0), lcI = new Int32Array(0), lcM = new Float64Array(0), lcB = lcM, lcMu = lcM, lcW = lcM;
  function etaRel(a, V, off) {
    const nx = aN[3 * a], ny = aN[3 * a + 1], nz = aN[3 * a + 2], u = aU[a], v = aV[a], a0 = off + 3 * aP[a], a1 = off + (aP[a] + 1 < N ? 3 * aP[a] + 3 : 0), b0 = off + 3 * aQ[a], b1 = off + (aQ[a] + 1 < N ? 3 * aQ[a] + 3 : 0);
    return (1 - v) * (nx * V[b0] + ny * V[b0 + 1] + nz * V[b0 + 2]) + v * (nx * V[b1] + ny * V[b1 + 1] + nz * V[b1 + 2]) - (1 - u) * (nx * V[a0] + ny * V[a0 + 1] + nz * V[a0 + 2]) - u * (nx * V[a1] + ny * V[a1 + 1] + nz * V[a1 + 2]);
  }
  function solveDirect(pushCap, kap, reuse) {
    const m = nA;
    if (!reuse) {
      if (WC.length < m * N3) { const c = Math.max(m, Math.min(2 * m, 48)); WC = new Float64Array(c * N3); WN = new Float64Array(c * N); SM = new Float64Array(c * c); QV = new Float64Array(c); }
      for (let i = 0; i < N; i++) { const g = 4 * i, c = 3 * i; RH[g] = -G[c]; RH[g + 1] = -G[c + 1]; RH[g + 2] = -G[c + 2]; RH[g + 3] = kap * (1 - LEN[i]); }
      band.solve(RH); nSolve++;
      for (let i = 0; i < N; i++) { const g = 4 * i, c = 3 * i; D0[c] = RH[g]; D0[c + 1] = RH[g + 1]; D0[c + 2] = RH[g + 2]; NU0[i] = RH[g + 3]; }
      for (let a = 0; a < m; a++) {
        RH.fill(0);
        const nx = aN[3 * a], ny = aN[3 * a + 1], nz = aN[3 * a + 2], u = aU[a], v = aV[a], p0 = 4 * aP[a], q0 = 4 * aQ[a], p1 = p0 + 4 < 4 * N ? p0 + 4 : 0, q1 = q0 + 4 < 4 * N ? q0 + 4 : 0;
        RH[p0] -= (1 - u) * nx; RH[p0 + 1] -= (1 - u) * ny; RH[p0 + 2] -= (1 - u) * nz; RH[p1] -= u * nx; RH[p1 + 1] -= u * ny; RH[p1 + 2] -= u * nz;
        RH[q0] += (1 - v) * nx; RH[q0 + 1] += (1 - v) * ny; RH[q0 + 2] += (1 - v) * nz; RH[q1] += v * nx; RH[q1 + 1] += v * ny; RH[q1 + 2] += v * nz;
        band.solve(RH); nSolve++;
        const wo = a * N3, no = a * N;
        for (let i = 0; i < N; i++) { const g = 4 * i, c = wo + 3 * i; WC[c] = RH[g]; WC[c + 1] = RH[g + 1]; WC[c + 2] = RH[g + 2]; WN[no + i] = RH[g + 3]; }
      }
      for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) SM[a * m + b] = etaRel(a, WC, b * N3);
      for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) { const t = 0.5 * (SM[a * m + b] + SM[b * m + a]); SM[a * m + b] = t; SM[b * m + a] = t; }
      for (let a = 0; a < m; a++) { const mu = MU[aRef[a]]; aSig[a] = mu > 1e-200 ? mu : 0; }
      mD = m;
    }
    let smax = 0; for (let a = 0; a < m; a++) { let g = aG[a] + aO[a]; if (g < -pushCap) g = -pushCap; QV[a] = etaRel(a, D0, 0) + g; if (SM[a * m + a] > smax) smax = SM[a * m + a]; }
    // LCP by block principal pivoting (Kim-Park): exact complementarity; start from the set carrying force (warm)
    // or about to be violated. Dependent contacts are dropped by a pivot threshold.
    if (lcF.length < m) { const c = Math.max(m, Math.min(2 * m, 48)); lcF = new Uint8Array(c); lcI = new Int32Array(c); lcM = new Float64Array(c * c); lcB = new Float64Array(c); lcMu = new Float64Array(c); lcW = new Float64Array(c); }
    for (let a = 0; a < m; a++) lcF[a] = (aSig[a] > 0 || QV[a] < 0) && SM[a * m + a] > 1e-12 * smax ? 1 : 0;
    let sweeps = 0, ninf = m + 1, pp = 3;
    for (; sweeps < 80; sweeps++) {
      let k = 0; for (let a = 0; a < m; a++) if (lcF[a]) lcI[k++] = a;
      for (let r = 0; r < k; r++) { const ra = lcI[r] * m; lcB[r] = -QV[lcI[r]]; for (let c = 0; c < k; c++) lcM[r * k + c] = SM[ra + lcI[c]]; }
      for (let j = 0; j < k; j++) {                           // Cholesky-like elimination with a pivot threshold
        const d = lcM[j * k + j]; if (!(d > 1e-11 * smax)) { for (let c = 0; c < k; c++) { lcM[j * k + c] = 0; lcM[c * k + j] = 0; } lcM[j * k + j] = 1; lcB[j] = 0; continue; }
        for (let r = j + 1; r < k; r++) { const f = lcM[r * k + j] / d; if (f === 0) continue; for (let c = j; c < k; c++) lcM[r * k + c] -= f * lcM[j * k + c]; lcB[r] -= f * lcB[j]; } }
      for (let j = k - 1; j >= 0; j--) { let t = lcB[j]; for (let c = j + 1; c < k; c++) t -= lcM[j * k + c] * lcB[c]; lcB[j] = t / lcM[j * k + j]; }
      lcMu.fill(0, 0, m); let sc = 0; for (let r = 0; r < k; r++) { lcMu[lcI[r]] = lcB[r]; if (Math.abs(lcB[r]) > sc) sc = Math.abs(lcB[r]); }
      let nv = 0, last = -1; const tolM = 1e-10 * sc, tolW = 1e-10 * (delta + sc * smax);
      for (let a = 0; a < m; a++) {
        if (lcF[a]) { lcW[a] = 0; if (lcMu[a] < -tolM) { nv++; last = a; lcW[a] = -1; } }
        else { let w = QV[a]; const row = a * m; for (let r = 0; r < k; r++) w += SM[row + lcI[r]] * lcB[r]; lcW[a] = w < -tolW && SM[a * m + a] > 1e-12 * smax ? -1 : 0; if (lcW[a] < 0) { nv++; last = a; } } }
      if (nv === 0) break;
      if (nv < ninf) { ninf = nv; pp = 3; for (let a = 0; a < m; a++) if (lcW[a] < 0) lcF[a] ^= 1; }
      else if (pp > 0) { pp--; for (let a = 0; a < m; a++) if (lcW[a] < 0) lcF[a] ^= 1; }
      else lcF[last] ^= 1;
    }
    for (let a = 0; a < m; a++) aSig[a] = lcMu[a] > 0 ? lcMu[a] : 0;
    DX.set(D0); NU.set(NU0);
    for (let a = 0; a < m; a++) { const mu = aSig[a]; if (mu === 0) continue; const wo = a * N3, no = a * N; for (let i = 0; i < N3; i++) DX[i] += mu * WC[wo + i]; for (let i = 0; i < N; i++) NU[i] += mu * WN[no + i]; }
    let pv = 0; for (let a = 0; a < m; a++) { let g = aG[a] + aO[a]; if (g < -pushCap) g = -pushCap; const t = -g - etaRel(a, DX, 0); if (t > pv) pv = t; }
    admmIts = -sweeps; dsigLast = 0; pvLast = pv; rhoCur = 1;
    let m2 = 0; for (let i = 0; i < N3; i += 3) { const q = DX[i] * DX[i] + DX[i + 1] * DX[i + 1] + DX[i + 2] * DX[i + 2]; if (q > m2) m2 = q; }
    return Math.sqrt(m2);
  }
  // ---- rest certificate: the best equilibrium residual the current shape admits (as the reference check does it):
  // min over free edge tensions and non-negative forces of the contacts within the tolerance band of
  // |g - J^T lambda - C^T mu|, by accelerated projected gradient on mu with the tensions eliminated exactly
  // (cyclic tridiagonal J J^T). Any mu >= 0 gives an upper bound, so stopping early is safe. Returns the max norm.
  const cV = new Float64Array(N3), cL = new Float64Array(N); let cMu = new Float64Array(0), cY = cMu, cPrev = cMu, cGr = cMu;
  function triFactor() {       // J J^T of the tangents TG: diag 2, off-diagonal -t_i.t_{i+1}
    for (let i = 0; i < N; i++) { const c = 3 * i, n = i + 1 < N ? c + 3 : 0; ro[i] = -(TG[c] * TG[n] + TG[c + 1] * TG[n + 1] + TG[c + 2] * TG[n + 2]); }
    const M = N - 1; let fb = ro[M], last = 2; rd[0] = 2; rw[0] = fb / 2; last -= fb * rw[0];
    for (let i = 1; i < M; i++) { const l = ro[i - 1] / rd[i - 1]; rl[i] = l; rd[i] = 2 - l * ro[i - 1]; fb = -fb * l; if (i === M - 1) fb += ro[M - 1]; rw[i] = fb / rd[i]; last -= fb * rw[i]; }
    triLast = last;
  }
  let triLast = 1;
  function triSolve(c) {
    const M = N - 1; for (let i = 1; i < M; i++) c[i] -= rl[i] * c[i - 1];
    let yl = c[M]; for (let i = 0; i < M; i++) yl -= rw[i] * c[i];
    yl /= triLast; c[M] = yl;
    for (let i = M - 1; i >= 0; i--) { let t = c[i] / rd[i] - rw[i] * yl; if (i < M - 1) t -= rl[i + 1] * c[i + 1]; c[i] = t; }
  }
  // cV := P (G - sum mu_a c_a), returns its max norm; mu given in array mu
  function certResidual(mu) {
    cV.set(G);
    for (let a = 0; a < nA; a++) { const m = mu[a]; if (m === 0) continue;
      const nx = m * aN[3 * a], ny = m * aN[3 * a + 1], nz = m * aN[3 * a + 2], u = aU[a], v = aV[a], a0 = 3 * aP[a], a1 = a0 + 3 < N3 ? a0 + 3 : 0, b0 = 3 * aQ[a], b1 = b0 + 3 < N3 ? b0 + 3 : 0;
      cV[a0] += (1 - u) * nx; cV[a0 + 1] += (1 - u) * ny; cV[a0 + 2] += (1 - u) * nz; cV[a1] += u * nx; cV[a1 + 1] += u * ny; cV[a1 + 2] += u * nz;
      cV[b0] -= (1 - v) * nx; cV[b0 + 1] -= (1 - v) * ny; cV[b0 + 2] -= (1 - v) * nz; cV[b1] -= v * nx; cV[b1 + 1] -= v * ny; cV[b1 + 2] -= v * nz; }
    for (let i = 0; i < N; i++) { const c = 3 * i, n = i + 1 < N ? c + 3 : 0; cL[i] = TG[c] * (cV[n] - cV[c]) + TG[c + 1] * (cV[n + 1] - cV[c + 1]) + TG[c + 2] * (cV[n + 2] - cV[c + 2]); }
    triSolve(cL);
    let m2 = 0;
    for (let i = 0; i < N; i++) { const c = 3 * i, n = i + 1 < N ? c + 3 : 0, l = cL[i]; cV[n] -= l * TG[c]; cV[n + 1] -= l * TG[c + 1]; cV[n + 2] -= l * TG[c + 2]; cV[c] += l * TG[c]; cV[c + 1] += l * TG[c + 1]; cV[c + 2] += l * TG[c + 2]; }
    for (let i = 0; i < N3; i += 3) { const q = cV[i] * cV[i] + cV[i + 1] * cV[i + 1] + cV[i + 2] * cV[i + 2]; if (q > m2) m2 = q; }
    return Math.sqrt(m2);
  }
  function certGrad(gr) {      // gr_a = -c_a . cV  (c_a: -n on P, +n on Q)
    for (let a = 0; a < nA; a++) gr[a] = -etaRel(a, cV, 0);
  }
  function certify(target, maxIt) {
    if (cMu.length < nA) { const c = aP.length; cMu = new Float64Array(c); cY = new Float64Array(c); cPrev = new Float64Array(c); cGr = new Float64Array(c); }
    triFactor();
    for (let a = 0; a < nA; a++) { const m = MU[aRef[a]]; cMu[a] = m > 1e-200 ? m : 0; cPrev[a] = cMu[a]; cY[a] = cMu[a]; }
    let best = certResidual(cMu); if (best <= target || nA === 0) return best;
    // Lipschitz bound of the gradient: |C^T mu|^2 <= 2 D |mu|^2, D = largest number of contacts on one vertex
    PC.fill(0); let D = 1;
    for (let a = 0; a < nA; a++) { const p0 = aP[a], q0 = aQ[a]; PC[p0]++; PC[q0]++; if (aU[a] > 0) PC[p0 + 1 < N ? p0 + 1 : 0]++; if (aV[a] > 0) PC[q0 + 1 < N ? q0 + 1 : 0]++; }
    for (let i = 0; i < N; i++) if (PC[i] > D) D = PC[i];
    const L = 2 * D;
    let tk = 1, fPrev = Infinity;
    for (let it = 0; it < maxIt; it++) {
      const res = certResidual(cY); let f = 0; for (let i = 0; i < N3; i++) f += cV[i] * cV[i];
      certGrad(cGr);
      if (f > fPrev) { tk = 1; }                                              // restart of the momentum
      fPrev = f;
      const tn = 0.5 * (1 + Math.sqrt(1 + 4 * tk * tk)), beta = (tk - 1) / tn; tk = tn;
      for (let a = 0; a < nA; a++) { let m = cY[a] - cGr[a] / L; if (m < 0) m = 0; cY[a] = m + beta * (m - cMu[a]); if (cY[a] < 0) cY[a] = 0; cPrev[a] = cMu[a]; cMu[a] = m; }
      if ((it & 7) === 7 || it === maxIt - 1) { const r = certResidual(cMu); if (r < best) best = r; if (best <= target) break; }
    }
    return best;
  }
  // max norm of the equilibrium residual g + J^T nu - C^T mu at X (multipliers of the last solve)
  function kktRes() {
    let p = N - 1;
    for (let i = 0; i < N; i++) { const c = 3 * i, q = 3 * p, a = NU[p], b = NU[i]; RES[c] = G[c] + a * TG[q] - b * TG[c]; RES[c + 1] = G[c + 1] + a * TG[q + 1] - b * TG[c + 1]; RES[c + 2] = G[c + 2] + a * TG[q + 2] - b * TG[c + 2]; p = i; }
    for (let a = 0; a < nA; a++) { const m = rhoCur * aSig[a]; if (m === 0) continue;
      const nx = m * aN[3 * a], ny = m * aN[3 * a + 1], nz = m * aN[3 * a + 2], u = aU[a], v = aV[a], a0 = 3 * aP[a], a1 = a0 + 3 < N3 ? a0 + 3 : 0, b0 = 3 * aQ[a], b1 = b0 + 3 < N3 ? b0 + 3 : 0;
      RES[a0] += (1 - u) * nx; RES[a0 + 1] += (1 - u) * ny; RES[a0 + 2] += (1 - u) * nz; RES[a1] += u * nx; RES[a1 + 1] += u * ny; RES[a1 + 2] += u * nz;
      RES[b0] -= (1 - v) * nx; RES[b0 + 1] -= (1 - v) * ny; RES[b0 + 2] -= (1 - v) * nz; RES[b1] -= v * nx; RES[b1 + 1] -= v * ny; RES[b1 + 2] -= v * nz; }
    let m2 = 0; for (let i = 0; i < N3; i += 3) { const q = RES[i] * RES[i] + RES[i + 1] * RES[i + 1] + RES[i + 2] * RES[i + 2]; if (q > m2) m2 = q; }
    return Math.sqrt(m2);
  }
  // remove the rigid translation and rotation of the displacement field
  function deRigid() {
    let sx = 0, sy = 0, sz = 0, cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < N3; i += 3) { sx += DX[i]; sy += DX[i + 1]; sz += DX[i + 2]; cx += X[i]; cy += X[i + 1]; cz += X[i + 2]; }
    sx /= N; sy /= N; sz /= N; cx /= N; cy /= N; cz /= N;
    let lx = 0, ly = 0, lz = 0, ixx = 0, iyy = 0, izz = 0, ixy = 0, ixz = 0, iyz = 0;
    for (let i = 0; i < N3; i += 3) { const x = X[i] - cx, y = X[i + 1] - cy, z = X[i + 2] - cz, a = DX[i] - sx, b = DX[i + 1] - sy, c = DX[i + 2] - sz; DX[i] = a; DX[i + 1] = b; DX[i + 2] = c;
      lx += y * c - z * b; ly += z * a - x * c; lz += x * b - y * a; ixx += y * y + z * z; iyy += x * x + z * z; izz += x * x + y * y; ixy -= x * y; ixz -= x * z; iyz -= y * z; }
    const a11 = iyy * izz - iyz * iyz, a12 = ixz * iyz - ixy * izz, a13 = ixy * iyz - ixz * iyy, det = ixx * a11 + ixy * a12 + ixz * a13;
    if (!(Math.abs(det) > 1e-9 * ixx * iyy * izz)) return;
    const wx = (a11 * lx + a12 * ly + a13 * lz) / det, wy = (a12 * lx + (ixx * izz - ixz * ixz) * ly + (ixy * ixz - ixx * iyz) * lz) / det, wz = (a13 * lx + (ixy * ixz - ixx * iyz) * ly + (ixx * iyy - ixy * ixy) * lz) / det;
    for (let i = 0; i < N3; i += 3) { const x = X[i] - cx, y = X[i + 1] - cy, z = X[i + 2] - cz; DX[i] -= wy * z - wz * y; DX[i + 1] -= wz * x - wx * z; DX[i + 2] -= wx * y - wy * x; }
  }
  // ------------------------------------------------------------------ stepping, swelling, rest
  let dt = o.dt0, delta = o.cap, pExp = 1, E = 0, Eth = 0, stepNo = 0, done = false, reason = '';
  let jam = false, gRate = o.swell, failCalls = 0, resLast = Infinity, nAcc = 0, nRej = 0, tauCur = 0, nTry = 0;
  let stallE = Infinity, stallAt = 0, idle = 0, nMu = 0; const whyCnt = [0, 0, 0, 0, 0]; let nCert = 0, certAt = 0, nSoc = 0, nProj = 0, nDir = 0, nPush = 0, swN = 0; const sHist = new Float64Array(80); let sJam = 0, jamFinal = false; let struggle = 0, slow = 0, mulUni = true, refA = new Int32Array(256); const refOld = new Int32Array(4 * Math.max(o.mDirect, o.mDirectBig) + 8);
  const info = { step: 0, moved: 0, movedMean: 0, sEff: 0, E: 0, contacts: 0, dt: 0, done: false, reason: '', dFar: Infinity, res: Infinity, delta: 0, rej: 0, tries: 0, admm: 0 };
  function fillInfo(moved, mean) {
    info.step = stepNo; info.moved = moved * L0; info.movedMean = mean * L0; info.sEff = sE >= sT ? cfg0.sTarget : sE * L0; info.E = Eth; info.contacts = nMu;
    info.dt = dt; info.done = done; info.reason = reason; info.dFar = dFar * L0; info.res = resLast / Fring; info.delta = delta; info.rej = nRej; info.tries = nTry; info.admm = admmIts;
    rod.sEff = info.sEff; rod.done = done; rod.reason = reason;
  }
  const cfg0 = { sTarget: cfg.sTarget };
  function wake() { done = false; reason = ''; failCalls = 0; idle = 0; stallE = Infinity; stallAt = stepNo; if (delta < 1e-3) delta = 1e-3; }
  // thickness of X capped at sT: scans with a growing working clearance until the tightest pair is inside the scan
  function thicknessCapped() {
    let tau = sT;
    for (let st = Math.min(sT, 0.5); ; st = Math.min(sT, st * 4)) {
      sW = st; setTables(); buildList(o.slackK * o.cap); nA = 0; scan(X, 0, o.slackK * o.cap, 0); nA = 0;
      tauMin = st; scan(X, 1, 0, 0); MU.fill(0);
      if (tauMin < st || st >= sT) { tau = Math.min(tauMin, sT); break; }
    }
    return tau;
  }
  function start() {
    mulUni = mulUni0; mulMean = mulSum0 / N || 1;
    const tau = thicknessCapped();
    sE = tau >= sT * (1 - 2e-3) ? sT : tau * (1 - 1e-3); sW = sE; tauCur = Math.min(tau, sE); setTables(); listOK = false;
    gradient(); E = energy(X); Eth = theta2(X); toWorld(); resLast = Infinity; fillInfo(0, 0);
  }
  function holdGaps(swelling, hold) {
    nPush = 0; if (!swelling) for (let a = 0; a < nA; a++) if (aG[a] < 0) { if (hold) aG[a] = 0; else nPush++; }
  }
  // Rest threshold for the max-norm residual (the rule of the reference check): with force-carrying contacts a
  // fraction relTol of the largest bending force of the shape (at least of one ring force); a free ring must come
  // down to restTolFree ring forces. k: margin factor of the caller.
  function restTarget(nCon, k) { return nCon > 0 ? k * o.relTol * Math.max(Fring, gMax) : Math.min(k, 1.2) * o.restTolFree * Fring; }
  // Rest certificate at the current shape (see certify): contacts within the tolerance band restGap may carry force.
  function restCert(maxIt) {
    const bandP = 1.5 * o.restGap * sW;
    nA = 0; scan(X, 0, Math.max(o.slackK * delta, 2 * bandP), bandP); gradient();
    let k = 0; for (let a = 0; a < nA; a++) if (aG[a] <= o.restGap * (aD[a] - aG[a])) { if (k !== a) { aP[k] = aP[a]; aQ[k] = aQ[a]; aU[k] = aU[a]; aV[k] = aV[a]; aN[3 * k] = aN[3 * a]; aN[3 * k + 1] = aN[3 * a + 1]; aN[3 * k + 2] = aN[3 * a + 2]; aG[k] = aG[a]; aD[k] = aD[a]; aRef[k] = aRef[a]; aO[k] = 0; } k++; }
    nA = k; nCert++;
    const r = certify(restTarget(nA, 1), maxIt);
    if (o.dbg) console.log('  CERT step', stepNo, 'res', (r / Fring).toExponential(2), 'nA', nA);
    return r;
  }
  function unjam() { jam = false; gRate = 0.05; swN = 0; stallE = Infinity; stallAt = stepNo; idle = 0; failCalls = 0; }
  function finish() {
    if (jam && !jamFinal && sE < sT) { unjam(); return; } const r = Math.min(resLast, restCert(3000)); resLast = r; done = true; reason = r <= restTarget(nA, 1.8) ? (jam ? 'jammed' : 'equilibrium') : 'stalled'; }
  function step() {
    if (done) { info.moved = 0; info.movedMean = 0; return info; }
    stepNo++; nTry = 0;
    let moved = 0, mean = 0, ok = false, hold = false, boost = slow > 0 ? 4 : 1; if (slow > 0) slow--;
    for (let tr = 0; tr < o.tries && !ok; tr++) {
      nTry++;
      // working clearance: swell towards sT as fast as the trust radius allows
      const swelling = sE < sT && !jam;
      if (swelling) { const g = Math.min(gRate, o.pushK * delta / sE), s = Math.min(sT, sE * (1 + g)); if (s !== sW) { sW = s; setTables(); } }
      else { const s = sE * (1 - 0.5 * o.accTol); if (sW !== s) { sW = s; setTables(); } }   // after swelling the solver holds the middle of the tolerance band
      if (!listOK || rcL - 2 * dispSinceBuild() < sW + o.slackK * o.cap + 0.05) buildList(o.slackK * o.cap);
      nA = 0; scan(X, 0, o.slackK * delta, o.actKd * delta);
      const mLim = struggle > 0 && mulUni && !swelling ? Math.max(o.mDirect, o.mDirectBig) : o.mDirect;   // not during a stiffness wave
      let direct = nA <= mLim;                               // few candidates (or a struggling endgame): exact contact solve
      if (!direct) { nA = 0; scan(X, 0, o.slackK * delta, o.actK * delta); }
      const dmin = Math.sqrt(dmin2), capMax = Math.min(o.cap, o.capPair * dmin);
      if (delta > capMax) delta = capMax;
      gradient();
      if (eqOn) { let e = 0; for (let i = 0; i < N; i++) { const a = Math.abs(1 - LEN[i]); if (a > e) e = a; } if (e < 1e-9) { eqOn = false; LT.fill(1); } }
      const free = swelling || eqOn;                       // no energy test while the rope swells or its edges equalise
      // gaps: while swelling violated pairs are pushed out (at most delta/2 per step); afterwards they are only held,
      // unless the deficit exceeds half of the accepted tolerance (then pushed, if the energy test allows it)
      const pushCap = o.pushK * delta;
      holdGaps(swelling, hold);
      // implicit solve; dt follows the trust radius: max |D| ~ delta
      let m = 0, mPrev = 0, dtPrev = 0, kap = 1, dtUsed = dt;
      for (let rs = 0; rs < 4; rs++) {
        const invdt = 1 / dt; dtUsed = dt;
        factorize(invdt, direct ? 0 : o.rhoK * pointStiff(invdt));
        if (eqOn) { const mc = eqResponse(); kap = mc > o.eqRate * delta ? o.eqRate * delta / mc : 1; }
        m = direct ? solveDirect(pushCap, kap, false) : solveStep(o.admm * boost, pushCap, kap);
        if (mPrev > 0 && m > 0 && dt !== dtPrev) { const p = Math.log(m / mPrev) / Math.log(dt / dtPrev); if (p > 0) pExp = Math.min(1, Math.max(0.25, p)); }
        if (m < 0.3 * delta && dt < o.dtMax && rs < 3) { mPrev = m; dtPrev = dt; dt = Math.min(o.dtMax, dt * Math.min(100, Math.max(2, Math.pow(0.9 * delta / Math.max(m, 1e-300), 1 / pExp)))); continue; }
        break;
      }
      resLast = kktRes(); if (direct) nDir++;
      for (let a = 0; a < nA; a++) MU[aRef[a]] = rhoCur * aSig[a];
      let nF = 0; for (let a = 0; a < nA; a++) if (aSig[a] > 0) nF++;
      // rest: the residual of the step equations is small (stricter when no contact carries force: soft modes of a free ring)
      if (!free && resLast <= restTarget(nF, 1) && tauCur >= sE * (1 - 2 * o.accTol)) {
        if (jam && !jamFinal) { unjam(); continue; }
        done = true; reason = jam ? 'jammed' : 'equilibrium'; break; }
      if (m > delta) dt *= Math.max(0.1, Math.pow(0.9 * delta / m, 1 / pExp));
      else if (m < 0.75 * delta && dt < o.dtMax) dt = Math.min(o.dtMax, dt * Math.min(5, Math.pow(0.9 * delta / Math.max(m, 1e-300), 1 / pExp)));
      let dmax = 0, ds = 0, clearOK = false;
      for (let soc = 0; ; soc++) {
        deRigid();
        const al = m > delta ? delta / m : 1;
        if (eqOn) for (let i = 0; i < N; i++) LT[i] = LEN[i] + al * kap * (1 - LEN[i]);
        for (let i = 0; i < N3; i++) Xn[i] = X[i] + al * DX[i];
        retract(Xn, 1e-13);
        let d2m = 0; ds = 0;
        for (let i = 0; i < N3; i += 3) { const a = Xn[i] - X[i], b = Xn[i + 1] - X[i + 1], c = Xn[i + 2] - X[i + 2], q = a * a + b * b + c * c; if (q > d2m) d2m = q; ds += Math.sqrt(q); }
        dmax = Math.sqrt(d2m);
        tauMin = sW; scan(Xn, 1, 0, 0);
        clearOK = tauMin >= sE * (1 - o.accTol) || tauMin >= tauCur * (1 - 1e-9);
        if (!clearOK && soc >= o.soc) {
          for (let pj = 0; pj < o.proj && !clearOK; pj++) {   // small residual violations: position-level clean-up
            if (!projectActive(Xn, 0.2 * o.accTol * sW)) break;
            retract(Xn, 1e-13); nProj++; tauMin = sW; scan(Xn, 1, 0, 0);
            clearOK = tauMin >= sE * (1 - o.accTol) || tauMin >= tauCur * (1 - 1e-9);
          }
          d2m = 0; ds = 0; for (let i = 0; i < N3; i += 3) { const a = Xn[i] - X[i], b = Xn[i + 1] - X[i + 1], c = Xn[i + 2] - X[i + 2], q = a * a + b * b + c * c; if (q > d2m) d2m = q; ds += Math.sqrt(q); } dmax = Math.sqrt(d2m);
        }
        if (clearOK || soc >= o.soc || !(dmax < 0.49 * dmin)) break;
        // second-order correction: the nonlinear gap error of the trial becomes an offset of the linear constraint
        let same = false;
        if (direct) { const nOld = nA; for (let a = 0; a < nA; a++) refOld[a] = aRef[a]; nA = 0; scan(X, 0, o.slackK * delta, o.actKd * delta);
          same = nA === nOld; for (let a = 0; a < nA && same; a++) if (aRef[a] !== refOld[a]) same = false;
          if (nA > 2 * mLim) { direct = false; nA = 0; scan(X, 0, o.slackK * delta, o.actK * delta); } }
        else { const nOld = nA; if (refA.length < nA) refA = new Int32Array(2 * nA + 64); for (let a = 0; a < nA; a++) refA[a] = aRef[a];
          nA = 0; scan(X, 0, o.slackK * delta, o.actK * delta);
          same = nA === nOld; for (let a = 0; a < nA && same; a++) if (aRef[a] !== refA[a]) same = false; }
        holdGaps(swelling, hold);
        for (let a = 0; a < nA; a++) {
          const nx = aN[3 * a], ny = aN[3 * a + 1], nz = aN[3 * a + 2], u = aU[a], v = aV[a], a0 = 3 * aP[a], a1 = a0 + 3 < N3 ? a0 + 3 : 0, b0 = 3 * aQ[a], b1 = b0 + 3 < N3 ? b0 + 3 : 0;
          const eP = (1 - u) * (nx * DX[a0] + ny * DX[a0 + 1] + nz * DX[a0 + 2]) + u * (nx * DX[a1] + ny * DX[a1 + 1] + nz * DX[a1 + 2]);
          const eQ = (1 - v) * (nx * DX[b0] + ny * DX[b0 + 1] + nz * DX[b0 + 2]) + v * (nx * DX[b1] + ny * DX[b1 + 1] + nz * DX[b1 + 2]);
          const err = pairGap(Xn, a) - (aG[a] + al * (eQ - eP)); aO[a] = err < 0 ? err / al : 0;
        }
        if (direct) m = solveDirect(pushCap, kap, same);
        else { if (!same) factorize(1 / dtUsed, o.rhoK * pointStiff(1 / dtUsed)); m = solveStep(o.admm * boost, pushCap, kap); }
        nSoc++;
        for (let a = 0; a < nA; a++) MU[aRef[a]] = rhoCur * aSig[a];
      }
      if (o.dbg && !clearOK && nRej < o.dbg) { let w = -1, wg = 1e9, pv = 0; for (let a = 0; a < nA; a++) { const g = pairGap(Xn, a); if (g < wg) { wg = g; w = a; } }
        const al = m > delta ? delta / m : 1; let lin = 0; if (w >= 0) { const a = w, nx = aN[3 * a], ny = aN[3 * a + 1], nz = aN[3 * a + 2], u = aU[a], v = aV[a], a0 = 3 * aP[a], a1 = a0 + 3 < N3 ? a0 + 3 : 0, b0 = 3 * aQ[a], b1 = b0 + 3 < N3 ? b0 + 3 : 0;
          lin = aG[a] + al * ((1 - v) * (nx * DX[b0] + ny * DX[b0 + 1] + nz * DX[b0 + 2]) + v * (nx * DX[b1] + ny * DX[b1 + 1] + nz * DX[b1 + 2]) - (1 - u) * (nx * DX[a0] + ny * DX[a0 + 1] + nz * DX[a0 + 2]) - u * (nx * DX[a1] + ny * DX[a1 + 1] + nz * DX[a1 + 2])); }
        console.log('  REJ2 step', stepNo, 'try', tr, 'delta', delta.toExponential(2), 'm', m.toExponential(2), 'al', al.toFixed(3), 'tauMin/sE-1', (tauMin / sE - 1).toExponential(2), 'tauCur/sE-1', (tauCur / sE - 1).toExponential(2), 'nA', nA, 'worstActive gap', wg.toExponential(2), 'its lin pred', lin.toExponential(2), 'aG', w >= 0 ? aG[w].toExponential(2) : '', 'aO', w >= 0 ? aO[w].toExponential(2) : '', 'ref', w >= 0 ? (aRef[w] < offS ? 'V' : aRef[w] < offF ? 'S' : 'F') + aP[w] + '-' + aQ[w] : '', 'sig', w >= 0 ? aSig[w].toExponential(2) : '', 'admm', admmIts, 'dsig', dsigLast.toExponential(2), 'pv', pvLast.toExponential(2), 'dmax', dmax.toExponential(2)); }
      const En = energy(Xn);
      let why = 0;
      if (!(dmax < 0.49 * dmin)) why = 1;                    // anti-tunnelling bound
      else if (!clearOK) why = 2;                            // clearance
      else if (!free && !(En <= E * (1 + 1e-13))) why = 3;   // energy must not grow
      else if (!(En === En)) why = 4;
      if (why === 0 && !free && mulUni) { const t2 = theta2(Xn); if (!(t2 <= Eth * (1 + 3e-7))) why = 5; }   // reported energy (sum theta^2) must not grow either
      if (o.dbg && (why === 3 || why === 5) && nRej < o.dbg) { let gd = 0; for (let i = 0; i < N3; i++) gd += G[i] * DX[i]; const al = m > delta ? delta / m : 1;
        console.log('  REJ' + why, 'step', stepNo, 'try', tr, 'delta', delta.toExponential(2), 'm', m.toExponential(2), 'al', al.toFixed(3), 'dE/E', ((En - E) / E).toExponential(2), 'dTh/Th', ((theta2(Xn) - Eth) / Eth).toExponential(2), 'lin dE/E', (al * gd / E).toExponential(2), 'dt', dtUsed.toExponential(1), 'nA', nA, 'pv', pvLast.toExponential(2), 'dsig', dsigLast.toExponential(2), 'admm', admmIts, 'res', (resLast / Fring).toExponential(2), 'tauCur-1', (tauCur / sE - 1).toExponential(2), 'hold', hold); if (why === 5) why = 3; }
      if (why === 5) why = 3;
      if (why === 0) {
        X.set(Xn); accB += dmax; DXP.set(DX); haveP = true; E = En; Eth = theta2(X); LAM.set(NU); moved = dmax; mean = ds / N; ok = true; nAcc++;
        const sOld = sE; tauCur = tauMin;
        if (swelling) { if (tauMin >= sW * (1 - 0.5 * o.accTol)) sE = Math.max(sE, sW); else if (tauMin > sE) sE = tauMin; }
        if (swelling) { const fr = (sE - sOld) / Math.max(sW - sOld, 1e-300); if (fr < 0.3) gRate = Math.max(1e-3, gRate * 0.6); else if (fr > 0.8) gRate = Math.min(o.swell, gRate * 1.5);
          // jammed: the clearance grew by less than 0.5 % during the last 80 accepted steps. The first verdicts are
          // provisional: swelling is tried again at rest (the relaxed knot may have room); final when a retry gained < 1 %
          const k = swN % 80; if (swN >= 80 && sE <= sHist[k] * 1.005) { jam = true; if (sE < sJam * 1.01) jamFinal = true; sJam = sE; } sHist[k] = sE; swN++; }
        delta = Math.min(capMax, delta * 1.5);
      } else {
        nRej++; whyCnt[why]++; haveP = false;
        if (why === 3 && !hold && nPush > 0) hold = true;                      // the repair of small deficits cost energy: retry without it
        else { if (why === 3 && !direct) struggle = 12; if (why === 3 && mulUni && pvLast > o.admmTol * delta && boost < 8) boost *= 2; else delta *= 0.5; if (why === 3) hold = true; }
        if (swelling && why === 2) gRate = Math.max(1e-3, gRate * 0.6);
      }
    }
    nMu = 0; for (let a = 0; a < nA; a++) if (aSig[a] > 0) nMu++;
    if (ok && nTry === 1 && struggle > 0) struggle--;
    if (!done) {
      if (!ok) { failCalls++; if (failCalls >= 2) finish(); }
      else {
        failCalls = 0;
        if ((sE < sT && !jam) || eqOn) { stallE = Infinity; stallAt = stepNo; idle = 0; }
        else {
          // progress test: the energy must fall by creepTol (relative) within stallWin steps, otherwise the run ends
          if (E < stallE * (1 - o.creepTol)) { stallE = E; stallAt = stepNo; }
          if ((nTry > 1 || moved < 0.05 * delta || mean < 1e-3) && stepNo - certAt >= o.certEvery) { certAt = stepNo; const r = restCert(400); if (r <= restTarget(nA, 1.4)) { resLast = r; if (jam && !jamFinal) unjam(); else { done = true; reason = jam ? 'jammed' : 'equilibrium'; } }
            else if (moved < 0.05 * delta) { struggle = 12; slow = 12; } }   // tiny steps far from rest: the contact solve is the problem
          idle = mean < 1e-4 ? idle + 1 : 0;
          if (!done && (stepNo - stallAt > o.stallWin || idle > o.stallWin)) finish();
        }
      }
    }
    toWorld(); fillInfo(moved, mean);
    return info;
  }
  const rod = { N: N, L0: L0, sTarget: cfg.sTarget, energyForm: 'cos', x: xw, sEff: 0, info: info, done: false, reason: '', step: step,
    setStiffMul: function (arr) { setMul(arr); let s = 0, u = true; for (let i = 0; i < N; i++) { s += MUL[i]; if (MUL[i] !== 1) u = false; } mulUni = u; mulMean = s / N || 1; E = energy(X); wake(); fillInfo(0, 0); },
    setTarget: function (s) { cfg0.sTarget = s; rod.sTarget = s; sT = s / L0; if (sE > sT) sE = sT; if (tauCur > sE) tauCur = sE; sW = sE; jam = false; jamFinal = false; sJam = 0; swN = 0; gRate = o.swell; setTables(); listOK = false; wake(); fillInfo(0, 0); },
    debug: function () { return { nL: nL, nA: nA, nFact: nFact, nSolve: nSolve, builds: builds, acc: nAcc, rej: nRej, cdS: cdS, eq: eqOn, soc: nSoc, proj: nProj, cert: nCert, direct: nDir, dt: dt, delta: delta, sW: sW * L0, jam: jam, gRate: gRate, pExp: pExp, why: whyCnt.join('/') }; } };
  start();
  return rod;
}
return makeRod;
})();
if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'pd', makeRod: makeRod };
