'use strict';
// rod.js — ROD engine "rod" (the final engine; grown from the tournament prototype kkt.js): constrained backward Euler of
// the viscous bending flow of an inextensible, frictionless, self-avoiding closed rod; displacement-controlled time step;
// O(N + pairs) per step. Model, API and checks: test/rodlab/SPEC.md. Design notes and measurements: rod.NOTES.md.
// One self-contained block (no module loading, DOM, random numbers or clock); paste `const makeRod=(function(){…})();` into a page.
const makeRod = (function () {
  const PI = Math.PI, HALF_PI = PI / 2, SQRT3 = Math.sqrt(3);

  const DEF = {
    energy: 'theta2',   // 'theta2' (E = Σθ², the user-facing energy) | 'cos' (Kratky–Porod 2Σ(1−cos θ))
    capL0: 0.4,         // trust radius ≤ capL0·L0
    capGap: 0.36,       // trust radius ≤ capGap·(smallest distance between non-adjacent segments)
    grow: 1.5, shrink: 0.5,
    bandLo: 0.6, bandHi: 1.1,   // |Δ|∞/δ window: searched for by constraint-driven steps; a relaxation step above it is scaled back
    conRoom: 0.5,       // swelling: the constraint-driven displacement may use this fraction of δ (0.85 while edges are equalised)
    estEvery: 3,        // … estimated by a min-norm projection every estEvery-th swelling step (and after a rejection)
    maxTrials: 8,       // solves per step at most (constraint-driven steps; a relaxation step needs one, rarely two)
    swellMax: 0.4,      // largest relative growth of sEff per step (thin phase)
    swellPush: 1.0,     // growth limited so that the push per strand ≤ swellPush/2·δ
    gMin: 1e-4,         // growth below this = cannot swell (jam probe)
    eqRate: 0.5,        // edge equalisation may use this fraction of δ (0.8 when the thread is not swelling)
    tolF: 0.005,        // rest without contact reactions: projected force ≤ tolF·θ³·L0 (lab kkt res ≤ 2·tolF = 0.01; lab limit: resLow ≤ 0.05)
    tolRel: 4e-4,       // rest of a state held by contacts: residual ≤ tolRel·max(largest bending force, ring force) (lab limit 1e-3)
    restLoose: 1.5,     // … in units of the tolerance: accepted when the run ends by "best state" or by a no-progress watchdog
    restEvery: 8,       // the rest test also runs every restEvery-th step while the knot moves
    restDelay: 4,       // steps without a rest test after setStiffMul
    kktIts: 60,         // iteration budget of a rest test (doubled while the result is within 30 tolerances and unconverged)
    plateau: 150,       // relaxation steps without a new energy minimum → stop (see finishStuck)
    bandMin: 0.3,       // relaxation: a step ≥ bandMin·δ is accepted without a second solve
    backtrack: 2,       // energy went up: this many shortened trials along the same step before the step is rejected
    jamHold: 8, jamCycles: 4,   // swelling pauses (steps) and the number of pauses without a gain that means "does not fit"
    tolAct: 3e-3,       // a contact may carry force at rest if its pair thickness ≤ sEff·(1 + tolAct) (the rule of lab.kkt)
    tolClear: 1e-9,     // accepted states have clear ≥ 1 − tolClear
    tolClearMove: 1e-4, // … and at most this while the knot moves (tolerance = 1e-3·(step/s)² in between)
    tolE: 1e-10,        // accepted relaxation steps: E_new ≤ E_old·(1 + tolE)
    noiseE: 1e-8,       // predicted relative energy decrease below which the energy test is skipped (noise regime)
    noiseMax: 12,       // rest tests without a new best residual (and best ≤ restLoose) → stop at the best state
    pcgRel: 1e-3, pcgRelSwell: 1e-2, pcgMax: 80, passes: 8,
    pcgGap: 0.01,       // relaxation steps: Σ|multiplier·constraint residual| ≤ pcgGap·(predicted decrease) at convergence
    skin: 1.0,          // Verlet skin, in L0 (adapted between 0.5× and 4× by the list size)
    stallWin: 150,      // no-progress window (steps): mean vertex displacement < 1e-4·L0 per step → stop, unless …
    creepE: 3e-4,       // … the energy fell by more than this (relative) over the window: a slow creep that still pays may be on its
    creepMax: 600,      //   way to a release; it gets a credit of creepMax such steps per problem
    rejMax: 40,         // this many rejected steps in a row (or steps moving the vertices by < 1e-6·L0 on average) → stop
    presettle: 0,       // construction-time steps that equalise unequal input edges (0 = equalise in the first step() calls)
    maxLam: 100,        // clamp of L0/edge in the bending operator (very short input edges)
    mMax: 1e5,          // stiffness multipliers above this are treated as this (a joint 1e5 times stiffer is rigid)
    mMin: 1e-3,         // … and those below this as this (a joint without any stiffness has no rest shape: the run would not end)
    extMax: 1e6,        // driven phase: the external force is scaled down as a whole so that no vertex carries more than extMax·L0
                        // (the force a kink of one radian gives is about 2·L0; a step is displacement-controlled anyway)
    extRej: 4,          // … and by ×1/4 more per rejected step after this many driven steps rejected in a row (back by ×2 per accepted one)
    freshFar: 100,      // rest check before the first step: given up when the residual is above this many thresholds after the first doubling
    // Oscillation guard (free relaxation at the full thickness). When more than oscRev of the path of an accepted step goes
    // back on the previous one (the measure of G5), the following steps are shortened: oscMode 1 — damped Newton steps, a
    // fraction oscScale of the solved step (×oscHalf per event, ×oscHalf² above oscHard, ×oscSoftCut between oscSoft and
    // oscRev, not below oscMin; back by ×oscGrow … ×oscGrowFast per step that does not turn back); oscMode 0 (the rule of
    // the first fix round) — a displacement-controlled step of oscHalf of that displacement whose τ bounds the following
    // steps. A trial that would turn back on more than oscReject of the path is not taken. The step after an event and the
    // oscCool steps after it are not judged. The guard acts in the quasi-static regime (τ beyond the oscModes-th ring mode)
    // or with few contacts (active rows ≤ oscDense·N). oscRev: 0 = off.
    // Why the scale and not the time step (second fix round): a bound on τ freezes the soft sliding modes of a dense
    // knot — it stopped half-way down a long valley and the rest test passed there (Ê up to 1.7 % too high).
    rhoMin: 0.25, rhoNoise: 2e-9,   // gain-ratio rule of relaxation steps (0 = off); not applied below this predicted relative decrease
    repairBase: 1,      // a relaxation step that must restore the clearance of the state in hand is judged against the energy of that
                        // state with its clearance restored; if nothing along the step beats it, the restoration alone is the step (0 = off)
    repairRise: 5e-7,   // … and no such step raises the energy by more than this (relative): a larger debt is paid back over several steps
    oscRev: 0.05, oscHalf: 0.5, oscGrow: 1.05, oscGrowFast: 1.15, oscSoft: 0.03, oscSoftCut: 0.7, oscHard: 0.2, oscCool: 3, oscBack: 0.1, oscGrowBack: 2, oscReject: 0.2, oscModes: 24, oscDense: 0.15,
    oscMode: 1,         // what the guard shortens: 1 = the Newton step itself (scale oscScale ≥ oscMin, all modes alike), 0 = the time step (bound tauOsc)
    oscMin: 0.0625,
    restStep: 1e-3,     // rest of a state held by contacts also needs a free Newton step (longest time step, no bound of the guard) ≤ restStep·L0
    rho: 30,            // augmented-Lagrangian weight of the edge rows, in units of (4 + 1/(τ·θ0²))
    geo: 1,             // weight of the geometric stiffness of the edge multipliers in the step operator (0 = off)
    geoClamp: 1,        // operator indefinite at the wanted τ: 1 = keep τ and drop the negative part of that stiffness, 0 = shorten τ
    clusterMax: 48, clusterMaxI: 16, denseShift: 1e-6, // cluster preconditioner: largest block (step solve; A = I solves), relative diagonal shift
    denseMax: 384,      // persistent dense Schur preconditioner (stiff regime): largest active set (0 = off) …
    denseK: 25,         // … and not more than denseK·N^(1/3) rows
    densePivot: 1e-6,   // … a row joins the dense block only if its pivot ≥ densePivot·(its diagonal)
    denseDrift: 0.03,   // … columns are recomputed after the vertices moved by this much (in L0), or
    denseSlow: 14,      // … when a face needed more CG iterations than this with lagged columns
    denseIts: 20,       // … switched on when the cluster-preconditioned step costs more than max(denseIts, active rows + 12) solves
    denseProbe: 24,     // … and the cluster mode is tried again after this many dense steps
    drvLoose: true      // driven steps (external force): pcgRelSwell and no gap gate (5.23: −28 % per step under pears)
  };

  // Math.hypot of three finite numbers as V8 computes it (scaled by the largest, Kahan sum), without its per-call allocation
  function hyp3(a, b, c) {
    a = a < 0 ? -a : a; b = b < 0 ? -b : b; c = c < 0 ? -c : c;
    let mx = 0; if (a > mx) mx = a; if (b > mx) mx = b; if (c > mx) mx = c;
    if (mx === 0) return 0;
    let n = a / mx, sum = 0, comp = 0, sd = n * n - comp, pre = sum + sd; comp = (pre - sum) - sd; sum = pre;
    n = b / mx; sd = n * n - comp; pre = sum + sd; comp = (pre - sum) - sd; sum = pre;
    n = c / mx; sd = n * n - comp; pre = sum + sd; comp = (pre - sum) - sd; sum = pre;
    return Math.sqrt(sum) * mx;
  }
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


  // ---- the solve of BandAL (see below) as a function of its arrays: out = A_ρ⁻¹ b with the factor Lb (band, 7 per column),
  // Li (reciprocal diagonal), W (L⁻¹·border, 6 per row), D6 (factor of the 6×6 Schur complement); wk, r6 are work space.
  // It lives outside the closures on purpose: a function made once per engine instance is optimised by V8 for the first
  // instance only (with the arrays of that instance folded in); every later instance in the same process shares a generic
  // version that was measured 35 % slower, and compiles it again. This one is compiled once and is the same for all.
  // The sweeps are row-oriented with the last six solved values in locals, and they take in the neighbouring passes (the
  // removal of the mean, the border correction). For every entry the operations and their order are exactly those of the
  // column sweeps followed by separate passes: the results are the same bit for bit.
  function bandSolve3(b, out, N, Lb, Li, W, D6, wk, r6) {
    const n3 = 3 * (N - 2), nb = n3 - 6;
    let m0 = 0, m1 = 0, m2 = 0;
    for (let k = 0; k < 3 * N; k += 3) { m0 += b[k]; m1 += b[k + 1]; m2 += b[k + 2]; }
    m0 /= N; m1 /= N; m2 /= N;
    // wk ← L⁻¹ (b − mean)
    { let x1 = 0, x2 = 0, x3 = 0, x4 = 0, x5 = 0, x6 = 0;
      for (let i = 0; i < 6; i++) {
        let s = b[i] - (i === 0 || i === 3 ? m0 : i === 1 || i === 4 ? m1 : m2);
        for (let j = 0; j < i; j++) s -= Lb[j * 7 + i - j] * wk[j];
        s *= Li[i]; wk[i] = s;
        x6 = x5; x5 = x4; x4 = x3; x3 = x2; x2 = x1; x1 = s;
      }
      for (let i = 6, c = 42; i < n3; i += 3, c += 21) {      // three rows (x, y, z of a node) per pass: each has its own mean
        let x = (b[i] - m0 - Lb[c - 36] * x6 - Lb[c - 30] * x5 - Lb[c - 24] * x4 - Lb[c - 18] * x3 - Lb[c - 12] * x2 - Lb[c - 6] * x1) * Li[i];
        wk[i] = x; x6 = x5; x5 = x4; x4 = x3; x3 = x2; x2 = x1; x1 = x;
        x = (b[i + 1] - m1 - Lb[c - 29] * x6 - Lb[c - 23] * x5 - Lb[c - 17] * x4 - Lb[c - 11] * x3 - Lb[c - 5] * x2 - Lb[c + 1] * x1) * Li[i + 1];
        wk[i + 1] = x; x6 = x5; x5 = x4; x4 = x3; x3 = x2; x2 = x1; x1 = x;
        x = (b[i + 2] - m2 - Lb[c - 22] * x6 - Lb[c - 16] * x5 - Lb[c - 10] * x4 - Lb[c - 4] * x3 - Lb[c + 2] * x2 - Lb[c + 8] * x1) * Li[i + 2];
        wk[i + 2] = x; x6 = x5; x5 = x4; x4 = x3; x3 = x2; x2 = x1; x1 = x;
      } }
    { let a0 = 0, a1 = 0, a2 = 0, a3 = 0, a4 = 0, a5 = 0;
      for (let k = 0, r = 0; k < n3; k++, r += 6) { const w = wk[k]; a0 += W[r] * w; a1 += W[r + 1] * w; a2 += W[r + 2] * w; a3 += W[r + 3] * w; a4 += W[r + 4] * w; a5 += W[r + 5] * w; }
      r6[0] = b[n3] - m0 - a0; r6[1] = b[n3 + 1] - m1 - a1; r6[2] = b[n3 + 2] - m2 - a2; r6[3] = b[n3 + 3] - m0 - a3; r6[4] = b[n3 + 4] - m1 - a4; r6[5] = b[n3 + 5] - m2 - a5; }
    for (let j = 0; j < 6; j++) { let v = r6[j]; for (let k = 0; k < j; k++) v -= D6[j * 6 + k] * r6[k]; r6[j] = v / D6[j * 6 + j]; }
    for (let j = 5; j >= 0; j--) { let v = r6[j]; for (let k = j + 1; k < 6; k++) v -= D6[k * 6 + j] * r6[k]; r6[j] = v / D6[j * 6 + j]; }
    const v0 = r6[0], v1 = r6[1], v2 = r6[2], v3 = r6[3], v4 = r6[4], v5 = r6[5];
    // wk ← L⁻ᵀ (wk − W·v)
    for (let j = n3 - 1, r = 6 * (n3 - 1); j >= nb; j--, r -= 6) {
      const cj = j * 7; let x = wk[j] - (W[r] * v0 + W[r + 1] * v1 + W[r + 2] * v2 + W[r + 3] * v3 + W[r + 4] * v4 + W[r + 5] * v5);
      const m = n3 - 1 - j;
      for (let a = 1; a <= m; a++) x -= Lb[cj + a] * wk[j + a];
      wk[j] = x * Li[j];
    }
    { let y1 = wk[nb], y2 = wk[nb + 1], y3 = wk[nb + 2], y4 = wk[nb + 3], y5 = wk[nb + 4], y6 = wk[nb + 5];
      for (let j = nb - 1, cj = (nb - 1) * 7, r = 6 * (nb - 1); j >= 0; j--, cj -= 7, r -= 6) {
        const x = (wk[j] - (W[r] * v0 + W[r + 1] * v1 + W[r + 2] * v2 + W[r + 3] * v3 + W[r + 4] * v4 + W[r + 5] * v5)
          - Lb[cj + 1] * y1 - Lb[cj + 2] * y2 - Lb[cj + 3] * y3 - Lb[cj + 4] * y4 - Lb[cj + 5] * y5 - Lb[cj + 6] * y6) * Li[j];
        wk[j] = x; y6 = y5; y5 = y4; y4 = y3; y3 = y2; y2 = y1; y1 = x;
      } }
    let s0 = 0, s1 = 0, s2 = 0;
    for (let k = 0; k < n3; k += 3) { s0 += wk[k]; s1 += wk[k + 1]; s2 += wk[k + 2]; }
    s0 = (s0 + v0 + v3) / N; s1 = (s1 + v1 + v4) / N; s2 = (s2 + v2 + v5) / N;
    for (let k = 0; k < n3; k += 3) { out[k] = wk[k] - s0; out[k + 1] = wk[k + 1] - s1; out[k + 2] = wk[k + 2] - s2; }
    out[n3] = v0 - s0; out[n3 + 1] = v1 - s1; out[n3 + 2] = v2 - s2; out[n3 + 3] = v3 - s0; out[n3 + 4] = v4 - s1; out[n3 + 5] = v5 - s2;
  }

  // ---- augmented operator A_ρ = (1/τ)I + K + ρ·JᵀJ (3×3 blocks, cyclic block-pentadiagonal, SPD): banded Cholesky
  // (half-bandwidth 6) of the first N−2 nodes + 6×6 Schur complement of the two border nodes
  function BandAL(N) {
    const n = N - 2, n3 = 3 * n, HB = 6, W7 = 7;
    const Lb = new Float64Array(W7 * (n3 + HB)), W = new Float64Array(6 * n3), D6 = new Float64Array(36), r6 = new Float64Array(6), wk = new Float64Array(n3);
    const Li = new Float64Array(n3);      // reciprocals of the diagonal of L (the solves multiply instead of dividing)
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
        const l = Math.sqrt(d), q = 1 / l; Lb[cj] = l; Li[j] = q;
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
        const l = Math.sqrt(d), q = 1 / l; Lb[cj] = l; Li[j] = q;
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
        const cj = j * W7, q = Li[j], r = j * 6;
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
      D6[0] -= g00; D6[1] -= g01; D6[2] -= g02; D6[3] -= g03; D6[4] -= g04; D6[5] -= g05;
      D6[6] -= g01; D6[7] -= g11; D6[8] -= g12; D6[9] -= g13; D6[10] -= g14; D6[11] -= g15;
      D6[12] -= g02; D6[13] -= g12; D6[14] -= g22; D6[15] -= g23; D6[16] -= g24; D6[17] -= g25;
      D6[18] -= g03; D6[19] -= g13; D6[20] -= g23; D6[21] -= g33; D6[22] -= g34; D6[23] -= g35;
      D6[24] -= g04; D6[25] -= g14; D6[26] -= g24; D6[27] -= g34; D6[28] -= g44; D6[29] -= g45;
      D6[30] -= g05; D6[31] -= g15; D6[32] -= g25; D6[33] -= g35; D6[34] -= g45; D6[35] -= g55;
      // Cholesky of S6 in place (lower)
      for (let j = 0; j < 6; j++) {
        let d = D6[j * 6 + j]; for (let k = 0; k < j; k++) d -= D6[j * 6 + k] * D6[j * 6 + k];
        if (!(d > 0)) { ok = false; return false; }
        const l = Math.sqrt(d); D6[j * 6 + j] = l;
        for (let i = j + 1; i < 6; i++) { let v = D6[i * 6 + j]; for (let k = 0; k < j; k++) v -= D6[i * 6 + k] * D6[j * 6 + k]; D6[i * 6 + j] = v / l; }
      }
      return true;
    }
    // out = A_ρ⁻¹ b (b mean-free in exact arithmetic; the mean is removed from b and from the result)
    function solve3(b, out) { bandSolve3(b, out, N, Lb, Li, W, D6, wk, r6); }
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

  // ---- kernels of step(): its loops over the rows and the vertices as plain functions of their arrays (compiled once for
  // all engine instances; step() itself is control flow that V8 deoptimises whenever a rarely taken branch is first met,
  // and loops left inline would then run in the interpreter). The arithmetic and its order are those of the inline loops.
  // (a number argument that meets a computed double in a conditional is first made a number: it would be boxed on every pass)
  function kGapsEst(M, sTry, Aa, Dd, gapv, actI, muI) {     // gaps at the forbidden distance sTry, face = violated rows; true if any
    sTry = +sTry;
    let viol = false;
    const farT = Math.PI / 2 * sTry;
    for (let k = 0; k < M; k++) { const a = Aa[k]; gapv[k] = Dd[k] - (a >= farT ? sTry : sTry * Math.sin(a / sTry)); actI[k] = gapv[k] < 0 ? 1 : 0; muI[k] = 0; if (gapv[k] < 0) viol = true; }
    return viol;
  }
  function kGaps(M, sTry, sameS, gFloor, Dd, Sr, Aa, mu, gapv, actI, mu0) {     // gaps for the step solve, initial face, copy of the multipliers
    sTry = +sTry; gFloor = +gFloor;
    const farT2 = Math.PI / 2 * sTry;
    for (let k = 0; k < M; k++) {
      let gp;
      if (sameS) gp = Dd[k] - Sr[k]; else { const a = Aa[k]; gp = Dd[k] - (a >= farT2 ? sTry : sTry * Math.sin(a / sTry)); }
      if (gp < gFloor) gp = gFloor; gapv[k] = gp; actI[k] = mu[k] > 0 || gp < 0 ? 1 : 0; mu0[k] = mu[k];
    }
  }
  function kSums(N, Dl, dS, Fn, f, res) {     // dS = Dl; res = Δ·F, Δ·f, f·f, F·F, Δ·Δ
    let dAd = 0, fd = 0, f2 = 0, F2 = 0, d2 = 0;
    for (let k = 0; k < 3 * N; k++) { const d = Dl[k]; dS[k] = d; dAd += d * Fn[k]; fd += d * f[k]; f2 += f[k] * f[k]; F2 += Fn[k] * Fn[k]; d2 += d * d; }
    res[0] = dAd; res[1] = fd; res[2] = f2; res[3] = F2; res[4] = d2;
  }
  function kTurn(N, dPrev, xn, x, res) {      // res[0], res[1] = path of (previous step + trial step), part of it on which a vertex turns back
    let wAll = 0, wRev = 0;
    for (let k = 0; k < 3 * N; k += 3) {
      const ax = dPrev[k], ay = dPrev[k + 1], az = dPrev[k + 2], bx = xn[k] - x[k], by = xn[k + 1] - x[k + 1], bz = xn[k + 2] - x[k + 2];
      const w = Math.sqrt(ax * ax + ay * ay + az * az) + Math.sqrt(bx * bx + by * by + bz * bz);
      wAll += w; if (ax * bx + ay * by + az * bz < 0) wRev += w;
    }
    res[0] = wAll; res[1] = wRev;
  }
  function kCommit(N, pureRepair, dPrev, xn, x, xw, c0, c1, c2, res) {      // x ← xn, xw = x + centroid (and the measure of kTurn)
    let wAll = 0, wRev = 0;
    for (let k = 0; k < 3 * N; k += 3) {
      const ax = dPrev[k], ay = dPrev[k + 1], az = dPrev[k + 2], bx = xn[k] - x[k], by = xn[k + 1] - x[k + 1], bz = xn[k + 2] - x[k + 2];
      const w = Math.sqrt(ax * ax + ay * ay + az * az) + Math.sqrt(bx * bx + by * by + bz * bz);
      wAll += w; if (ax * bx + ay * by + az * bz < 0) wRev += w;
      if (!pureRepair) { dPrev[k] = bx; dPrev[k + 1] = by; dPrev[k + 2] = bz; }     // (a bare restoration of the clearance is not a step of the flow: the direction of the last one is kept)
      x[k] = xn[k]; x[k + 1] = xn[k + 1]; x[k + 2] = xn[k + 2];
      xw[k] = xn[k] + c0; xw[k + 1] = xn[k + 1] + c1; xw[k + 2] = xn[k + 2] + c2;
    }
    res[0] = wAll; res[1] = wRev;
  }

  // offsets of the 14 "forward" cells of the list build (the own cell and 13 neighbours): q = 13 … 26 → (q/9|0)−1, ((q/3|0)%3)−1, q%3−1
  const NB_A = new Int8Array(27), NB_B = new Int8Array(27), NB_C = new Int8Array(27);
  for (let q = 0; q < 27; q++) { NB_A[q] = (q / 9 | 0) - 1; NB_B[q] = ((q / 3 | 0) % 3) - 1; NB_C[q] = q % 3 - 1; }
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

  // ---- kernels of the constrained solve: the loops over the vertices and the rows as plain functions of their arrays.
  // (1) They are outside makeRod on purpose: a function made per engine instance is optimised by V8 for the first instance
  // only; later instances in the same process share slower generic code and compile it again. These are compiled once.
  // (2) conSolve is left as pure control flow: its rarely taken branches deoptimise it again and again, and loops left
  // inline would then run in the interpreter, boxing every double (measured: 350 MB of garbage in one cold run).
  // The arithmetic and its order are exactly those of the inline loops they replace.
  function kApplyGT(N, tg, vE, vC, out, nAct, actIdx, I, J, U, V, Nr) {      // out = Jᵀ vE + Cᵀ vC (active rows)
    // edge part, vertex by vertex: out_k = (0 + t_{k−1}) − t_k and out_0 = (0 − t_0) + t_{N−1} with t_a = vE[a]·tangent_a —
    // literally the operations of "fill with 0, then out[a+1] += t_a, out[a] −= t_a for a = 0 … N−1", without the passes
    // over memory (the explicit zero is kept: it decides the sign of a zero result)
    { const kl = 3 * N - 3, vl = vE[N - 1], v0 = vE[0], x0 = v0 * tg[0], y0 = v0 * tg[1], z0 = v0 * tg[2];
      out[0] = (0 - x0) + vl * tg[kl]; out[1] = (0 - y0) + vl * tg[kl + 1]; out[2] = (0 - z0) + vl * tg[kl + 2];
      let px = x0, py = y0, pz = z0;
      for (let a = 1, k = 3; a < N; a++, k += 3) {
        const v = vE[a], tx = v * tg[k], ty = v * tg[k + 1], tz = v * tg[k + 2];
        out[k] = (0 + px) - tx; out[k + 1] = (0 + py) - ty; out[k + 2] = (0 + pz) - tz;
        px = tx; py = ty; pz = tz;
      } }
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
  function kApplyGE(N, tg, vec, outE) {
    for (let a = 0, k = 0; a < N; a++, k += 3) {
      const b = a + 1 === N ? 0 : k + 3;
      outE[a] = tg[k] * (vec[b] - vec[k]) + tg[k + 1] * (vec[b + 1] - vec[k + 1]) + tg[k + 2] * (vec[b + 2] - vec[k + 2]);
    }
  }
  function kRowDots(N, nAct, actIdx, I, J, U, V, Nr, vec, out) {   // out[k] = c_k·vec for the active rows
    for (let q = 0; q < nAct; q++) {
      const k = actIdx[q], ri = I[k], rj = J[k], i0 = 3 * ri, i1 = ri + 1 === N ? 0 : i0 + 3, j0 = 3 * rj, j1 = rj + 1 === N ? 0 : j0 + 3, u = U[k], w = V[k], a0 = 1 - u, b0 = 1 - w;
      out[k] = Nr[3 * k] * (b0 * vec[j0] + w * vec[j1] - a0 * vec[i0] - u * vec[i1]) +
               Nr[3 * k + 1] * (b0 * vec[j0 + 1] + w * vec[j1 + 1] - a0 * vec[i0 + 1] - u * vec[i1 + 1]) +
               Nr[3 * k + 2] * (b0 * vec[j0 + 2] + w * vec[j1 + 2] - a0 * vec[i0 + 2] - u * vec[i1 + 2]);
    }
  }
  function kPrecE(N, rhoFac, tmD, tmO, r, z) {
    for (let a = 0; a < N; a++) {
      const p = a === 0 ? N - 1 : a - 1, q = a + 1 === N ? 0 : a + 1;
      z[a] = (rhoFac + tmD[a]) * r[a] + tmO[a] * r[q] + tmO[p] * r[p];
    }
  }
  function kDot(n, a, b) { let s = 0; for (let k = 0; k < n; k++) s += a[k] * b[k]; return s; }
  function kFinite(n, v) { for (let k = 0; k < n; k++) if (!(v[k] === v[k])) return false; return true; }
  function kResidual(N, Fn, fv, gv) { for (let k = 0; k < 3 * N; k++) Fn[k] = fv[k] + gv[k]; }
  function kResE(N, rE, rE0, qE) { for (let a = 0; a < N; a++) rE[a] = rE0[a] - qE[a]; }
  function kResC(nAct, actIdx, rC, gapv) { for (let q = 0; q < nAct; q++) { const k = actIdx[q]; rC[k] = -gapv[k] - rC[k]; } }
  function kStartDir(N, pE, zE, rE, nAct, actIdx, pC, zC, rC) {     // p = z; returns r·z
    let rz = 0;
    for (let a = 0; a < N; a++) { pE[a] = zE[a]; rz += rE[a] * zE[a]; }
    for (let q = 0; q < nAct; q++) { const k = actIdx[q]; pC[k] = zC[k]; rz += rC[k] * zC[k]; }
    return rz;
  }
  function kGapWork(N, yv, rE, nAct, actIdx, muv, rC) {             // Σ|λ·r| over the edge rows and the face
    let gs = 0;
    for (let a = 0; a < N; a++) { const v = yv[a] * rE[a]; gs += v < 0 ? -v : v; }
    for (let q = 0; q < nAct; q++) { const k = actIdx[q], v = muv[k] * rC[k]; gs += v < 0 ? -v : v; }
    return gs;
  }
  function kPSp(N, pE, qE, nAct, actIdx, pC, qC) {                  // p·Sp
    let pSp = 0;
    for (let a = 0; a < N; a++) pSp += pE[a] * qE[a];
    for (let q = 0; q < nAct; q++) { const k = actIdx[q]; pSp += pC[k] * qC[k]; }
    return pSp;
  }
  function kUpdate(al, N, yv, pE, rE, qE, nAct, actIdx, muv, pC, rC, qC, Dl, wv, Fn, gv) {    // λ += α p, r −= α q, Δ += α w, F += α g; returns Δ·F
    for (let a = 0; a < N; a++) { yv[a] += al * pE[a]; rE[a] -= al * qE[a]; }
    for (let q = 0; q < nAct; q++) { const k = actIdx[q]; muv[k] += al * pC[k]; rC[k] -= al * qC[k]; }
    let sdf = 0;
    for (let k = 0; k < 3 * N; k++) { const a = Dl[k] + al * wv[k], b = Fn[k] + al * gv[k]; Dl[k] = a; Fn[k] = b; sdf += a * b; }
    return sdf;
  }
  function kNewDir(be, N, pE, zE, nAct, actIdx, pC, zC) {
    for (let a = 0; a < N; a++) pE[a] = zE[a] + be * pE[a];
    for (let q = 0; q < nAct; q++) { const k = actIdx[q]; pC[k] = zC[k] + be * pC[k]; }
  }
  // violation of the inactive rows by the displacement Dl → cdl (0: not a candidate), local maxima per vertex → nmsS/nmsV
  function kViol(N, M, addTol, Dl, dmv, actI, rowTag, csCall, cdl, gapv, I, J, U, V, Nr, nmsS, nmsV, nmsId) {
    // per-vertex displacement bound: a row can be violated only if its gap is below the motion of its own vertices
    for (let i = 0, k3 = 0; i < N; i++, k3 += 3) { const ax = Dl[k3], ay = Dl[k3 + 1], az = Dl[k3 + 2]; dmv[i] = Math.sqrt(ax * ax + ay * ay + az * az); }
    for (let k = 0; k < M; k++) {
      if (actI[k] || rowTag[k] === -csCall) { cdl[k] = 0; continue; }
      const gk = gapv[k];
      if (gk > addTol) {
        const i = I[k], j = J[k], i1 = i + 1 === N ? 0 : i + 1, j1 = j + 1 === N ? 0 : j + 1;
        const da = dmv[i] > dmv[i1] ? dmv[i] : dmv[i1], db = dmv[j] > dmv[j1] ? dmv[j] : dmv[j1];
        if (gk > da + db) { cdl[k] = 0; continue; }
      }
      const i_ = I[k], j_ = J[k], i0 = 3 * i_, i1 = i_ + 1 === N ? 0 : i0 + 3, j0 = 3 * j_, j1 = j_ + 1 === N ? 0 : j0 + 3, u_ = U[k], w_ = V[k], a0 = 1 - u_, b0 = 1 - w_, Nr_ = Nr;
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
  }
  // zC ← (L·Lᵀ)⁻¹ rC on the rows of the dense factor (rows of L at dsPtr[a]·cap, row numbers dsPosRow[a]); returns rC·zC
  function kDsSolve(m, cap, dsPtr, dsPosRow, dsL, dsT, rC, zC) {
    let rzc = 0;
    for (let a = 0; a < m; a++) { const ra = dsPtr[a] * cap; let v = rC[dsPosRow[a]]; for (let c = 0; c < a; c++) v -= dsL[ra + c] * dsT[c]; dsT[a] = v / dsL[ra + a]; }
    for (let a = m - 1; a >= 0; a--) { let v = dsT[a]; for (let c = a + 1; c < m; c++) v -= dsL[dsPtr[c] * cap + a] * dsT[c]; dsT[a] = v / dsL[dsPtr[a] * cap + a]; }
    for (let a = 0; a < m; a++) { const k = dsPosRow[a]; zC[k] = dsT[a]; rzc += rC[k] * dsT[a]; }
    return rzc;
  }

  function makeRod(cfg) {
    const o = Object.assign({}, DEF, (cfg && cfg.opts) || {});
    // ------------------------------------------------------------------ input (bad input → a clear Error, synchronously)
    if (!cfg || cfg.x == null || typeof cfg.x.length !== 'number') throw new Error('makeRod: cfg.x (the vertices) is missing');
    let src = cfg.x, N;
    if (src.length && typeof src[0] !== 'number') {
      N = src.length; const fl = new Float64Array(3 * N);
      for (let i = 0; i < N; i++) { const p = src[i]; if (!p || typeof p.length !== 'number' || p.length < 3) throw new Error('makeRod: vertex ' + i + ' is not an [x, y, z] triple'); fl[3 * i] = +p[0]; fl[3 * i + 1] = +p[1]; fl[3 * i + 2] = +p[2]; }
      src = fl;
    } else { if (src.length % 3 !== 0) throw new Error('makeRod: the length of cfg.x (' + src.length + ') is not a multiple of 3'); N = src.length / 3; }
    if (!(N >= 8)) throw new Error('makeRod: at least 8 vertices are required (got ' + N + ')');
    // internal coordinates are relative to the centroid of the input (rod.x = centroid + internal): an offset of the knot
    // from the origin costs no precision
    const x = new Float64Array(3 * N), xw = new Float64Array(3 * N), cen = [0, 0, 0];
    for (let k = 0; k < 3 * N; k++) { const v = +src[k]; if (!(v - v === 0)) throw new Error('makeRod: non-finite coordinate of vertex ' + Math.floor(k / 3)); cen[k % 3] += v / N; }
    for (let k = 0; k < 3 * N; k++) { x[k] = +src[k] - cen[k % 3]; xw[k] = +src[k]; }
    let L0 = 0, lMin = Infinity, iMin = 0;
    for (let i = 0; i < N; i++) { const j = (i + 1) % N, l = Math.hypot(x[3 * j] - x[3 * i], x[3 * j + 1] - x[3 * i + 1], x[3 * j + 2] - x[3 * i + 2]); L0 += l; if (l < lMin) { lMin = l; iMin = i; } }
    L0 /= N;
    if (!(L0 > 0) || !(L0 < Infinity)) throw new Error('makeRod: the polyline has no length (all vertices coincide) or overflows');
    if (!(L0 > 1e-100) || !(L0 < 1e100)) throw new Error('makeRod: the mean edge length ' + L0 + ' is outside the supported range 1e-100 … 1e100 (rescale the input)');
    if (!(lMin > 1e-9 * L0)) throw new Error('makeRod: vertices ' + iMin + ' and ' + (iMin + 1) % N + ' coincide (zero-length edge)');
    if (!(lMin > 1e-4 * L0)) throw new Error('makeRod: vertices ' + iMin + ' and ' + (iMin + 1) % N + ' nearly coincide (edge ' + (lMin / L0).toExponential(1) + ' of the mean; edges must be at least 1e-4 of the mean)');
    let sTarget = +cfg.sTarget;
    if (!(sTarget > 0) || !(sTarget < Infinity)) throw new Error('makeRod: sTarget must be a positive finite number (got ' + cfg.sTarget + ')');
    if (!(sTarget >= 1e-6 * L0)) throw new Error('makeRod: sTarget = ' + (sTarget / L0).toExponential(1) + ' edge lengths is below the supported range (at least 1e-6 of the mean edge)');
    if (cfg.stiffMul != null) {
      if (typeof cfg.stiffMul.length !== 'number' || cfg.stiffMul.length !== N) throw new Error('makeRod: stiffMul must have one entry per vertex (' + N + ')');
      for (let i = 0; i < N; i++) { const v = +cfg.stiffMul[i]; if (!(v >= 0) || !(v < Infinity)) throw new Error('makeRod: stiffMul[' + i + '] must be a finite number >= 0'); }
    }
    const theta0 = 2 * PI / N, lam2 = Math.pow(theta0, 4), fRing = theta0 * theta0 * theta0 * L0;   // ring force in hat units (×½ of lab's Fring·L0²)
    const tauMax = 1 / Math.max(1e-3 * lam2, 1e-13), tauMin = 1e-9;
    // time step beyond which all but the softest oscModes bending modes of the ring are quasi-static (the oscillation guard
    // acts only there: see DEF.oscRev)
    const tauQS = o.oscModes > 0 ? 1 / Math.pow(o.oscModes * theta0, 4) : 0;
    const formCos = o.energy === 'cos';
    const dbgLog = typeof o.log === 'function' ? o.log : null;      // debug lines (rod._dbg, rod._dbgT) go to opts.log; the engine itself prints nothing

    // ------------------------------------------------------------------ arrays
    const m = new Float64Array(N).fill(1); let mUniform = true;
    const el = new Float64Array(N), tg = new Float64Array(3 * N), lam = new Float64Array(N).fill(1);
    const f = new Float64Array(3 * N), xn = new Float64Array(3 * N), Dl = new Float64Array(3 * N), Fn = new Float64Array(3 * N);
    const gv = new Float64Array(3 * N), wv = new Float64Array(3 * N), dPrev = new Float64Array(3 * N);
    const kd = new Float64Array(N), k1 = new Float64Array(N), k2 = new Float64Array(N), dg = new Float64Array(N);
    const gam = new Float64Array(N), gamP = new Float64Array(N); let geoNeg = false;
    const BA = BandAL(N), FU = Penta(N), gU = new Float64Array(N), e0v = new Float64Array(N), fAL = new Float64Array(3 * N);
    const ud = new Float64Array(N), u1 = new Float64Array(N).fill(-4), u2 = new Float64Array(N).fill(1);
    const TT = Tri(N), tDiag = new Float64Array(N).fill(2), tOff = new Float64Array(N), tmD = new Float64Array(N), tmO = new Float64Array(N);
    const y = new Float64Array(N), yI = new Float64Array(N), rE = new Float64Array(N), zE = new Float64Array(N), pE = new Float64Array(N), qE = new Float64Array(N);
    const rhsE = new Float64Array(N), tgt = new Float64Array(N).fill(L0), tmpE = new Float64Array(N), zeroE = new Float64Array(N);
    const mid = new Float64Array(3 * N);
    let RA = RowSet(), RB = RowSet();
    let cap = 0, rC = new Float64Array(0), zC = rC, pC = rC, qC = rC, dC = rC, gapv = rC, cdl = rC, muI = rC, PG = rC, PU = rC, PV = rC, PD = rC, PK = new Int32Array(0), mu0 = rC, actIdx = new Int32Array(0), actI = new Uint8Array(0), rowTag = new Int32Array(0), csCall = 0;
    const y0 = new Float64Array(N);
    function growC(need) {
      if (need <= cap) return; cap = Math.max(need, 2 * cap, 256);
      rC = new Float64Array(cap); zC = new Float64Array(cap); pC = new Float64Array(cap); qC = new Float64Array(cap); dC = new Float64Array(cap);
      gapv = new Float64Array(cap); cdl = new Float64Array(cap); muI = new Float64Array(cap); actIdx = new Int32Array(cap); actI = new Uint8Array(cap); rowTag = new Int32Array(cap);
      PG = new Float64Array(cap); PU = new Float64Array(cap); PV = new Float64Array(cap); PD = new Float64Array(cap); PK = new Int32Array(cap); mu0 = new Float64Array(cap);
    }
    // far-pair Verlet list and its hash grid
    let skinNow = o.skin, skinUsed = o.skin;
    let lp = new Int32Array(1024), nl = 0, listS = 0, listAcc = Infinity, kN = 1, listCut = 0, elMaxList = 0;
    const xList = new Float64Array(3 * N);     // vertex positions at the last list build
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
    let estSkip = 0, gEstOk = 0, noiseSteps = 0, kktBest = Infinity, sinceBest = 0, kRelBest = NaN, kResBest = NaN, kktSkip = 0;
    let tauCap = Infinity, eMin = Infinity, sinceEMin = 0, EwBest = Infinity;
    let tauOsc = Infinity, oscPending = false, oscTarget = 0, prevRelax = false, revLast = 0, oscCool = 0, tauEvent = Infinity, tauOscSet = 0, oscScale = 1;
    let nActStep = 0;     // active contact rows of the last step solve (nAct itself is overwritten by the projection and rest-test solves)
    const idleBuf = new Float64Array(o.stallWin), idleE = new Float64Array(o.stallWin); let idleSum = 0, idleCredit = 0;
    let jamCyc = 0, jamRef = 0, jamFinal = false;
    let rejRun = 0, tinyRun = 0;
    let ext = null;       // external force of a driven phase (Stir: self-repulsion), in the units of f; null = none
    let extBuf = null, extBack = 1, extK = 0, drvRej = 0;   // its storage; back-off after rejected steps; the fraction applied in the step in hand; rejected driven steps in a row
    let prepDirty = false;            // setStiffMul / setExt were called: prepare() runs once at the next step
    let fresh = true;                 // a new problem (construction, setTarget): the rest test runs before the first step
    let stepAccepted = false;
    let holdLeft = 0, jamProbes = 0, idleCount = 0;
    let scDAll = Infinity, scDFar = Infinity, scClear = Infinity;
    const ss = new Float64Array(3);   // segseg result: d², u, v
    const stats = { pcg: 0, pcgI: 0, pcgEst: 0, nEst: 0, pcgProj: 0, kkts: 0, solves: 0, trials: 0, rejects: 0, scans: 0, lists: 0, proj: 0, backtracks: 0, factors: 0, cols: 0, dsFail: 0, dsSteps: 0, pcgKkt: 0, diverged: 0, resolves: 0, idleMeanMin: Infinity, osc: 0, oscFix: 0, rhoCuts: 0, turns: 0, geoClamps: 0, fullProbes: 0, repairBase: 0, repairs: 0, riseMax: 0, confirms: 0, creep: 0, exit: '' };
    const info = { step: 0, moved: 0, movedMean: 0, sEff: 0, E: 0, contacts: 0, dt: 0, done: false, reason: '', dFar: Infinity, kkt: NaN, resRel: NaN, res: NaN, delta: 0, trials: 0, pcg: 0, rejected: false, clear: Infinity, edgeErr: 0, why: '', backtracks: 0, rev: 0, rho: NaN, scale: 1, newton: NaN, driven: false, extScale: 0, drivenRej: 0 };

    function setM(arr) {
      mUniform = true;
      if (!arr) { m.fill(1); return; }
      // a bad entry counts as 1; the range is capped at mMax (SPEC: windows up to ×1e4; far above it the rest test and
      // the watchdogs, which are scaled for multipliers of order 1 … 1e4, creep for thousands of steps)
      for (let i = 0; i < N; i++) { const v = +arr[i]; m[i] = v >= 0 && v < Infinity ? (v > o.mMax ? o.mMax : v < o.mMin ? o.mMin : v) : 1; if (m[i] !== 1) mUniform = false; }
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
      let uni = mUniform; const maxLam = +o.maxLam;
      for (let a = 0; a < N; a++) { const l = el[a] > L0 / maxLam ? L0 / el[a] : maxLam; lam[a] = settling ? l : 1; if (lam[a] !== 1) uni = false; }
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
      facOk = BA.factor(it, rhoFac, kd, k1, k2, tg, gam); stats.factors++;
      if (!facOk && o.geoClamp && geoNeg) {
        // compressed rod held by contacts: with the negative geometric stiffness of the edge multipliers the operator is
        // indefinite at this τ. Instead of a tiny time step (creep), the step is taken with the positive part only — a
        // stiffer, positive definite model (the force is exact, so the step still descends; the energy test decides)
        for (let a = 0; a < N; a++) gamP[a] = gam[a] > 0 ? gam[a] : 0;
        facOk = BA.factor(it, rhoFac, kd, k1, k2, tg, gamP); stats.factors++; stats.geoClamps++;
      }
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
        const l = hyp3(xa[b] - xa[k], xa[b + 1] - xa[k + 1], xa[b + 2] - xa[k + 2]); if (l > lmx) lmx = l;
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
          const da = NB_A[q], db = NB_B[q], dc = NB_C[q];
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
      skinNow = nl < 6 * N ? Math.min(2 * skinNow, 4 * o.skin) : nl > 16 * N ? Math.max(0.5 * skinNow, 0.5 * o.skin) : skinNow;
      listAcc = 0; xList.set(xa);
    }
    // largest displacement of a vertex since the list was built (the list stays valid while twice this is inside the skin)
    function listDrift(xa) {
      let mx = 0;
      for (let k = 0; k < 3 * N; k += 3) { const dx = xa[k] - xList[k], dy = xa[k + 1] - xList[k + 1], dz = xa[k + 2] - xList[k + 2], d = dx * dx + dy * dy + dz * dz; if (d > mx) mx = d; }
      return Math.sqrt(mx);
    }

    // ------------------------------------------------------------------ pair scan
    // All pairs that can matter at forbidden distance s: near pairs (cd ≤ kN, ramp) by index loop, far pairs from the list.
    // Sets scClear (= lab clearance(xa, s) as long as it is below 1 + slack/s), scDAll (smallest distance of non-adjacent
    // segments and of vertices i, i+2), scDFar (smallest distance of far strands). If R: collects rows with gap < slack.
    let nr = 0, scR = null, scX = null, scTau = Infinity, scWantTau = false;
    const em = new Float64Array(5);   // arguments of emit (u, v, d, a, sr): V8 does not inline it and would box them
    function emit(i, j, kind) {
      const u = em[0], v = em[1], d = em[2], a = em[3], sr = em[4];
      if (!(d > 1e-14 * L0)) return;
      const R = scR, xa = scX;
      if (nr >= R.cap) growRows(R, nr + 1);
      const i0 = 3 * i, i1 = i + 1 === N ? 0 : i0 + 3, j0 = 3 * j, j1 = j + 1 === N ? 0 : j0 + 3, q = 1 / d;
      R.I[nr] = i; R.J[nr] = j; R.U[nr] = u; R.V[nr] = v; R.Dd[nr] = d; R.Aa[nr] = a; R.Sr[nr] = sr;
      R.Nr[3 * nr] = (xa[j0] + v * (xa[j1] - xa[j0]) - xa[i0] - u * (xa[i1] - xa[i0])) * q;
      R.Nr[3 * nr + 1] = (xa[j0 + 1] + v * (xa[j1 + 1] - xa[j0 + 1]) - xa[i0 + 1] - u * (xa[i1 + 1] - xa[i0 + 1])) * q;
      R.Nr[3 * nr + 2] = (xa[j0 + 2] + v * (xa[j1 + 2] - xa[j0 + 2]) - xa[i0 + 2] - u * (xa[i1 + 2] - xa[i0 + 2])) * q;
      R.mu[nr] = 0; R.K[nr] = kind; nr++;
    }
    function scan(xa, s, slack, R) {
      s = +s; slack = +slack;         // (typed as numbers: otherwise s_req = "s or s·sin(…)" is boxed for every pair)
      stats.scans++;
      // a pair that is now closer than s + slack was closer than s + slack + 2·drift when the list was built
      if (listAcc === Infinity || !(s <= listS * (1 + 1e-12)) || s + slack + 2 * listDrift(xa) > listCut) buildList(xa, s, slack);
      let mc = Infinity, dall2 = Infinity, dfar2 = Infinity;
      nr = 0; scR = R; scX = xa; scTau = Infinity;
      if (R) R.n = 0;
      const farA = HALF_PI * s * (1 - 1e-12);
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
            if (scWantTau && r < 1) { const tp = tauPairF(d, k * L0); if (tp < scTau) scTau = tp; }
            if (isFarV && d2 < dfar2) dfar2 = d2;
            if (R && d - sr < slack) { em[0] = 0; em[1] = 0; em[2] = d; em[3] = k * L0; em[4] = sr; emit(i, j, 0); }
          }
          if (d2 > limS2) continue;                       // segments cannot be within s + slack
          // segment pair (i, j): if the nearest points are the facing ends x_{i+1}, x_j it is a vertex pair (cd k−1) or an edge
          const i1 = i + 1 === N ? 0 : i0 + 3, j1 = j + 1 === N ? 0 : j0 + 3;
          const wx = xa[j0] - xa[i1], wy = xa[j0 + 1] - xa[i1 + 1], wz = xa[j0 + 2] - xa[i1 + 2];
          const w2 = wx * wx + wy * wy + wz * wz, wl = 0.5 * Math.sqrt(w2);   // facing ends nearest with a margin of 60°
          if (wx * (xa[i1] - xa[i0]) + wy * (xa[i1 + 1] - xa[i0 + 1]) + wz * (xa[i1 + 2] - xa[i0 + 2]) >= wl * el[i] &&
              wx * (xa[j1] - xa[j0]) + wy * (xa[j1 + 1] - xa[j0 + 1]) + wz * (xa[j1 + 2] - xa[j0 + 2]) >= wl * el[j]) {
            if (w2 < dall2) dall2 = w2;
            if (k === 2) { const r = Math.sqrt(w2) / sReqF(L0, s); if (r < mc) mc = r; if (scWantTau && r < 1) { const tp = tauPairF(Math.sqrt(w2), L0); if (tp < scTau) scTau = tp; } }
            continue;
          }
          segseg(xa, i0, i1, j0, j1);
          if (ss[0] < dall2) dall2 = ss[0];
          const dl = k + ss[2] - ss[1], a = L0 * (dl < N - dl ? dl : N - dl), srr = sReqF(a, s), d = Math.sqrt(ss[0]);
          const r = d / srr; if (r < mc) mc = r;
          if (scWantTau && r < 1) { const tp = tauPairF(d, a); if (tp < scTau) scTau = tp; }
          if (a >= farA && ss[0] < dfar2) dfar2 = ss[0];
          if (R && d - srr < slack && !(k === 2 && ss[1] === 1 && ss[2] === 0)) { em[0] = ss[1]; em[1] = ss[2]; em[2] = d; em[3] = a; em[4] = srr; emit(i, j, 1); }   // (k = 2, facing ends) is an edge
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
          if (scWantTau && r < 1) { const tp = tauPairF(d, a); if (tp < scTau) scTau = tp; }
          if (a >= farA && ss[0] < dfar2) dfar2 = ss[0];
          if (R && d - srr < slack) {
            // nearest points at a shared vertex are reported by the neighbouring pairs too: duplicates are kept on purpose
            // (the contact may slide into either segment during the step); only edges (adjacent vertices) are dropped
            if (ss[1] === 1 && ss[2] === 0 && j - i === 2) continue;
            if (ss[1] === 0 && ss[2] === 1 && i + N - j === 2) continue;
            em[0] = ss[1]; em[1] = ss[2]; em[2] = d; em[3] = a; em[4] = srr; emit(i, j, 1);
          }
        }
      }
      if (R) R.n = nr;
      scClear = mc; scDAll = Math.sqrt(dall2); scDFar = Math.sqrt(dfar2);
    }
    // thickness of xa capped at sCap: largest s with clear(xa, s) ≥ 1. The forbidden distance is doubled until a pair violates
    // it; the thickness is then the smallest pair thickness τ_p(d, a) among the violating pairs (τ_p ≥ d, so no other pair
    // can be thinner).
    function thicknessOf(xa, sCap) {
      geomForce(xa, f, false);
      let s1 = Math.min(sCap, 0.5 * L0);
      scWantTau = true;
      for (;;) {
        listAcc = Infinity; scan(xa, s1, 0, null);
        if (scClear < 1 || s1 >= sCap) break;
        s1 = Math.min(sCap, 2 * s1);
      }
      scWantTau = false;
      if (scClear >= 1) return s1;
      return scTau < s1 ? scTau : s1;
    }

    // the forbidden distance the present shape can start with for the target sT (never above its thickness)
    let roundedCopy = false;
    function startS(sT) {
      const tauX = thicknessOf(x, sT);
      // a copy of a state of this engine that went through rounding: edges equal to a fraction of a percent, thickness there
      roundedCopy = edgeErr > 1e-9 && edgeErr <= 1e-3 && tauX >= 0.995 * sT;
      let s0;
      if (tauX >= sT * (1 - 5e-7)) s0 = sT;                                      // thick enough (a deficit this small is repaired by the first step)
      else if (tauX >= 0.995 * sT || edgeErr <= 1e-3) s0 = tauX * (1 - 1e-9);    // a state of this engine (restart, rounded copy): no gap is opened,
                                                                                 // the ordinary swelling closes the rest (no step may be "thinner than declared")
      else s0 = 0.999 * tauX;                                                    // a raw lift
      if (!(s0 > 1e-9 * L0)) s0 = Math.min(sT, 1e-9 * L0);
      return s0;
    }

    // ------------------------------------------------------------------ constraint operators (edge rows + contact rows)
    let cvR = RA, nAct = 0, modeA = true;
    function applyGT(vE, vC, out) { kApplyGT(N, tg, vE, vC, out, nAct, actIdx, cvR.I, cvR.J, cvR.U, cvR.V, cvR.Nr); }
    function applyGE(vec, outE) { kApplyGE(N, tg, vec, outE); }
    function rowDot(k, vec) {
      const I = cvR.I[k], J = cvR.J[k], i0 = 3 * I, i1 = I + 1 === N ? 0 : i0 + 3, j0 = 3 * J, j1 = J + 1 === N ? 0 : j0 + 3, u = cvR.U[k], w = cvR.V[k];
      const a0 = 1 - u, b0 = 1 - w, Nr = cvR.Nr;
      return Nr[3 * k] * (b0 * vec[j0] + w * vec[j1] - a0 * vec[i0] - u * vec[i1]) +
             Nr[3 * k + 1] * (b0 * vec[j0 + 1] + w * vec[j1 + 1] - a0 * vec[i0 + 1] - u * vec[i1 + 1]) +
             Nr[3 * k + 2] * (b0 * vec[j0 + 2] + w * vec[j1 + 2] - a0 * vec[i0 + 2] - u * vec[i1 + 2]);
    }
    function rowDotsAct(vec, out) { kRowDots(N, nAct, actIdx, cvR.I, cvR.J, cvR.U, cvR.V, cvR.Nr, vec, out); }   // out[k] = c_k·vec for the active rows
    function precE(r, z) {            // z = M_J⁻¹ r : (1/τ)T⁻¹ + T_m  (mode A)  |  T⁻¹ (mode I)
      if (!modeA) { TT.solve(r, z); return; }
      // S_JJ⁻¹ = (J A⁻¹ Jᵀ)⁻¹ + ρ with ρ ≥ 30·‖(J A⁻¹ Jᵀ)⁻¹‖: the tridiagonal part T_m is kept, the T⁻¹/τ part is below 1/30 of ρ
      kPrecE(N, rhoFac, tmD, tmO, r, z);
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
    // blocks of the previous build of the same solve (kept while rows are added to the face: a cluster whose rows are the same,
    // in the same order, gets its block back instead of being assembled and factorised again — the result is the same bits)
    let pvN = 0, clCall = -1, clSdN = 0, clRowsN = 0, pvRows = new Int32Array(0), pvStart = new Int32Array(0), pvLen = new Int32Array(0), pvOff = new Int32Array(0), pvOk = new Uint8Array(0), pvSd = new Float64Array(0);
    function buildClusters() {
      pvN = 0;
      if (clCall === csCall && nCl > 0 && nAct > 0 && !dsOn) {
        if (pvRows.length < clRowsN) pvRows = new Int32Array(2 * clRowsN);
        if (pvStart.length < nCl) { pvStart = new Int32Array(2 * nCl); pvLen = new Int32Array(2 * nCl); pvOff = new Int32Array(2 * nCl); pvOk = new Uint8Array(2 * nCl); }
        if (pvSd.length < clSdN) pvSd = new Float64Array(2 * clSdN);
        for (let e = 0; e < clRowsN; e++) pvRows[e] = clRows[e];
        for (let e = 0; e < clSdN; e++) pvSd[e] = Sd[e];
        for (let c = 0; c < nCl; c++) { pvStart[c] = clStartB[c]; pvLen[c] = clLenB[c]; pvOff[c] = clOffB[c]; pvOk[c] = clDirty[c] ? 2 : clOk[c]; }
        pvN = nCl;
      }
      nCl = 0; clStale = false; clCall = -1;
      if (nAct === 0) {
        // an empty face: the dense factor of the previous solve (or of the previous row numbering) must not survive —
        // precC() would add its stale rows to the residual norm and CG would diverge (15.1: setTarget downwards)
        if (dsOn) { if (dsMapR !== cvR || dsMapVer !== rowsVer) dsRemap(cvR); else if (dsCount > 0 || dsM > 0) { rowPos.fill(-1, 0, cvR.n); dsM = 0; dsNFree = 0; dsCount = 0; } }
        return;
      }
      if (dsOn) { if (dsSync(cvR)) return; dsOn = false; dsWant = false; stats.dsFail++; }
      const n = nAct, I = cvR.I, J = cvR.J, CM = modeA ? o.clusterMax : o.clusterMaxI;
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
      for (let c = 0; c < nCl; c++) {
        const st = clStartB[c], m = clLenB[c], pc = pvN > 0 ? clOf[clRows[st]] : -1;
        let hit = pc >= 0 && pc < pvN && pvLen[pc] === m && pvOk[pc] < 2;
        if (hit) { const ps = pvStart[pc]; for (let e = 0; e < m; e++) if (pvRows[ps + e] !== clRows[st + e]) { hit = false; break; } }
        for (let e = 0; e < m; e++) clOf[clRows[st + e]] = c;
        if (hit) { const po = pvOff[pc], oc = clOffB[c]; for (let e = 0, mm = m * m; e < mm; e++) Sd[oc + e] = pvSd[po + e]; clOk[c] = pvOk[pc]; clDirty[c] = 0; }
        else buildBlock(c);
      }
      clCall = csCall; clSdN = off; clRowsN = n;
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
    // ---- persistent dense preconditioner of the contact block (mode A, stiff regime)
    // When the time step is long the response A_ρ⁻¹ is global: every contact row is coupled with every other one through the
    // soft modes of the rod, the cluster blocks miss that, and CG needs about one iteration per active row and face.
    // Remedy: the true Schur block S_cc = C·A_ρ⁻¹·Cᵀ of the rows that are (or were recently) active is kept as a dense matrix
    // across steps — one banded solve per row gives its column — and its Cholesky factor on the active face is the
    // preconditioner. Columns are lagged: they are recomputed when the row joins, when τ has changed by more than ×3, when
    // the vertices have moved by more than denseDrift·L0 since, or when CG got slow. CG stays exact whatever the lag.
    // Rows are identified by (i, j, kind).
    let dsWant = false, dsOn = false, dsCap = 0, dsLive = 0, dsEpoch = 1, dsEpochStep = -1, dsTau = 0, dsDrift = 0, dsForce = false, dsOnTau = 0;
    let dsS = new Float64Array(0), dsL = new Float64Array(0), dsT = new Float64Array(0), dsKeyOf = new Int32Array(0), dsRow = new Int32Array(0), dsStamp = new Int32Array(0), dsUse = new Int32Array(0);
    let dsPtr = new Int32Array(0), dsPosRow = new Int32Array(0), dsFree = new Int32Array(0), dsNFree = 0, dsM = 0, dsCount = 0;
    let dsHK = new Int32Array(0), dsHV = new Int32Array(0), dsHMask = 0, rowSlot = new Int32Array(0), rowPos = new Int32Array(0);
    let dsMapR = null, dsMapVer = -1, rowsVer = 0, dsCall = 0, dsItFirst = -1, dsFresh = false, dsBad = 0, dsCostCl = 0, dsCostDn = Infinity, dsSince = 0, dsWork = 0;
    // the dense block must stay cheap against a banded solve (≈ 80·N flops): its factor costs m³/3, an application m²
    const dsMmax = Math.min(o.denseMax, Math.round(o.denseK * Math.cbrt(N)));
    function dsGrow(need) {
      let cap = dsCap ? dsCap : 32; while (cap < need) cap *= 2;
      if (cap > o.denseMax) cap = o.denseMax;
      if (cap <= dsCap) return cap >= need;
      const S = new Float64Array(cap * cap);
      for (let a = 0; a < dsCap; a++) for (let b = 0; b < dsCap; b++) S[a * cap + b] = dsS[a * dsCap + b];
      const g = (A, C) => { const B = new C(cap); B.set(A); return B; };
      dsS = S; dsL = new Float64Array(cap * cap); dsT = new Float64Array(cap); dsT2 = new Float64Array(cap);
      const ko = dsKeyOf; dsKeyOf = new Int32Array(cap).fill(-1); dsKeyOf.set(ko);
      dsRow = g(dsRow, Int32Array); dsStamp = g(dsStamp, Int32Array); dsUse = g(dsUse, Int32Array);
      dsPtr = new Int32Array(cap); dsPosRow = new Int32Array(cap); dsFree = new Int32Array(2 * cap);
      let hs = 64; while (hs < 4 * cap) hs <<= 1; dsHK = new Int32Array(hs); dsHV = new Int32Array(hs); dsHMask = hs - 1;
      dsCap = cap; dsM = 0; dsNFree = 0; dsCount = 0; rowPos.fill(-1);
      return cap >= need;
    }
    function dsKey(R, k) { return ((R.I[k] * N + R.J[k]) * 2 + R.K[k]) | 0; }
    // slots ↔ rows of the row set R (rows are renumbered by every scan); slots whose pair left the candidate set are freed
    function dsRemap(R) {
      const M = R.n;
      if (rowSlot.length < R.cap) { rowSlot = new Int32Array(R.cap); rowPos = new Int32Array(R.cap); }
      for (let k = 0; k < M; k++) { rowSlot[k] = -1; rowPos[k] = -1; }
      dsM = 0; dsNFree = 0; dsCount = 0; dsMapR = R; dsMapVer = rowsVer;
      if (dsLive === 0) return;
      dsHK.fill(-1);
      for (let s = 0; s < dsCap; s++) { dsRow[s] = -1; const key = dsKeyOf[s]; if (key < 0) continue; let h = Math.imul(key, 0x9E3779B1) & dsHMask; while (dsHK[h] >= 0) h = (h + 1) & dsHMask; dsHK[h] = key; dsHV[h] = s; }
      for (let k = 0; k < M; k++) {
        const key = dsKey(R, k); let h = Math.imul(key, 0x9E3779B1) & dsHMask;
        while (dsHK[h] >= 0) { if (dsHK[h] === key) { const s = dsHV[h]; rowSlot[k] = s; dsRow[s] = k; break; } h = (h + 1) & dsHMask; }
      }
      for (let s = 0; s < dsCap; s++) if (dsKeyOf[s] >= 0 && dsRow[s] < 0) { dsKeyOf[s] = -1; dsLive--; }
    }
    function dsAlloc(R, k) {
      if (dsLive >= dsCap && !dsGrow(dsLive + 1)) {
        // registry full: evict the slot that has been out of the face for the longest time
        let best = -1, bu = dsCall;
        for (let s = 0; s < dsCap; s++) if (dsKeyOf[s] >= 0 && dsUse[s] < bu && rowPos[dsRow[s]] < 0) { bu = dsUse[s]; best = s; }
        if (best < 0) return -1;
        rowSlot[dsRow[best]] = -1; dsKeyOf[best] = -1; dsLive--;
      }
      for (let s = 0; s < dsCap; s++) if (dsKeyOf[s] < 0) { dsKeyOf[s] = dsKey(R, k); dsRow[s] = k; dsStamp[s] = 0; dsUse[s] = dsCall; rowSlot[k] = s; dsLive++; return s; }
      return -1;
    }
    // column of slot s (row k): S[·, s] = C·A_ρ⁻¹·c_k for the rows whose own column is of the current epoch (one banded
    // solve). Entries against a stale slot are never read: the factor is built from fresh columns only, and when the stale
    // slot gets its column that column writes both entries of the pair — so they are not computed here.
    function dsColumn(R, k, s) {
      gv.fill(0);
      const i0 = 3 * R.I[k], i1 = R.I[k] + 1 === N ? 0 : i0 + 3, j0 = 3 * R.J[k], j1 = R.J[k] + 1 === N ? 0 : j0 + 3, u = R.U[k], w = R.V[k];
      const nx = R.Nr[3 * k], ny = R.Nr[3 * k + 1], nz = R.Nr[3 * k + 2], a0 = 1 - u, b0 = 1 - w;
      gv[i0] -= a0 * nx; gv[i0 + 1] -= a0 * ny; gv[i0 + 2] -= a0 * nz; gv[i1] -= u * nx; gv[i1 + 1] -= u * ny; gv[i1 + 2] -= u * nz;
      gv[j0] += b0 * nx; gv[j0 + 1] += b0 * ny; gv[j0 + 2] += b0 * nz; gv[j1] += w * nx; gv[j1 + 1] += w * ny; gv[j1 + 2] += w * nz;
      BA.solve3(gv, wv); stats.cols++;
      for (let t = 0; t < dsCap; t++) { const r = dsRow[t]; if (dsKeyOf[t] < 0 || r < 0 || (dsStamp[t] !== dsEpoch && t !== s)) continue; const v = rowDot(r, wv); dsS[t * dsCap + s] = v; dsS[s * dsCap + t] = v; }
      dsStamp[s] = dsEpoch;
    }
    // Cholesky factor of the active face: append one row. A row whose pivot is not safely positive against the rows already
    // in the factor (nearly dependent rows, or lagged entries that are no longer consistent) stays outside the dense block
    // and gets the diagonal preconditioner: the factor is then exactly the Cholesky factor of a positive definite matrix.
    function dsAppend(k) {
      const s = rowSlot[k], m = dsM, pr = dsNFree > 0 ? dsFree[--dsNFree] : m, ro = pr * dsCap, so = s * dsCap;
      const sd = dsS[so + s]; let d = sd * (1 + o.denseShift);
      for (let a = 0; a < m; a++) {
        const ra = dsPtr[a] * dsCap; let v = dsS[so + rowSlot[dsPosRow[a]]];
        for (let c = 0; c < a; c++) v -= dsL[ra + c] * dsL[ro + c];
        v /= dsL[ra + a]; dsL[ro + a] = v; d -= v * v;
      }
      dsCount++; dsWork += 0.5 * m * m;
      if (!(d > o.densePivot * sd) || !(sd > 0)) { rowPos[k] = -2; dsFree[dsNFree++] = pr; dsBad++; return; }
      dsL[ro + m] = Math.sqrt(d); dsPtr[m] = pr; dsPosRow[m] = k; rowPos[k] = m; dsM = m + 1;
    }
    // Two rows at once (the rebuild of the factor). The forward substitution of a new row against the rows already in the
    // factor is one long chain of subtractions, and its speed is the latency of that chain: two rows are two independent
    // chains, so they are interleaved. The second row waits in dsT2 until the fate of the first is known (that decides its
    // place and whether it gets one more entry), then it is finished exactly as dsAppend would. Same operations in the same
    // order for every entry: the factor is the same bit for bit.
    let dsT2 = new Float64Array(0);
    function dsAppend2(k1, k2) {
      const L = dsL, S = dsS, T2 = dsT2, P = dsPtr, cap = dsCap;
      const m = dsM, s1 = rowSlot[k1], s2 = rowSlot[k2], pr = dsNFree > 0 ? dsFree[--dsNFree] : m, ro = pr * cap, so1 = s1 * cap, so2 = s2 * cap;
      const sd1 = S[so1 + s1], sd2 = S[so2 + s2]; let d1 = sd1 * (1 + o.denseShift), d2 = sd2 * (1 + o.denseShift);
      for (let a = 0; a < m; a++) {
        const ra = P[a] * cap, sl = rowSlot[dsPosRow[a]]; let v1 = S[so1 + sl], v2 = S[so2 + sl];
        for (let c = 0; c < a; c++) { const l = L[ra + c]; v1 -= l * L[ro + c]; v2 -= l * T2[c]; }
        const p = L[ra + a]; v1 /= p; v2 /= p; L[ro + a] = v1; T2[a] = v2; d1 -= v1 * v1; d2 -= v2 * v2;
      }
      dsCount++; dsWork += 0.5 * m * m;
      if (!(d1 > o.densePivot * sd1) || !(sd1 > 0)) { rowPos[k1] = -2; dsFree[dsNFree++] = pr; dsBad++; }
      else { L[ro + m] = Math.sqrt(d1); P[m] = pr; dsPosRow[m] = k1; rowPos[k1] = m; dsM = m + 1; }
      const m2 = dsM, pr2 = dsNFree > 0 ? dsFree[--dsNFree] : m2, ro2 = pr2 * cap;
      for (let a = 0; a < m; a++) L[ro2 + a] = T2[a];
      for (let a = m; a < m2; a++) {
        const ra = P[a] * cap; let v = S[so2 + rowSlot[dsPosRow[a]]];
        for (let c = 0; c < a; c++) v -= L[ra + c] * L[ro2 + c];
        v /= L[ra + a]; L[ro2 + a] = v; d2 -= v * v;
      }
      dsCount++; dsWork += 0.5 * m2 * m2;
      if (!(d2 > o.densePivot * sd2) || !(sd2 > 0)) { rowPos[k2] = -2; dsFree[dsNFree++] = pr2; dsBad++; return; }
      L[ro2 + m2] = Math.sqrt(d2); P[m2] = pr2; dsPosRow[m2] = k2; rowPos[k2] = m2; dsM = m2 + 1;
    }
    function dsDelete(k) {
      const p = rowPos[k], m = dsM;
      if (p === -1) return;
      rowPos[k] = -1; dsCount--;
      if (p < 0) return;
      dsFree[dsNFree++] = dsPtr[p];
      for (let a = p; a < m - 1; a++) { dsPtr[a] = dsPtr[a + 1]; dsPosRow[a] = dsPosRow[a + 1]; rowPos[dsPosRow[a]] = a; }
      dsM = m - 1; dsWork += 3 * (m - p) * (m - p);
      // rows p … m−2 now have one entry right of the diagonal: Givens rotations of columns (j, j+1) restore the triangle
      for (let j = p; j < m - 1; j++) {
        const rj = dsPtr[j] * dsCap, a0 = dsL[rj + j], b0 = dsL[rj + j + 1], r = Math.sqrt(a0 * a0 + b0 * b0);
        if (!(r > 0)) { dsL[rj + j] = 1e-150; continue; }
        const c = a0 / r, sn = b0 / r; dsL[rj + j] = r; dsL[rj + j + 1] = 0;
        for (let i = j + 1; i < m - 1; i++) { const ri = dsPtr[i] * dsCap, a = dsL[ri + j], b = dsL[ri + j + 1]; dsL[ri + j] = c * a + sn * b; dsL[ri + j + 1] = c * b - sn * a; }
      }
    }
    // every active row gets a slot with a column of the current epoch and a place in the factor. false: registry too small
    function dsSync(R) {
      if (dsMapR !== R || dsMapVer !== rowsVer) dsRemap(R);
      if (nAct > dsMmax) return false;
      if (dsCap === 0 && !dsGrow(Math.min(o.denseMax, 2 * nAct + 8))) return false;
      let fresh = false;
      for (let q = 0; q < nAct; q++) {
        const k = actIdx[q]; let s = rowSlot[k];
        if (s < 0) { s = dsAlloc(R, k); if (s < 0) return false; }
        dsUse[s] = dsCall;
      }
      for (let q = 0; q < nAct; q++) {
        const k = actIdx[q], s = rowSlot[k];
        if (dsStamp[s] !== dsEpoch) { dsColumn(R, k, s); fresh = true; }
      }
      // factor: reuse it when it holds exactly the active rows and none of their columns changed
      let same = !fresh && dsCount === nAct;
      for (let q = 0; same && q < nAct; q++) if (rowPos[actIdx[q]] === -1) same = false;
      if (!same) {
        rowPos.fill(-1, 0, R.n);
        dsM = 0; dsNFree = 0; dsCount = 0;
        let q = 0;
        for (; q + 1 < nAct; q += 2) dsAppend2(actIdx[q], actIdx[q + 1]);
        if (q < nAct) dsAppend(actIdx[q]);
      }
      return true;
    }
    function dsApply() {             // zC = (L·Lᵀ)⁻¹ rC on the face; returns rC·zC
      const m = dsM; dsWork += m * m;
      let rzc = kDsSolve(m, dsCap, dsPtr, dsPosRow, dsL, dsT, rC, zC);
      if (dsCount > m) for (let q = 0; q < nAct; q++) { const k = actIdx[q]; if (rowPos[k] === -2) { const z = rC[k] / dC[k]; zC[k] = z; rzc += rC[k] * z; } }
      return rzc;
    }
    function clRemove(k) {           // row k leaves the face
      if (dsOn) { if (!clStale) dsDelete(k); return; }
      if (nCl === 0 || clStale) return;
      const c = clOf[k], st = clStartB[c], n = clLenB[c];
      for (let e = 0; e < n; e++) if (clRows[st + e] === k) { clRows[st + e] = clRows[st + n - 1]; clLenB[c] = n - 1; clDirty[c] = 1; return; }
    }
    function precC() {               // zC = M_c⁻¹ rC on the active rows; returns rC·zC
      if (dsOn && !clStale) return dsApply();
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
    let lastPcg = 0, lastMaxMu = 0, lastNAct = 0, nmsId = 0, pcgRelNow = o.pcgRel, gapTolNow = 0;
    const nmsV = new Float64Array(N), nmsS = new Int32Array(N), dmv = new Float64Array(N);
    function rebuildAct(M, muv) { nAct = 0; for (let k = 0; k < M; k++) { if (actI[k]) actIdx[nAct++] = k; else muv[k] = 0; } }
    function compactAct() { let w = 0; for (let q = 0; q < nAct; q++) { const k = actIdx[q]; if (actI[k]) actIdx[w++] = k; } nAct = w; }
    // Projected PCG on the dual QP  min ½λᵀSλ − bᵀλ, μ ≥ 0  (S = G A⁻¹ Gᵀ): CG on the free face (all edge rows + contact rows
    // in actI), steps truncated at μ = 0 (the row leaves the face), violated bound rows join the face when the face is converged
    // (locally most violated first). Every operation decreases the dual objective, so the active set cannot cycle.
    // ---- pieces of conSolve (it keeps no loop of its own: see the note on the kernels above makeRod)
    let csTrF = false;
    function csJacobi() { for (let q = 0; q < nAct; q++) dC[actIdx[q]] = jacobi(actIdx[q]); }
    function csResidual(isA, fv, rE0, yv, muv) {      // Fn = fv + Gᵀλ, Dl = A⁻¹Fn, residuals of the edge rows and of the face
      applyGT(yv, muv, gv);
      if (fv) kResidual(N, Fn, fv, gv); else Fn.set(gv);
      if (isA) BA.solve3(Fn, Dl); else Dl.set(Fn);
      applyGE(Dl, qE);
      kResE(N, rE, rE0, qE);
      rowDotsAct(Dl, rC);
      kResC(nAct, actIdx, rC, gapv);
    }
    function csRelease(muv) {         // rows at μ = 0 that the contact model wants to pull leave the face; true if any did
      let any = false;
      for (let q = 0; q < nAct; q++) { const k = actIdx[q]; if (muv[k] <= 0 && zC[k] < 0) { actI[k] = 0; muv[k] = 0; clRemove(k); any = true; if (rowTag[k] === csCall) rowTag[k] = -csCall; } }
      return any;
    }
    function csStartDir() { precE(rE, zE); return kStartDir(N, pE, zE, rE, nAct, actIdx, pC, zC, rC); }     // p = z = M⁻¹r; returns r·z
    function csAddRows(R, M, muv, addTol) {       // the locally most violated bound rows join the face; true if any did
      const I = R.I, J = R.J; let added = false;
      kViol(N, M, addTol, Dl, dmv, actI, rowTag, csCall, cdl, gapv, I, J, R.U, R.V, R.Nr, nmsS, nmsV, nmsId);
      for (let k = 0; k < M; k++) {
        const v = cdl[k]; if (!(v > addTol)) continue;
        let best = true;
        for (let e = 0; e < 2 && best; e++) {
          const c = e === 0 ? I[k] : J[k];
          for (let d = -2; d <= 2; d++) { let q = c + d; if (q < 0) q += N; else if (q >= N) q -= N; if (nmsS[q] === nmsId && nmsV[q] > v) { best = false; break; } }
        }
        if (best) { actI[k] = 1; muv[k] = 0; rC[k] = v; dC[k] = jacobi(k); actIdx[nAct++] = k; added = true; rowTag[k] = csCall; }
      }
      return added;
    }
    function csApply(isA) {           // q = S p (one banded solve); returns p·Sp
      applyGT(pE, pC, gv);
      if (isA) BA.solve3(gv, wv); else wv.set(gv);
      applyGE(wv, qE);
      rowDotsAct(wv, qC);
      return kPSp(N, pE, qE, nAct, actIdx, pC, qC);
    }
    function csTrunc(muv, al) {       // step length truncated at the first μ = 0 (csTrF: truncated)
      al = +al;                       // (a parameter that meets a computed double in a loop would be boxed on every pass)
      let trunc = false;
      for (let q = 0; q < nAct; q++) { const k = actIdx[q], pk = pC[k]; if (pk < 0 && muv[k] + al * pk < 0) { al = muv[k] > 0 ? -muv[k] / pk : 0; trunc = true; } }
      csTrF = trunc;
      return al;
    }
    function csBulkCount(muv, af) { let cnt = 0; for (let q = 0; q < nAct; q++) { const k = actIdx[q]; if (pC[k] < 0 && muv[k] + af * pC[k] < 0) cnt++; } return cnt; }
    function csBulkRelease(muv, af) {
      for (let q = 0; q < nAct; q++) { const k = actIdx[q]; if (pC[k] < 0 && muv[k] + af * pC[k] < 0) { muv[k] = 0; actI[k] = 0; clRemove(k); if (rowTag[k] === csCall) rowTag[k] = -csCall; } }
    }
    function csDropZero(muv) {
      let mref = 0; for (let q = 0; q < nAct; q++) { const v = muv[actIdx[q]]; if (v > mref) mref = v; }
      mref *= 1e-14;
      for (let q = 0; q < nAct; q++) { const k = actIdx[q]; if (pC[k] < 0 && muv[k] <= mref) { muv[k] = 0; actI[k] = 0; clRemove(k); if (rowTag[k] === csCall) rowTag[k] = -csCall; } }
    }
    function csPrec() { precE(rE, zE); let rzn = kDot(N, rE, zE); rzn += precC(); return rzn; }     // z = M⁻¹r; returns r·z
    function csMaxMu(muv) { let mm = 0; for (let q = 0; q < nAct; q++) { const v = muv[actIdx[q]]; if (v > mm) mm = v; } return mm; }
    function conSolve(isA, fv, rE0, R, yv, muv, absTol, addTol, rel0, itCap) {
      modeA = isA; cvR = R; stats.solves++; csCall++;
      const M = R.n; let iters = 0, ok = true, rz = 0, rr0 = -1, rzFace = 0, restart = true, adds = 0, itAdd = -1, nAdd = -1, bulkLeft = 3;
      rebuildAct(M, muv); clStale = true;
      dsOn = isA && dsWant && nAct <= dsMmax; dsItFirst = -1; dsFresh = false;
      if (dsOn) {
        dsCall++;
        const ratio = dsTau > 0 ? tauFac / dsTau : Infinity;
        // columns are reused while the shape has hardly moved since they were computed and τ is of the same order
        if (dsForce || ratio > 3 || ratio < 1 / 3 || dsDrift > o.denseDrift * L0) { dsEpoch++; dsEpochStep = nstep; dsTau = tauFac; dsForce = false; dsFresh = true; dsDrift = 0; }
      }
      csJacobi();
      csResidual(isA, fv, rE0, yv, muv);
      const itMax = itCap > 0 ? itCap : o.pcgMax + 2 * nAct;
      let dAdV = NaN;                      // Δ·AΔ of the current iterate (kept up to date by the update loop)
      for (;;) {
        if (restart) {
          // preconditioned residual on the face; rows at μ = 0 that the contact model wants to pull are released at once
          if (clStale) buildClusters();
          for (let guard = 0; ; guard++) {
            precC();
            if (!(guard < 40 && csRelease(muv))) break;
            compactAct();
          }
          rz = csStartDir();
          if (rr0 < 0) rr0 = rz;
          rzFace = rz > rr0 ? rz : rr0;
          restart = false;
        }
        // the recurrence residual far above its value at the start of the face: the iteration has broken down
        if (rz > 1e10 * rzFace && rz > absTol) { ok = false; stats.diverged++; break; }
        if (!(dAdV === dAdV)) dAdV = kDot(3 * N, Dl, Fn);
        const dAd = dAdV;
        let conv = rz <= pcgRelNow * pcgRelNow * Math.abs(dAd) || rz <= absTol || rz <= rel0 * rel0 * rr0;
        if (conv && gapTolNow > 0 && !(rz <= absTol)) {
          // first-order energy error of the remaining constraint residuals: Σ|λ·r| (work of the reactions on the residual
          // that the retraction and the projection will remove) must be small against the predicted decrease
          if (kGapWork(N, yv, rE, nAct, actIdx, muv, rC) > gapTolNow * Math.abs(dAd)) conv = false;
        }
        if (!(rz === rz)) { ok = false; break; }
        if (conv || iters >= itMax) {
          // face converged: add the locally most violated bound rows
          if (o.debug && dbgLog) dbgLog('    face', isA ? 'A' : 'I', 'tau', tauFac.toExponential(2), 'M', M, 'nAct', nAct, 'it', iters, 'rz0', rr0.toExponential(2), 'rz', rz.toExponential(2));
          if (dsItFirst < 0) dsItFirst = iters;
          if (iters >= itMax || adds >= o.passes || (iters === itAdd && nAct <= nAdd)) break;
          nmsId++; nAdd = nAct;
          const added = csAddRows(R, M, muv, addTol);
          if (!added) break;
          adds++; itAdd = iters; clStale = true; restart = true; continue;
        }
        const pSp = csApply(isA);
        iters++;
        if (!(pSp > 0)) { if (o.debug && dbgLog) dbgLog('    pSp<=0', pSp); if (!(pSp === pSp) || (isA && pSp < 0)) { ok = false; stats.diverged++; } break; }
        let al = rz / pSp, trunc = false;
        al = csTrunc(muv, al); trunc = csTrF;
        if (al > 0) dAdV = kUpdate(al, N, yv, pE, rE, qE, nAct, actIdx, muv, pC, rC, qC, Dl, wv, Fn, gv);
        if (trunc && bulkLeft > 0) {
          // many rows want to leave the face: release all rows that the full CG step would pull, then restart from the multipliers
          const af = rz / pSp - al;
          if (csBulkCount(muv, af) >= 4) {
            csBulkRelease(muv, af);
            compactAct(); bulkLeft--;
            csResidual(isA, fv, rE0, yv, muv);
            dAdV = NaN; restart = true; continue;
          }
        }
        if (trunc) {
          csDropZero(muv);
          compactAct(); restart = true; continue;
        }
        const rzn = csPrec(), be = rzn / rz; rz = rzn;
        kNewDir(be, N, pE, zE, nAct, actIdx, pC, zC);
      }
      const mm = csMaxMu(muv);
      if (dsOn) {
        // lag control: lagged columns that still converge fast may age longer; slow convergence asks for fresh ones
        if (dsItFirst < 0) dsItFirst = iters;
        if (!dsFresh && dsItFirst > o.denseSlow) dsForce = true;
        dsOn = false;
      }
      lastPcg = iters; lastMaxMu = mm; lastNAct = nAct; if (isA) stats.pcg += iters; else { stats.pcgI += iters; if (rel0 === 0.05) { stats.pcgEst += iters; stats.nEst++; } else if (rel0 === 0.02) { stats.pcgProj += iters; } }
      if (!kFinite(3 * N, Dl)) ok = false;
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
    // The quantity of lab.kkt: r = f + Jᵀλ + Cᵀμ of least norm over the tensions λ (free) and the reactions μ ≥ 0 of the
    // touching contacts (pair thickness ≤ sEff·(1 + tolAct) — the lab's rule; for near pairs it is much narrower than a
    // band of the ratio d/s_req). Sets kRes = max|r|/Fring, kRel = max|r|/max(max|f|, Fring), kMu (largest reaction).
    // Returns the rest measure in units of its tolerance (≤ 1: at rest):
    //   reactions clearly above the residual (the state is held by contacts)  → kRel/tolRel   (lab: resRel ≤ 1e-3)
    //   no reaction at all                                                     → kRes/(2·tolF) (lab: resLow ≤ 0.05)
    //   a reaction below 10 residuals (either rule may be applied by the lab)  → the larger of the two
    // The iteration is capped: an unconverged solve still gives an upper bound of the residual (its multipliers are
    // feasible), so "at rest" is never claimed wrongly; a state that looks close gets a doubled budget at the next test.
    let kRes = NaN, kRel = NaN, kMu = 0, kTouch = 0, kCap = 0;
    function kktResidual(full) {
      const R = RA, M = R.n; growC(M);
      const sAct = sEff * (1 + o.tolAct); let nT = 0;
      for (let k = 0; k < M; k++) {
        const tch = R.Dd[k] <= sReqF(R.Aa[k], sAct);
        gapv[k] = tch ? 0 : 1e300; actI[k] = tch ? 1 : 0; muI[k] = tch && R.mu[k] > 0 ? R.mu[k] : 0; if (tch) nT++;
      }
      kTouch = nT;
      yI.set(y);
      const thr = o.tolF * fRing; pcgRelNow = o.pcgRel; gapTolNow = 0;
      if (kCap < o.kktIts) kCap = o.kktIts;
      const cap = full ? 0 : kCap;
      const ok = conSolve(false, f, zeroE, R, yI, muI, 4e-4 * thr * thr, 0.05 * thr, 0, cap);
      stats.kkts++; stats.pcgKkt += lastPcg;
      const capped = cap > 0 && lastPcg >= cap;
      if (!ok) { kRes = kRel = Infinity; kMu = 0; return Infinity; }
      const rmax = maxDisp(Dl); let muMax = 0, fm = 0;
      for (let k = 0; k < M; k++) if (muI[k] > muMax) muMax = muI[k];
      for (let k = 0; k < 3 * N; k += 3) { const q = f[k] * f[k] + f[k + 1] * f[k + 1] + f[k + 2] * f[k + 2]; if (q > fm) fm = q; }
      fm = Math.sqrt(fm);
      kRes = 2 * rmax / fRing; kRel = rmax / Math.max(fm, 0.5 * fRing); kMu = muMax;
      const vAbs = kRes / (2 * o.tolF), vRel = kRel / o.tolRel;
      const v = !(muMax > 0) ? vAbs : muMax > 10 * rmax ? vRel : vAbs > vRel ? vAbs : vRel;
      if (capped && v > 1 && v < 30) kCap = Math.min(4000, 2 * kCap); else if (!capped && kCap > o.kktIts) kCap = Math.max(o.kktIts, kCap >> 1);
      return v;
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
      prepDirty = false;
      geomForce(x, f, true); settling = edgeErr > 1e-9; buildOps();
      extK = 0;
      if (ext) {
        // the force limiter of a driven phase: the whole field is scaled (its direction is what matters: the length of the
        // step is set by the trust radius), never a single vertex
        let mx = 0;
        for (let k = 0; k < 3 * N; k += 3) { const q = ext[k] * ext[k] + ext[k + 1] * ext[k + 1] + ext[k + 2] * ext[k + 2]; if (q > mx) mx = q; }
        mx = Math.sqrt(mx);
        extK = extBack * (mx > o.extMax * L0 ? o.extMax * L0 / mx : 1);
        if (extK > 0) for (let k = 0; k < 3 * N; k++) f[k] += extK * ext[k];
      }
      // geometric stiffness of the edge multipliers (second-order term of the length constraints): −y_a/ℓ_a per edge
      // (only multipliers of slow steps are static; in fast or constraint-driven steps y is a viscous reaction ∝ 1/τ)
      const wg = o.geo * geoW;
      geoNeg = false;
      for (let a = 0; a < N; a++) { const v = el[a] > 0 ? -wg * y[a] / el[a] : 0; gam[a] = v; if (v < 0) geoNeg = true; }
      tauFac = -1;
    }
    function capOf(d) { return Math.min(o.capL0 * L0, o.capGap * d); }
    let exitBy = '';      // which rule ended the run (stats.exit): 'rest' (rest test), 'best' (best state), 'fresh' (rest before the first step), a watchdog
    function finish(why) {
      if (why !== 'stalled' && minClear < 1 - 1e-3) why = 'stalled';      // rest is never claimed for a state thinner than declared
      done = true; reason = why; info.done = true; info.reason = why; stats.exit = exitBy;
    }
    // go back to the best state seen by the rest test (undoes the drift along near-neutral modes at the very end)
    function restoreBest() {
      if (!(haveBest && kktBest < kktLast && EwBest <= Ew * (1 + 2e-7))) return;
      // (the best state lies on the path already travelled, so the knot type is the same; it is taken only if it is close)
      let dm = 0; for (let k = 0; k < 3 * N; k += 3) { const dx = x[k] - xBest[k], dy = x[k + 1] - xBest[k + 1], dz = x[k + 2] - xBest[k + 2], d = dx * dx + dy * dy + dz * dz; if (d > dm) dm = d; }
      if (!(Math.sqrt(dm) <= 0.25 * Math.min(L0, dAll))) return;
      // info.moved / info.movedMean of this step() call include the return (displacement from the state before the step)
      { let mv = 0, sm = 0;
        for (let k = 0; k < 3 * N; k += 3) {
          const dx = xBest[k] - x[k] + (stepAccepted ? dPrev[k] : 0), dy = xBest[k + 1] - x[k + 1] + (stepAccepted ? dPrev[k + 1] : 0), dz = xBest[k + 2] - x[k + 2] + (stepAccepted ? dPrev[k + 2] : 0), d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d > mv) mv = d; sm += d;
        }
        info.moved = mv; info.movedMean = sm / N; }
      x.set(xBest); for (let k = 0; k < 3 * N; k++) xw[k] = x[k] + cen[k % 3];
      listAcc = Infinity; prepare(); scan(x, sEff, 3 * capOf(dAll), RA); rowsVer++;
      dAll = scDAll; dFar = scDFar; minClear = scClear; kktLast = kktBest; kRel = kRelBest; kRes = kResBest;
      info.kkt = kktBest; info.resRel = kRel; info.res = kRes; info.E = E; info.clear = minClear; info.dFar = dFar;
    }
    // Rest below the target thickness. Before the thread is declared not to fit, the swelling gets an attempt at full
    // strength from this relaxed shape (trust radius and growth as at the start of a run): the pauses and small probes that
    // led here find only a local limit (measured: figure-eight, L/s = 16, stopped at 27.7 where 21.1 is attainable). The
    // attempt is repeated for as long as each one gains 0.2 %. Returns true if the run goes on.
    let fullTries = 0, fullRef = 0;
    function jamOrRetry() {
      if (!(sEff < sTarget)) return false;
      if (fullTries > 0 && !(sEff > fullRef * (1 + 2e-3))) return false;
      fullTries++; fullRef = sEff; stats.fullProbes++;
      jamProbes = 0; holdLeft = 0; jamCyc = 0; jamFinal = false; g = o.swellMax; estSkip = 0; gEstOk = 0;
      delta = capOf(dAll); tauCap = Infinity; slope = 0.6; resetRest();
      return true;
    }
    function finishRest() { if (sEff >= sTarget) finish('equilibrium'); else if (!jamOrRetry()) finish('jammed'); }
    // the run ends without the strict rest criterion: honest label by the residual of the best state
    function finishStuck() {
      restoreBest();
      kktLast = kktResidual(true); info.kkt = kktLast; info.resRel = kRel; info.res = kRes;     // the final verdict: full solve
      if (kktLast <= o.restLoose) finishRest(); else finish('stalled');
    }
    function setBest() { kktBest = kktLast; kRelBest = kRel; kResBest = kRes; EwBest = Ew; sinceBest = 0; xBest.set(x); haveBest = true; }
    function resetRest() { kktBest = Infinity; haveBest = false; sinceBest = 0; kktLast = NaN; kktSkip = 0; eMin = Infinity; sinceEMin = 0; idleCount = 0; idleSum = 0; rejRun = 0; tinyRun = 0; }

    // ---- helpers of step() (module-level state instead of per-step closures)
    const dS = new Float64Array(3 * N);
    let addTolNow = 0, movedS = 0, movedSumS = 0;
    // one constrained solve of the step problem with time step tt → largest vertex displacement (Infinity: failed)
    function solveStep(tt, R, addTol, gapTol) {
      const muv = R.mu;
      addTolNow = addTol;
      if (settling) { nAct = 0; for (let a = 0; a < N; a++) tmpE[a] = rhoFac * rhsE[a]; applyGT(tmpE, zeroE, fAL); for (let k = 0; k < 3 * N; k++) fAL[k] += f[k]; }
      const fa = settling ? fAL : f, aT = 1e-20 * L0 * L0 * N * (1 / tt + lam2);
      gapTolNow = gapTol;
      const cols0 = stats.cols;
      let ok = conSolve(true, fa, rhsE, R, y, muv, aT, addTol, 0, 0); info.pcg += lastPcg;
      info.cols += stats.cols - cols0;
      // a step much shorter than δ (Newton regime): contacts must be resolved relative to the step itself
      for (let rep_ = 0; ok && rep_ < 3; rep_++) {
        const m = maxDisp(Dl), at2 = Math.max(1e-3 * m, 1e-13 * L0);
        if (!(at2 < 0.3 * addTolNow)) break;
        addTolNow = at2;
        ok = conSolve(true, fa, rhsE, R, y, muv, aT, at2, 0, 0); info.pcg += lastPcg;
      }
      gapTolNow = 0;
      if (ok) {
        // sanity of the result (the CG residual is a recurrence): the edge rows J·Δ = rhs must hold to within the step itself
        applyGE(Dl, tmpE);
        let r2 = 0, d2 = 0;
        for (let a = 0; a < N; a++) { const v = tmpE[a] - rhsE[a]; r2 += v * v; }
        for (let k = 0; k < 3 * N; k++) d2 += Dl[k] * Dl[k];
        if (!(r2 <= 0.25 * d2 + 1e-24 * L0 * L0 * N)) { ok = false; stats.diverged++; }
      }
      if (ok) nActStep = lastNAct;
      return ok;
    }
    function trySolve(tt, R, addTol, gapTol) {
      const M = R.n, muv = R.mu;
      info.trials++; stats.trials++;
      let ok = factorA(tt);
      if (ok) {
        ok = solveStep(tt, R, addTol, gapTol);
        if (!ok) {
          // the solve broke down although the operator could be factorised: the lagged state of the solver (multipliers,
          // geometric stiffness, dense preconditioner) may be at fault → once more from a clean state
          stats.resolves++;
          y.fill(0); y0.fill(0);
          for (let k = 0; k < M; k++) { muv[k] = 0; actI[k] = gapv[k] < 0 ? 1 : 0; }
          if (geoW !== 0) { geoW = 0; gam.fill(0); geoNeg = false; }
          tauFac = -1; dsWant = false; dsOn = false; dsCostDn = Infinity; dsSince = 0;
          ok = factorA(tt) && solveStep(tt, R, addTol, gapTol);
        }
      }
      if (!ok) { y.set(y0); for (let k = 0; k < M; k++) { muv[k] = mu0[k]; actI[k] = mu0[k] > 0 || gapv[k] < 0 ? 1 : 0; } return Infinity; }
      return maxDisp(Dl);
    }
    // trial state xn = x + al·dS: exact edge retraction, projection of the second-order contact residual (minimal
    // displacements), rigid motion removed. Returns '' or the reason of failure; sets movedS, movedSumS.
    function buildTrial(al, R, sTry, tolStep) {
      sTry = +sTry;
      const M = R.n;
      for (let k = 0; k < 3 * N; k++) xn[k] = x[k] + al * dS[k];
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
        if (o.debugP && dbgLog) dbgLog('     proj it', pit, 'worst', worst.toExponential(3), 'tolStep', tolStep.toExponential(1), 'M', M);
        if (worst <= 0.3 * tolStep) break;
        if (pit === 8 || (pit >= 3 && worst > 0.5 * worst2)) { okR = false; break; }
        worst2 = worstPrev; worstPrev = worst;
        stats.proj++;
        okR = projRows(R, nP) && retractEdges(xn);
      }
      if (!okR) return 'proj';
      removeRigid(xn);
      let moved = 0, movedSum = 0;
      for (let k = 0; k < 3 * N; k += 3) { const dx = xn[k] - x[k], dy = xn[k + 1] - x[k + 1], dz = xn[k + 2] - x[k + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > moved) moved = d; movedSum += d; }
      movedS = moved; movedSumS = movedSum;
      if (!(moved <= 0.49 * dAll && moved <= 0.58 * L0)) return 'moved';
      return '';
    }
    function jamPause() {
      // growth stalls again and again without a real gain: the thread does not fit (jam), stop swelling for good
      holdLeft = o.jamHold;
      if (++jamCyc === 1) jamRef = sEff; else if (jamCyc >= o.jamCycles) { if (sEff < jamRef * (1 + 2e-3)) jamFinal = true; else { jamCyc = 1; jamRef = sEff; } }
    }

    const skv = new Float64Array(8);  // results of the kernels of step() (kSums, kTurn, kCommit)
    function stWarm(Rn) { for (let k = 0; k < Rn.n; k++) Rn.mu[k] = whGet(Rn.I[k], Rn.J[k]); }
    function step() {
      if (done) { info.moved = 0; info.movedMean = 0; info.rejected = false; return info; }
      if (prepDirty) prepare();
      const extKStep = extK;            // the fraction of the external force that this step carries
      nstep++; info.step = nstep; info.rejected = false; info.trials = 0; info.pcg = 0; info.cols = 0;
      const R = RA, M = R.n; growC(M);
      const driven = ext !== null;      // the step follows an external force: bending energy is not expected to fall, rest is not declared
      // --- a new problem (construction, setTarget): is the given shape already at rest? Then nothing moves: a restart from a
      // state that this engine declared at rest is an empty operation (the loose tolerance of the "best state" ending counts)
      if (fresh) {
        fresh = false;
        if (!settling && !driven) {
          // (cold start: the least-squares multipliers are found in rounds of a doubled budget, each round starting from
          // the result of the previous one, for as long as the residual keeps falling; they then serve as the warm start
          // of the first step). The check must stay cheap where it cannot succeed: it is given up when the residual is
          // still far above the threshold after the first doubling (a stopped or stalled shape, a rest that a cold start
          // cannot certify at a sensible cost: the ordinary first step decides, as before), and a round that does not fit
          // into the work budget (iterations × rows) is not started.
          let v = kktResidual(false), its = lastPcg;
          const budget = 6e7 / (N + M + 1);
          stats.freshV = [v]; stats.freshIts = [lastPcg]; stats.freshM = M; stats.freshStage2 = 0;
          for (let r = 0; r < 12 && v > o.restLoose && v < Infinity; r++) {
            if (r >= 1 && v > o.freshFar) break;
            const next = Math.min(4000, o.kktIts << (r + 1));
            if (its + next > budget) break;
            const vPrev = v;
            y.set(yI); for (let k = 0; k < M; k++) R.mu[k] = muI[k];
            kCap = next;
            v = kktResidual(false); its += lastPcg;
            stats.freshV.push(v); stats.freshIts.push(lastPcg);
            if (!(v < 0.8 * vPrev)) break;
          }
          kCap = o.kktIts;
          // (the second starting point costs a Newton solve of the step problem: only where the rows are few)
          if (v > o.restLoose && v < o.freshFar && M > 0 && M <= 4 * N) {
            stats.freshStage2 = 1;
            // still not certified (a state held by very many nearly dependent contacts): the multipliers of one Newton solve
            // of the step problem (nothing is moved) are the static ones at rest — a second starting point for the test
            const vRounds = v, kR = kRel, kS = kRes;
            y.fill(0); y0.fill(0); rhsE.fill(0); tgt.fill(L0);
            const d0 = Math.min(delta, capOf(dAll));
            for (let k = 0; k < M; k++) { let gp = R.Dd[k] - R.Sr[k]; if (gp < -0.25 * d0) gp = -0.25 * d0; gapv[k] = gp; R.mu[k] = 0; mu0[k] = 0; actI[k] = gp < 0 ? 1 : 0; }
            pcgRelNow = o.pcgRel;
            if (trySolve(tauMax, R, 1e-4 * d0, o.pcgGap) < Infinity) {
              v = kktResidual(false);
              for (let r = 0; r < 4 && v > o.restLoose && v < 30; r++) { const vPrev = v; y.set(yI); for (let k = 0; k < M; k++) R.mu[k] = muI[k]; kCap = Math.min(4000, o.kktIts << (r + 2)); v = kktResidual(false); if (!(v < 0.8 * vPrev)) break; }
              kCap = o.kktIts;
            }
            if (!(v < vRounds)) { v = vRounds; kRel = kR; kRes = kS; }
            info.trials = 0; info.pcg = 0; info.cols = 0;
          }
          if (v <= o.restLoose && minClear >= 1 - 1e-3) {
            kktLast = v; info.kkt = v; info.resRel = kRel; info.res = kRes;
            if (sEff >= sTarget) {
              let nc = 0; for (let k = 0; k < M; k++) if (muI[k] > 0) nc++;      // contacts that carry a reaction in the rest test
              info.rev = 0; info.rho = NaN; info.scale = 1; info.newton = NaN; info.rejected = false; info.driven = false; info.extScale = 0; info.drivenRej = 0;
              info.moved = 0; info.movedMean = 0; info.sEff = sEff; info.E = E; info.contacts = nc; info.dt = 0; info.dFar = dFar; info.delta = delta; info.clear = minClear; info.edgeErr = edgeErr; info.why = ''; info.backtracks = 0;
              stepAccepted = false; exitBy = 'fresh'; finish('equilibrium'); return info;
            }
            // rest below the target: the swelling of this new problem is the attempt at full strength (see jamOrRetry)
            fullTries = 1; fullRef = sEff;
            kktLast = NaN;
          } else { y.fill(0); for (let k = 0; k < M; k++) R.mu[k] = 0; }      // not at rest: nothing of the test is kept
        }
      }
      const capNow = capOf(dAll);
      if (delta > capNow) delta = capNow;
      if (!(delta > 1e-12 * L0)) delta = 1e-12 * L0;
      // --- swelling attempt
      const swelling = sEff < sTarget && holdLeft === 0 && !jamFinal;
      // a trust radius that rejected relaxation steps have shrunk leaves no room for the smallest growth: that is no sign of
      // a jam — a swelling probe gets a radius it can work with
      if (swelling && o.swellPush * delta < 4 * o.gMin * sEff) { const dP = Math.min(capNow, 16 * o.gMin * sEff / o.swellPush); if (dP > delta) delta = dP; }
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
      // --- swelling: the displacement that the constraints alone demand (min-norm projection, the τ → 0 limit of the step)
      // must leave room inside the trust radius; otherwise grow less this step
      let dCon = 0;
      if (swelling && sTry > sEff && estSkip > 0 && gTry <= gEstOk) { estSkip--; }
      else if (swelling && sTry > sEff) {
        estSkip = o.estEvery - 1;
        for (let att = 0; att < 4; att++) {
          const viol = kGapsEst(M, sTry, R.Aa, R.Dd, gapv, actI, muI);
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
        if (gTry < o.gMin) { sTry = sEff; gTry = 0; g = 4 * o.gMin; jamPause(); }     // no room to grow at all this step
      }
      const growing = swelling && sTry > sEff, relaxOnly = !swelling && !settling;
      // --- contact rows for sTry
      // (a residual penetration is repaired by at most a quarter of δ per step in the linear solve; the projection does the rest)
      const gFloor = growing ? -Infinity : -0.25 * delta;
      kGaps(M, sTry, sTry === sEff, gFloor, R.Dd, R.Sr, R.Aa, R.mu, gapv, actI, mu0);
      y0.set(y);
      const addTol = 1e-4 * delta;
      // --- time step. Relaxation: one solve; a displacement above the band is scaled back onto the trust radius (a scaled
      // implicit step is feasible for the linearised constraints and still decreases the quadratic model), one below it is
      // accepted if it is not far below (τ is corrected for the next step). Constraint-driven steps (swelling, edge
      // equalisation) search τ until |Δ|∞ ∈ [bandLo, bandHi]·δ as their targets are tied to the full step.
      pcgRelNow = growing || settling || (driven && o.drvLoose) ? o.pcgRelSwell : o.pcgRel;   // constraint-driven steps need less
      const gapTol = growing || settling || (driven && o.drvLoose) ? 0 : o.pcgGap;
      // τ is kept below half of the smallest value at which the operator was found indefinite (compressed rod held by
      // contacts: the geometric stiffness of the edge multipliers is negative); that bound is probed upwards slowly
      // … and below the bound of the oscillation guard (tauOsc). The guard and the gain-ratio rule act only in the free
      // relaxation at the full thickness: below it (swelling pauses, a thread that does not fit) a damped relaxation would let
      // the rest test pass half-way and end the swelling too early (measured: figure-eight, L/s = 16 → 27.7 instead of 21.1)
      const freeRelax = relaxOnly && sEff >= sTarget && !driven;
      if (!freeRelax) { tauOsc = Infinity; oscPending = false; oscCool = 0; oscScale = 1; }
      let tauLim = Math.min(tauMax, 0.5 * tauCap, tauOsc);
      let lo = 0, hi = Infinity, mlo = 0, mhi = 0, mD = 0, okS = false, t = Math.min(tauLim, Math.max(tauMin, tau)), al = 1;
      let tPrev = 0, mPrev = 0, atLimit = false, tSol = t;      // tSol: the time step of the solve in hand (Dl, Fn)
      // displacement-controlled step of the guard: τ is searched for the reduced radius instead of scaling a too long step
      // back. It is the first free step after a stiffness wave is taken off (setStiffMul) and, in oscMode 0, the step
      // after every event; its τ bounds the following steps (tauOsc)
      const oscStep = freeRelax && oscPending, deltaStep = delta;
      if (oscStep && oscTarget < delta) delta = oscTarget;
      const scaleOk = relaxOnly && !oscStep;
      for (let tr = 0; tr < o.maxTrials; tr++) {
        mD = trySolve(t, R, addTol, gapTol); tSol = t;
        if (o.debugT && dbgLog) dbgLog('   trial', tr, 'tau', t.toExponential(3), 'm/delta', (mD / delta).toExponential(3), 'pcg', lastPcg, 'nAct', nAct, 'delta/L0', (delta / L0).toExponential(2), 'sTry/s', (sTry / sTarget).toFixed(4), 'g', gTry.toExponential(2));
        if (tPrev > 0 && mD < Infinity && mPrev < Infinity && mD > 0 && mPrev > 0 && t !== tPrev) slope = Math.min(1, Math.max(0.05, Math.log(mD / mPrev) / Math.log(t / tPrev)));
        tPrev = t; mPrev = mD;
        if (mD === Infinity) {
          // the operator is not positive definite at this τ (compressed rod held by contacts), or the solve broke down
          if (!facOk && t < tauCap) { tauCap = t; tauLim = Math.min(tauMax, 0.5 * tauCap, tauOsc); }
          if (t <= tauMin * 1.0001) break;
          hi = t; mhi = Infinity;
          t = lo > 0 ? Math.sqrt(lo * hi) : Math.max(tauMin, t * (facOk ? 0.1 : 0.3));
          continue;
        }
        if (mD > o.bandHi * delta) {
          if (scaleOk) { al = 0.95 * delta / mD; okS = true; break; }
          if (t <= tauMin * 1.0001) break;
          hi = t; mhi = mD;
        } else if (mD < o.bandLo * delta && t < tauLim * 0.999) {
          if (scaleOk && mD >= o.bandMin * delta) { okS = true; break; }
          // a longer time step no longer lengthens the step: Newton regime, the step in hand is the answer
          if (relaxOnly && lo > 0 && t >= 2 * lo && mD < 1.2 * mlo) { okS = true; atLimit = true; break; }
          lo = t; mlo = mD;
        } else { okS = true; atLimit = t >= tauLim * 0.999 && mD < o.bandLo * delta; break; }
        let tn;
        if (lo > 0 && hi < Infinity && mhi < Infinity && mlo > 0) {
          const fr = Math.log(0.9 * delta / mlo) / Math.log(mhi / mlo), q = Math.min(0.9, Math.max(0.1, fr));
          tn = lo * Math.pow(hi / lo, q);
        } else if (hi < Infinity) {
          tn = mhi < Infinity ? hi * Math.max(1e-4, Math.pow(0.9 * delta / mhi, 1 / slope)) : hi * 0.1;
          if (lo > 0 && tn <= lo) tn = Math.sqrt(lo * hi);
        } else tn = lo * Math.min(1e6, Math.pow(0.9 * delta / Math.max(mlo, 1e-300), 1 / slope));
        tn = Math.min(tauLim, Math.max(tauMin, tn));
        if (tn > t && relaxOnly) {
          // a longer time step is wanted: make sure the operator can be factorised there before the solution in hand is
          // given up (a failed factorisation costs no solve); if it cannot, the step in hand is the longest available
          let okF = factorA(tn);
          for (let pr = 0; !okF && pr < 3; pr++) { tauCap = tn; tn = Math.sqrt(t * tn); if (tn < 3 * t) break; okF = factorA(tn); }
          if (!okF) { if (tn < tauCap) tauCap = tn; okS = true; atLimit = true; break; }
          tauLim = Math.min(tauMax, 0.5 * tauCap, tauOsc); if (tn > tauLim && tauLim > t) tn = tauLim;
        }
        t = tn;
      }
      if (!okS && lo > 0 && !scaleOk) { t = lo; mD = trySolve(t, R, addTol, gapTol); tSol = t; okS = mD <= o.bandHi * delta; }
      if (oscStep) {
        // (no τ found in the band: the last solve in hand, scaled onto the reduced radius, is still a valid relaxation step;
        // its own time step — not the candidate that was never solved — is the one that counts from here on)
        if (!okS && mD < Infinity && mD > 0) { t = tSol; if (mD > o.bandHi * delta) al = 0.95 * delta / mD; okS = true; }
        // the time step of the displacement-controlled step bounds the following ones
        if (okS) { tauOsc = t; tauOscSet = t; oscCool = o.oscCool; stats.oscFix++; oscPending = false; }
        delta = deltaStep;
      }
      // the Newton step of the static problem as far as it is known from this solve: the time step is the longest
      // available (or longer steps no longer lengthen it) and it is not held by the bound of the guard
      const tFree = Math.min(tauMax, 0.5 * tauCap);
      const newtonD = okS && relaxOnly && (atLimit || t >= 0.999 * tFree) && !(tauOsc < tFree && t >= 0.999 * tauOsc) ? mD : NaN;
      // the guard in scale mode: a damped Newton step (all modes are shortened alike, the slow ones are not frozen)
      if (okS && freeRelax && oscScale < 1 && al > oscScale) al = oscScale;
      let accept = okS, why = okS ? '' : 'dt', predRel = Infinity, rStat = 1, fd = 0, dHd = 0, predFree = Infinity;
      if (okS) {
        kSums(N, Dl, dS, Fn, f, skv);
        const dAd = skv[0], f2 = skv[2], F2 = skv[3], d2 = skv[4]; fd = skv[1];
        predRel = al * Math.abs(dAd) / (L0 * L0 * Ew + 1e-300); rStat = f2 > 0 ? Math.sqrt(F2 / f2) : 1;
        if (newtonD === newtonD) predFree = Math.abs(dAd) / (L0 * L0 * Ew + 1e-300);      // relative decrease the whole Newton step promises
        dHd = dAd - d2 / t;       // Δ·HΔ of the bending model without the viscous term
      }
      let moved = 0, movedSum = 0, backtracks = 0; const al0 = al;
      // feasibility tolerance of this step: tight near rest, looser while the knot moves fast (second-order residual ∝ step²)
      const mStep = al * mD;
      const tolNom = Math.min(o.tolClearMove, Math.max(o.tolClear, 1e-3 * (mStep / sTry) * (mStep / sTry)));
      const tolStep = Math.max(tolNom, 0.5 * (1 - minClear));
      const EwOld = Ew;
      // The state in hand may violate the clearance by more than this step tolerates (it was accepted under the looser
      // tolerance of a fast step): the step then has to restore the clearance, and that costs bending energy whatever the
      // length of the step. Judged against the energy of the violating state, every trial would lose, δ would halve step
      // after step down to its floor and the run would end 'stalled' in mid-motion. The fair baseline is the energy of the
      // state in hand with its clearance restored (the same projection with no relaxation step: al = 0); it is computed
      // only when a trial has lost against the plain baseline. If nothing along the step beats it either, the restoration
      // alone is taken as the step (a constraint-driven step, like a swelling step, is not subject to the energy test).
      // The energy of such a step never rises by more than repairRise: a larger debt is restored in part, step after step.
      const repairing = relaxOnly && o.repairBase > 0 && tolStep > tolNom;
      let Ebase = EwOld, Efair = EwOld, baseTried = false, pureRepair = false, fairWin = false, thRep = 1;
      for (;;) {
        if (accept) { why = buildTrial(al, R, sTry, tolStep); accept = why === ''; }
        if (!accept) break;
        geomForce(xn, gv, false);
        if (!relaxOnly || driven) break;
        // near rest the predicted decrease drops below the noise of the feasibility tolerance: the energy test is then
        // meaningless (it would only shrink δ); such small steps are accepted and the KKT residual decides
        const noisy = predRel < o.noiseE && al * mD < 1e-3 * L0 && Ew <= Ebase * (1 + 1e-7);
        if (baseTried && Ew <= Efair * (1 + o.tolE)) fairWin = true;
        if (Ew <= Ebase * (1 + o.tolE) || noisy) {
          if (noisy) noiseSteps++; else noiseSteps = 0;
          // gain ratio (trust-region rule): a step that gains much less than the quadratic bending model promised has
          // overshot along a soft mode — it is shortened like a step that raised the energy (once; never rejected for it)
          const pr = (2 / (L0 * L0)) * (al * fd - 0.5 * al * al * dHd);
          if (noisy || !freeRelax || !(o.rhoMin > 0) || backtracks >= 1 || !(pr > o.rhoNoise * EwOld) || Ebase - Ew >= o.rhoMin * pr) break;
          stats.rhoCuts++;
        }
        else if (repairing && !baseTried) {
          baseTried = true;
          if (buildTrial(0, R, sTry, tolStep) === '') {
            geomForce(xn, gv, false);
            if (Ew > Efair) { Efair = Ew; Ebase = Math.min(Efair, EwOld * (1 + o.repairRise)); stats.repairBase++; }
          }
          continue;           // the trial in hand is rebuilt and judged against the new baseline
        }
        else if (backtracks >= o.backtrack && Efair > EwOld) {
          why = buildTrial(0, R, sTry, tolStep); accept = why === '';
          if (accept) {
            geomForce(xn, gv, false);
            const rise = Ew / EwOld - 1;
            if (rise > o.repairRise) {
              // the whole restoration would cost more than a step may: take the affordable part of it
              thRep = o.repairRise / rise;
              for (let k = 0; k < 3 * N; k++) xn[k] = x[k] + thRep * (xn[k] - x[k]);
              accept = retractEdges(xn);
              if (accept) {
                removeRigid(xn);
                let mv = 0, mvS = 0;
                for (let k = 0; k < 3 * N; k += 3) { const dx = xn[k] - x[k], dy = xn[k + 1] - x[k + 1], dz = xn[k + 2] - x[k + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > mv) mv = d; mvS += d; }
                movedS = mv; movedSumS = mvS;
                if (!(mv <= 0.49 * dAll && mv <= 0.58 * L0)) accept = false;      // (the bound of buildTrial, for the state actually taken)
                else geomForce(xn, gv, false);
              }
            }
          }
          if (accept) { al = 0; pureRepair = true; stats.repairs++; } else why = 'energy';
          break;
        }
        // the energy went up: the model was too soft along this step. Backtrack along the same direction (no new solve):
        // minimum of the parabola through E(0), E'(0) (model) and E(al)
        else if (backtracks >= o.backtrack) { accept = false; why = 'energy'; break; }
        const g0 = 2 * fd / (L0 * L0), e1 = Ew - EwOld;
        let an = g0 > 0 ? g0 * al * al / (2 * (e1 + g0 * al)) : 0.25 * al;
        an = Math.max(0.1 * al, Math.min(0.5 * al, an));
        al = an; backtracks++; stats.backtracks++;
      }
      if (accept) { moved = movedS; movedSum = movedSumS; }
      if (accept && !pureRepair && freeRelax && prevRelax && !oscStep && oscCool === 0 && o.oscReject > 0 && o.oscRev > 0) {
        // a trial step on which a large part of the knot would go straight back on the previous step is not taken: the
        // correction is made by the damped step of the oscillation guard (half of this displacement, its own τ)
        kTurn(N, dPrev, xn, x, skv);
        const wAll = skv[0], wRev = skv[1];
        if (wAll > 0 && wRev > o.oscReject * wAll && (t >= tauQS || nActStep <= o.oscDense * N)) {
          accept = false; why = 'turn'; stats.osc++; stats.turns++;
          if (o.oscMode === 1) { oscScale = Math.max(o.oscMin, o.oscHalf * Math.min(oscScale, al)); oscCool = o.oscCool; }
          else { oscPending = true; oscTarget = o.oscHalf * moved; tauEvent = t; }
        }
      }
      if (accept) {
        listAcc += moved; dsDrift += moved;
        scan(xn, sTry, 3 * capOf(dAll + 2 * moved), RB);
        if (!(scClear >= 1 - (thRep < 1 ? (1 - minClear) * (1 - 0.5 * thRep) : tolStep))) { accept = false; why = 'clear'; listAcc = Infinity; }
      }
      if (accept) {
        // ---- commit
        kCommit(N, pureRepair, dPrev, xn, x, xw, cen[0], cen[1], cen[2], skv);        // share of the path (this step + the previous one) on which a vertex turned back: the measure of G5
        const wAll = skv[0], wRev = skv[1];
        revLast = pureRepair ? 0 : wAll > 0 ? wRev / wAll : 0;
        if (relaxOnly && EwOld > 0 && Ew / EwOld - 1 > stats.riseMax) stats.riseMax = Ew / EwOld - 1;
        if (oscStep || pureRepair) {
          // (the step after an event is the correction of the overshoot: it goes back by its nature and is not judged)
        } else if (oscCool > 0 && freeRelax) {
          oscCool--;            // … and the ring-down of the next few steps decays under the new bound
        } else if (freeRelax && prevRelax && o.oscRev > 0) {
          // part of the knot went back on its previous step: the Newton step is beyond the validity of the linear model
          // (soft sliding modes overshoot, the polygon is pinned at contacts) — the following steps are shortened
          const guardOn = t >= tauQS || nActStep <= o.oscDense * N;
          if (o.oscMode === 1) {
            // scale mode: the following steps are damped Newton steps — a fraction oscScale of the solved step
            if (revLast > o.oscRev && guardOn) { oscScale = Math.max(o.oscMin, (revLast > o.oscHard ? o.oscHalf * o.oscHalf : o.oscHalf) * Math.min(oscScale, al)); oscCool = o.oscCool; stats.osc++; }
            else if (revLast > o.oscSoft && guardOn) oscScale = Math.max(o.oscMin, o.oscSoftCut * Math.min(oscScale, al));
            else if (oscScale < 1) { oscScale *= revLast < 0.01 ? o.oscGrowFast : revLast < 0.02 ? o.oscGrow : 1; if (oscScale > 1) oscScale = 1; }
            if (tauOsc < Infinity) { tauOsc *= revLast < 0.01 ? (tauOsc < o.oscBack * tauEvent ? o.oscGrowBack : o.oscGrowFast) : revLast < 0.02 ? o.oscGrow : 1; if (tauOsc >= tauMax) tauOsc = Infinity; }
          }
          else if (revLast > o.oscRev && guardOn) { oscPending = true; oscTarget = (revLast > o.oscHard ? o.oscHalf * o.oscHalf : o.oscHalf) * moved; tauEvent = t; stats.osc++; }
          // an early sign: no longer steps (the bound is set or tightened, but not below 1/8 of the value it was set to)
          else if (revLast > o.oscSoft && guardOn) {
            if (!(tauOsc < Infinity)) tauOscSet = t;
            const tb = Math.min(tauOsc, t) * o.oscSoftCut; if (tb < tauOsc && tb >= 0.125 * tauOscSet) tauOsc = Math.max(tauMin, tb);
          }
          // (the bound comes back quickly to a fraction of the time step at which the knot turned, and slowly beyond it)
          else if (tauOsc < Infinity) { tauOsc *= revLast < 0.01 ? (tauOsc < o.oscBack * tauEvent ? o.oscGrowBack : o.oscGrowFast) : revLast < 0.02 ? o.oscGrow : 1; if (tauOsc >= tauMax) tauOsc = Infinity; }
        }
        prevRelax = freeRelax;
        if (pureRepair) { y.set(y0); for (let k = 0; k < M; k++) R.mu[k] = mu0[k]; }     // the multipliers of the step that was not taken are dropped
        whBuild(R);
        const Rn = RB; RB = RA; RA = Rn; rowsVer++;
        if (whUsed) stWarm(Rn);
        if (sTry > sEff) { jamProbes = 0; g = Math.min(o.swellMax, g * 1.5); if (estSkip > 0) g = Math.min(g, gEstOk); kktBest = Infinity; haveBest = false; sinceBest = 0; }
        sEff = sTry; dAll = scDAll; dFar = scDFar; minClear = scClear; nActLast = nActStep;
        // the multipliers are static (usable for the geometric stiffness) when they nearly balance the bending force
        geoW = swelling || settling ? 0 : Math.max(0, 1 - 2 * rStat);
        // trust radius: grows after a full step, stays at the proven length after a backtracked one
        if (pureRepair) {
          // step control: a relaxation step that lost even against the restored state is a rejected step (δ and τ shrink);
          // one that lost only because the restoration may not be paid for in one step keeps its length
          if (fairWin) { delta = Math.min(delta, capOf(dAll)); tau = Math.min(tauMax, Math.max(tauMin, t)); }
          else { delta = Math.min(delta * o.shrink, mD < Infinity && mD > 0 ? 0.5 * al0 * mD : Infinity, capOf(dAll)); tau = Math.max(tauMin, t * Math.pow(o.shrink, 1 / slope)); }
        } else {
          const dNew = backtracks > 0 ? Math.min(delta, 1.25 * al * mD, capOf(dAll)) : Math.min(delta * o.grow, capOf(dAll));
          tau = Math.min(tauMax, Math.max(tauMin, t * Math.min(100, Math.max(0.1, Math.pow(0.9 * dNew / Math.max(mD, 1e-300), 1 / slope)))));
          delta = dNew;
        }
        if (tauCap < Infinity) tauCap *= 1.3;
        prepare();
        if (holdLeft > 0) holdLeft--;
      } else {
        stats.rejects++; info.rejected = true; moved = 0; movedSum = 0; estSkip = 0;
        y.set(y0); for (let k = 0; k < M; k++) R.mu[k] = mu0[k];
        if (growing) {
          g = gTry * 0.5;
          if (g < o.gMin) { g = 4 * o.gMin; jamPause(); }
          if (why !== 'dt') delta *= 0.7;
        } else if (why !== 'turn') delta = Math.min(delta * o.shrink, mD < Infinity && mD > 0 ? 0.5 * al0 * mD : Infinity);
        if (why !== 'turn') tau = Math.max(tauMin, t * Math.pow(o.shrink, 1 / slope));
        if (why === 'dt' && tau < 1e-6) tau = 1e-3;
        prepare();
      }
      // ---- preconditioner policy for the next step. The dense preconditioner costs a banded solve per fresh column, the
      // cluster preconditioner about an iteration per active row and face in the stiff regime and very few in the fast
      // one. The cheaper of the two is used; the other one is probed now and then (its cost cannot be known without trying).
      if (o.denseMax > 0) {
        const cost = info.pcg + info.cols + dsWork / (80 * N);      // in banded solves
        dsWork = 0; dsSince++;
        if (!dsWant) {
          dsCostCl = dsSince === 1 ? cost : 0.7 * dsCostCl + 0.3 * cost;
          const ok = lastNAct <= 0.8 * dsMmax;
          if (dsCostDn < Infinity ? (ok && dsSince >= 6 && dsCostCl > 1.3 * dsCostDn) : (ok && dsSince >= 2 && dsCostCl > Math.max(o.denseIts, lastNAct + 12))) { dsWant = true; dsForce = true; dsSince = 0; }
          else if (dsCostDn < Infinity && dsSince >= 4 * o.denseProbe) dsCostDn = Infinity;     // the remembered dense cost is out of date
        } else {
          stats.dsSteps++;
          dsCostDn = dsCostDn < Infinity ? 0.7 * dsCostDn + 0.3 * cost : cost;
          if (lastNAct > dsMmax || (dsSince >= o.denseProbe && dsCostDn > o.denseIts)) { dsSince = 0; dsWant = false; }
        }
      }
      // ---- rest / stall logic
      stepAccepted = accept;
      info.moved = moved; info.movedMean = movedSum / N; info.sEff = sEff; info.E = E; info.contacts = nActLast;
      // time step actually taken, in the units of the flow dx/dt = −∇Σθ² with lengths in L0 (the internal force is
      // −L0²/2·∇Σθ², hence the half); a scaled step counts with its scale, a rejected one is 0
      info.dt = accept ? 0.5 * al * t : 0;
      info.dFar = dFar; info.delta = delta; info.clear = minClear; info.edgeErr = edgeErr; info.why = why; info.backtracks = backtracks; info.rev = accept ? revLast : 0; info.scale = oscScale; info.newton = newtonD;
      // gain ratio of the step: actual decrease of the energy against the decrease the quadratic bending model predicted
      { const pr = (2 / (L0 * L0)) * (al * fd - 0.5 * al * al * dHd); info.rho = accept && relaxOnly && pr > 0 ? (EwOld - Ew) / pr : NaN; }
      const restOk = !settling && !driven && (sEff >= sTarget || holdLeft > 0 || jamFinal);
      if (restOk) {
        // the rest test runs when the knot has slowed down (step at the longest available τ, or a small step), every
        // restEvery-th step while it moves, and less often while the last value was far from the threshold
        const slow = accept && (atLimit || moved < 0.05 * o.capL0 * L0);
        if (kktSkip > 0 && accept) kktSkip--;
        if (!(kktLast === kktLast) || (kktSkip === 0 && (slow || (accept && nstep % o.restEvery === 0)))) {
          kktLast = kktResidual(); info.kkt = kktLast; info.resRel = kRel; info.res = kRes;
          kktSkip = kktLast > 100 ? 5 : kktLast > 10 ? 2 : kktLast > 3 ? 1 : 0;
          // "best state" = lowest residual among states of (nearly) the same energy; a state that is lower in energy by more
          // than the noise replaces it (the knot is still descending: the count of fruitless tests starts again)
          if (kktLast < 0.9 * kktBest || Ew < EwBest * (1 - 2e-7)) setBest(); else sinceBest++;
          if (kktLast <= 1) {
            exitBy = 'rest';
            if (sEff >= sTarget) {
              // A state held by contacts passes the relative rule of the rest test well before the knot stops along its
              // soft sliding modes (the largest bending force sets the scale, the slope of a long valley is far below it).
              // Rest therefore also needs the knot to have stopped in the absolute sense: the free Newton step of the
              // static problem — longest time step, not held by the guard — moves no vertex by more than restStep·L0.
              // (… or the whole Newton step promises no measurable decrease: a drift along a neutral mode is rest too)
              if (!(o.restStep > 0) || !(kMu > 0) || newtonD <= o.restStep * L0 || predFree < o.noiseE) finish('equilibrium');
              else { stats.confirms++; if (tauOsc < Infinity) { tauOsc = Infinity; oscPending = false; } }
            }
            else if (jamProbes >= 1 || jamFinal) finishRest();
            else { jamProbes++; holdLeft = 0; g = 4 * o.gMin; resetRest(); }     // rest below the target: one more swelling probe from the relaxed shape
          } else if (sinceBest >= o.noiseMax && kktBest <= o.restLoose) {
            // no better residual for a long time: the best state seen is the answer
            exitBy = 'best'; restoreBest(); finishRest();
          }
        }
      }
      if (!done && delta < 1e-9 * L0 && !settling && !driven) {
        if (sEff < sTarget && jamProbes < 1 && !jamFinal) { jamProbes++; holdLeft = 0; g = 4 * o.gMin; delta = 1e-6 * L0; }
        else { exitBy = 'radius'; finishStuck(); }
      }
      if (driven) {
        // A driven phase is ended by the caller only. Its steps are not judged by the energy, so a rejection means that the
        // trial could not be built (projection, anti-tunnelling bound, clearance): the trust radius shrinks as usual but
        // not below 1e-6 of its cap, and after extRej rejections in a row the force itself is taken back (×1/4 per further
        // rejection, down to nothing — an ordinary relaxation step); accepted steps bring it back (×2 per step, and never
        // from less than 1/1024). Before 5.01 twice nothing was nothing: a force taken back to exactly zero stayed lost
        // until the caller took it off (a Stir round then ran on without its self-repulsion); and a force taken back
        // almost to zero needed some 40 accepted steps to return, most of them practically without it (5.02).
        if (accept) { drvRej = 0; if (extBack < 1) { extBack = Math.min(1, Math.max(1 / 1024, 2 * extBack)); prepDirty = true; } }
        else {
          drvRej++;
          if (drvRej >= o.extRej) { extBack = extBack > 1e-12 ? 0.25 * extBack : 0; prepDirty = true; }
          const dFloor = 1e-6 * capOf(dAll); if (delta < dFloor) delta = dFloor;
        }
      }
      info.driven = driven; info.extScale = driven ? extKStep : 0; info.drivenRej = drvRej;
      if (!done && !driven) {            // no-progress watchdogs
        // (1) mean vertex displacement (the quantity of G7) averaged over the last stallWin steps: the knot barely moves
        const q = idleCount % o.stallWin, mvMean = movedSum / N; if (idleCount >= o.stallWin) idleSum -= idleBuf[q];
        idleBuf[q] = mvMean; idleE[q] = Ew; idleSum += mvMean; idleCount++;
        if (idleCount >= o.stallWin) { const im = idleSum / (o.stallWin * L0); if (im < stats.idleMeanMin) stats.idleMeanMin = im; }
        rejRun = accept ? 0 : rejRun + 1;
        tinyRun = mvMean < 1e-6 * L0 && restOk ? tinyRun + 1 : 0;
        if (idleCount >= o.stallWin && idleSum < 1e-4 * L0 * o.stallWin) {
          // The knot barely moves. A creep of a dense jam that still lowers the energy at a rate that matters (creepE over
          // the window) is not idle, though: it may end in a release (measured: 60 crossings at L/s = 100, 600 steps of
          // such a creep, then Ê 383 → 285), while a hopeless one decays (ten times below the rate). The paying creep
          // goes on, for creepMax steps per problem at most.
          const eOld = idleE[idleCount % o.stallWin];      // the energy stallWin − 1 steps ago
          if (eOld > 0 && Ew < eOld * (1 - o.creepE) && idleCredit < o.creepMax) { idleCredit++; stats.creep++; }
          else { exitBy = 'idle'; finishStuck(); }
        }
        // (1b) a long run of rejected steps: nothing moves at all (a state the step cannot leave) — no point in waiting
        // for the window to fill
        // … and so is a run of steps a hundred times below the threshold of (1) outside the swelling
        else if ((rejRun >= o.rejMax && !settling && holdLeft === 0) || tinyRun >= o.rejMax) { exitBy = rejRun >= o.rejMax ? 'rejected' : 'tiny'; rejRun = 0; tinyRun = 0; finishStuck(); }
        // (2) relaxation without a new energy minimum (limit cycle inside the noise of the feasibility tolerance)
        else if (relaxOnly && restOk) {
          if (Ew < eMin * (1 - 1e-9)) { eMin = Ew; sinceEMin = 0; } else if (++sinceEMin >= o.plateau) { exitBy = 'plateau'; finishStuck(); }
        } else { eMin = Infinity; sinceEMin = 0; }
      }
      return info;
    }
    // ------------------------------------------------------------------ init
    setM(cfg.stiffMul);
    {
      sEff = startS(sTarget);
      listAcc = Infinity;
      geomForce(x, f, true); settling = edgeErr > 1e-9;
      scan(x, sEff, 2.5 * o.capL0 * L0, RA);
      if (!(scDAll > 1e-9 * L0)) throw new Error('makeRod: the polyline touches or crosses itself (distance ' + (scDAll / L0).toExponential(1) + '·L0 between non-adjacent segments): the knot is not defined');
      dAll = scDAll; dFar = scDFar; minClear = scClear;
      delta = Math.min(o.capL0 * L0, o.capGap * dAll);
      // a rounded copy of a rest state starts with a small trust radius (0.01·L0 or 30 × the edge noise; it grows by ×1.5
      // per step): the first full Newton step from the noisy state would jerk the knot by 0.1 … 0.2·L0 along its soft modes
      if (roundedCopy) delta = Math.min(delta, Math.max(1e-2 * L0, 30 * edgeErr * L0));
      prepare();
      info.sEff = sEff; info.E = E; info.dFar = dFar; info.clear = minClear; info.edgeErr = edgeErr; info.delta = delta;
    }
    // Unequal input edges (application lifts: 0.1 … 1.35 of the mean) are equalised by the engine's own constrained steps
    // (contacts and the no-tunnelling rule stay in force, so the knot type cannot change): in the first step() calls by
    // default (1 … 40 steps on the lifts of the lab), or at construction if opts.presettle > 0 (those steps are not counted
    // and may take long on a dense lift). Equal-edged input: nothing happens.
    let preSteps = 0;
    if (o.presettle > 0 && settling) {
      while (settling && preSteps < o.presettle && !done) { step(); preSteps++; }
      nstep = 0; resetRest(); done = false; reason = ''; info.done = false; info.reason = ''; info.step = 0; info.moved = 0; info.movedMean = 0; info.rejected = false;
    }

    const rod = {
      N, L0, energyForm: formCos ? 'cos' : 'theta2', x: xw, step, info, stats, preSteps, _dbg(v) { o.debug = v; }, _dbgT(v) { o.debugT = v; o.debugP = v; }, _xn: xn,
      _rows() { const out = []; for (let k = 0; k < RA.n; k++) if (RA.mu[k] > 0) out.push({ i: RA.I[k], j: RA.J[k], u: +RA.U[k].toFixed(3), v: +RA.V[k].toFixed(3), kind: RA.K[k], mu: RA.mu[k], gap: (RA.Dd[k] - sReqF(RA.Aa[k], sEff)) / L0, a: RA.Aa[k] / L0 }); return out; },
      _y() { return y; }, _nrows() { return RA.n + '/' + nl; }, _f() { if (prepDirty) prepare(); return f; }, _dl() { return dPrev; },
      get sTarget() { return sTarget; }, get sEff() { return sEff; }, get done() { return done; }, get reason() { return reason; },
      // (the rest test waits a few steps after a change of the multipliers: while a stiffness window travels, the application
      // calls this on every step and a test of the driven state would be wasted)
      setStiffMul(arr) {
        const wasUniform = mUniform; setM(arr); idleCredit = 0;
        // the multipliers are taken off (the end of a stiffness wave): the knot springs back — its first free step is a true
        // displacement-controlled one of a quarter of the trust radius (not a Newton leap), its τ bounds the next steps
        const release = mUniform && !wasUniform;
        kDirty = true; done = false; reason = ''; info.done = false; info.reason = ''; resetRest(); kktLast = Infinity; kktSkip = o.restDelay; tauCap = Infinity; tauOsc = Infinity; oscPending = release && o.oscRev > 0; oscTarget = 0.25 * o.capL0 * L0; prevRelax = false; oscCool = 0; tauEvent = Infinity; oscScale = 1;
        // (a trust radius that rejected steps have collapsed belongs to the old multipliers)
        { const cp = capOf(dAll); if (release || delta < 1e-4 * cp) delta = cp; }
        prepDirty = true;         // (prepare() runs once at the next step, however many setters were called before it)
      },
      // External force per vertex (flat array of 3·N finite numbers, in the units of the bending force f = −L0²/2·∇Σθ², or
      // null), added to the bending force of the following steps; the caller recomputes it from rod.x as often as it likes
      // (the array is copied). While it is set the phase is DRIVEN (SPEC §6): the constraints and the anti-tunnelling rule
      // hold as in any step, but the bending energy is not tested, the oscillation guard is off, rest is never declared
      // and no watchdog ends the run — the caller ends the phase with setExt(null), which starts an ordinary relaxation
      // (a new problem for the rest test, the swelling and the guard). A bad argument throws and changes nothing.
      setExt(arr) {
        if (arr === null || arr === undefined) {
          if (ext === null) return;      // nothing to take off: the engine is not woken
          ext = null; extBack = 1; drvRej = 0; idleCredit = 0;
          jamProbes = 0; holdLeft = 0; jamCyc = 0; jamFinal = false; fullTries = 0; g = o.swellMax; estSkip = 0; gEstOk = 0;      // (a jam met under the force proves nothing)
        } else {
          if (typeof arr !== 'object' || typeof arr.length !== 'number' || arr.length !== 3 * N) throw new Error('rod.setExt: the force must be a flat array of 3·N = ' + 3 * N + ' numbers');
          for (let k = 0; k < 3 * N; k++) { const v = arr[k]; if (typeof v !== 'number' || !(v - v === 0)) throw new Error('rod.setExt: component ' + k + ' of the force is not a finite number'); }
          if (!extBuf) extBuf = new Float64Array(3 * N);
          for (let k = 0; k < 3 * N; k++) extBuf[k] = arr[k];
          if (ext === null) { extBack = 1; drvRej = 0; }
          ext = extBuf;
        }
        done = false; reason = ''; info.done = false; info.reason = ''; resetRest(); kktLast = Infinity; kktSkip = o.restDelay; tauCap = Infinity; tauOsc = Infinity; oscPending = false; prevRelax = false; oscCool = 0; tauEvent = Infinity; oscScale = 1;
        { const cp = capOf(dAll); if (delta < 1e-4 * cp) delta = cp; }
        prepDirty = true;
      },
      setTarget(s) {
        if (!(+s > 0) || !(+s < Infinity)) throw new Error('rod.setTarget: the forbidden distance must be a positive finite number (got ' + s + ')');
        if (!(+s >= 1e-6 * L0)) throw new Error('rod.setTarget: ' + (+s / L0).toExponential(1) + ' edge lengths is below the supported range (at least 1e-6 of the edge)');
        sTarget = +s; idleCredit = 0;
        if (sEff > sTarget) sEff = sTarget;
        else if (sEff < sTarget) { const s0 = startS(sTarget); if (s0 > sEff) sEff = s0; }     // swelling resumes from the true thickness of the shape
        done = false; reason = ''; info.done = false; info.reason = ''; resetRest(); jamProbes = 0; holdLeft = 0; jamCyc = 0; jamFinal = false; g = o.swellMax;
        // a new problem for the step regulator too: nothing of the solver state that was tuned to the old contacts survives
        tauCap = Infinity; slope = 0.6; geoW = 0; y.fill(0); estSkip = 0; gEstOk = 0; noiseSteps = 0; dsForce = true; fresh = true;
        tauOsc = Infinity; oscPending = false; prevRelax = false; oscCool = 0; tauEvent = Infinity; fullTries = 0; oscScale = 1;
        if (!(tau >= tauMin) || !(tau <= tauMax)) tau = 1e-2;
        listAcc = Infinity; geomForce(x, f, true); scan(x, sEff, 2.5 * o.capL0 * L0, RA); rowsVer++; dAll = scDAll; dFar = scDFar; minClear = scClear;
        delta = capOf(dAll); prepare();
        info.sEff = sEff; info.E = E; info.dFar = dFar; info.clear = minClear; info.delta = delta;
      }
    };
    return rod;
  }
  // makeRod.prewarm(): two small synthetic trefoils driven through every phase of a run (edge equalisation, swelling,
  // contacts, rest test, a travelling stiffness window, an external force, a thinner and a thicker target): 414 steps, about
  // 1.5 s of processor time and 1.0–1.5 s of wall clock in a cold page or worker (measured under Node 22 on a shared machine).
  // It moves nothing that a later engine can see: its only effect is that V8 has compiled the hot code — and has compiled it
  // for "more than one instance" (two engines are made on purpose) — before the user's first run. Call it when idle
  // (requestIdleCallback, the start of a worker), not inside a user gesture. Deterministic; returns the number of steps
  // (414 with the arithmetic of V8); never throws (−1 if a step failed: the page loses nothing but the warm-up). The work
  // is done once per page or worker: every later call returns the same number at once.
  let prewarmSteps = 0;
  makeRod.prewarm = function () {
    if (prewarmSteps !== 0) return prewarmSteps;
    let steps = 0;
    try {
      for (let rep = 0; rep < 2; rep++) {
        const N = rep === 0 ? 120 : 150, x = new Float64Array(3 * N); let per = 0;
        for (let i = 0; i < N; i++) { const t = 2 * PI * i / N, r = 2 + Math.cos(3 * t); x[3 * i] = r * Math.cos(2 * t); x[3 * i + 1] = r * Math.sin(2 * t); x[3 * i + 2] = 0.9 * Math.sin(3 * t); }
        for (let i = 0; i < N; i++) { const j = (i + 1) % N, dx = x[3 * j] - x[3 * i], dy = x[3 * j + 1] - x[3 * i + 1], dz = x[3 * j + 2] - x[3 * i + 2]; per += Math.sqrt(dx * dx + dy * dy + dz * dz); }
        const s = per / (rep === 0 ? 21 : 24), rod = makeRod({ x: x, sTarget: s }), K = new Float64Array(N), F = new Float64Array(3 * N);
        const run = function (n) { for (let k = 0; k < n && !rod.done; k++) { rod.step(); steps++; } };
        run(220);
        for (let q = 0; q < 40; q++) {                // a stiffness window ×1e4 travelling along the rod
          for (let i = 0; i < N; i++) { let d = i - 3 * q; d -= N * Math.round(d / N); K[i] = Math.exp(Math.log(1e4) * Math.exp(-d * d / 8)); }
          rod.setStiffMul(K); rod.step(); steps++;
        }
        rod.setStiffMul(null); run(60);
        for (let q = 0; q < 30; q++) {                // an external force: mild inflation from the centroid
          const xs = rod.x; let cx = 0, cy = 0, cz = 0;
          for (let i = 0; i < N; i++) { cx += xs[3 * i]; cy += xs[3 * i + 1]; cz += xs[3 * i + 2]; }
          cx /= N; cy /= N; cz /= N;
          const a = 2 * Math.pow(2 * PI / N, 3) * rod.L0 / s;
          for (let i = 0; i < N; i++) { F[3 * i] = a * (xs[3 * i] - cx); F[3 * i + 1] = a * (xs[3 * i + 1] - cy); F[3 * i + 2] = a * (xs[3 * i + 2] - cz); }
          rod.setExt(F); rod.step(); steps++;
        }
        rod.setExt(null); run(60);
        rod.setTarget(0.7 * s); run(40);
        rod.setTarget(1.12 * s); run(60);
      }
    } catch (e) { steps = -1; }
    prewarmSteps = steps;
    return steps;
  };
  return makeRod;
})();
if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'rod', makeRod };
