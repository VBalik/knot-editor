'use strict';
// ref.js — reference engine of the rod lab: simple, slow, trustworthy. For N <= ~300. Norm: test/rodlab/SPEC.md.
// Ground truth for the fast engines on small cases and a smoke test of run.js. Dense O(N^3) algebra, brute-force pairs.
//
// Model: closed polygon, edges L0 (hard), energy 2*sum m_i(1-cos theta_i) ('cos' form), hard frictionless
// self-avoidance exactly as SPEC par.1 defines it (all vertex pairs and all segment pairs with cd >= 2, via lab.js).
//
// Dynamics: overdamped flow (velocity = force). One step = constrained backward Euler of that flow:
//     min over d:  |d|^2/(2 tau) + grad E . d + d.K d/2     K = Hessian of sum m|x[i-1]-2x[i]+x[i+1]|^2/L0^2 (it equals
//     s.t. edge rows     e_i.(d[i+1]-d[i]) = target - |e_i|      the 'cos' energy when all edges are L0), plus the
//          contact rows  n.(d_P-d_Q) >= -gap                     string stiffness of edges under tension
// n = line of the closest points (no friction). The QP is solved exactly (dual active set, dense), then the nonlinear
// constraints are restored with the SAME constraint directions (SHAKE iteration), so the constraint forces of an
// accepted step are forces along edges plus non-negative pushes along contact normals and nothing else.
// A fixed point (d = 0) is therefore a true KKT point: grad E = J^T lambda + C^T mu, mu >= 0 (what lab.kkt tests).
// The rigid part of every step (translation, rotation) is removed: internal forces have no net force or torque.
//
// Why not the explicit bending step that was planned first: the flow is 4th order, an explicit step is stable only for
// tau <= L0^2/16; the slowest mode of an N-gon then needs ~N^4/300 steps (N = 128: ~1e6) and the rod creeps for most
// of them — exactly the 'barely moving' phase G7 forbids. The implicit step has no stability limit; tau follows the
// displacement cap (x2 after a step that used less than half of it, shrunk when a trial exceeds it or is rejected).
//
// Order of work on a raw lift: edges are equalised first (<= eqFrac*cap per edge and step), then sEff swells to
// sTarget (<= swellFrac*cap per step), then pure relaxation. If the swelling cannot go on: reason 'jammed'.
//
// Rest: 'equilibrium' after quietSteps consecutive steps at tau = tauMax with moved < quietMove*L0 OR own KKT residual
// < quietRes. The force test is needed: for modes that are neutral in the true energy but stiff in the step model
// (the rod sliding along itself in a symmetric knot) the steps stay ~1e-5*L0 for hundreds of steps after all forces
// have vanished (seen on T(2,3), N = 128, L/s = 60: residual 1e-3 of the ring force, 800 steps of creep).
//
// No tunnelling. cap = capFrac*min(L0, dmin), capFrac = 0.2, dmin = smallest distance between non-adjacent segments
// at the start of the step. Every vertex moves by <= cap (checked after the step). Along the straight-line motion
// x0 -> x1 every point of every segment then moves by <= cap, the distance between two non-adjacent segments changes
// by <= 2*cap <= 0.4*dmin and stays >= 0.6*dmin > 0 the whole way: no two strands can pass through each other.
// In addition every accepted state is verified by brute force: clear(x, sEff) >= 1 - 1e-7 (so the clearance never
// comes near 0.95), every edge equal to its target within 1e-10*L0, and after the swelling the energy does not rise.
// A trial that fails any test is repeated with a smaller tau (or smaller pushes); nothing is ever accepted unverified.
//
// Limits (see open issues in the lab report): cost O(N^3) per step (N = 128: ~10 ms, N = 260: ~80 ms); thick and tight
// knots (s > ~5*L0 with long runs at the curvature limit) make SHAKE fail often, steps become tiny and slow.
// Not self-contained on purpose (lab.js gives the normative geometry); it is not meant for index.html.
const lab = require('../lab.js');

const DEF = {
  capFrac: 0.2,       // vertex displacement per step <= capFrac*min(L0, dmin)
  useFrac: 0.9,       // the QP step may use this part of the cap (the rest is left to the constraint corrections)
  tauMax: 1e8,        // largest time step, units L0^2/(joint stiffness)
  tauMin: 1e-8,
  quietMove: 1e-5,    // rest: moved < quietMove*L0 ...
  quietRes: 0.003,    // ... or own KKT residual < quietRes (units of (2pi/N)^3/L0, as lab.kkt().res) ...
  quietSteps: 30,     // ... at tau = tauMax for this many consecutive steps
  stallSteps: 200,    // quiet but tau cannot reach tauMax for this long -> stop ('equilibrium' if residual small, else 'stalled')
  restRes: 0.05,      // own KKT residual (units of (2pi/N)^3/L0) that still counts as equilibrium in the stall exit
  swellFrac: 0.5,     // growth of sEff per step <= swellFrac*cap
  eqFrac: 0.25,       // edge equalisation per step <= eqFrac*cap per edge
  marginCaps: 2.5,    // contact candidates: gap <= marginCaps*cap
  tolClear: 1e-7,     // accepted states: clear >= 1 - tolClear
  tolEdge: 1e-10,     // accepted states: | |e_i| - target | <= tolEdge*L0
  tolE: 1e-11,        // accepted relaxation steps: E_new <= E_old*(1 + tolE)
  geo: true,          // add the geometric stiffness of TENSILE edges to the step operator (never the compressive one)
  maxTrials: 80, maxAS: 120, blockAS: 12, maxSOC: 40
};

