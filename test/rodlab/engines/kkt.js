'use strict';
// kkt.js — ROD engine "kkt": constrained backward Euler of the viscous bending flow of an inextensible, frictionless,
// self-avoiding closed rod; displacement-controlled time step; O(N + pairs) per step.
// Model, API and checks: test/rodlab/SPEC.md. Design notes and measurements: kkt.NOTES.md.
// One self-contained block (no require/DOM/Math.random/Date); paste `const makeRod=(function(){…})();` into a page.
const makeRod = (function () {
  const PI = Math.PI, HALF_PI = PI / 2, SQRT3 = Math.sqrt(3);

  const DEF = {
    energy: 'theta2',   // 'theta2' (E = Σθ², the user-facing energy) | 'cos' (Kratky–Porod 2Σ(1−cos θ))
    capL0: 0.4,         // trust radius ≤ capL0·L0
    capGap: 0.36,       // trust radius ≤ capGap·(smallest distance between non-adjacent segments)
    grow: 1.5, shrink: 0.5,
    bandLo: 0.6, bandHi: 1.1,   // accepted |Δ|∞/δ window of the dt search
    conRoom: 0.5,       // swelling: the constraint-driven displacement may use this fraction of δ (0.85 while edges are equalised)
    estEvery: 3,        // … estimated by a min-norm projection every estEvery-th swelling step (and after a rejection)
    maxTrials: 8,
    swellMax: 0.4,      // largest relative growth of sEff per step (thin phase)
    swellPush: 1.0,     // growth limited so that the push per strand ≤ swellPush/2·δ
    gMin: 1e-4,         // growth below this = cannot swell (jam probe)
    eqRate: 0.5,        // edge equalisation may use this fraction of δ (0.8 when the thread is not swelling)
    tolF: 0.005,        // rest: projected force ≤ tolF·θ³·L0 (lab kkt res = 2·tolF)
    tolAct: 3e-3,       // a contact may carry force at rest if gap ≤ tolAct·s_req (same as the lab's kkt)
    tolClear: 1e-9,     // accepted states have clear ≥ 1 − tolClear
    tolClearMove: 1e-4, // … and at most this while the knot moves (tolerance = 1e-3·(step/s)² in between)
    margin: false,      // safety margin of the linearised contacts (see step); off: it multiplies the active rows
    tolE: 1e-10,
    noiseE: 1e-8,       // predicted relative energy decrease below which the energy test is skipped (noise regime)
    noiseMax: 15,       // noise-regime KKT evaluations without a new best residual (and best ≤ 0.05) → stop at the best state        // accepted relaxation steps: E_new ≤ E_old·(1 + tolE) (noise of the contact tolerance)
    pcgRel: 1e-3, pcgRelSwell: 1e-2, pcgMax: 80, passes: 8,
    skin: 1.0,          // Verlet skin, in L0 (adapted between 0.5× and 4× by the list size)
    stallWin: 240,      // no-progress window (steps) → reason 'stalled'
    presettle: 300,     // largest number of construction-time steps that equalise unequal input edges (0 = equalise in step())
    maxLam: 100,        // clamp of L0/edge in the bending operator (very short input edges)
    rho: 30,            // augmented-Lagrangian weight of the edge rows, in units of (4 + 1/(τ·θ0²))
    geo: 1,             // weight of the geometric stiffness of the edge multipliers in the step operator (0 = off)
    clusterMax: 48, denseShift: 1e-6  // dense contact preconditioner: largest cluster, relative diagonal shift
  };

  function sReqF(a, s) { const t = a / s; return t >= HALF_PI ? s : s * Math.sin(t); }
  // largest s with s·sin(min(a/s, π/2)) ≤ d  (pair thickness; Infinity if d ≥ a)
  function tauPairF(d, a) {
    if (!(d < a)) return Infinity;
    if (d <= 2 * a / PI) return d;
    let lo = 0, hi = HALF_PI; const r = d / a;
    for (let k = 0; k < 60; k++) { const md = 0.5 * (lo + hi); if (Math.sin(md) > r * md) lo = md; else hi = md; }
    return a / (0.5 * (lo + hi));
  }

  // ---- cyclic symmetric pentadiagonal SPD solver: bordered LDLᵀ (last two unknowns form the border)
  function Penta(N) {
    const n = N - 2;
    const D = new Float64Array(n), L1 = new Float64Array(n + 2), L2 = new Float64Array(n + 2);
    const Z0 = new Float64Array(n), Z1 = new Float64Array(n), cc = new Float64Array(6);
    let i00 = 0, i01 = 0, i11 = 0;
    function tri(z) {
      for (let i = 1; i < n; i++) z[i] -= L1[i] * z[i - 1] + (i > 1 ? L2[i] * z[i - 2] : 0);
      for (let i = 0; i < n; i++) z[i] /= D[i];
      for (let i = n - 2; i >= 0; i--) z[i] -= L1[i + 1] * z[i + 1] + L2[i + 2] * (i + 2 < n ? z[i + 2] : 0);
    }
    function factor(dg, e1, e2) {
      for (let i = 0; i < n; i++) {
        let l1 = 0, l2 = 0, d = dg[i];
        if (i >= 2) { l2 = e2[i - 2] / D[i - 2]; d -= l2 * l2 * D[i - 2]; }
        if (i >= 1) { l1 = (e1[i - 1] - (i >= 2 ? l2 * D[i - 2] * L1[i - 1] : 0)) / D[i - 1]; d -= l1 * l1 * D[i - 1]; }
        L1[i] = l1; L2[i] = l2; D[i] = d;
      }
      // border columns: c0 (node n): rows n−2, n−1, 0;  c1 (node n+1): rows n−1, 0, 1
      cc[0] = e2[n - 2]; cc[1] = e1[n - 1]; cc[2] = e2[n];
      cc[3] = e2[n - 1]; cc[4] = e1[n + 1]; cc[5] = e2[n + 1];
      Z0.fill(0); Z1.fill(0);
      Z0[n - 2] += cc[0]; Z0[n - 1] += cc[1]; Z0[0] += cc[2];
      Z1[n - 1] += cc[3]; Z1[0] += cc[4]; Z1[1] += cc[5];
      tri(Z0); tri(Z1);
      const s00 = dg[n] - (cc[0] * Z0[n - 2] + cc[1] * Z0[n - 1] + cc[2] * Z0[0]);
      const s01 = e1[n] - (cc[0] * Z1[n - 2] + cc[1] * Z1[n - 1] + cc[2] * Z1[0]);
      const s11 = dg[n + 1] - (cc[3] * Z1[n - 1] + cc[4] * Z1[0] + cc[5] * Z1[1]);
      const det = s00 * s11 - s01 * s01;
      i00 = s11 / det; i01 = -s01 / det; i11 = s00 / det;
    }
    // out = A⁻¹ b for three interleaved right-hand sides; b is mean-free in exact arithmetic, the mean is removed
    function solve3(b, out) {
      let m0 = 0, m1 = 0, m2 = 0;
      for (let i = 0, k = 0; i < N; i++, k += 3) { m0 += b[k]; m1 += b[k + 1]; m2 += b[k + 2]; }
      m0 /= N; m1 /= N; m2 /= N;
      out[0] = b[0] - m0; out[1] = b[1] - m1; out[2] = b[2] - m2;
      { const l = L1[1]; out[3] = b[3] - m0 - l * out[0]; out[4] = b[4] - m1 - l * out[1]; out[5] = b[5] - m2 - l * out[2]; }
      for (let i = 2, k = 6; i < n; i++, k += 3) {
        const l1 = L1[i], l2 = L2[i];
        out[k] = b[k] - m0 - l1 * out[k - 3] - l2 * out[k - 6];
        out[k + 1] = b[k + 1] - m1 - l1 * out[k - 2] - l2 * out[k - 5];
        out[k + 2] = b[k + 2] - m2 - l1 * out[k - 1] - l2 * out[k - 4];
      }
      for (let i = 0, k = 0; i < n; i++, k += 3) { const q = 1 / D[i]; out[k] *= q; out[k + 1] *= q; out[k + 2] *= q; }
      { const k = 3 * (n - 2), l = L1[n - 1]; out[k] -= l * out[k + 3]; out[k + 1] -= l * out[k + 4]; out[k + 2] -= l * out[k + 5]; }
      for (let i = n - 3, k = 3 * (n - 3); i >= 0; i--, k -= 3) {
        const l1 = L1[i + 1], l2 = L2[i + 2];
        out[k] -= l1 * out[k + 3] + l2 * out[k + 6];
        out[k + 1] -= l1 * out[k + 4] + l2 * out[k + 7];
        out[k + 2] -= l1 * out[k + 5] + l2 * out[k + 8];
      }
      const ka = 3 * (n - 2), kb = 3 * (n - 1), kn = 3 * n;
      let s0 = 0, s1 = 0, s2 = 0;
      const xb = [0, 0, 0, 0, 0, 0];
      for (let c = 0; c < 3; c++) {
        const mm = c === 0 ? m0 : c === 1 ? m1 : m2;
        const r0 = b[kn + c] - mm - (cc[0] * out[ka + c] + cc[1] * out[kb + c] + cc[2] * out[c]);
        const r1 = b[kn + 3 + c] - mm - (cc[3] * out[kb + c] + cc[4] * out[c] + cc[5] * out[3 + c]);
        xb[c] = i00 * r0 + i01 * r1; xb[3 + c] = i01 * r0 + i11 * r1;
      }
      for (let i = 0, k = 0; i < n; i++, k += 3) {
        const z0 = Z0[i], z1 = Z1[i];
        const a = out[k] - z0 * xb[0] - z1 * xb[3], bb = out[k + 1] - z0 * xb[1] - z1 * xb[4], c = out[k + 2] - z0 * xb[2] - z1 * xb[5];
        out[k] = a; out[k + 1] = bb; out[k + 2] = c; s0 += a; s1 += bb; s2 += c;
      }
      out[kn] = xb[0]; out[kn + 1] = xb[1]; out[kn + 2] = xb[2]; out[kn + 3] = xb[3]; out[kn + 4] = xb[4]; out[kn + 5] = xb[5];
      s0 = (s0 + xb[0] + xb[3]) / N; s1 = (s1 + xb[1] + xb[4]) / N; s2 = (s2 + xb[2] + xb[5]) / N;
      for (let i = 0, k = 0; i < N; i++, k += 3) { out[k] -= s0; out[k + 1] -= s1; out[k + 2] -= s2; }
    }
    // scalar version (same conventions), out length N
    function solve1(b, out) {
      let m0 = 0; for (let i = 0; i < N; i++) m0 += b[i]; m0 /= N;
      for (let i = 0; i < n; i++) out[i] = b[i] - m0;
      tri(out);
      const r0 = b[n] - m0 - (cc[0] * out[n - 2] + cc[1] * out[n - 1] + cc[2] * out[0]);
      const r1 = b[n + 1] - m0 - (cc[3] * out[n - 1] + cc[4] * out[0] + cc[5] * out[1]);
      const x0 = i00 * r0 + i01 * r1, x1 = i01 * r0 + i11 * r1;
      let s = x0 + x1;
      for (let i = 0; i < n; i++) { out[i] -= Z0[i] * x0 + Z1[i] * x1; s += out[i]; }
      out[n] = x0; out[n + 1] = x1; s /= N;
      for (let i = 0; i < N; i++) out[i] -= s;
    }
    return { factor, solve3, solve1 };
  }


  // ---- augmented operator A_ρ = (1/τ)I + K + ρ·JᵀJ (3×3 blocks, cyclic block-pentadiagonal, SPD): banded Cholesky
  // (half-bandwidth 6) of the first N−2 nodes + 6×6 Schur complement of the two border nodes
  function BandAL(N) {
    const n = N - 2, n3 = 3 * n, HB = 6, W7 = 7;
    const Lb = new Float64Array(W7 * (n3 + HB)), W = new Float64Array(6 * n3), D6 = new Float64Array(36), r6 = new Float64Array(6), wk = new Float64Array(n3);
    let ok = true;
    function factor(itau, rho, kd, k1, k2, tg, gam) {
      Lb.fill(0); W.fill(0); ok = true;
      for (let i = 0; i < n; i++) {
        const c = 3 * i, kp = 3 * (i === 0 ? N - 1 : i - 1), ki = 3 * i;
        for (let al = 0; al < 3; al++) {
          const col = (c + al) * W7, ta = tg[ki + al], pa = tg[kp + al];
          for (let be = al; be < 3; be++) Lb[col + be - al] = (al === be ? itau + kd[i] + gam[i === 0 ? N - 1 : i - 1] + gam[i] : 0) + rho * (pa * tg[kp + be] + ta * tg[ki + be]);
          if (i + 1 < n) for (let be = 0; be < 3; be++) Lb[col + 3 + be - al] = (al === be ? k1[i] - gam[i] : 0) - rho * ta * tg[ki + be];
          if (i + 2 < n) Lb[col + 6] = k2[i];
        }
      }
      // border columns (dense 6 × n3, row-major by border column)
      const tn1 = 3 * (n - 1), tl = 3 * (N - 1);
      for (let al = 0; al < 3; al++) {
        for (let be = 0; be < 3; be++) {
          W[(3 * (n - 1) + al) * 6 + be] += (al === be ? k1[n - 1] - gam[n - 1] : 0) - rho * tg[tn1 + al] * tg[tn1 + be];   // node n ↔ n−1
          W[al * 6 + 3 + be] += (al === be ? k1[N - 1] - gam[N - 1] : 0) - rho * tg[tl + al] * tg[tl + be];             // node n+1 ↔ 0
        }
        W[(3 * (n - 2) + al) * 6 + al] += k2[n - 2];      // node n ↔ n−2
        W[al * 6 + al] += k2[N - 2];                    // node n ↔ 0
        W[(3 * (n - 1) + al) * 6 + 3 + al] += k2[n - 1];// node n+1 ↔ n−1
        W[(3 + al) * 6 + 3 + al] += k2[N - 1];          // node n+1 ↔ 1
      }
      // banded Cholesky, right-looking (bulk columns unrolled: half-bandwidth 6)
      const nb = n3 - HB;
      for (let j = 0, cj = 0; j < nb; j++, cj += W7) {
        const d = Lb[cj];
        if (!(d > 0)) { ok = false; return false; }
        const l = Math.sqrt(d), q = 1 / l; Lb[cj] = l;
        const v1 = Lb[cj + 1] * q, v2 = Lb[cj + 2] * q, v3 = Lb[cj + 3] * q, v4 = Lb[cj + 4] * q, v5 = Lb[cj + 5] * q, v6 = Lb[cj + 6] * q;
        Lb[cj + 1] = v1; Lb[cj + 2] = v2; Lb[cj + 3] = v3; Lb[cj + 4] = v4; Lb[cj + 5] = v5; Lb[cj + 6] = v6;
        let c = cj + W7;      // column j+1: rows j+1 … j+6 at offsets 0 … 5
        Lb[c] -= v1 * v1; Lb[c + 1] -= v1 * v2; Lb[c + 2] -= v1 * v3; Lb[c + 3] -= v1 * v4; Lb[c + 4] -= v1 * v5; Lb[c + 5] -= v1 * v6;
        c += W7; Lb[c] -= v2 * v2; Lb[c + 1] -= v2 * v3; Lb[c + 2] -= v2 * v4; Lb[c + 3] -= v2 * v5; Lb[c + 4] -= v2 * v6;
        c += W7; Lb[c] -= v3 * v3; Lb[c + 1] -= v3 * v4; Lb[c + 2] -= v3 * v5; Lb[c + 3] -= v3 * v6;
        c += W7; Lb[c] -= v4 * v4; Lb[c + 1] -= v4 * v5; Lb[c + 2] -= v4 * v6;
        c += W7; Lb[c] -= v5 * v5; Lb[c + 1] -= v5 * v6;
        c += W7; Lb[c] -= v6 * v6;
      }
      for (let j = nb; j < n3; j++) {
        const cj = j * W7, d = Lb[cj];
        if (!(d > 0)) { ok = false; return false; }
        const l = Math.sqrt(d), q = 1 / l; Lb[cj] = l;
        const m = n3 - 1 - j;
        for (let a = 1; a <= m; a++) Lb[cj + a] *= q;
        for (let a = 1; a <= m; a++) {
          const v = Lb[cj + a]; if (v === 0) continue;
          const ca = (j + a) * W7 - a;
          for (let b = a; b <= m; b++) Lb[ca + b] -= v * Lb[cj + b];
        }
      }
      // W ← L⁻¹C (six right-hand sides at once, row-interleaved) and the Gram matrix WᵀW
      let g00 = 0, g01 = 0, g02 = 0, g03 = 0, g04 = 0, g05 = 0, g11 = 0, g12 = 0, g13 = 0, g14 = 0, g15 = 0, g22 = 0, g23 = 0, g24 = 0, g25 = 0, g33 = 0, g34 = 0, g35 = 0, g44 = 0, g45 = 0, g55 = 0;
      for (let j = 0; j < n3; j++) {
        const cj = j * W7, q = 1 / Lb[cj], r = j * 6;
        const x0 = W[r] * q, x1 = W[r + 1] * q, x2 = W[r + 2] * q, x3 = W[r + 3] * q, x4 = W[r + 4] * q, x5 = W[r + 5] * q;
        W[r] = x0; W[r + 1] = x1; W[r + 2] = x2; W[r + 3] = x3; W[r + 4] = x4; W[r + 5] = x5;
        g00 += x0 * x0; g01 += x0 * x1; g02 += x0 * x2; g03 += x0 * x3; g04 += x0 * x4; g05 += x0 * x5;
        g11 += x1 * x1; g12 += x1 * x2; g13 += x1 * x3; g14 += x1 * x4; g15 += x1 * x5;
        g22 += x2 * x2; g23 += x2 * x3; g24 += x2 * x4; g25 += x2 * x5;
        g33 += x3 * x3; g34 += x3 * x4; g35 += x3 * x5; g44 += x4 * x4; g45 += x4 * x5; g55 += x5 * x5;
        const m = n3 - 1 - j < HB ? n3 - 1 - j : HB;
        for (let a = 1; a <= m; a++) {
          const l = Lb[cj + a], t = r + 6 * a;
          W[t] -= l * x0; W[t + 1] -= l * x1; W[t + 2] -= l * x2; W[t + 3] -= l * x3; W[t + 4] -= l * x4; W[t + 5] -= l * x5;
        }
      }
      // S6 = D − WᵀW
      D6.fill(0);
      const tnn = 3 * n, tn = 3 * (n + 1) ;
      for (let al = 0; al < 3; al++) for (let be = 0; be < 3; be++) {
        D6[al * 6 + be] = (al === be ? itau + kd[n] + gam[n - 1] + gam[n] : 0) + rho * (tg[tn1 + al] * tg[tn1 + be] + tg[tnn + al] * tg[tnn + be]);
        D6[(3 + al) * 6 + 3 + be] = (al === be ? itau + kd[n + 1] + gam[n] + gam[n + 1] : 0) + rho * (tg[tnn + al] * tg[tnn + be] + tg[tn + al] * tg[tn + be]);
        const v = (al === be ? k1[n] - gam[n] : 0) - rho * tg[tnn + al] * tg[tnn + be];
        D6[(3 + al) * 6 + be] = v; D6[be * 6 + 3 + al] = v;
      }
      const G6 = [g00, g01, g02, g03, g04, g05, g01, g11, g12, g13, g14, g15, g02, g12, g22, g23, g24, g25, g03, g13, g23, g33, g34, g35, g04, g14, g24, g34, g44, g45, g05, g15, g25, g35, g45, g55];
      for (let a = 0; a < 36; a++) D6[a] -= G6[a];
      // Cholesky of S6 in place (lower)
      for (let j = 0; j < 6; j++) {
        let d = D6[j * 6 + j]; for (let k = 0; k < j; k++) d -= D6[j * 6 + k] * D6[j * 6 + k];
        if (!(d > 0)) { ok = false; return false; }
        const l = Math.sqrt(d); D6[j * 6 + j] = l;
        for (let i = j + 1; i < 6; i++) { let v = D6[i * 6 + j]; for (let k = 0; k < j; k++) v -= D6[i * 6 + k] * D6[j * 6 + k]; D6[i * 6 + j] = v / l; }
      }
      return true;
    }
    function fwd(v, o) {          // v[o .. o+n3) ← L⁻¹ v
      const nb = n3 - HB;
      for (let j = 0, cj = 0, q = o; j < nb; j++, cj += W7, q++) {
        const x = v[q] / Lb[cj]; v[q] = x;
        v[q + 1] -= Lb[cj + 1] * x; v[q + 2] -= Lb[cj + 2] * x; v[q + 3] -= Lb[cj + 3] * x;
        v[q + 4] -= Lb[cj + 4] * x; v[q + 5] -= Lb[cj + 5] * x; v[q + 6] -= Lb[cj + 6] * x;
      }
      for (let j = nb; j < n3; j++) {
        const cj = j * W7, x = v[o + j] / Lb[cj]; v[o + j] = x;
        const m = n3 - 1 - j;
        for (let a = 1; a <= m; a++) v[o + j + a] -= Lb[cj + a] * x;
      }
    }
    function bwd(v) {             // v[0 .. n3) ← L⁻ᵀ v
      const nb = n3 - HB;
      for (let j = n3 - 1; j >= nb; j--) {
        const cj = j * W7; let x = v[j];
        const m = n3 - 1 - j;
        for (let a = 1; a <= m; a++) x -= Lb[cj + a] * v[j + a];
        v[j] = x / Lb[cj];
      }
      for (let j = nb - 1, cj = (nb - 1) * W7; j >= 0; j--, cj -= W7) {
        v[j] = (v[j] - Lb[cj + 1] * v[j + 1] - Lb[cj + 2] * v[j + 2] - Lb[cj + 3] * v[j + 3] - Lb[cj + 4] * v[j + 4] - Lb[cj + 5] * v[j + 5] - Lb[cj + 6] * v[j + 6]) / Lb[cj];
      }
    }
    // out = A_ρ⁻¹ b (b mean-free in exact arithmetic; the mean is removed from b and from the result)
    function solve3(b, out) {
      let m0 = 0, m1 = 0, m2 = 0;
      for (let k = 0; k < 3 * N; k += 3) { m0 += b[k]; m1 += b[k + 1]; m2 += b[k + 2]; }
      m0 /= N; m1 /= N; m2 /= N;
      for (let k = 0; k < n3; k += 3) { wk[k] = b[k] - m0; wk[k + 1] = b[k + 1] - m1; wk[k + 2] = b[k + 2] - m2; }
      fwd(wk, 0);
      { let a0 = 0, a1 = 0, a2 = 0, a3 = 0, a4 = 0, a5 = 0;
        for (let k = 0, r = 0; k < n3; k++, r += 6) { const w = wk[k]; a0 += W[r] * w; a1 += W[r + 1] * w; a2 += W[r + 2] * w; a3 += W[r + 3] * w; a4 += W[r + 4] * w; a5 += W[r + 5] * w; }
        r6[0] = b[n3] - m0 - a0; r6[1] = b[n3 + 1] - m1 - a1; r6[2] = b[n3 + 2] - m2 - a2; r6[3] = b[n3 + 3] - m0 - a3; r6[4] = b[n3 + 4] - m1 - a4; r6[5] = b[n3 + 5] - m2 - a5; }
      for (let j = 0; j < 6; j++) { let v = r6[j]; for (let k = 0; k < j; k++) v -= D6[j * 6 + k] * r6[k]; r6[j] = v / D6[j * 6 + j]; }
      for (let j = 5; j >= 0; j--) { let v = r6[j]; for (let k = j + 1; k < 6; k++) v -= D6[k * 6 + j] * r6[k]; r6[j] = v / D6[j * 6 + j]; }
      { const v0 = r6[0], v1 = r6[1], v2 = r6[2], v3 = r6[3], v4 = r6[4], v5 = r6[5];
        for (let k = 0, r = 0; k < n3; k++, r += 6) wk[k] -= W[r] * v0 + W[r + 1] * v1 + W[r + 2] * v2 + W[r + 3] * v3 + W[r + 4] * v4 + W[r + 5] * v5; }
      bwd(wk);
      let s0 = 0, s1 = 0, s2 = 0;
      for (let k = 0; k < n3; k += 3) { s0 += wk[k]; s1 += wk[k + 1]; s2 += wk[k + 2]; }
      s0 = (s0 + r6[0] + r6[3]) / N; s1 = (s1 + r6[1] + r6[4]) / N; s2 = (s2 + r6[2] + r6[5]) / N;
      for (let k = 0; k < n3; k += 3) { out[k] = wk[k] - s0; out[k + 1] = wk[k + 1] - s1; out[k + 2] = wk[k + 2] - s2; }
      out[n3] = r6[0] - s0; out[n3 + 1] = r6[1] - s1; out[n3 + 2] = r6[2] - s2; out[n3 + 3] = r6[3] - s0; out[n3 + 4] = r6[4] - s1; out[n3 + 5] = r6[5] - s2;
    }
    return { factor, solve3, isOk() { return ok; } };
  }

  // ---- cyclic symmetric tridiagonal SPD solver (diag d[i], coupling i↔i+1 o[i]); bordered LDLᵀ
  function Tri(N) {
    const n = N - 1, D = new Float64Array(n), Lm = new Float64Array(n), z = new Float64Array(n), yv = new Float64Array(n);
    let w0 = 0, wn = 0, sch = 1;
    function tri(b, out) {
      out[0] = b[0];
      for (let i = 1; i < n; i++) out[i] = b[i] - Lm[i] * out[i - 1];
      for (let i = 0; i < n; i++) out[i] /= D[i];
      for (let i = n - 2; i >= 0; i--) out[i] -= Lm[i + 1] * out[i + 1];
    }
    function factor(d, o) {
      D[0] = d[0];
      for (let i = 1; i < n; i++) { Lm[i] = o[i - 1] / D[i - 1]; D[i] = d[i] - Lm[i] * o[i - 1]; }
      w0 = o[N - 1]; wn = o[N - 2];
      yv.fill(0); yv[0] += w0; yv[n - 1] += wn;
      tri(yv, z);
      sch = d[N - 1] - (w0 * z[0] + wn * z[n - 1]);
    }
    function solve(b, out) {          // out may alias b
      const bl = b[N - 1];
      tri(b, yv);
      const xl = (bl - (w0 * yv[0] + wn * yv[n - 1])) / sch;
      for (let i = 0; i < n; i++) out[i] = yv[i] - z[i] * xl;
      out[N - 1] = xl;
    }
    return { factor, solve };
  }

  function RowSet() {
    return { n: 0, cap: 0, I: new Int32Array(0), J: new Int32Array(0), U: new Float64Array(0), V: new Float64Array(0),
      Nr: new Float64Array(0), Dd: new Float64Array(0), Aa: new Float64Array(0), Sr: new Float64Array(0), mu: new Float64Array(0), K: new Uint8Array(0) };
  }
  function growRows(R, need) {
    if (need <= R.cap) return;
    const cap = Math.max(need, 2 * R.cap, 256);
    const g = (A, C, k) => { const B = new C(cap * k); B.set(A); return B; };
    R.I = g(R.I, Int32Array, 1); R.J = g(R.J, Int32Array, 1); R.U = g(R.U, Float64Array, 1); R.V = g(R.V, Float64Array, 1);
    R.Nr = g(R.Nr, Float64Array, 3); R.Dd = g(R.Dd, Float64Array, 1); R.Aa = g(R.Aa, Float64Array, 1); R.Sr = g(R.Sr, Float64Array, 1);
    R.mu = g(R.mu, Float64Array, 1); R.K = g(R.K, Uint8Array, 1); R.cap = cap;
  }

  function makeRod(cfg) {
    const o = Object.assign({}, DEF, cfg.opts || {});
    // ------------------------------------------------------------------ input
    let src = cfg.x, N;
    if (src.length && typeof src[0] !== 'number') { N = src.length; const fl = new Float64Array(3 * N); for (let i = 0; i < N; i++) { fl[3 * i] = src[i][0]; fl[3 * i + 1] = src[i][1]; fl[3 * i + 2] = src[i][2]; } src = fl; }
    else N = Math.floor(src.length / 3);
    if (N < 8) throw new Error('makeRod: N >= 8 required');
    const x = new Float64Array(3 * N); for (let i = 0; i < 3 * N; i++) x[i] = +src[i];
    let L0 = 0;
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; L0 += Math.hypot(x[3 * j] - x[3 * i], x[3 * j + 1] - x[3 * i + 1], x[3 * j + 2] - x[3 * i + 2]); }
    L0 /= N;
    let sTarget = +cfg.sTarget;
    const theta0 = 2 * PI / N, lam2 = Math.pow(theta0, 4), fRing = theta0 * theta0 * theta0 * L0;   // ring force in hat units (×½ of lab's Fring·L0²)
    const tauMax = 1 / Math.max(1e-3 * lam2, 1e-13), tauMin = 1e-9;
    const formCos = o.energy === 'cos';

    // ------------------------------------------------------------------ arrays
    const m = new Float64Array(N).fill(1); let mUniform = true;
    const el = new Float64Array(N), tg = new Float64Array(3 * N), lam = new Float64Array(N).fill(1);
    const f = new Float64Array(3 * N), xn = new Float64Array(3 * N), Dl = new Float64Array(3 * N), Fn = new Float64Array(3 * N);
    const gv = new Float64Array(3 * N), wv = new Float64Array(3 * N), dPrev = new Float64Array(3 * N);
    const kd = new Float64Array(N), k1 = new Float64Array(N), k2 = new Float64Array(N), dg = new Float64Array(N);
    const gam = new Float64Array(N);
    const BA = BandAL(N), FU = Penta(N), gU = new Float64Array(N), e0v = new Float64Array(N), fAL = new Float64Array(3 * N);
    const ud = new Float64Array(N), u1 = new Float64Array(N).fill(-4), u2 = new Float64Array(N).fill(1);
    const TT = Tri(N), tDiag = new Float64Array(N).fill(2), tOff = new Float64Array(N), tmD = new Float64Array(N), tmO = new Float64Array(N);
    const y = new Float64Array(N), yI = new Float64Array(N), rE = new Float64Array(N), zE = new Float64Array(N), pE = new Float64Array(N), qE = new Float64Array(N);
    const rhsE = new Float64Array(N), tgt = new Float64Array(N).fill(L0), tmpE = new Float64Array(N), zeroE = new Float64Array(N);
    const mid = new Float64Array(3 * N);
    let RA = RowSet(), RB = RowSet();
    let cap = 0, rC = new Float64Array(0), zC = rC, pC = rC, qC = rC, dC = rC, gapv = rC, cdl = rC, muI = rC, PG = rC, PU = rC, PV = rC, PD = rC, PK = new Int32Array(0), mu0 = rC, actIdx = new Int32Array(0), actI = new Uint8Array(0);
    const y0 = new Float64Array(N);
    function growC(need) {
      if (need <= cap) return; cap = Math.max(need, 2 * cap, 256);
      rC = new Float64Array(cap); zC = new Float64Array(cap); pC = new Float64Array(cap); qC = new Float64Array(cap); dC = new Float64Array(cap);
      gapv = new Float64Array(cap); cdl = new Float64Array(cap); muI = new Float64Array(cap); actIdx = new Int32Array(cap); actI = new Uint8Array(cap);
      PG = new Float64Array(cap); PU = new Float64Array(cap); PV = new Float64Array(cap); PD = new Float64Array(cap); PK = new Int32Array(cap); mu0 = new Float64Array(cap);
    }
    // far-pair Verlet list and its hash grid
    let skinNow = o.skin, skinUsed = o.skin;
    let lp = new Int32Array(1024), nl = 0, listS = 0, listAcc = Infinity, kN = 1, listCut = 0, elMaxList = 0;
    let hSize = 1; while (hSize < 2 * N) hSize <<= 1;
    const hHead = new Int32Array(hSize), hNext = new Int32Array(N), cxi = new Int32Array(N), cyi = new Int32Array(N), czi = new Int32Array(N);
    let sq = new Float64Array(8);
    // warm-start hash for contact multipliers
    let whKeys = new Int32Array(64), whVals = new Float64Array(64), whMask = 63, whUsed = false;

    // ------------------------------------------------------------------ state
    let sEff = 0, tau = 1e-2, delta = 0, slope = 0.6, g = o.swellMax, done = false, reason = '';
    let nstep = 0, E = 0, Ew = 0, settling = false, elMin = L0, elMax = L0, edgeErr = 0;
    let dAll = Infinity, dFar = Infinity, minClear = Infinity, nActLast = 0, kktLast = NaN;
    let geoW = 0;
    const xBest = new Float64Array(3 * N); let haveBest = false;
    let kMargin = 0.3, mLast = 0, estSkip = 0, gEstOk = 0, noiseSteps = 0, kktBest = Infinity, noiseSinceBest = 0;
    const idleBuf = new Float64Array(o.stallWin); let idleSum = 0;
    let jamCyc = 0, jamRef = 0, jamFinal = false;
    let holdLeft = 0, jamProbes = 0, stallE = Infinity, stallCount = 0, idleCount = 0;
    let scDAll = Infinity, scDFar = Infinity, scClear = Infinity;
    const ss = new Float64Array(3);   // segseg result: d², u, v
    const stats = { pcg: 0, pcgI: 0, pcgEst: 0, nEst: 0, pcgProj: 0, kkts: 0, solves: 0, trials: 0, rejects: 0, scans: 0, lists: 0, proj: 0 };
    const info = { step: 0, moved: 0, movedMean: 0, sEff: 0, E: 0, contacts: 0, dt: 0, done: false, reason: '', dFar: Infinity, kkt: NaN, delta: 0, trials: 0, pcg: 0, rejected: false, clear: Infinity, edgeErr: 0 };

    function setM(arr) {
      mUniform = true;
      if (!arr) { m.fill(1); return; }
      for (let i = 0; i < N; i++) { const v = +arr[i]; m[i] = v >= 0 ? v : 0; if (m[i] !== 1) mUniform = false; }
    }

    // ------------------------------------------------------------------ geometry, energy, force
    // edges/tangents of xa → el, tg; bending force (hat units: −L0²/2·∇Σ m·form(θ)) → fo; sets E (Σθ²) and Ew
    function geomForce(xa, fo, wantForce) {
      let mn = Infinity, mx = 0;
      for (let a = 0, k = 0; a < N; a++, k += 3) {
        const b = a + 1 === N ? 0 : k + 3;
        const ex = xa[b] - xa[k], ey = xa[b + 1] - xa[k + 1], ez = xa[b + 2] - xa[k + 2], l = Math.sqrt(ex * ex + ey * ey + ez * ez);
        el[a] = l; if (l < mn) mn = l; if (l > mx) mx = l;
        const q = l > 0 ? 1 / l : 0; tg[k] = ex * q; tg[k + 1] = ey * q; tg[k + 2] = ez * q;
      }
      elMin = mn; elMax = mx; edgeErr = Math.max(mx - L0, L0 - mn) / L0;
      let e2s = 0, ews = 0;
      if (wantForce) fo.fill(0);
      const c = 0.5 * L0 * L0;
      for (let i = 0, k = 0; i < N; i++, k += 3) {
        const p = i === 0 ? N - 1 : i - 1, kp = 3 * p, kn = i + 1 === N ? 0 : k + 3;
        const ax = tg[kp], ay = tg[kp + 1], az = tg[kp + 2], bx = tg[k], by = tg[k + 1], bz = tg[k + 2];
        const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
        const sn = Math.sqrt(cx * cx + cy * cy + cz * cz), cs = ax * bx + ay * by + az * bz, th = Math.atan2(sn, cs);
        e2s += th * th;
        const mi = m[i];
        let w;
        if (formCos) { const sh = Math.sin(0.5 * th); ews += mi * 4 * sh * sh; w = 2; }
        else { ews += mi * th * th; w = th < 1e-4 ? 2 * (1 + th * th / 6) : (sn > 1e-12 ? 2 * th / sn : 0); }
        if (!wantForce || mi === 0 || w === 0) continue;
        const la = el[p], lb = el[i]; if (!(la > 0) || !(lb > 0)) continue;
        const ka = -c * mi * w / la, kb = -c * mi * w / lb;
        const hax = ka * (bx - cs * ax), hay = ka * (by - cs * ay), haz = ka * (bz - cs * az);
        const hbx = kb * (ax - cs * bx), hby = kb * (ay - cs * by), hbz = kb * (az - cs * bz);
        fo[kp] += hax; fo[kp + 1] += hay; fo[kp + 2] += haz;
        fo[k] += hbx - hax; fo[k + 1] += hby - hay; fo[k + 2] += hbz - haz;
        fo[kn] -= hbx; fo[kn + 1] -= hby; fo[kn + 2] -= hbz;
      }
      E = e2s; Ew = ews;
    }
    // bending operator K (pentadiagonal, weights lam = L0/edge), T = JJᵀ and its factor, T_m (edge-block preconditioner)
    let kDirty = true, lamWas = false;
    function buildOps() {
      let uni = mUniform;
      for (let a = 0; a < N; a++) { const l = el[a] > L0 / o.maxLam ? L0 / el[a] : o.maxLam; lam[a] = settling ? l : 1; if (lam[a] !== 1) uni = false; }
      if (kDirty || settling || lamWas) {
        lamWas = settling;
        for (let i = 0; i < N; i++) {
          const p = i === 0 ? N - 1 : i - 1, q = i + 1 === N ? 0 : i + 1;
          const lp_ = lam[p], li = lam[i], lq = lam[q];
          kd[i] = m[p] * lp_ * lp_ + m[i] * (lp_ + li) * (lp_ + li) + m[q] * li * li;
          k1[i] = -m[i] * li * (lp_ + li) - m[q] * li * (li + lq);
          k2[i] = m[q] * li * lq;
        }
        kUniform = uni; kDirty = false; tauFac = -1;
      }
      for (let a = 0, k = 0; a < N; a++, k += 3) {
        const b = a + 1 === N ? 0 : k + 3, q = a + 1 === N ? 0 : a + 1;
        const ct = tg[k] * tg[b] + tg[k + 1] * tg[b + 1] + tg[k + 2] * tg[b + 2];
        tOff[a] = -ct;
        tmD[a] = (m[a] + m[q]) * lam[a] * lam[a];
        tmO[a] = -m[q] * lam[a] * lam[q] * ct;
      }
      TT.factor(tDiag, tOff);
    }
    let kUniform = true, tauFac = -1, rhoFac = 0, facOk = true;
    const q0sq = theta0 * theta0;
    function factorA(t) {
      if (t === tauFac) return facOk;
      const it = 1 / t;
      rhoFac = o.rho * (4 + it / q0sq);
      facOk = BA.factor(it, rhoFac, kd, k1, k2, tg, gam);
      // Green's function of the uniform unconstrained operator (Jacobi diagonal of contact rows)
      e0v.fill(-1 / N); e0v[0] += 1;
      for (let i = 0; i < N; i++) ud[i] = 6 + it;
      FU.factor(ud, u1, u2); FU.solve1(e0v, gU);
      tauFac = t;
      return facOk;
    }

    // ------------------------------------------------------------------ segment–segment closest points
    // segments [x_i, x_i1], [x_j, x_j1] (offsets into xa) → ss[0], ss[1], ss[2]. Parallel case: ties averaged (as lab.js)
    function segseg(xa, i0, i1, j0, j1) {
      const p1x = xa[i0], p1y = xa[i0 + 1], p1z = xa[i0 + 2], d1x = xa[i1] - p1x, d1y = xa[i1 + 1] - p1y, d1z = xa[i1 + 2] - p1z;
      const p2x = xa[j0], p2y = xa[j0 + 1], p2z = xa[j0 + 2], d2x = xa[j1] - p2x, d2y = xa[j1 + 1] - p2y, d2z = xa[j1 + 2] - p2z;
      const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
      const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, b = d1x * d2x + d1y * d2y + d1z * d2z;
      const c = d1x * rx + d1y * ry + d1z * rz, ff = d2x * rx + d2y * ry + d2z * rz;
      const den = a * e - b * b;
      let s, t;
      if (den > 1e-12 * a * e) {
        s = (b * ff - c * e) / den; s = s < 0 ? 0 : s > 1 ? 1 : s;
        t = (b * s + ff) / e;
        if (t < 0) { t = 0; s = -c / a; s = s < 0 ? 0 : s > 1 ? 1 : s; }
        else if (t > 1) { t = 1; s = (b - c) / a; s = s < 0 ? 0 : s > 1 ? 1 : s; }
      } else {
        // (near-)parallel or degenerate: best of the four end–segment candidates, ties averaged
        let best = Infinity, su = 0, sv = 0, cnt = 0;
        for (let q = 0; q < 4; q++) {
          let cs_, ct_;
          if (q === 0) { cs_ = 0; ct_ = e > 0 ? ff / e : 0; ct_ = ct_ < 0 ? 0 : ct_ > 1 ? 1 : ct_; }
          else if (q === 1) { cs_ = 1; ct_ = e > 0 ? (b + ff) / e : 0; ct_ = ct_ < 0 ? 0 : ct_ > 1 ? 1 : ct_; }
          else if (q === 2) { ct_ = 0; cs_ = a > 0 ? -c / a : 0; cs_ = cs_ < 0 ? 0 : cs_ > 1 ? 1 : cs_; }
          else { ct_ = 1; cs_ = a > 0 ? (b - c) / a : 0; cs_ = cs_ < 0 ? 0 : cs_ > 1 ? 1 : cs_; }
          const wx = rx + cs_ * d1x - ct_ * d2x, wy = ry + cs_ * d1y - ct_ * d2y, wz = rz + cs_ * d1z - ct_ * d2z, qd = wx * wx + wy * wy + wz * wz;
          if (qd < best * (1 - 1e-12)) { best = qd; su = cs_; sv = ct_; cnt = 1; }
          else if (qd <= best * (1 + 1e-12) + 1e-300) { su += cs_; sv += ct_; cnt++; }
        }
        s = su / cnt; t = sv / cnt;
      }
      const wx = rx + s * d1x - t * d2x, wy = ry + s * d1y - t * d2y, wz = rz + s * d1z - t * d2z;
      ss[0] = wx * wx + wy * wy + wz * wz; ss[1] = s; ss[2] = t;
    }

    // ------------------------------------------------------------------ far-pair list (uniform hash grid on midpoints)
    function hashCell(a, b, c) { return (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & (hSize - 1); }
    function buildList(xa, s, slack) {
      stats.lists++;
      listS = Math.min(Math.max(sTarget, s), Math.max(1.5 * s, s + 0.5 * L0));
      const slackL = Math.max(slack, 2.5 * o.capL0 * L0);
      skinUsed = skinNow;
      listCut = listS + slackL + skinUsed * L0;          // segment distance below which a pair is listed
      kN = Math.ceil(HALF_PI * listS / L0); if (kN < 1) kN = 1; const half = Math.floor((N - 1) / 2); if (kN > half) kN = half;
      if (sq.length < kN + 3) sq = new Float64Array(kN + 3);
      let lmx = 0;
      for (let a = 0, k = 0; a < N; a++, k += 3) {
        const b = a + 1 === N ? 0 : k + 3;
        mid[k] = 0.5 * (xa[k] + xa[b]); mid[k + 1] = 0.5 * (xa[k + 1] + xa[b + 1]); mid[k + 2] = 0.5 * (xa[k + 2] + xa[b + 2]);
        const l = Math.hypot(xa[b] - xa[k], xa[b + 1] - xa[k + 1], xa[b + 2] - xa[k + 2]); if (l > lmx) lmx = l;
      }
      elMaxList = lmx;
      const R = listCut + lmx, R2 = R * R, RL1 = SQRT3 * R, inv = 1 / R;
      hHead.fill(-1);
      for (let i = 0, k = 0; i < N; i++, k += 3) {
        const a = Math.floor(mid[k] * inv), b = Math.floor(mid[k + 1] * inv), c = Math.floor(mid[k + 2] * inv);
        cxi[i] = a; cyi[i] = b; czi[i] = c; const h = hashCell(a, b, c); hNext[i] = hHead[h]; hHead[h] = i;
      }
      nl = 0;
      // each unordered pair once: own cell (j > i) and the 13 "forward" neighbour cells
      for (let i = 0, k = 0; i < N; i++, k += 3) {
        const mx = mid[k], my = mid[k + 1], mz = mid[k + 2], ca = cxi[i], cb = cyi[i], cc_ = czi[i];
        for (let q = 13; q < 27; q++) {
          const da = (q / 9 | 0) - 1, db = ((q / 3 | 0) % 3) - 1, dc = q % 3 - 1;
          const qa = ca + da, qb = cb + db, qc = cc_ + dc, own = q === 13;
          for (let j = hHead[(Math.imul(qa, 73856093) ^ Math.imul(qb, 19349663) ^ Math.imul(qc, 83492791)) & (hSize - 1)]; j >= 0; j = hNext[j]) {
            if ((own && j <= i) || cxi[j] !== qa || cyi[j] !== qb || czi[j] !== qc) continue;
            let cd = j - i; if (cd < 0) cd = -cd; if (cd > N - cd) cd = N - cd;
            if (cd <= kN) continue;
            const dx = mid[3 * j] - mx, dy = mid[3 * j + 1] - my, dz = mid[3 * j + 2] - mz;
            const l1 = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy) + (dz < 0 ? -dz : dz);
            if (l1 > RL1) continue;                                   // cheap coordinate prefilter
            if (dx * dx + dy * dy + dz * dz >= R2) continue;
            if (2 * nl + 2 > lp.length) { const B = new Int32Array(2 * lp.length); B.set(lp); lp = B; }
            if (i < j) { lp[2 * nl] = i; lp[2 * nl + 1] = j; } else { lp[2 * nl] = j; lp[2 * nl + 1] = i; }
            nl++;
          }
        }
      }
      // sparse knots afford a wider skin (fewer rebuilds), dense ones a narrower one (shorter lists)
      skinNow = nl < 3 * N ? Math.min(2 * skinNow, 4 * o.skin) : nl > 12 * N ? Math.max(0.5 * skinNow, 0.5 * o.skin) : skinNow;
      listAcc = 0;
    }

    // ------------------------------------------------------------------ pair scan
    // All pairs that can matter at forbidden distance s: near pairs (cd ≤ kN, ramp) by index loop, far pairs from the list.
    // Sets scClear (= lab clearance(xa, s) as long as it is below 1 + slack/s), scDAll (smallest distance of non-adjacent
    // segments and of vertices i, i+2), scDFar (smallest distance of far strands). If R: collects rows with gap < slack.
    function scan(xa, s, slack, R) {
      stats.scans++;
      if (listAcc > 0.5 * skinUsed * L0 || s + slack > listCut - skinUsed * L0 || !(s <= listS * (1 + 1e-12)) || listAcc === Infinity) buildList(xa, s, slack);
      let mc = Infinity, dall2 = Infinity, dfar2 = Infinity, nr = 0;
      if (R) R.n = 0;
      const farA = HALF_PI * s * (1 - 1e-12);
      function emit(i, j, u, v, d, a, kind, sr) {
        if (!(d > 1e-14 * L0)) return;
        if (nr >= R.cap) growRows(R, nr + 1);
        const i0 = 3 * i, i1 = i + 1 === N ? 0 : i0 + 3, j0 = 3 * j, j1 = j + 1 === N ? 0 : j0 + 3, q = 1 / d;
        R.I[nr] = i; R.J[nr] = j; R.U[nr] = u; R.V[nr] = v; R.Dd[nr] = d; R.Aa[nr] = a; R.Sr[nr] = sr;
        R.Nr[3 * nr] = (xa[j0] + v * (xa[j1] - xa[j0]) - xa[i0] - u * (xa[i1] - xa[i0])) * q;
        R.Nr[3 * nr + 1] = (xa[j0 + 1] + v * (xa[j1 + 1] - xa[j0 + 1]) - xa[i0 + 1] - u * (xa[i1 + 1] - xa[i0 + 1])) * q;
        R.Nr[3 * nr + 2] = (xa[j0 + 2] + v * (xa[j1 + 2] - xa[j0 + 2]) - xa[i0 + 2] - u * (xa[i1 + 2] - xa[i0 + 2])) * q;
        R.mu[nr] = 0; R.K[nr] = kind; nr++;
      }
      // --- near pairs
      for (let k = 2; k <= kN; k++) {
        const sr = sReqF(k * L0, s), lim = sr + slack, lim2 = lim * lim, isFarV = k * L0 >= farA;
        const iEnd = 2 * k === N ? N / 2 : N;
        const limS = s + slack + 2 * elMax, limS2 = limS * limS;
        for (let i = 0; i < iEnd; i++) {
          let j = i + k; if (j >= N) j -= N;
          const i0 = 3 * i, j0 = 3 * j;
          const dx = xa[j0] - xa[i0], dy = xa[j0 + 1] - xa[i0 + 1], dz = xa[j0 + 2] - xa[i0 + 2], d2 = dx * dx + dy * dy + dz * dz;
          if (k === 2 && d2 < dall2) dall2 = d2;
          if (d2 < lim2) {
            const d = Math.sqrt(d2), r = d / sr; if (r < mc) mc = r;
            if (isFarV && d2 < dfar2) dfar2 = d2;
            if (R && d - sr < slack) emit(i, j, 0, 0, d, k * L0, 0, sr);
          }
          if (d2 > limS2) continue;                       // segments cannot be within s + slack
          // segment pair (i, j): if the nearest points are the facing ends x_{i+1}, x_j it is a vertex pair (cd k−1) or an edge
          const i1 = i + 1 === N ? 0 : i0 + 3, j1 = j + 1 === N ? 0 : j0 + 3;
          const wx = xa[j0] - xa[i1], wy = xa[j0 + 1] - xa[i1 + 1], wz = xa[j0 + 2] - xa[i1 + 2];
          const w2 = wx * wx + wy * wy + wz * wz, wl = 0.5 * Math.sqrt(w2);   // facing ends nearest with a margin of 60°
          if (wx * (xa[i1] - xa[i0]) + wy * (xa[i1 + 1] - xa[i0 + 1]) + wz * (xa[i1 + 2] - xa[i0 + 2]) >= wl * el[i] &&
              wx * (xa[j1] - xa[j0]) + wy * (xa[j1 + 1] - xa[j0 + 1]) + wz * (xa[j1 + 2] - xa[j0 + 2]) >= wl * el[j]) {
            if (w2 < dall2) dall2 = w2;
            if (k === 2) { const r = Math.sqrt(w2) / sReqF(L0, s); if (r < mc) mc = r; }
            continue;
          }
          segseg(xa, i0, i1, j0, j1);
          if (ss[0] < dall2) dall2 = ss[0];
          const dl = k + ss[2] - ss[1], a = L0 * (dl < N - dl ? dl : N - dl), srr = sReqF(a, s), d = Math.sqrt(ss[0]);
          const r = d / srr; if (r < mc) mc = r;
          if (a >= farA && ss[0] < dfar2) dfar2 = ss[0];
          if (R && d - srr < slack && !(k === 2 && ss[1] === 1 && ss[2] === 0)) emit(i, j, ss[1], ss[2], d, a, 1, srr);   // (k = 2, facing ends) is an edge
        }
      }
      // --- far pairs (list), cheap coordinate prefilter first
      {
        for (let a = 0, k = 0; a < N; a++, k += 3) {
          const b = a + 1 === N ? 0 : k + 3;
          mid[k] = 0.5 * (xa[k] + xa[b]); mid[k + 1] = 0.5 * (xa[k + 1] + xa[b + 1]); mid[k + 2] = 0.5 * (xa[k + 2] + xa[b + 2]);
        }
        const cut = s + slack + elMax, cutL1 = SQRT3 * cut, cut2 = cut * cut, sl = s + slack;
        for (let q = 0; q < nl; q++) {
          const i = lp[2 * q], j = lp[2 * q + 1], i0 = 3 * i, j0 = 3 * j;
          const dx = mid[j0] - mid[i0], dy = mid[j0 + 1] - mid[i0 + 1], dz = mid[j0 + 2] - mid[i0 + 2];
          if ((dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy) + (dz < 0 ? -dz : dz) > cutL1) continue;
          if (dx * dx + dy * dy + dz * dz > cut2) continue;
          const i1 = i + 1 === N ? 0 : i0 + 3, j1 = j + 1 === N ? 0 : j0 + 3;
          segseg(xa, i0, i1, j0, j1);
          if (ss[0] < dall2) dall2 = ss[0];
          const d = Math.sqrt(ss[0]);
          if (d >= sl) continue;
          const dl = (j + ss[2]) - (i + ss[1]), a = L0 * (dl < N - dl ? dl : N - dl), srr = sReqF(a, s);
          const r = d / srr; if (r < mc) mc = r;
          if (a >= farA && ss[0] < dfar2) dfar2 = ss[0];
          if (R && d - srr < slack) {
            // nearest points at a shared vertex are reported by the neighbouring pairs too: duplicates are kept on purpose
            // (the contact may slide into either segment during the step); only edges (adjacent vertices) are dropped
            if (ss[1] === 1 && ss[2] === 0 && j - i === 2) continue;
            if (ss[1] === 0 && ss[2] === 1 && i + N - j === 2) continue;
            emit(i, j, ss[1], ss[2], d, a, 1, srr);
          }
        }
      }
      if (R) R.n = nr;
      scClear = mc; scDAll = Math.sqrt(dall2); scDFar = Math.sqrt(dfar2);
    }
    // thickness of xa capped at sCap: largest s with clear(xa, s) ≥ 1 (bisection on the scan)
    function thicknessOf(xa, sCap) {
      geomForce(xa, f, false);
      let s1 = Math.min(sCap, 0.5 * L0);
      for (;;) {
        listAcc = Infinity; scan(xa, s1, 0, null);
        if (scClear < 1 || s1 >= sCap) break;
        s1 = Math.min(sCap, 2 * s1);
      }
      if (scClear >= 1) return s1;
      let lo = 0, hi = s1;
      for (let it = 0; it < 50 && hi - lo > 1e-9 * hi; it++) {
        const md = 0.5 * (lo + hi); scan(xa, md, 0, null);
        if (scClear >= 1) lo = md; else hi = md;
      }
      return lo;
    }

    // ------------------------------------------------------------------ constraint operators (edge rows + contact rows)
    let cvR = RA, nAct = 0, modeA = true;
    function applyGT(vE, vC, out) {
      out.fill(0);
      for (let a = 0, k = 0; a < N; a++, k += 3) {
        const b = a + 1 === N ? 0 : k + 3, v = vE[a], tx = v * tg[k], ty = v * tg[k + 1], tz = v * tg[k + 2];
        out[b] += tx; out[b + 1] += ty; out[b + 2] += tz; out[k] -= tx; out[k + 1] -= ty; out[k + 2] -= tz;
      }
      const I = cvR.I, J = cvR.J, U = cvR.U, V = cvR.V, Nr = cvR.Nr;
      for (let q = 0; q < nAct; q++) {
        const k = actIdx[q], v = vC[k]; if (v === 0) continue;
        const i0 = 3 * I[k], i1 = I[k] + 1 === N ? 0 : i0 + 3, j0 = 3 * J[k], j1 = J[k] + 1 === N ? 0 : j0 + 3, u = U[k], w = V[k];
        const nx = v * Nr[3 * k], ny = v * Nr[3 * k + 1], nz = v * Nr[3 * k + 2];
        const a0 = 1 - u, b0 = 1 - w;
        out[i0] -= a0 * nx; out[i0 + 1] -= a0 * ny; out[i0 + 2] -= a0 * nz;
        out[i1] -= u * nx; out[i1 + 1] -= u * ny; out[i1 + 2] -= u * nz;
        out[j0] += b0 * nx; out[j0 + 1] += b0 * ny; out[j0 + 2] += b0 * nz;
        out[j1] += w * nx; out[j1 + 1] += w * ny; out[j1 + 2] += w * nz;
      }
    }
    function applyGE(vec, outE) {
      for (let a = 0, k = 0; a < N; a++, k += 3) {
        const b = a + 1 === N ? 0 : k + 3;
        outE[a] = tg[k] * (vec[b] - vec[k]) + tg[k + 1] * (vec[b + 1] - vec[k + 1]) + tg[k + 2] * (vec[b + 2] - vec[k + 2]);
      }
    }
    function rowDot(k, vec) {
      const I = cvR.I[k], J = cvR.J[k], i0 = 3 * I, i1 = I + 1 === N ? 0 : i0 + 3, j0 = 3 * J, j1 = J + 1 === N ? 0 : j0 + 3, u = cvR.U[k], w = cvR.V[k];
      const a0 = 1 - u, b0 = 1 - w, Nr = cvR.Nr;
      return Nr[3 * k] * (b0 * vec[j0] + w * vec[j1] - a0 * vec[i0] - u * vec[i1]) +
             Nr[3 * k + 1] * (b0 * vec[j0 + 1] + w * vec[j1 + 1] - a0 * vec[i0 + 1] - u * vec[i1 + 1]) +
             Nr[3 * k + 2] * (b0 * vec[j0 + 2] + w * vec[j1 + 2] - a0 * vec[i0 + 2] - u * vec[i1 + 2]);
    }
    function rowDotsAct(vec, out) {   // out[k] = c_k·vec for the active rows
      const I = cvR.I, J = cvR.J, U = cvR.U, V = cvR.V, Nr = cvR.Nr;
      for (let q = 0; q < nAct; q++) {
        const k = actIdx[q], ri = I[k], rj = J[k], i0 = 3 * ri, i1 = ri + 1 === N ? 0 : i0 + 3, j0 = 3 * rj, j1 = rj + 1 === N ? 0 : j0 + 3, u = U[k], w = V[k], a0 = 1 - u, b0 = 1 - w;
        out[k] = Nr[3 * k] * (b0 * vec[j0] + w * vec[j1] - a0 * vec[i0] - u * vec[i1]) +
                 Nr[3 * k + 1] * (b0 * vec[j0 + 1] + w * vec[j1 + 1] - a0 * vec[i0 + 1] - u * vec[i1 + 1]) +
                 Nr[3 * k + 2] * (b0 * vec[j0 + 2] + w * vec[j1 + 2] - a0 * vec[i0 + 2] - u * vec[i1 + 2]);
      }
    }
    function precE(r, z) {            // z = M_J⁻¹ r : (1/τ)T⁻¹ + T_m  (mode A)  |  T⁻¹ (mode I)
      if (!modeA) { TT.solve(r, z); return; }
      // S_JJ⁻¹ = (J A⁻¹ Jᵀ)⁻¹ + ρ with ρ ≥ 30·‖(J A⁻¹ Jᵀ)⁻¹‖: the tridiagonal part T_m is kept, the T⁻¹/τ part is below 1/30 of ρ
      for (let a = 0; a < N; a++) {
        const p = a === 0 ? N - 1 : a - 1, q = a + 1 === N ? 0 : a + 1;
        z[a] = (rhoFac + tmD[a]) * r[a] + tmO[a] * r[q] + tmO[p] * r[p];
      }
    }
    function jacobi(k) {              // approximate diagonal of the Schur complement for contact row k
      const u = cvR.U[k], w = cvR.V[k], w0 = 1 - u, w2 = 1 - w;
      if (!modeA) return w0 * w0 + u * u + w2 * w2 + w * w;
      let dj = cvR.J[k] - cvR.I[k]; if (dj < 0) dj += N;
      const g0 = gU[0], g1 = gU[1], ga = gU[dj], gb = gU[dj + 1 === N ? 0 : dj + 1], gc = gU[dj === 0 ? N - 1 : dj - 1];
      // weights −w0 (i), −u (i+1), w2 (j), w (j+1)
      let d = g0 * (w0 * w0 + u * u + w2 * w2 + w * w) + 2 * g1 * (w0 * u + w2 * w) - 2 * (w0 * w2 * ga + w0 * w * gb + u * w2 * gc + u * w * ga);
      const fl = 1e-3 * g0 * (w0 * w0 + u * u + w2 * w2 + w * w);
      return d > fl ? d : fl;
    }

    // ------------------------------------------------------------------ constrained solve (dual PCG + primal-dual active set)
    // mode A: (I/τ + K)Δ = fv + Jᵀy + Cᵀμ ;  mode I: Δ = fv + Jᵀy + Cᵀμ.   JΔ = rhsE,  C_act Δ = −gap (μ ≥ 0), CΔ ≥ −gap.
    // R: row set, gaps in gapv[], initial active set in actI[], multipliers yv (N) and muv (rows) warm-started and returned.
    // Result: Dl (displacement), Fn (net force fv + Gᵀλ). Returns false when the solve failed (infeasible / not finite).
    // Preconditioner of the contact block: active rows are grouped into clusters of rows that share a neighbourhood on both
    // strands; per cluster a dense block S̃_kl = (n_k·n_l)·Σ w_p w_q g(v_p − v_q) with the Green's function g of the uniform
    // unconstrained operator (exact local structure of nearly dependent rows), Cholesky with a small shift.
    let Sd = new Float64Array(1024), sdT = new Float64Array(64), nCl = 0, clStale = true;
    let clOf = new Int32Array(0), clRows = new Int32Array(0), clStart = new Int32Array(0), clLen = new Int32Array(0), clOff = new Int32Array(0),
      clOk = new Uint8Array(0), clDirty = new Uint8Array(0), ufP = new Int32Array(0), vNext = new Int32Array(0);
    const vHead = new Int32Array(N).fill(-1), bV = new Int32Array(4 * 64), bW = new Float64Array(4 * 64), gI = new Float64Array(N); gI[0] = 1;
    function ufFind(a) { while (ufP[a] !== a) { ufP[a] = ufP[ufP[a]]; a = ufP[a]; } return a; }
    function buildClusters() {
      nCl = 0; clStale = false;
      if (nAct === 0) return;
      const n = nAct, I = cvR.I, J = cvR.J, CM = o.clusterMax;
      if (ufP.length < n) { const c = Math.max(n, 2 * ufP.length, 64); ufP = new Int32Array(c); vNext = new Int32Array(c); clRows = new Int32Array(c); clStart = new Int32Array(c + 1); clLen = new Int32Array(c); clOff = new Int32Array(c); clOk = new Uint8Array(c); clDirty = new Uint8Array(c); }
      if (clOf.length < cvR.cap) clOf = new Int32Array(cvR.cap);
      for (let q = 0; q < n; q++) { ufP[q] = q; const i = I[actIdx[q]]; vNext[q] = vHead[i]; vHead[i] = q; }
      for (let q = 0; q < n; q++) {
        const k = actIdx[q], i = I[k], j = J[k];
        for (let d = -3; d <= 3; d++) {
          let v = i + d; if (v < 0) v += N; else if (v >= N) v -= N;
          for (let p_ = vHead[v]; p_ >= 0; p_ = vNext[p_]) {
            if (p_ >= q) continue;
            let dj = J[actIdx[p_]] - j; if (dj < 0) dj = -dj; if (dj > N - dj) dj = N - dj;
            if (dj <= 3) { const ra = ufFind(p_), rb = ufFind(q); if (ra !== rb) ufP[ra] = rb; }
          }
        }
      }
      for (let q = 0; q < n; q++) vHead[I[actIdx[q]]] = -1;
      // group by root (counting), then split into chunks of at most CM rows
      for (let q = 0; q < n; q++) clLen[q] = 0;
      for (let q = 0; q < n; q++) clLen[ufFind(q)]++;
      let pos = 0; for (let q = 0; q < n; q++) { clStart[q] = pos; pos += clLen[q]; clLen[q] = 0; }
      for (let q = 0; q < n; q++) { const r = ufP[q] === q ? q : ufFind(q); clRows[clStart[r] + clLen[r]++] = actIdx[q]; }
      // compact: clusters are the non-empty groups, chunked
      let w = 0, off = 0;
      let nc = 0;
      // first pass: collect (start, len) of non-empty groups into vNext (scratch)
      for (let q = 0; q < n; q++) if (clLen[q] > 0) { sdLenTmp(nc, clLen[q]); ufP[nc] = clStart[q]; nc++; }
      for (let c = 0; c < nc; c++) {
        let st = ufP[c], len = sdLenGet(c);
        while (len > 0) {
          const m = len > CM ? CM : len;
          clStartB[w] = st; clLenB[w] = m; clOffB[w] = off; off += m * m; w++; st += m; len -= m;
        }
      }
      nCl = w;
      if (Sd.length < off) Sd = new Float64Array(Math.max(off, 2 * Sd.length));
      for (let c = 0; c < nCl; c++) { for (let e = 0; e < clLenB[c]; e++) clOf[clRows[clStartB[c] + e]] = c; buildBlock(c); }
    }
    let clStartB = new Int32Array(64), clLenB = new Int32Array(64), clOffB = new Int32Array(64), lenTmp = new Int32Array(64);
    function sdLenTmp(c, v) {
      if (lenTmp.length <= c) { const B = new Int32Array(2 * c + 64); B.set(lenTmp); lenTmp = B; }
      lenTmp[c] = v;
      const need = nAct + 1;
      if (clStartB.length < need) { clStartB = new Int32Array(2 * need); clLenB = new Int32Array(2 * need); clOffB = new Int32Array(2 * need); }
    }
    function sdLenGet(c) { return lenTmp[c]; }
    function buildBlock(c) {
      const n = clLenB[c], st = clStartB[c], off = clOffB[c];
      const I = cvR.I, J = cvR.J, U = cvR.U, V = cvR.V, Nr = cvR.Nr, gg = modeA ? gU : gI;   // mode I: S = GGᵀ, only shared vertices couple
      clDirty[c] = 0; clOk[c] = 0;
      if (n === 0) return;
      for (let a = 0; a < n; a++) {
        const k = clRows[st + a], i = I[k], j = J[k];
        bV[4 * a] = i; bV[4 * a + 1] = i + 1 === N ? 0 : i + 1; bV[4 * a + 2] = j; bV[4 * a + 3] = j + 1 === N ? 0 : j + 1;
        bW[4 * a] = -(1 - U[k]); bW[4 * a + 1] = -U[k]; bW[4 * a + 2] = 1 - V[k]; bW[4 * a + 3] = V[k];
      }
      for (let a = 0; a < n; a++) {
        const ka = clRows[st + a], nax = Nr[3 * ka], nay = Nr[3 * ka + 1], naz = Nr[3 * ka + 2];
        for (let b = 0; b <= a; b++) {
          const kb = clRows[st + b], nn = nax * Nr[3 * kb] + nay * Nr[3 * kb + 1] + naz * Nr[3 * kb + 2];
          let sm = 0;
          for (let p_ = 0; p_ < 4; p_++) {
            const wp = bW[4 * a + p_]; if (wp === 0) continue; const vp = bV[4 * a + p_];
            for (let q = 0; q < 4; q++) { const wq = bW[4 * b + q]; if (wq === 0) continue; let d = vp - bV[4 * b + q]; if (d < 0) d += N; sm += wp * wq * gg[d]; }
          }
          Sd[off + a * n + b] = nn * sm;
        }
      }
      for (let a = 0; a < n; a++) { const d = Sd[off + a * n + a]; Sd[off + a * n + a] = d > 0 ? d * (1 + o.denseShift) : dC[clRows[st + a]]; }
      for (let j = 0; j < n; j++) {
        const rj = off + j * n; let d = Sd[rj + j];
        for (let k = 0; k < j; k++) d -= Sd[rj + k] * Sd[rj + k];
        if (!(d > 1e-14 * Sd[rj + j])) return;                       // rows too dependent: Jacobi for this cluster
        const l = Math.sqrt(d); Sd[rj + j] = l;
        for (let i = j + 1; i < n; i++) { const ri = off + i * n; let v = Sd[ri + j]; for (let k = 0; k < j; k++) v -= Sd[ri + k] * Sd[rj + k]; Sd[ri + j] = v / l; }
      }
      clOk[c] = 1;
    }
    function clRemove(k) {           // row k leaves the face
      if (nCl === 0 || clStale) return;
      const c = clOf[k], st = clStartB[c], n = clLenB[c];
      for (let e = 0; e < n; e++) if (clRows[st + e] === k) { clRows[st + e] = clRows[st + n - 1]; clLenB[c] = n - 1; clDirty[c] = 1; return; }
    }
    function precC() {               // zC = M_c⁻¹ rC on the active rows; returns rC·zC
      let rzc = 0;
      if (nCl === 0 || clStale) { for (let q = 0; q < nAct; q++) { const k = actIdx[q], z = rC[k] / dC[k]; zC[k] = z; rzc += rC[k] * z; } return rzc; }
      for (let c = 0; c < nCl; c++) {
        if (clDirty[c]) buildBlock(c);
        const n = clLenB[c], st = clStartB[c], off = clOffB[c];
        if (!clOk[c]) { for (let e = 0; e < n; e++) { const k = clRows[st + e], z = rC[k] / dC[k]; zC[k] = z; rzc += rC[k] * z; } continue; }
        for (let a = 0; a < n; a++) { let v = rC[clRows[st + a]]; const ra = off + a * n; for (let k = 0; k < a; k++) v -= Sd[ra + k] * sdT[k]; sdT[a] = v / Sd[ra + a]; }
        for (let a = n - 1; a >= 0; a--) { let v = sdT[a]; for (let k = a + 1; k < n; k++) v -= Sd[off + k * n + a] * sdT[k]; sdT[a] = v / Sd[off + a * n + a]; }
        for (let a = 0; a < n; a++) { const k = clRows[st + a]; zC[k] = sdT[a]; rzc += rC[k] * sdT[a]; }
      }
      return rzc;
    }
    let lastPcg = 0, lastMaxMu = 0, nmsId = 0, pcgRelNow = o.pcgRel;
    const nmsV = new Float64Array(N), nmsS = new Int32Array(N), dmv = new Float64Array(N);
    function rebuildAct(M, muv) { nAct = 0; for (let k = 0; k < M; k++) { if (actI[k]) actIdx[nAct++] = k; else muv[k] = 0; } }
    function compactAct() { let w = 0; for (let q = 0; q < nAct; q++) { const k = actIdx[q]; if (actI[k]) actIdx[w++] = k; } nAct = w; }
    // Projected PCG on the dual QP  min ½λᵀSλ − bᵀλ, μ ≥ 0  (S = G A⁻¹ Gᵀ): CG on the free face (all edge rows + contact rows
    // in actI), steps truncated at μ = 0 (the row leaves the face), violated bound rows join the face when the face is converged
    // (locally most violated first). Every operation decreases the dual objective, so the active set cannot cycle.
    function conSolve(isA, fv, rE0, R, yv, muv, absTol, addTol, rel0, itCap) {
      modeA = isA; cvR = R; stats.solves++;
      const M = R.n, I = R.I, J = R.J; let iters = 0, ok = true, rz = 0, rr0 = -1, restart = true, adds = 0, itAdd = -1, nAdd = -1, bulkLeft = 3;
      rebuildAct(M, muv); clStale = true;
      for (let q = 0; q < nAct; q++) dC[actIdx[q]] = jacobi(actIdx[q]);
      applyGT(yv, muv, gv);
      if (fv) for (let k = 0; k < 3 * N; k++) Fn[k] = fv[k] + gv[k]; else Fn.set(gv);
      if (isA) BA.solve3(Fn, Dl); else Dl.set(Fn);
      applyGE(Dl, qE);
      for (let a = 0; a < N; a++) rE[a] = rE0[a] - qE[a];
      rowDotsAct(Dl, rC);
      for (let q = 0; q < nAct; q++) { const k = actIdx[q]; rC[k] = -gapv[k] - rC[k]; }
      const itMax = itCap > 0 ? itCap : o.pcgMax + 2 * nAct;
      for (;;) {
        if (restart) {
          // preconditioned residual on the face; rows at μ = 0 that the contact model wants to pull are released at once
          if (clStale) buildClusters();
          for (let guard = 0; ; guard++) {
            precC();
            let any = false;
            if (guard < 40) for (let q = 0; q < nAct; q++) { const k = actIdx[q]; if (muv[k] <= 0 && zC[k] < 0) { actI[k] = 0; muv[k] = 0; clRemove(k); any = true; } }
            if (!any) break;
            compactAct();
          }
          precE(rE, zE); rz = 0;
          for (let a = 0; a < N; a++) { pE[a] = zE[a]; rz += rE[a] * zE[a]; }
          for (let q = 0; q < nAct; q++) { const k = actIdx[q]; pC[k] = zC[k]; rz += rC[k] * zC[k]; }
          if (rr0 < 0) rr0 = rz;
          restart = false;
        }
        let dAd = 0; for (let k = 0; k < 3 * N; k++) dAd += Dl[k] * Fn[k];
        const conv = rz <= pcgRelNow * pcgRelNow * Math.abs(dAd) || rz <= absTol || rz <= rel0 * rel0 * rr0;
        if (!(rz === rz)) { ok = false; break; }
        if (conv || iters >= itMax) {
          // face converged: add the locally most violated bound rows
          if (o.debug) console.log('    face', isA ? 'A' : 'I', 'tau', tauFac.toExponential(2), 'M', M, 'nAct', nAct, 'it', iters, 'rz0', rr0.toExponential(2), 'rz', rz.toExponential(2));
          if (iters >= itMax || adds >= o.passes || (iters === itAdd && nAct <= nAdd)) break;
          let added = false; nmsId++; nAdd = nAct;
          // per-vertex displacement bound: a row can be violated only if its gap is below the motion of its own vertices
          for (let i = 0, k3 = 0; i < N; i++, k3 += 3) { const ax = Dl[k3], ay = Dl[k3 + 1], az = Dl[k3 + 2]; dmv[i] = Math.sqrt(ax * ax + ay * ay + az * az); }
          for (let k = 0; k < M; k++) {
            if (actI[k]) { cdl[k] = 0; continue; }
            const gk = gapv[k];
            if (gk > addTol) {
              const i = I[k], j = J[k], i1 = i + 1 === N ? 0 : i + 1, j1 = j + 1 === N ? 0 : j + 1;
              const da = dmv[i] > dmv[i1] ? dmv[i] : dmv[i1], db = dmv[j] > dmv[j1] ? dmv[j] : dmv[j1];
              if (gk > da + db) { cdl[k] = 0; continue; }
            }
            const i_ = I[k], j_ = J[k], i0 = 3 * i_, i1 = i_ + 1 === N ? 0 : i0 + 3, j0 = 3 * j_, j1 = j_ + 1 === N ? 0 : j0 + 3, u_ = R.U[k], w_ = R.V[k], a0 = 1 - u_, b0 = 1 - w_, Nr_ = R.Nr;
            const v = -gk - (Nr_[3 * k] * (b0 * Dl[j0] + w_ * Dl[j1] - a0 * Dl[i0] - u_ * Dl[i1]) +
              Nr_[3 * k + 1] * (b0 * Dl[j0 + 1] + w_ * Dl[j1 + 1] - a0 * Dl[i0 + 1] - u_ * Dl[i1 + 1]) +
              Nr_[3 * k + 2] * (b0 * Dl[j0 + 2] + w_ * Dl[j1 + 2] - a0 * Dl[i0 + 2] - u_ * Dl[i1 + 2]));
            cdl[k] = v;
            if (v > addTol) {
              const i = I[k], j = J[k];
              if (nmsS[i] !== nmsId || v > nmsV[i]) { nmsS[i] = nmsId; nmsV[i] = v; }
              if (nmsS[j] !== nmsId || v > nmsV[j]) { nmsS[j] = nmsId; nmsV[j] = v; }
            }
          }
          for (let k = 0; k < M; k++) {
            const v = cdl[k]; if (!(v > addTol)) continue;
            let best = true;
            for (let e = 0; e < 2 && best; e++) {
              const c = e === 0 ? I[k] : J[k];
              for (let d = -2; d <= 2; d++) { let q = c + d; if (q < 0) q += N; else if (q >= N) q -= N; if (nmsS[q] === nmsId && nmsV[q] > v) { best = false; break; } }
            }
            if (best) { actI[k] = 1; muv[k] = 0; rC[k] = v; dC[k] = jacobi(k); actIdx[nAct++] = k; added = true; }
          }
          if (!added) break;
          adds++; itAdd = iters; clStale = true; restart = true; continue;
        }
        applyGT(pE, pC, gv);
        if (isA) BA.solve3(gv, wv); else wv.set(gv);
        applyGE(wv, qE);
        let pSp = 0;
        for (let a = 0; a < N; a++) pSp += pE[a] * qE[a];
        rowDotsAct(wv, qC);
        for (let q = 0; q < nAct; q++) { const k = actIdx[q]; pSp += pC[k] * qC[k]; }
        iters++;
        if (!(pSp > 0)) { if (o.debug) console.log('    pSp<=0', pSp); break; }
        let al = rz / pSp, trunc = false;
        for (let q = 0; q < nAct; q++) { const k = actIdx[q], pk = pC[k]; if (pk < 0 && muv[k] + al * pk < 0) { al = muv[k] > 0 ? -muv[k] / pk : 0; trunc = true; } }
        if (al > 0) {
          for (let a = 0; a < N; a++) { yv[a] += al * pE[a]; rE[a] -= al * qE[a]; }
          for (let q = 0; q < nAct; q++) { const k = actIdx[q]; muv[k] += al * pC[k]; rC[k] -= al * qC[k]; }
          for (let k = 0; k < 3 * N; k++) { Dl[k] += al * wv[k]; Fn[k] += al * gv[k]; }
        }
        if (trunc && bulkLeft > 0) {
          // many rows want to leave the face: release all rows that the full CG step would pull, then restart from the multipliers
          const af = rz / pSp - al; let cnt = 0;
          for (let q = 0; q < nAct; q++) { const k = actIdx[q]; if (pC[k] < 0 && muv[k] + af * pC[k] < 0) cnt++; }
          if (cnt >= 4) {
            for (let q = 0; q < nAct; q++) { const k = actIdx[q]; if (pC[k] < 0 && muv[k] + af * pC[k] < 0) { muv[k] = 0; actI[k] = 0; clRemove(k); } }
            compactAct(); bulkLeft--;
            applyGT(yv, muv, gv);
            if (fv) for (let k = 0; k < 3 * N; k++) Fn[k] = fv[k] + gv[k]; else Fn.set(gv);
            if (isA) BA.solve3(Fn, Dl); else Dl.set(Fn);
            applyGE(Dl, qE);
            for (let a = 0; a < N; a++) rE[a] = rE0[a] - qE[a];
            rowDotsAct(Dl, rC);
            for (let q = 0; q < nAct; q++) { const k = actIdx[q]; rC[k] = -gapv[k] - rC[k]; }
            restart = true; continue;
          }
        }
        if (trunc) {
          let mref = 0; for (let q = 0; q < nAct; q++) { const v = muv[actIdx[q]]; if (v > mref) mref = v; }
          mref *= 1e-14;
          for (let q = 0; q < nAct; q++) { const k = actIdx[q]; if (pC[k] < 0 && muv[k] <= mref) { muv[k] = 0; actI[k] = 0; clRemove(k); } }
          compactAct(); restart = true; continue;
        }
        precE(rE, zE);
        let rzn = 0;
        for (let a = 0; a < N; a++) rzn += rE[a] * zE[a];
        rzn += precC();
        const be = rzn / rz; rz = rzn;
        for (let a = 0; a < N; a++) pE[a] = zE[a] + be * pE[a];
        for (let q = 0; q < nAct; q++) { const k = actIdx[q]; pC[k] = zC[k] + be * pC[k]; }
      }
      let mm = 0; for (let q = 0; q < nAct; q++) { const v = muv[actIdx[q]]; if (v > mm) mm = v; }
      lastPcg = iters; lastMaxMu = mm; if (isA) stats.pcg += iters; else { stats.pcgI += iters; if (rel0 === 0.05) { stats.pcgEst += iters; stats.nEst++; } else if (rel0 === 0.02) { stats.pcgProj += iters; } }
      for (let k = 0; k < 3 * N; k++) if (!(Dl[k] === Dl[k])) { ok = false; break; }
      return ok;
    }
    function maxDisp(v) { let mx = 0; for (let k = 0; k < 3 * N; k += 3) { const d = v[k] * v[k] + v[k + 1] * v[k + 1] + v[k + 2] * v[k + 2]; if (d > mx) mx = d; } return Math.sqrt(mx); }

    // ------------------------------------------------------------------ retraction: exact edge lengths (Newton, cyclic tridiagonal)
    function retractEdges(xa) {
      // the attainable accuracy of an edge length is a few ulp of the largest coordinate (big N, knot far from the origin)
      let cm = 0, mxPrev = Infinity;
      for (let k = 0; k < 3 * N; k++) { const v = xa[k] < 0 ? -xa[k] : xa[k]; if (v > cm) cm = v; }
      const tolR = Math.max(1e-13 * L0, 4e-15 * cm);
      for (let it = 0; it < 12; it++) {
        let mx = 0;
        for (let a = 0, k = 0; a < N; a++, k += 3) {
          const b = a + 1 === N ? 0 : k + 3;
          const ex = xa[b] - xa[k], ey = xa[b + 1] - xa[k + 1], ez = xa[b + 2] - xa[k + 2], l = Math.sqrt(ex * ex + ey * ey + ez * ez), q = 1 / l;
          el[a] = l; tg[k] = ex * q; tg[k + 1] = ey * q; tg[k + 2] = ez * q;
          const c = tgt[a] - l; tmpE[a] = c; if (c > mx) mx = c; else if (-c > mx) mx = -c;
        }
        if (mx <= tolR || (it >= 2 && mx <= 1e-10 * L0 && mx > 0.5 * mxPrev)) return true;   // converged, or stagnation at the rounding level
        mxPrev = mx;
        for (let a = 0, k = 0; a < N; a++, k += 3) { const b = a + 1 === N ? 0 : k + 3; tOff[a] = -(tg[k] * tg[b] + tg[k + 1] * tg[b + 1] + tg[k + 2] * tg[b + 2]); }
        TT.factor(tDiag, tOff); TT.solve(tmpE, tmpE);
        for (let a = 0, k = 0; a < N; a++, k += 3) {
          const b = a + 1 === N ? 0 : k + 3, v = tmpE[a], tx = v * tg[k], ty = v * tg[k + 1], tz = v * tg[k + 2];
          xa[b] += tx; xa[b + 1] += ty; xa[b + 2] += tz; xa[k] -= tx; xa[k + 1] -= ty; xa[k + 2] -= tz;
        }
      }
      return false;
    }
    // remove the rigid translation and rotation of the step x → xa (exact rigid motion of xa)
    function removeRigid(xa) {
      let cx = 0, cy = 0, cz = 0, nx_ = 0, ny_ = 0, nz_ = 0;
      for (let k = 0; k < 3 * N; k += 3) { cx += x[k]; cy += x[k + 1]; cz += x[k + 2]; nx_ += xa[k]; ny_ += xa[k + 1]; nz_ += xa[k + 2]; }
      cx /= N; cy /= N; cz /= N; nx_ /= N; ny_ /= N; nz_ /= N;
      let Ixx = 0, Iyy = 0, Izz = 0, Ixy = 0, Ixz = 0, Iyz = 0, Lx = 0, Ly = 0, Lz = 0;
      for (let k = 0; k < 3 * N; k += 3) {
        const rx = x[k] - cx, ry = x[k + 1] - cy, rz = x[k + 2] - cz, dx = xa[k] - nx_ - rx, dy = xa[k + 1] - ny_ - ry, dz = xa[k + 2] - nz_ - rz;
        Ixx += ry * ry + rz * rz; Iyy += rx * rx + rz * rz; Izz += rx * rx + ry * ry; Ixy -= rx * ry; Ixz -= rx * rz; Iyz -= ry * rz;
        Lx += ry * dz - rz * dy; Ly += rz * dx - rx * dz; Lz += rx * dy - ry * dx;
      }
      // ω = I⁻¹ L (symmetric 3×3)
      const c00 = Iyy * Izz - Iyz * Iyz, c01 = Ixz * Iyz - Ixy * Izz, c02 = Ixy * Iyz - Ixz * Iyy;
      const det = Ixx * c00 + Ixy * c01 + Ixz * c02;
      let wx = 0, wy = 0, wz = 0;
      if (Math.abs(det) > 1e-300) {
        const c11 = Ixx * Izz - Ixz * Ixz, c12 = Ixy * Ixz - Ixx * Iyz, c22 = Ixx * Iyy - Ixy * Ixy;
        wx = (c00 * Lx + c01 * Ly + c02 * Lz) / det; wy = (c01 * Lx + c11 * Ly + c12 * Lz) / det; wz = (c02 * Lx + c12 * Ly + c22 * Lz) / det;
      }
      const ang = Math.sqrt(wx * wx + wy * wy + wz * wz);
      let r00 = 1, r01 = 0, r02 = 0, r10 = 0, r11 = 1, r12 = 0, r20 = 0, r21 = 0, r22 = 1;
      if (ang > 1e-15 && ang < 0.5) {    // rotation by −ω (Rodrigues)
        const ux = -wx / ang, uy = -wy / ang, uz = -wz / ang, c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
        r00 = c + ux * ux * t; r01 = ux * uy * t - uz * s; r02 = ux * uz * t + uy * s;
        r10 = uy * ux * t + uz * s; r11 = c + uy * uy * t; r12 = uy * uz * t - ux * s;
        r20 = uz * ux * t - uy * s; r21 = uz * uy * t + ux * s; r22 = c + uz * uz * t;
      }
      for (let k = 0; k < 3 * N; k += 3) {
        const px = xa[k] - nx_, py = xa[k + 1] - ny_, pz = xa[k + 2] - nz_;
        xa[k] = cx + r00 * px + r01 * py + r02 * pz; xa[k + 1] = cy + r10 * px + r11 * py + r12 * pz; xa[k + 2] = cz + r20 * px + r21 * py + r22 * pz;
      }
    }

    // ------------------------------------------------------------------ warm start of contact multipliers across row sets
    function whBuild(R) {
      let cnt = 0; for (let k = 0; k < R.n; k++) if (R.mu[k] > 0) cnt++;
      whUsed = cnt > 0; if (!whUsed) return;
      let sz = 64; while (sz < 4 * cnt) sz <<= 1;
      if (whKeys.length < sz) { whKeys = new Int32Array(sz); whVals = new Float64Array(sz); }
      whMask = sz - 1; for (let q = 0; q < sz; q++) whKeys[q] = -1;
      for (let k = 0; k < R.n; k++) if (R.mu[k] > 0) {
        const key = (R.I[k] * N + R.J[k]) | 0; let h = Math.imul(key, 0x9E3779B1) & whMask;
        while (whKeys[h] >= 0 && whKeys[h] !== key) h = (h + 1) & whMask;
        if (whKeys[h] === key) whVals[h] = Math.max(whVals[h], R.mu[k]); else { whKeys[h] = key; whVals[h] = R.mu[k]; }
      }
    }
    function whGet(i, j) {
      const key = (i * N + j) | 0; let h = Math.imul(key, 0x9E3779B1) & whMask;
      while (whKeys[h] >= 0) { if (whKeys[h] === key) return whVals[h]; h = (h + 1) & whMask; }
      return 0;
    }

    // ------------------------------------------------------------------ rest test: least-squares frictionless KKT residual
    // P f over tensions (free) and non-negative reactions of touching contacts; returns 2·max|P f|/(θ³·L0) (lab.kkt res)
    function kktResidual() {
      const R = RA, M = R.n; growC(M);
      for (let k = 0; k < M; k++) {
        const sr = sReqF(R.Aa[k], sEff), tch = R.Dd[k] - sr <= o.tolAct * sr;
        gapv[k] = tch ? 0 : 1e300; actI[k] = tch ? 1 : 0; muI[k] = tch && R.mu[k] > 0 ? R.mu[k] : 0;
      }
      yI.set(y);
      const thr = o.tolF * fRing; pcgRelNow = o.pcgRel;
      const ok = conSolve(false, f, zeroE, R, yI, muI, 4e-4 * thr * thr, 0.05 * thr, 0);
      if (!ok) return Infinity;
      // value in the unit of the lab limit 0.05: res = max|r|/Fring, and with pushing contacts also 50·resRel,
      // resRel = max|r| / max(max|bending force|, Fring)  (the rule of G6 for states held by contacts: resRel ≤ 1e-3)
      // (contacts "push" if a reaction stands out of the residual; a state whose bending force exceeds the ring force can
      // only be held by contacts, so it is judged by the relative rule in any case)
      const rmax = maxDisp(Dl); let res = 2 * rmax / fRing, muMax = 0, fm = 0;
      for (let k = 0; k < M; k++) if (muI[k] > muMax) muMax = muI[k];
      for (let k = 0; k < 3 * N; k += 3) { const q = f[k] * f[k] + f[k + 1] * f[k + 1] + f[k + 2] * f[k + 2]; if (q > fm) fm = q; }
      fm = Math.sqrt(fm);
      if (muMax > 10 * rmax || fm > 0.5 * fRing) {
        const rel = 50 * rmax / Math.max(fm, 0.5 * fRing);
        if (rel > res) res = rel;
      }
      return res;
    }
    // contact projection: min |d|² s.t. J d = 0, C d ≥ −gap for the rows of R re-evaluated at xn (PG, PU, PV, PD)
    const RP = RowSet();
    function projRows(R, nP) {
      growRows(RP, nP); RP.n = nP;
      for (let q = 0; q < nP; q++) {
        const k = PK[q], i = R.I[k], j = R.J[k], u = PU[q], v = PV[q], d = PD[q];
        const i0 = 3 * i, i1 = i + 1 === N ? 0 : i0 + 3, j0 = 3 * j, j1 = j + 1 === N ? 0 : j0 + 3, qd = d > 0 ? 1 / d : 0;
        RP.I[q] = i; RP.J[q] = j; RP.U[q] = u; RP.V[q] = v;
        RP.Nr[3 * q] = (xn[j0] + v * (xn[j1] - xn[j0]) - xn[i0] - u * (xn[i1] - xn[i0])) * qd;
        RP.Nr[3 * q + 1] = (xn[j0 + 1] + v * (xn[j1 + 1] - xn[j0 + 1]) - xn[i0 + 1] - u * (xn[i1 + 1] - xn[i0 + 1])) * qd;
        RP.Nr[3 * q + 2] = (xn[j0 + 2] + v * (xn[j1 + 2] - xn[j0 + 2]) - xn[i0 + 2] - u * (xn[i1 + 2] - xn[i0 + 2])) * qd;
      }
      for (let q = 0; q < nP; q++) { gapv[q] = PG[q]; actI[q] = PG[q] < 0 ? 1 : 0; muI[q] = 0; }
      // tangents of xn are in tg (retractEdges); T for them
      for (let a = 0, k = 0; a < N; a++, k += 3) { const b = a + 1 === N ? 0 : k + 3; tOff[a] = -(tg[k] * tg[b] + tg[k + 1] * tg[b + 1] + tg[k + 2] * tg[b + 2]); }
      TT.factor(tDiag, tOff);
      yI.fill(0);
      const ok = conSolve(false, null, zeroE, RP, yI, muI, 1e-26 * L0 * L0, 1e-9 * L0, 0.02, 0);
      if (ok) for (let k = 0; k < 3 * N; k++) xn[k] += Dl[k];
      return ok;
    }

    // ------------------------------------------------------------------ one step
    function prepare() {
      geomForce(x, f, true); settling = edgeErr > 1e-9; buildOps();
      // geometric stiffness of the edge multipliers (second-order term of the length constraints): −y_a/ℓ_a per edge
      // (only multipliers of slow steps are static; in fast or constraint-driven steps y is a viscous reaction ∝ 1/τ)
      const wg = o.geo * geoW;
      for (let a = 0; a < N; a++) gam[a] = el[a] > 0 ? -wg * y[a] / el[a] : 0;
      tauFac = -1;
    }
    function capOf(d) { return Math.min(o.capL0 * L0, o.capGap * d); }
    function finish(why) { done = true; reason = why; info.done = true; info.reason = why; }

    function step() {
      if (done) { info.moved = 0; info.movedMean = 0; info.rejected = false; return info; }
      nstep++; info.step = nstep; info.rejected = false; info.trials = 0; info.pcg = 0;
      const R = RA, M = R.n; growC(M);
      const capNow = capOf(dAll);
      if (delta > capNow) delta = capNow;
      if (!(delta > 1e-12 * L0)) delta = 1e-12 * L0;
      // --- swelling attempt
      const swelling = sEff < sTarget && holdLeft === 0 && !jamFinal;
      let sTry = sEff, gTry = 0;
      if (swelling) { gTry = Math.min(g, o.swellMax, o.swellPush * delta / sEff); sTry = Math.min(sTarget, sEff * (1 + gTry)); }
      // --- edge equalisation (settling): J Δ = κ(L0 − ℓ), κ so that the pure constraint displacement ≤ eqRate·δ
      if (settling) {
        let kappa = 1;
        for (let a = 0; a < N; a++) tmpE[a] = L0 - el[a];
        TT.solve(tmpE, zE); nAct = 0; applyGT(zE, zeroE, gv);
        const eqR = swelling ? o.eqRate : 0.8, dm = maxDisp(gv); if (dm > eqR * delta) kappa = eqR * delta / dm;
        let lmn = Infinity;
        for (let a = 0; a < N; a++) { rhsE[a] = kappa * (L0 - el[a]); tgt[a] = kappa === 1 ? L0 : el[a] + rhsE[a]; if (tgt[a] < lmn) lmn = tgt[a]; }
        if (swelling) { const se = 0.999 * tauPairF(lmn, L0); if (sTry > se) sTry = Math.max(sEff, se); }
      } else { rhsE.fill(0); tgt.fill(L0); }
      // safety margin for the second-order residual of the linearised contacts (∝ step², adapted so that the projection is
      // rarely needed): strands hover by the margin while they move fast and settle into exact contact as the motion stops
      const mEst = Math.min(delta, 2 * mLast + 1e-3 * delta);
      const margin = o.margin ? Math.min(kMargin * mEst * mEst / L0, 0.03 * sEff) : 0;
      // --- swelling: the displacement that the constraints alone demand (min-norm projection, the τ → 0 limit of the step)
      // must leave room inside the trust radius; otherwise grow less this step
      let dCon = 0;
      if (swelling && sTry > sEff && estSkip > 0 && gTry <= gEstOk) { estSkip--; }
      else if (swelling && sTry > sEff) {
        estSkip = o.estEvery - 1;
        for (let att = 0; att < 4; att++) {
          let viol = false;
          const farT = HALF_PI * sTry;
          for (let k = 0; k < M; k++) { const a = R.Aa[k]; gapv[k] = R.Dd[k] - (a >= farT ? sTry : sTry * Math.sin(a / sTry)) - margin; actI[k] = gapv[k] < 0 ? 1 : 0; muI[k] = 0; if (gapv[k] < 0) viol = true; }
          if (!viol && !settling) { dCon = 0; break; }
          yI.fill(0);
          const okE = conSolve(false, null, rhsE, R, yI, muI, 1e-8 * delta * delta, 1e-3 * delta, 0.05, 0);
          dCon = okE ? maxDisp(Dl) : Infinity;
          const room = settling ? 0.85 : o.conRoom;
          if (dCon <= room * delta) break;
          const cut = dCon < Infinity ? Math.max(0.2, 0.7 * room * delta / dCon) : 0.2;
          gTry *= cut; sTry = att === 3 ? sEff : Math.min(sTarget, sEff * (1 + gTry));
          if (att === 3) { gTry = 0; dCon = 0; }
        }
        if (gTry < g) g = Math.max(gTry, o.gMin * 0.5);
        gEstOk = gTry;
        if (gTry < o.gMin) {      // no room to grow at all this step
          sTry = sEff; gTry = 0; g = 4 * o.gMin; holdLeft = 8;
          if (++jamCyc === 1) jamRef = sEff; else if (jamCyc >= 4) { if (sEff < jamRef * (1 + 2e-3)) jamFinal = true; else { jamCyc = 1; jamRef = sEff; } }
        }
      }
      // --- contact rows for sTry
      // (a residual penetration is repaired by at most a quarter of δ per step in the linear solve; the projection does the rest)
      const gFloor = swelling && sTry > sEff ? -Infinity : -0.25 * delta;
      const sameS = sTry === sEff, farT2 = HALF_PI * sTry;
      for (let k = 0; k < M; k++) {
        let gp;
        if (sameS) gp = R.Dd[k] - R.Sr[k] - margin; else { const a = R.Aa[k]; gp = R.Dd[k] - (a >= farT2 ? sTry : sTry * Math.sin(a / sTry)) - margin; }
        if (gp < gFloor) gp = gFloor; gapv[k] = gp; actI[k] = R.mu[k] > 0 || gp < 0 ? 1 : 0; mu0[k] = R.mu[k];
      }
      y0.set(y);
      const muv = R.mu, addTol = 1e-4 * delta;
      // --- dt search: |Δ|∞ ∈ [bandLo, bandHi]·δ, or τ = τmax with a smaller step
      let lo = 0, hi = Infinity, mlo = 0, mhi = 0, mD = 0, okS = false, t = Math.min(tauMax, Math.max(tauMin, tau));
      let addTolNow = addTol;
      pcgRelNow = (swelling && sTry > sEff) || settling ? o.pcgRelSwell : o.pcgRel;   // constraint-driven steps need less
      const trySolve = function (tt) {
        addTolNow = addTol;
        info.trials++; stats.trials++;
        let ok = factorA(tt);
        if (ok) {
          if (settling) { nAct = 0; for (let a = 0; a < N; a++) tmpE[a] = rhoFac * rhsE[a]; applyGT(tmpE, zeroE, fAL); for (let k = 0; k < 3 * N; k++) fAL[k] += f[k]; }
          const fa = settling ? fAL : f, aT = 1e-20 * L0 * L0 * N * (1 / tt + lam2);
          ok = conSolve(true, fa, rhsE, R, y, muv, aT, addTol, 0); info.pcg += lastPcg;
          // a step much shorter than δ (Newton regime): contacts must be resolved relative to the step itself
          for (let rep_ = 0; ok && rep_ < 3; rep_++) {
            const m = maxDisp(Dl), at2 = Math.max(1e-3 * m, 1e-13 * L0);
            if (!(at2 < 0.3 * addTolNow)) break;
            addTolNow = at2;
            ok = conSolve(true, fa, rhsE, R, y, muv, aT, at2, 0); info.pcg += lastPcg;
          }
        }
        if (!ok) { y.set(y0); for (let k = 0; k < M; k++) { muv[k] = mu0[k]; actI[k] = mu0[k] > 0 || gapv[k] < 0 ? 1 : 0; } return Infinity; }
        return maxDisp(Dl);
      };
      let tPrev = 0, mPrev = 0;
      for (let tr = 0; tr < o.maxTrials; tr++) {
        mD = trySolve(t);
        if (o.debugT) console.log('   trial', tr, 'tau', t.toExponential(3), 'm/delta', (mD / delta).toExponential(3), 'pcg', lastPcg, 'nAct', nAct, 'delta/L0', (delta / L0).toExponential(2), 'sTry/s', (sTry / sTarget).toFixed(4), 'g', gTry.toExponential(2));
        if (tPrev > 0 && mD < Infinity && mPrev < Infinity && mD > 0 && mPrev > 0 && t !== tPrev) slope = Math.min(1, Math.max(0.05, Math.log(mD / mPrev) / Math.log(t / tPrev)));
        tPrev = t; mPrev = mD;
        if (mD > o.bandHi * delta) { if (t <= tauMin * 1.0001) break; hi = t; mhi = mD; }
        else if (mD < o.bandLo * delta && t < tauMax) { lo = t; mlo = mD; }
        else { okS = true; break; }
        let tn;
        if (lo > 0 && hi < Infinity && mhi < Infinity && mlo > 0) {
          const fr = Math.log(0.9 * delta / mlo) / Math.log(mhi / mlo), q = Math.min(0.9, Math.max(0.1, fr));
          tn = lo * Math.pow(hi / lo, q);
        } else if (hi < Infinity) {
          tn = mhi < Infinity ? hi * Math.max(1e-4, Math.pow(0.9 * delta / mhi, 1 / slope)) : hi * 0.1;
          if (lo > 0 && tn <= lo) tn = Math.sqrt(lo * hi);
        } else tn = lo * Math.min(1e6, Math.pow(0.9 * delta / Math.max(mlo, 1e-300), 1 / slope));
        t = Math.min(tauMax, Math.max(tauMin, tn));
      }
      if (!okS && lo > 0) { t = lo; mD = trySolve(t); okS = mD <= o.bandHi * delta; }
      let accept = okS, why = okS ? '' : 'dt', predRel = Infinity;
      let rStat = 1;
      if (okS) {
        let dAd = 0, f2 = 0, F2 = 0;
        for (let k = 0; k < 3 * N; k++) { dAd += Dl[k] * Fn[k]; f2 += f[k] * f[k]; F2 += Fn[k] * Fn[k]; }
        predRel = Math.abs(dAd) / (L0 * L0 * Ew + 1e-300); rStat = f2 > 0 ? Math.sqrt(F2 / f2) : 1;
      }
      let moved = 0, movedSum = 0;
      // feasibility tolerance of this step: tight near rest, looser while the knot moves fast (second-order residual ∝ step²)
      const tolStep = Math.max(Math.min(o.tolClearMove, Math.max(o.tolClear, 1e-3 * (mD / sTry) * (mD / sTry))), 0.5 * (1 - minClear));
      if (accept) {
        // --- trial state, exact edge retraction, contact projection of the second-order residual
        for (let k = 0; k < 3 * N; k++) xn[k] = x[k] + Dl[k];
        let okR = retractEdges(xn);
        let worstPrev = Infinity, worst2 = Infinity;
        for (let pit = 0; okR && M > 0 && pit < 9; pit++) {
          let worst = 0, nP = 0;
          // rows whose gap exceeds the motion of their own vertices cannot be violated: skipped (kept out of the projection)
          for (let i = 0, k3 = 0; i < N; i++, k3 += 3) { const ax = xn[k3] - x[k3], ay = xn[k3 + 1] - x[k3 + 1], az = xn[k3 + 2] - x[k3 + 2]; dmv[i] = Math.sqrt(ax * ax + ay * ay + az * az); }
          const farT3 = HALF_PI * sTry;
          for (let k = 0; k < M; k++) {
            const ri = R.I[k], rj = R.J[k], i0 = 3 * ri, i1 = ri + 1 === N ? 0 : i0 + 3, j0 = 3 * rj, j1 = rj + 1 === N ? 0 : j0 + 3;
            { const a0 = R.Aa[k], g0 = R.Dd[k] - (a0 >= farT3 ? sTry : sTry * Math.sin(a0 / sTry));
              const da = dmv[ri] > dmv[i1 / 3] ? dmv[ri] : dmv[i1 / 3], db = dmv[rj] > dmv[j1 / 3] ? dmv[rj] : dmv[j1 / 3];
              if (g0 > 1.5 * (da + db) + 0.02 * L0) continue; }
            let d, u, v, a;
            if (R.K[k] === 0) { u = 0; v = 0; a = R.Aa[k]; const dx = xn[j0] - xn[i0], dy = xn[j0 + 1] - xn[i0 + 1], dz = xn[j0 + 2] - xn[i0 + 2]; d = Math.sqrt(dx * dx + dy * dy + dz * dz); }
            else { segseg(xn, i0, i1, j0, j1); u = ss[1]; v = ss[2]; d = Math.sqrt(ss[0]); let dl = R.J[k] - R.I[k]; if (dl < 0) dl += N; dl += v - u; a = L0 * (dl < N - dl ? dl : N - dl); }
            const sr = sReqF(a, sTry), gp = d - sr; PG[nP] = gp; PU[nP] = u; PV[nP] = v; PD[nP] = d; PK[nP] = k; nP++;
            if (-gp / sr > worst) worst = -gp / sr;
          }
          if (pit === 0 && o.margin) {
            if (worst > 0.3 * tolStep) kMargin = Math.min(1, kMargin * 1.3);
            else { let mg = Infinity; for (let q = 0; q < nP; q++) if (actI[PK[q]] && PG[q] < mg) mg = PG[q]; if (mg < Infinity && mg > 0.5 * margin) kMargin = Math.max(0.02, kMargin * 0.93); }
          }
          if (o.debugP) console.log('     proj it', pit, 'worst', worst.toExponential(3), 'tolStep', tolStep.toExponential(1), 'M', M, 'kMargin', kMargin.toFixed(3));
          if (worst <= 0.3 * tolStep) break;
          if (pit === 8 || (pit >= 3 && worst > 0.5 * worst2)) { okR = false; break; }
          worst2 = worstPrev; worstPrev = worst;
          stats.proj++;
          okR = projRows(R, nP) && retractEdges(xn);
        }
        if (!okR) { accept = false; why = 'proj'; }
      }
      if (accept) {
        removeRigid(xn);
        for (let k = 0; k < 3 * N; k += 3) { const dx = xn[k] - x[k], dy = xn[k + 1] - x[k + 1], dz = xn[k + 2] - x[k + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > moved) moved = d; movedSum += d; }
        if (!(moved <= 0.49 * dAll && moved <= 0.58 * L0)) { accept = false; why = 'moved'; }
      }
      const EwOld = Ew, relaxOnly = !swelling && !settling;
      if (accept) {
        geomForce(xn, gv, false);
        // near rest the predicted decrease drops below the noise of the feasibility tolerance: the energy test is then
        // meaningless (it would only shrink δ); such small steps are accepted and the KKT residual decides
        const noisy = predRel < o.noiseE && mD < 1e-3 * L0 && Ew <= EwOld * (1 + 1e-7);
        if (relaxOnly && !(Ew <= EwOld * (1 + o.tolE)) && !noisy) { accept = false; why = 'energy'; }
        if (relaxOnly && accept && noisy) noiseSteps++; else if (accept) noiseSteps = 0;
      }
      if (accept) {
        listAcc += moved;
        scan(xn, sTry, 3 * capOf(dAll + 2 * moved), RB);
        if (!(scClear >= 1 - tolStep)) { accept = false; why = 'clear'; listAcc = Infinity; }
      }
      if (accept) {
        // ---- commit
        for (let k = 0; k < 3 * N; k++) { dPrev[k] = xn[k] - x[k]; x[k] = xn[k]; }
        whBuild(R);
        const Rn = RB; RB = RA; RA = Rn;
        if (whUsed) for (let k = 0; k < Rn.n; k++) Rn.mu[k] = whGet(Rn.I[k], Rn.J[k]);
        if (sTry > sEff) { jamProbes = 0; g = Math.min(o.swellMax, g * 1.5); if (estSkip > 0) g = Math.min(g, gEstOk); }
        sEff = sTry; dAll = scDAll; dFar = scDFar; minClear = scClear; nActLast = nAct; mLast = mD;
        // the multipliers are static (usable for the geometric stiffness) when they nearly balance the bending force
        geoW = swelling || settling ? 0 : Math.max(0, 1 - 2 * rStat);
        const dNew = Math.min(delta * o.grow, capOf(dAll));
        tau = Math.min(tauMax, Math.max(tauMin, t * Math.min(100, Math.max(0.1, Math.pow(0.9 * dNew / Math.max(mD, 1e-300), 1 / slope)))));
        delta = dNew;
        prepare();
        if (holdLeft > 0) holdLeft--;
      } else {
        stats.rejects++; info.rejected = true; moved = 0; movedSum = 0; estSkip = 0;
        y.set(y0); for (let k = 0; k < M; k++) R.mu[k] = mu0[k];
        if (swelling && sTry > sEff) {
          g = gTry * 0.5;
          if (g < o.gMin) {
            g = 4 * o.gMin; holdLeft = 8;
            // growth stalls again and again without a real gain: the thread does not fit (jam), stop swelling for good
            if (++jamCyc === 1) jamRef = sEff; else if (jamCyc >= 4) { if (sEff < jamRef * (1 + 2e-3)) jamFinal = true; else { jamCyc = 1; jamRef = sEff; } }
          }
          if (why !== 'dt') delta *= 0.7;
        } else delta = Math.min(delta * o.shrink, mD < Infinity && mD > 0 ? 0.5 * mD : Infinity);
        tau = Math.max(tauMin, t * Math.pow(o.shrink, 1 / slope));
        if (why === 'dt' && tau < 1e-6) tau = 1e-3;
        prepare();
      }
      // ---- rest / stall logic
      info.moved = moved; info.movedMean = movedSum / N; info.sEff = sEff; info.E = E; info.contacts = nActLast; info.dt = tau;
      info.dFar = dFar; info.delta = delta; info.clear = minClear; info.edgeErr = edgeErr; info.why = why;
      const restOk = !settling && (sEff >= sTarget || holdLeft > 0 || jamFinal);
      const nearRest = (t >= tauMax && mD < o.bandLo * delta) || delta < 0.1 * o.capL0 * L0 || nstep % 16 === 0 || !(kktLast === kktLast);
      if (restOk && accept && nearRest || restOk && !(kktLast === kktLast)) {
        kktLast = kktResidual(); info.kkt = kktLast; stats.kkts++;
        if (kktLast < 0.9 * kktBest) { kktBest = kktLast; noiseSinceBest = 0; xBest.set(x); haveBest = true; } else if (noiseSteps > 0) noiseSinceBest++;
        if (kktLast <= 2 * o.tolF) {
          if (sEff >= sTarget) finish('equilibrium');
          else if (jamProbes >= 1 || jamFinal) finish('jammed');
          else { jamProbes++; holdLeft = 0; g = 4 * o.gMin; }
        }
      }
      if (!done && delta < 1e-9 * L0 && !settling) {
        if (sEff < sTarget && jamProbes < 1 && !jamFinal) { jamProbes++; holdLeft = 0; g = 4 * o.gMin; delta = 1e-6 * L0; }
        else finish(kktLast <= 0.05 ? (sEff >= sTarget ? 'equilibrium' : 'jammed') : 'stalled');
      }
      if (!done && noiseSinceBest >= o.noiseMax && restOk && kktBest <= 0.035) {
        // noise regime without further progress: the best state seen is the answer (drift along near-neutral modes is undone)
        if (haveBest && kktBest < kktLast) {
          x.set(xBest); listAcc = Infinity; prepare(); scan(x, sEff, 3 * capOf(dAll), RA);
          dAll = scDAll; dFar = scDFar; minClear = scClear; kktLast = kktBest; info.kkt = kktBest; info.E = E; info.clear = minClear; info.dFar = dFar;
        }
        finish(sEff >= sTarget ? 'equilibrium' : 'jammed');
      }
      if (!done) {            // no-progress watchdog: mean of the largest vertex displacement over the last stallWin steps
        const q = idleCount % o.stallWin; if (idleCount >= o.stallWin) idleSum -= idleBuf[q];
        idleBuf[q] = moved; idleSum += moved; idleCount++;
        if (idleCount >= o.stallWin && idleSum < 1e-4 * L0 * o.stallWin) {
          if (!(kktLast === kktLast) || !restOk) { kktLast = kktResidual(); info.kkt = kktLast; }
          finish(kktLast <= 0.05 ? (sEff >= sTarget ? 'equilibrium' : 'jammed') : 'stalled');
        }
      }
      return info;
    }

    // ------------------------------------------------------------------ init
    setM(cfg.stiffMul);
    {
      const tauX = thicknessOf(x, sTarget);
      sEff = tauX >= 0.995 * sTarget ? sTarget : 0.999 * tauX;
      if (!(sEff > 1e-9 * L0)) sEff = 1e-9 * L0;
      listAcc = Infinity;
      geomForce(x, f, true); settling = edgeErr > 1e-9;
      scan(x, sEff, 2.5 * o.capL0 * L0, RA);
      dAll = scDAll; dFar = scDFar; minClear = scClear;
      delta = Math.min(o.capL0 * L0, o.capGap * dAll);
      prepare();
      info.sEff = sEff; info.E = E; info.dFar = dFar; info.clear = minClear; info.edgeErr = edgeErr; info.delta = delta;
    }
    // Unequal input edges (application lifts: 0.1 … 1.35 of the mean) are equalised here, at construction, by the engine's own
    // constrained steps (contacts and the no-tunnelling rule stay in force, so the knot type cannot change); these steps
    // are not counted. Equal-edged input: nothing happens.
    let preSteps = 0;
    if (o.presettle > 0 && settling) {
      while (settling && preSteps < o.presettle && !done) { step(); preSteps++; }
      nstep = 0; idleCount = 0; idleSum = 0; done = false; reason = ''; info.done = false; info.reason = ''; info.step = 0; info.moved = 0; info.movedMean = 0; info.rejected = false;
    }

    const rod = {
      N, L0, energyForm: formCos ? 'cos' : 'theta2', x, step, info, stats, preSteps, _dbg(v) { o.debug = v; }, _dbgT(v) { o.debugT = v; o.debugP = v; }, _xn: xn,
      _rows() { const out = []; for (let k = 0; k < RA.n; k++) if (RA.mu[k] > 0) out.push({ i: RA.I[k], j: RA.J[k], u: +RA.U[k].toFixed(3), v: +RA.V[k].toFixed(3), kind: RA.K[k], mu: RA.mu[k], gap: (RA.Dd[k] - sReqF(RA.Aa[k], sEff)) / L0, a: RA.Aa[k] / L0 }); return out; },
      _y() { return y; }, _nrows() { return RA.n + '/' + nl; }, _f() { return f; }, _dl() { return dPrev; },
      get sTarget() { return sTarget; }, get sEff() { return sEff; }, get done() { return done; }, get reason() { return reason; },
      setStiffMul(arr) { setM(arr); kDirty = true; done = false; reason = ''; info.done = false; info.reason = ''; idleCount = 0; idleSum = 0; kktBest = Infinity; haveBest = false; noiseSinceBest = 0; kktLast = NaN; prepare(); },
      setTarget(s) {
        sTarget = +s; if (sEff > sTarget) sEff = sTarget;
        done = false; reason = ''; info.done = false; info.reason = ''; idleCount = 0; idleSum = 0; kktBest = Infinity; haveBest = false; noiseSinceBest = 0; kktLast = NaN; jamProbes = 0; holdLeft = 0; jamCyc = 0; jamFinal = false; g = o.swellMax;
        listAcc = Infinity; scan(x, sEff, 2.5 * o.capL0 * L0, RA); dAll = scDAll; dFar = scDFar; minClear = scClear; info.sEff = sEff;
      }
    };
    return rod;
  }
  return makeRod;
})();
if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'kkt', makeRod };