// ---------------------------------------------------------------- dense linear algebra

// in-place Cholesky (lower triangle), false if not positive definite
function cholesky(a, n) {
  for (let j = 0; j < n; j++) {
    const rj = j * n;
    let d = a[rj + j];
    for (let k = 0; k < j; k++) d -= a[rj + k] * a[rj + k];
    if (!(d > 0)) return false;
    d = Math.sqrt(d); a[rj + j] = d;
    for (let i = j + 1; i < n; i++) {
      const ri = i * n;
      let s = a[ri + j];
      for (let k = 0; k < j; k++) s -= a[ri + k] * a[rj + k];
      a[ri + j] = s / d;
    }
  }
  return true;
}
function cholSolve(a, n, b) {
  for (let i = 0; i < n; i++) { const ri = i * n; let s = b[i]; for (let k = 0; k < i; k++) s -= a[ri + k] * b[k]; b[i] = s / a[ri + i]; }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= a[k * n + i] * b[k]; b[i] = s / a[i * n + i]; }
}
// inverse of an SPD matrix (a is destroyed); null if not positive definite
function spdInverse(a, n) {
  if (!cholesky(a, n)) return null;
  const li = new Float64Array(n * n);                    // L^-1, stored transposed: li[j*n+i] = (L^-1)[i][j]
  for (let j = 0; j < n; j++) {
    const cj = j * n;
    li[cj + j] = 1 / a[cj + j];
    for (let i = j + 1; i < n; i++) { const ri = i * n; let s = 0; for (let k = j; k < i; k++) s -= a[ri + k] * li[cj + k]; li[cj + i] = s / a[ri + i]; }
  }
  const b = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    const ci = i * n, cj = j * n;
    let s = 0;
    for (let k = i; k < n; k++) s += li[ci + k] * li[cj + k];
    b[ci + j] = s; b[cj + i] = s;
  }
  return b;
}

// ---------------------------------------------------------------- geometry (norm: lab.js)

function flatten(x) {
  if (x.length && typeof x[0] !== 'number') {
    const out = new Float64Array(3 * x.length);
    for (let i = 0; i < x.length; i++) { const p = x[i]; out[3 * i] = p[0] !== undefined ? p[0] : p.x; out[3 * i + 1] = p[1] !== undefined ? p[1] : p.y; out[3 * i + 2] = (p[2] !== undefined ? p[2] : p.z) || 0; }
    return out;
  }
  return Float64Array.from(x);
}
function cdOf(i, j, N) { const d = Math.abs(i - j); return d < N - d ? d : N - d; }

// One brute-force pass over all pairs with cd >= 2 (SPEC par.1): returns {clear, dmin}; dmin = smallest distance between
// non-adjacent segments (exact when < max(s + margin, L0)). If list is given, it receives every pair with
// gap = d - s_req <= margin as a contact candidate {vP, P, vQ, Q, u, v, phi, n[3], key}:
// a feature is a vertex (vP: true, P = vertex index) or the inside of a segment (vP: false, P = segment index, u).
function scan(x, N, L0, s, margin, list) {
  let clear = Infinity, dmin = Infinity;
  const half = N >> 1, sq = new Float64Array(half + 1);
  for (let k = 1; k <= half; k++) sq[k] = lab.sReq(k * L0, s);
  for (let i = 0; i < N; i++) {
    const xi = x[3 * i], yi = x[3 * i + 1], zi = x[3 * i + 2];
    for (let j = i + 2; j < N; j++) {
      const cd = j - i < N - (j - i) ? j - i : N - (j - i);
      if (cd < 2) continue;
      const dx = xi - x[3 * j], dy = yi - x[3 * j + 1], dz = zi - x[3 * j + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz), r = d / sq[cd];
      if (r < clear) clear = r;
      if (list && d - sq[cd] <= margin && d > 0) list.push({ vP: true, P: i, vQ: true, Q: j, u: 0, v: 0, phi: d - sq[cd], n: [dx / d, dy / d, dz / d], key: 'v' + i + '|v' + j });
    }
  }
  const mid = new Float64Array(3 * N), hl = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = 3 * i, b = 3 * ((i + 1) % N);
    mid[a] = 0.5 * (x[a] + x[b]); mid[a + 1] = 0.5 * (x[a + 1] + x[b + 1]); mid[a + 2] = 0.5 * (x[a + 2] + x[b + 2]);
    hl[i] = 0.5 * Math.hypot(x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]);
  }
  const reach = Math.max(s + margin, L0), seen = list ? new Map() : null;
  for (let i = 0; i < N; i++) for (let j = i + 2; j < N; j++) {
    if (i === 0 && j === N - 1) continue;
    const mx = mid[3 * i] - mid[3 * j], my = mid[3 * i + 1] - mid[3 * j + 1], mz = mid[3 * i + 2] - mid[3 * j + 2];
    const lim = reach + hl[i] + hl[j];
    if (mx * mx + my * my + mz * mz > lim * lim) continue;
    const q = lab.segSeg(x, i, j), dl = (j + q.v) - (i + q.u), a = L0 * (dl < N - dl ? dl : N - dl);
    const req = lab.sReq(a, s), r = q.d / req;
    if (r < clear) clear = r;
    if (q.d < dmin) dmin = q.d;
    if (!list || q.d - req > margin || !(q.d > 0)) continue;
    const vP = q.u === 0 || q.u === 1, vQ = q.v === 0 || q.v === 1;
    if (vP && vQ) continue;                                // a vertex pair: listed above (or adjacent vertices: never binds)
    const P = vP ? (q.u === 1 ? (i + 1) % N : i) : i, Q = vQ ? (q.v === 1 ? (j + 1) % N : j) : j;
    const key = (vP ? 'v' : 's') + P + '|' + (vQ ? 'v' : 's') + Q;
    if (seen.has(key)) { const o = list[seen.get(key)]; if (q.d - req < o.phi) o.phi = q.d - req; continue; }
    const i1 = 3 * ((i + 1) % N), j1 = 3 * ((j + 1) % N), n = [0, 0, 0];
    for (let c = 0; c < 3; c++) n[c] = (x[3 * i + c] + q.u * (x[i1 + c] - x[3 * i + c]) - x[3 * j + c] - q.v * (x[j1 + c] - x[3 * j + c])) / q.d;
    seen.set(key, list.length);
    list.push({ vP, P, vQ, Q, u: vP ? 0 : q.u, v: vQ ? 0 : q.v, phi: q.d - req, n, key });
  }
  return { clear, dmin };
}

// current gap of a candidate: smallest d - s_req over the vertex pair itself (if it is one) and over every segment
// pair (cd >= 2) made of the segments its two features belong to (a vertex belongs to two segments)
function gapOf(x, N, L0, s, c) {
  let phi = Infinity;
  if (c.vP && c.vQ) {
    const a = 3 * c.P, b = 3 * c.Q;
    phi = Math.hypot(x[a] - x[b], x[a + 1] - x[b + 1], x[a + 2] - x[b + 2]) - lab.sReq(cdOf(c.P, c.Q, N) * L0, s);
  }
  for (let p = c.vP ? 0 : 1; p < 2; p++) for (let q = c.vQ ? 0 : 1; q < 2; q++) {
    let i = p === 0 ? (c.P + N - 1) % N : c.P, j = q === 0 ? (c.Q + N - 1) % N : c.Q;
    if (cdOf(i, j, N) < 2) continue;
    if (i > j) { const t = i; i = j; j = t; }
    const r = lab.segSeg(x, i, j), dl = (j + r.v) - (i + r.u), a = L0 * (dl < N - dl ? dl : N - dl);
    const g = r.d - lab.sReq(a, s);
    if (g < phi) phi = g;
  }
  return phi;
}

// remove the rigid part of the step x0 -> x1 (in place in x1): net translation and net rotation (exact rotation)
function removeRigid(x0, x1, N) {
  let cx = 0, cy = 0, cz = 0, tx = 0, ty = 0, tz = 0;
  for (let i = 0; i < N; i++) { cx += x0[3 * i]; cy += x0[3 * i + 1]; cz += x0[3 * i + 2]; tx += x1[3 * i]; ty += x1[3 * i + 1]; tz += x1[3 * i + 2]; }
  cx /= N; cy /= N; cz /= N; tx = tx / N - cx; ty = ty / N - cy; tz = tz / N - cz;
  let lx = 0, ly = 0, lz = 0, ixx = 0, iyy = 0, izz = 0, ixy = 0, ixz = 0, iyz = 0;
  for (let i = 0; i < N; i++) {
    const rx = x0[3 * i] - cx, ry = x0[3 * i + 1] - cy, rz = x0[3 * i + 2] - cz;
    const dx = x1[3 * i] - x0[3 * i] - tx, dy = x1[3 * i + 1] - x0[3 * i + 1] - ty, dz = x1[3 * i + 2] - x0[3 * i + 2] - tz;
    lx += ry * dz - rz * dy; ly += rz * dx - rx * dz; lz += rx * dy - ry * dx;
    ixx += ry * ry + rz * rz; iyy += rx * rx + rz * rz; izz += rx * rx + ry * ry; ixy -= rx * ry; ixz -= rx * rz; iyz -= ry * rz;
  }
  // omega = I^-1 L (3x3, Cramer)
  const det = ixx * (iyy * izz - iyz * iyz) - ixy * (ixy * izz - iyz * ixz) + ixz * (ixy * iyz - iyy * ixz);
  let wx = 0, wy = 0, wz = 0;
  if (Math.abs(det) > 1e-300) {
    wx = (lx * (iyy * izz - iyz * iyz) - ixy * (ly * izz - iyz * lz) + ixz * (ly * iyz - iyy * lz)) / det;
    wy = (ixx * (ly * izz - iyz * lz) - lx * (ixy * izz - iyz * ixz) + ixz * (ixy * lz - ly * ixz)) / det;
    wz = (ixx * (iyy * lz - ly * iyz) - ixy * (ixy * lz - ly * ixz) + lx * (ixy * iyz - iyy * ixz)) / det;
  }
  const ang = Math.hypot(wx, wy, wz);
  let kx = 0, ky = 0, kz = 0, sn = 0, cs = 1;
  if (ang > 1e-300) { kx = -wx / ang; ky = -wy / ang; kz = -wz / ang; sn = Math.sin(ang); cs = Math.cos(ang); }   // rotate back by -omega
  const ncx = cx + tx, ncy = cy + ty, ncz = cz + tz;       // centroid of x1
  for (let i = 0; i < N; i++) {
    const rx = x1[3 * i] - ncx, ry = x1[3 * i + 1] - ncy, rz = x1[3 * i + 2] - ncz;
    const kr = kx * rx + ky * ry + kz * rz;
    x1[3 * i] = cx + rx * cs + (ky * rz - kz * ry) * sn + kx * kr * (1 - cs);
    x1[3 * i + 1] = cy + ry * cs + (kz * rx - kx * rz) * sn + ky * kr * (1 - cs);
    x1[3 * i + 2] = cz + rz * cs + (kx * ry - ky * rx) * sn + kz * kr * (1 - cs);
  }
}

// ---------------------------------------------------------------- the engine

function makeRod(cfg) {
  const o = Object.assign({}, DEF, cfg.opts || {});
  let x = flatten(cfg.x);
  const N = x.length / 3, n3 = 3 * N;
  if (!(N >= 4)) throw new Error('ref: N >= 4 required');
  let per = 0;
  for (let i = 0; i < N; i++) { const a = 3 * i, b = 3 * ((i + 1) % N); per += Math.hypot(x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]); }
  const L0 = per / N, theta0 = 2 * Math.PI / N;
  let sTarget = +cfg.sTarget;
  let stiff = cfg.stiffMul ? Float64Array.from(cfg.stiffMul) : null;
  const tau0 = lab.thickness(x).tau;
  let sEff = tau0 >= sTarget * (1 - 1e-4) ? sTarget : tau0 * (1 - 1e-12);   // a restart from rest (Float32 noise) does not re-swell
  let tau = o.tauMax, push = 1, hold = 0, quiet = 0, quietAny = 0, blocked = 0, nStep = 0, woke = true;
  let done = false, reason = '';
  let yEdge = new Float64Array(N);                         // edge multipliers of the last accepted step (>0: compression)
  let warm = new Map();                                    // contacts that pushed in the last step: key -> multiplier
  const rod = {
    name: 'ref', N, L0, sTarget, energyForm: 'cos', x, sEff, done, reason, info: null,
    step, setStiffMul, setTarget
  };
  rod.info = mkInfo(0, 0, 0, 0, 0, NaN);

  function mkInfo(moved, movedMean, contacts, dFar, res, clear) {
    return { step: nStep, moved, movedMean, sEff, E: lab.bendSum(x), contacts, dt: tau, done, reason, dFar, res, clear };
  }
  function publish(info) { rod.x = x; rod.sEff = sEff; rod.done = done; rod.reason = reason; rod.sTarget = sTarget; rod.info = info; return info; }
  function setStiffMul(arr) { stiff = arr ? Float64Array.from(arr) : null; wake(); }
  function setTarget(s) { sTarget = +s; if (sEff > sTarget) sEff = sTarget; rod.sTarget = sTarget; rod.sEff = sEff; wake(); }
  function wake() { done = false; reason = ''; quiet = 0; quietAny = 0; blocked = 0; woke = true; rod.done = false; rod.reason = ''; }

  // B = (I/tau + K' + geo)^-1 restricted to zero-mean fields (rows of the constraints and the gradient have zero sum,
  // so the translation mode is taken out analytically instead of being inverted with a huge 'tau/N' entry)
  function buildB(tauV) {
    const a = new Float64Array(N * N);
    for (let i = 0; i < N; i++) {
      const m = 2 * (stiff ? stiff[i] : 1), p = (i + N - 1) % N, n = (i + 1) % N, id = [p, i, n], cf = [1, -2, 1];
      for (let q = 0; q < 3; q++) for (let r = 0; r < 3; r++) a[id[q] * N + id[r]] += m * cf[q] * cf[r];
    }
    if (o.geo) for (let i = 0; i < N; i++) {
      // tension of edge i in the quadratic model: -(y_i + w_i), w_i = L0*sum over its two joints of 2m(1-cos)
      const k = -yEdge[i] / L0 - geoW[i];
      if (!(k > 0)) continue;
      const n = (i + 1) % N;
      a[i * N + i] += k; a[n * N + n] += k; a[i * N + n] -= k; a[n * N + i] -= k;
    }
    const sig = 1 / N;
    for (let i = 0; i < N * N; i++) a[i] += sig;
    for (let i = 0; i < N; i++) a[i * N + i] += 1 / tauV;
    const b = spdInverse(a, N);
    if (!b) return null;
    const sub = 1 / (N * (1 / tauV + 1));
    for (let i = 0; i < N * N; i++) b[i] -= sub;
    return b;
  }
  const geoW = new Float64Array(N);

  function step() {
    if (done) { const inf = Object.assign({}, rod.info, { moved: 0, movedMean: 0 }); return publish(inf); }
    const x0 = x;
    // --- geometry at x0
    const eu = new Float64Array(n3), len = new Float64Array(N);
    let errMax = 0;
    for (let i = 0; i < N; i++) {
      const a = 3 * i, b = 3 * ((i + 1) % N), ex = x0[b] - x0[a], ey = x0[b + 1] - x0[a + 1], ez = x0[b + 2] - x0[a + 2];
      const l = Math.hypot(ex, ey, ez);
      len[i] = l; eu[a] = ex / l; eu[a + 1] = ey / l; eu[a + 2] = ez / l;
      if (Math.abs(l - L0) > errMax) errMax = Math.abs(l - L0);
    }
    const equalized = errMax <= 1e-9 * L0;
    const sc0 = scan(x0, N, L0, sEff, 0, null);
    const cap = o.capFrac * Math.min(L0, sc0.dmin);
    const g = lab.bendGrad(x0, 'cos', stiff);
    for (let k = 0; k < n3; k++) g[k] *= L0 * L0;
    const E0 = lab.bendEnergy(x0, 'cos', stiff);
    { const th = lab.angles(x0);
      for (let i = 0; i < N; i++) { const n = (i + 1) % N; geoW[i] = 2 * (stiff ? stiff[i] : 1) * (1 - Math.cos(th[i])) + 2 * (stiff ? stiff[n] : 1) * (1 - Math.cos(th[n])); } }
    const checkE = equalized && sEff === sTarget && !woke && sc0.clear >= 1 - o.tolClear;
    // Edges are equalised first, the swelling starts after it: an input edge shorter than L0 is itself a 'pair closer
    // than s_req' in the discrete norm (segments i and i+2 meet at its two ends), only its lengthening cures that.
    const wantSwell = sEff < sTarget && equalized, hasPush = wantSwell || !equalized;
    let Bc = null, BcTau = -1, acc = null, pushUsed = push, nTrial = 0, fails = '';
    for (let trial = 0; trial < o.maxTrials && !acc; trial++) {
      nTrial++;
      // --- targets of this trial
      let sTry = sEff;
      if (wantSwell && pushUsed > 0) { sTry = Math.min(sTarget, sEff + pushUsed * o.swellFrac * cap); if (sTarget - sTry < 1e-12 * sTarget) sTry = sTarget; }
      const tgt = new Float64Array(N), eqStep = pushUsed * o.eqFrac * cap;
      for (let i = 0; i < N; i++) { const c = len[i] - L0; tgt[i] = equalized ? L0 : len[i] - (c > eqStep ? eqStep : c < -eqStep ? -eqStep : c); }
      const cands = [];
      scan(x0, N, L0, sTry, o.marginCaps * cap, cands);
      if (BcTau !== tau) { Bc = buildB(tau); BcTau = tau; }
      let fail = Bc ? '' : 'factor', sol = null;
      if (!fail) { sol = solve(x0, eu, len, tgt, cands, Bc, g, sTry); if (!sol.ok) fail = sol.why; }
      if (!fail && sol.dmax > o.useFrac * cap) fail = 'big';
      let x1 = null, moved = 0, sum = 0, sc1 = null, E1 = 0;
      if (!fail) { x1 = shake(x0, tgt, cands, sol, sTry, g); if (!x1) fail = 'shake'; }
      if (!fail) {
        removeRigid(x0, x1, N);
        for (let i = 0; i < N; i++) { const d = Math.hypot(x1[3 * i] - x0[3 * i], x1[3 * i + 1] - x0[3 * i + 1], x1[3 * i + 2] - x0[3 * i + 2]); sum += d; if (d > moved) moved = d; }
        if (!(moved <= cap)) fail = 'cap';
      }
      if (!fail) {
        for (let i = 0; i < N && !fail; i++) { const a = 3 * i, b = 3 * ((i + 1) % N); if (!(Math.abs(Math.hypot(x1[b] - x1[a], x1[b + 1] - x1[a + 1], x1[b + 2] - x1[a + 2]) - tgt[i]) <= o.tolEdge * L0)) fail = 'edge'; }
      }
      if (!fail) { sc1 = scan(x1, N, L0, sTry, 0, null); if (!(sc1.clear >= 1 - o.tolClear)) fail = 'clear'; }
      if (!fail && checkE) { E1 = lab.bendEnergy(x1, 'cos', stiff); if (!(E1 <= E0 * (1 + o.tolE))) fail = 'energy'; }
      if (!fail) { acc = { x1, moved, sum, sTry, sol, sc1, tauUsed: tau }; break; }
      // --- rejected: smaller time step; if the step is already tiny, the constraint pushes themselves are too big
      fails += (fails ? ',' : '') + fail;
      if (fail !== 'big') hold = 6;
      if (hasPush && pushUsed > 0 && (tau <= 1e-3 || fail === 'infeasible')) { pushUsed *= 0.5; if (pushUsed < 1e-6) pushUsed = 0; continue; }
      const f = fail === 'big' ? Math.min(0.7, Math.max(0.02, 0.6 * o.useFrac * cap / sol.dmax)) : 0.5;
      tau *= f;
      if (tau < o.tauMin) break;
    }
    nStep++;
    if (!acc) {                                            // no acceptable step at all: stop honestly
      done = true; reason = 'stalled'; tau = Math.max(tau, o.tauMin);
      return publish(mkInfo(0, 0, 0, sc0.dmin, NaN, sc0.clear));
    }
    // --- accept
    x.set(acc.x1); sEff = acc.sTry; woke = false;
    yEdge = acc.sol.yE; warm = acc.sol.warm;
    if (hasPush) { if (pushUsed > 0) { push = Math.min(1, pushUsed * 2); blocked = 0; } else { push = 4e-6; blocked++; } } else { push = 1; blocked = 0; }
    const res = acc.sol.res / (L0 * theta0 * theta0 * theta0);
    // The force criterion is needed besides the displacement one: for modes that are neutral in the true energy but
    // not in the step model (the rod sliding along itself) the steps stay ~1e-5*L0 long after all forces are gone.
    const isQuiet = (acc.moved < o.quietMove * L0 || res < o.quietRes) && errMax <= 1e-9 * L0;
    if (isQuiet && acc.tauUsed >= o.tauMax) quiet++; else quiet = 0;
    if (isQuiet) quietAny++; else quietAny = 0;
    if (hold > 0) hold--; else if (acc.sol.dmax < 0.45 * o.useFrac * cap) tau = Math.min(o.tauMax, tau * 2);
    if (quiet >= o.quietSteps) {
      if (sEff === sTarget) { done = true; reason = 'equilibrium'; }
      else if (blocked >= o.quietSteps) { done = true; reason = 'jammed'; }
    } else if (quietAny >= o.stallSteps && (sEff === sTarget || blocked >= o.quietSteps)) {
      done = true; reason = sEff < sTarget ? 'jammed' : res <= o.restRes ? 'equilibrium' : 'stalled';
    }
    const inf = mkInfo(acc.moved, acc.sum / N, acc.sol.nPush, acc.sc1.dmin, res, acc.sc1.clear);
    inf.trials = nTrial; inf.fails = fails;
    return publish(inf);
  }

  // --- the QP of one step: dual active-set method (Goldfarb-Idnani) on dense matrices.
  // Rows 0..N-1: edges (equalities, always active); N+k: candidate k (inequality). W = G_S B G_S^T is kept
  // Cholesky-factored for the active rows S; a row is appended in O(R^2), a removal refactors the rows after it.
  function solve(x0, eu, len, tgt, cands, B, g, sTry) {
    const M = cands.length, RT = N + M;
    const rv = new Int32Array(4 * RT).fill(-1), ra = new Float64Array(12 * RT), rb = new Float64Array(RT);
    for (let i = 0; i < N; i++) {
      rv[4 * i] = (i + 1) % N; rv[4 * i + 1] = i;
      for (let c = 0; c < 3; c++) { ra[12 * i + c] = eu[3 * i + c]; ra[12 * i + 3 + c] = -eu[3 * i + c]; }
      rb[i] = tgt[i] - len[i];
    }
    for (let k = 0; k < M; k++) {
      const c = cands[k], r = N + k;
      let q = 0;
      const put = function (v, w) { if (w === 0) return; rv[4 * r + q] = v; for (let d = 0; d < 3; d++) ra[12 * r + 3 * q + d] = w * c.n[d]; q++; };
      if (c.vP) put(c.P, 1); else { put(c.P, 1 - c.u); put((c.P + 1) % N, c.u); }
      if (c.vQ) put(c.Q, -1); else { put(c.Q, -(1 - c.v)); put((c.Q + 1) % N, -c.v); }
      rb[r] = -c.phi;
    }
    const cols = new Array(RT);
    function col(r) {                                      // Z column: B * (row r)^T
      if (cols[r]) return cols[r];
      const z = new Float64Array(n3);
      for (let q = 0; q < 4; q++) {
        const v = rv[4 * r + q]; if (v < 0) continue;
        const ax = ra[12 * r + 3 * q], ay = ra[12 * r + 3 * q + 1], az = ra[12 * r + 3 * q + 2];
        for (let w = 0; w < N; w++) { const b = B[w * N + v]; z[3 * w] += b * ax; z[3 * w + 1] += b * ay; z[3 * w + 2] += b * az; }
      }
      return (cols[r] = z);
    }
    function rowDot(r, vec) {
      let s = 0;
      for (let q = 0; q < 4; q++) { const v = rv[4 * r + q]; if (v < 0) continue; s += ra[12 * r + 3 * q] * vec[3 * v] + ra[12 * r + 3 * q + 1] * vec[3 * v + 1] + ra[12 * r + 3 * q + 2] * vec[3 * v + 2]; }
      return s;
    }
    const delta = new Float64Array(n3);                    // current step
    // active rows: idx[a] (a < R), multipliers yv[a], W (lower triangle, original) and its factor Lf, both cap x cap
    let cap = N + 64, R = 0;
    let idx = new Int32Array(cap), yv = new Float64Array(cap), Wm = new Float64Array(cap * cap), Lf = new Float64Array(cap * cap);
    const pos = new Int32Array(M).fill(-1);                // position of candidate k in idx, -1 = inactive
    function grow() {
      const nc = cap * 2, w2 = new Float64Array(nc * nc), l2 = new Float64Array(nc * nc), i2 = new Int32Array(nc), y2 = new Float64Array(nc);
      for (let a = 0; a < R; a++) for (let b = 0; b <= a; b++) { w2[a * nc + b] = Wm[a * cap + b]; l2[a * nc + b] = Lf[a * cap + b]; }
      i2.set(idx.subarray(0, R)); y2.set(yv.subarray(0, R));
      cap = nc; Wm = w2; Lf = l2; idx = i2; yv = y2;
    }
    function factorRow(a) {                                // row a of the Cholesky factor from row a of Wm; false if not PD
      const ra_ = a * cap;
      for (let b = 0; b < a; b++) { const rb_ = b * cap; let s = Wm[ra_ + b]; for (let k = 0; k < b; k++) s -= Lf[ra_ + k] * Lf[rb_ + k]; Lf[ra_ + b] = s / Lf[rb_ + b]; }
      let d = Wm[ra_ + a];
      for (let k = 0; k < a; k++) d -= Lf[ra_ + k] * Lf[ra_ + k];
      if (!(d > 1e-10 * Wm[ra_ + a])) return false;        // (numerically) dependent on the rows before it
      Lf[ra_ + a] = Math.sqrt(d);
      return true;
    }
    function wRow(r, out) {                                // out[a] = G_r B G_idx[a]^T
      const z = col(r);
      for (let a = 0; a < R; a++) out[a] = rowDot(idx[a], z);
      const d = rowDot(r, z);
      return d;
    }
    const tmp = new Float64Array(RT + 1);
    function append(r, y0) {                               // add row r to the active set with multiplier y0; false: dependent row
      if (R + 1 > cap) grow();
      const d = wRow(r, tmp);
      for (let a = 0; a < R; a++) Wm[R * cap + a] = tmp[a];
      Wm[R * cap + R] = d;
      if (!factorRow(R)) return false;
      idx[R] = r; yv[R] = y0; if (r >= N) pos[r - N] = R;
      R++;
      return true;
    }
    function removeAt(a) {                                 // drop active row at position a
      pos[idx[a] - N] = -1;
      for (let b = a; b < R - 1; b++) {
        idx[b] = idx[b + 1]; yv[b] = yv[b + 1]; pos[idx[b] - N] = b;
        for (let c = 0; c < a; c++) Wm[b * cap + c] = Wm[(b + 1) * cap + c];
        for (let c = a; c <= b; c++) Wm[b * cap + c] = Wm[(b + 1) * cap + c + 1];
      }
      R--;
      for (let b = a; b < R; b++) if (!factorRow(b)) return false;
      return true;
    }
    function solveS(v) {                                   // v <- W_SS^-1 v (first R entries)
      for (let i = 0; i < R; i++) { const ri = i * cap; let s = v[i]; for (let k = 0; k < i; k++) s -= Lf[ri + k] * v[k]; v[i] = s / Lf[ri + i]; }
      for (let i = R - 1; i >= 0; i--) { let s = v[i]; for (let k = i + 1; k < R; k++) s -= Lf[k * cap + i] * v[k]; v[i] = s / Lf[i * cap + i]; }
    }
    function addStep(vec, t, extraRow) {                   // delta += t * (Z_S vec + Z_extra); yv += t * vec
      for (let a = 0; a < R; a++) {
        const v = t * vec[a]; if (v === 0) continue;
        const z = col(idx[a]);
        for (let k = 0; k < n3; k++) delta[k] += v * z[k];
        yv[a] += v;
      }
      if (extraRow >= 0) { const z = col(extraRow); for (let k = 0; k < n3; k++) delta[k] += t * z[k]; }
    }
    const out = { ok: false, why: 'qp', dmax: Infinity, cands, delta, rv, ra, rowDot, append, solveS, addStep, pos,
      getR: function () { return R; }, getIdx: function () { return idx; }, getY: function () { return yv; } };
    // --- start: edges + contacts that pushed in the last step, as equalities; drop the ones that would pull
    for (let i = 0; i < N; i++) if (!append(i, 0)) { out.why = 'chol'; return out; }
    for (let k = 0; k < M; k++) if (cands[k].phi <= 0 || warm.has(cands[k].key)) append(N + k, 0);   // a dependent row is left out
    // Equality solve on S. The multipliers of the last accepted step (yBase) are taken out of the gradient first:
    // near rest grad E is almost balanced by them, so the solve works with small numbers (no cancellation noise).
    const rhs = new Float64Array(RT + 1), gt = new Float64Array(n3);
    for (let pass = 0; ; pass++) {
      gt.set(g);
      for (let a = 0; a < R; a++) {
        const row = idx[a], y = row < N ? yEdge[row] : (warm.get(cands[row - N].key) || 0);
        yv[a] = y;
        if (y !== 0) for (let q = 0; q < 4; q++) { const v = rv[4 * row + q]; if (v < 0) continue; for (let c = 0; c < 3; c++) gt[3 * v + c] -= y * ra[12 * row + 3 * q + c]; }
      }
      for (let w = 0; w < N; w++) {
        let sx = 0, sy = 0, sz = 0;
        for (let v = 0; v < N; v++) { const b = B[w * N + v]; sx += b * gt[3 * v]; sy += b * gt[3 * v + 1]; sz += b * gt[3 * v + 2]; }
        delta[3 * w] = -sx; delta[3 * w + 1] = -sy; delta[3 * w + 2] = -sz;
      }
      for (let a = 0; a < R; a++) rhs[a] = rb[idx[a]] - rowDot(idx[a], delta);
      solveS(rhs);
      addStep(rhs, 1, -1);
      let ymax = 0, neg = false;
      for (let a = N; a < R; a++) if (yv[a] > ymax) ymax = yv[a];
      for (let a = R - 1; a >= N; a--) if (yv[a] < -1e-12 * ymax) { neg = true; if (!removeAt(a)) { out.why = 'chol'; return out; } }
      if (!neg) break;
      if (pass > M + 2) return out;
    }
    for (let a = N; a < R; a++) if (yv[a] < 0) yv[a] = 0;
    // --- dual ascent: add the most violated candidate; partial steps drop contacts whose push reaches zero
    const rr = new Float64Array(RT + 1), skip = new Uint8Array(M);
    for (let it = 0; ; it++) {
      if (it > o.maxAS + 4 * M) return out;
      let p = -1, worst = -1e-13 * L0;
      for (let k = 0; k < M; k++) { if (pos[k] >= 0 || skip[k]) continue; const sl = rowDot(N + k, delta) - rb[N + k]; if (sl < worst) { worst = sl; p = k; } }
      if (p < 0) break;
      let slack = worst, yp = 0;
      for (let inner = 0; ; inner++) {
        if (inner > M + 8) return out;
        const wpp = wRow(N + p, rr);
        let rho = wpp;
        const wS = Float64Array.from(rr.subarray(0, R));
        solveS(rr);
        for (let a = 0; a < R; a++) { rr[a] = -rr[a]; rho += wS[a] * rr[a]; }
        const tFull = rho > 1e-10 * wpp ? -slack / rho : Infinity;
        let tMax = Infinity, blk = -1;
        for (let a = N; a < R; a++) if (rr[a] < 0) { const t = yv[a] / -rr[a]; if (t < tMax) { tMax = t; blk = a; } }
        if (tFull === Infinity && blk < 0) {                // the row depends on the active ones and nothing can give way
          if (slack < -1e-7 * L0) { out.why = 'infeasible'; return out; }
          skip[p] = 1; break;                               // a violation at noise level: leave it to the correction pass
        }
        const t = tFull <= tMax ? tFull : tMax;
        addStep(rr, t, N + p);
        yp += t; slack += t * rho;
        if (tFull <= tMax) { if (!append(N + p, yp)) skip[p] = 1; break; }
        yv[blk] = 0;
        if (!removeAt(blk)) { out.why = 'chol'; return out; }
      }
    }
    let dmax = 0;
    for (let i = 0; i < N; i++) { const d = Math.hypot(delta[3 * i], delta[3 * i + 1], delta[3 * i + 2]); if (d > dmax) dmax = d; }
    out.ok = true; out.dmax = dmax;
    return out;
  }

  // --- restore the nonlinear constraints with the constraint directions of x0 (SHAKE); null if it does not converge
  function shake(x0, tgt, cands, sol, sTry, g) {
    const M = cands.length, x1 = new Float64Array(n3), pad = 1e-10 * sTry, d = sol.delta;
    const rhs = new Float64Array(N + M + 1);
    let ok = false;
    for (let it = 0; it < o.maxSOC; it++) {
      for (let k = 0; k < n3; k++) x1[k] = x0[k] + d[k];
      let added = false, worst = 0;
      for (let k = 0; k < M; k++) {
        const c = cands[k];
        c.gap = gapOf(x1, N, L0, sTry, c);
        if (sol.pos[k] < 0 && !c.dep && c.gap < -1e-12 * sTry) { if (sol.append(N + k, 0)) added = true; else c.dep = true; }
      }
      const R = sol.getR(), idx = sol.getIdx();
      for (let a = 0; a < R; a++) {
        const r = idx[a];
        if (r < N) {
          const p = 3 * r, q = 3 * ((r + 1) % N);
          rhs[a] = tgt[r] - Math.hypot(x1[q] - x1[p], x1[q + 1] - x1[p + 1], x1[q + 2] - x1[p + 2]);
          if (Math.abs(rhs[a]) / L0 > worst) worst = Math.abs(rhs[a]) / L0;
        } else {
          rhs[a] = pad - cands[r - N].gap;
          if (Math.abs(rhs[a]) / sTry > worst) worst = Math.abs(rhs[a]) / sTry;
        }
      }
      if (worst < 1e-13 && !added) { ok = true; break; }
      sol.solveS(rhs);
      sol.addStep(rhs, 1, -1);
    }
    if (!ok) return null;
    // summary of the accepted solution
    const R = sol.getR(), idx = sol.getIdx(), yv = sol.getY();
    let nPush = 0, ymax = 0;
    for (let a = N; a < R; a++) if (yv[a] > ymax) ymax = yv[a];
    const w = new Map(), yE = new Float64Array(N);
    for (let a = 0; a < R; a++) { if (idx[a] < N) yE[idx[a]] = yv[a]; else if (yv[a] > 1e-9 * ymax) { nPush++; w.set(cands[idx[a] - N].key, yv[a]); } }
    sol.warm = w; sol.nPush = nPush; sol.yE = yE;
    // own KKT residual r = grad E - (edge and contact forces of this step), scaled units (x L0^2)
    const r = Float64Array.from(g);
    for (let a = 0; a < R; a++) {
      const row = idx[a], y = yv[a];
      for (let q = 0; q < 4; q++) { const v = sol.rv[4 * row + q]; if (v < 0) continue; for (let c = 0; c < 3; c++) r[3 * v + c] -= y * sol.ra[12 * row + 3 * q + c]; }
    }
    let res = 0;
    for (let i = 0; i < N; i++) { const m = Math.hypot(r[3 * i], r[3 * i + 1], r[3 * i + 2]); if (m > res) res = m; }
    sol.res = res;
    return x1;
  }

  return rod;
}

module.exports = { name: 'ref', makeRod, DEF };
