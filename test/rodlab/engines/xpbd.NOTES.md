# xpbd — inertial rod, position-based dynamics with small substeps

Entry of the prototype tournament (SPEC.md). File: `test/rodlab/engines/xpbd.js` (one self-contained block
`const makeRod = (function(){…})();` plus a guarded `module.exports`; no `require`, `process`, DOM, `Math.random`, time).
Scratch scripts and raw battery output: `test/out/proto_xpbd/`.

## 1. Model

* Closed polygon, N vertices, unit masses, edge rest length L0 = perimeter/N.
* Bending energy `E = Σ m_i θ_i²` (`energyForm = 'theta2'`, option `form:'cos'` gives `2Σ(1−cos θ)`).
  The force is taken from the quadratic Kratky–Porod operator with a per-joint factor:
  `f = −D2ᵀ diag(κ_i) D2 x`, `κ_i = m_i·θ_i/sin θ_i` (D2 = cyclic second difference). On the manifold of equal edges
  `|D2 x_i|² = 2L0²(1−cos θ_i)`, and `d(θ²)/d(2−2cos θ) = θ/sin θ`, so this is exactly `−(L0²/2)∇Σθ²` up to
  components along the edges (absorbed by the length constraints). κ is refreshed once per step (θ capped at 2.6 rad).
* Constraints (rigid): edge lengths; clearance of SPEC §1 with the current `sEff`:
  vertex pairs `cd = 2 … M`, `M = max(2, ⌈π sEff/2L0⌉)` against `s_req(cd·L0)`, and segment pairs `cd ≥ M−1`
  (closest points u,v; `a = L0·|(j+v)−(i+u)|`; `d ≥ s_req(a)`). Segment pairs with `cd < M−1` lie entirely on the ramp and
  are represented by the vertex pairs only (measured: reference `clearance` at rest stays ≥ 0.9999 in every run).
* Contacts are frictionless by construction: every contact correction is along the line of closest points
  (segment pair) or along the chord (vertex pair), with barycentric weights.

## 2. Integrator (one substep)

State: positions `x` and the momentum displacement `w = x_k − x_{k−1}` (velocity × h). Dimensionless step
`h = ω/√(16 κ_max + 4g)` (ω = 0.8; g = boost gain, 0 in plain mode), i.e. `h·ω_max ≤ 0.8` for the stiffest mode.

Plain path (contacts everywhere, or boost off) — textbook small-step PBD:

1. damping: `w ← D w`, `D = [I + h·ζ·L]⁻¹`, L = cyclic Laplacian (the "second difference of velocity" damping: every
   bending mode ω_q = l_q is damped at a rate ζ·l_q, ζ = 2.2 → ratio ≈ 1.1 for generic modes); exact cyclic tridiagonal solve;
   mean translation and rigid rotation are removed from `w`;
2. explicit Jacobi bending impulse `h² f(x)` (order independent, no sweep);
3. `x ← x + w + h² f`, scaled as a whole if its largest vertex displacement exceeds the remaining budget of the step;
4. projection: exact Newton projection on the edge lengths (cyclic tridiagonal solve `JJᵀμ = −C`, 1–2 iterations to
   1e-12·L0, order independent), alternated up to 3 times with a Gauss–Seidel sweep over the active contacts;
5. `w ← x_new − x_old` (inelastic contacts).

The bending force is deliberately explicit and unsaturated: any saturating/implicit treatment of bending that is not
coupled with the constraints (XPBD compliance, or a pentadiagonal implicit solve) changes the equilibrium
(`D2ᵀ diag(c) D2 x ∈ range(Jᵀ)` with `c ∝̸ κ`). With explicit `h²κ_i` the fixed point is the true KKT point for any h.

Long-wave boost (free spans exist; the answer to "local sweeps propagate long waves slowly"):

* a plain unit-mass rod has `ω_q ∝ q²`, so the slowest mode needs O(N²) substeps (measured before the boost: ellipse
  N=128 → 8.5·10³ substeps, Fourier m=2 N=256 → 2.3·10⁴, double ring N=256 → 1.25·10⁵);
* the boost gives long waves more mobility: `G = I + g (L + ε + σ·anch)⁻¹` (g = 4, ε = 0.25·(2π/N)², σ = 10 g on
  vertices that touched a contact during the last 9 substeps), which is selective mass scaling: `ω_q² ≈ l_q² + g·l_q`,
  a wave-type spectrum `ω ∝ q`, so the number of substeps becomes O(N);
* to keep the equilibrium exact, G is never applied to the raw force (a preconditioner that does not commute with the
  constraint projection moves the fixed point; this is the "cheap shortcut" that failed in the seed). Instead:
  `x_a = Proj(x + D w)` (momentum), `x_b = Proj(x_a + h² f)` (force), `e = x_b − x_a` is the *realised*,
  constraint-consistent force displacement, and `x_c = Proj(x_b + g (L+ε+σ·anch)⁻¹ e)`. At a KKT point e = 0, hence
  no boost: the fixed points are exactly those of the plain scheme (operator `P G P`, symmetric, descent direction);
* damping in boost mode: `D = [(1+γ₀h) I + h c L]⁻¹` per free span of n vertices (q = π/n, or 2π/N for a free ring):
  `c = ζ + 1.9·√g/q`, `γ₀ = 5·√g·q` — the Rayleigh envelope `γ₀ + c·l ≥ 2√(g l)` (no mode under-damped);
* the boost stage is accepted only if it lowers the bending energy (otherwise it is undone and its trust factor
  halved); momentum is dropped when the boost switches off; repeated rejections with contacts present switch the
  boost-with-contacts off for a growing number of substeps (then it runs only on a contact-free rod).

Guards (make G4 hold by construction once `sEff = sTarget`): a substep that would lift the energy above the value at
the start of the step (+3·10⁻⁷) is undone and the momentum dropped; a whole step that raises `Σθ²` by more than
5·10⁻⁷ is undone. So the inertial scheme cannot overshoot in energy; it degrades to projected gradient descent
where the momentum misbehaves.

One `step()` = substeps until the predicted displacement reaches 0.75·cap or `nSub` substeps (12; doubled up to 96,
and up to 384 near the idle threshold, when the rod moves slowly).

## 3. Contacts and broad phase (O(N + pairs))

* Uniform grid on segment midpoints (cell = cutoff + longest edge, hashed 3D cells, counting sort), 27-cell scan,
  the coordinate prefilter the user asked for (`|Δx|+|Δy|+|Δz| ≥ √3·(cutoff + L0)` → skip) before the exact
  segment–segment distance. Outer (Verlet) list: pairs closer than `sEff + skin`, skin = clamp(0.3 sEff, 0.8 L0, 2 L0);
  rebuilt when `2·(accumulated displacement) + (sEff − sEff_at_build) > skin` or when M changes.
* Lazy evaluation: each pair stores its last exact distance and the value of a global accumulator of the largest
  vertex displacement (every predictor move, every Newton correction, every contact push is added to it). The lower
  bound `d_last − 2·Δacc` decides whether the pair has to be looked at again; pairs far from contact cost one
  subtraction per pass. The active list is refreshed from the outer list when its own horizon is used up.
* The smallest distance between non-adjacent segments `dMin` (lower bound) is a by-product (`info.dFar`).

## 4. No tunnelling — argument

1. Budget: the predicted displacement of a step is capped by `cap = min(0.4·L0, 0.45·dMin)·trust`.
2. Every accepted step is checked: largest vertex displacement over the whole step (predictions + all projection
   corrections) `≤ min(0.55·L0, 0.49·dMin)`, otherwise the step is rejected (positions restored, momentum zeroed,
   trust halved). Two segments at distance ≥ dMin whose endpoints each move less than dMin/2 cannot pass through
   each other during the step (the relative motion of the two closest points is < dMin).
3. After the step the clearance of all pairs that could have been affected is re-measured exactly; `clear < 0.9`
   (and worse than before) → reject.
4. The lists cannot miss a pair: a pair outside the outer list had distance ≥ sEff + skin at build time and the
   list is rebuilt before `2·Δacc + ΔsEff` reaches the skin; the accumulator over-counts (sums of maxima), and every
   undo of a substep/step adds the undone displacement again.
5. Pairs with `cd < M−1` are ramp pairs: with the vertex-pair constraints satisfied they stay ≥ ~0.9·L0 apart and
   the 0.4·L0 cap covers them.

Measured: knot invariant unchanged in every run of the battery and of the app lifts; smallest reference clearance
seen during swelling 0.986.

## 5. Unequal input edges

Resampling at construction was rejected after measurement: equal-chord resampling of the 24 app lifts changes the knot
type in 2 of them (gordian, unknot200_s2) and cuts the thickness by up to 10⁵ (corner cutting across over/under
humps). Instead the rod keeps per-edge rest lengths that move linearly from the input lengths to L0 over ≥ 20 steps
(slower when the cap is small), inside the normal constrained dynamics, so the anti-tunnelling argument covers it.
`sEff` is held at ≤ 0.999·sTarget until the edges are equal (so G4 starts counting after it). Edges equal within
1e-3·L0 (a Float32 round trip) are simply projected: restart from rest takes 3 steps, drift 3·10⁻⁵ L0.

## 6. Swelling, jam, rest

* `sEff₀`: grid search of the exact thickness-limited value (trial s, list of pairs below s_req, `s ← 0.98·s·clear`);
  `sEff₀ = sTarget` if `clear(x, sTarget) ≥ 0.97`.
* Growth per step `g = min(grow, clamp(0.25·L0/sEff, 0.06, 0.4))`: fast while the rope is thinner than an edge.
  After the step the contacts are measured; if they could not all be satisfied, only the reached part of the growth is
  kept (`sEff ← 0.9999·sTry·clear`, never below the previous value — `info.sEff` is non-decreasing), `grow` halves;
  full success → ×1.3. The last step to `sTarget` is polished to 1e-7 and is exact.
* Jam: when `grow < 2·10⁻³` the rod enters *hold*: energy guard on, a small growth (2·10⁻³) is retried every 10 steps;
  full success leaves the hold. `'jammed'` is declared when the rod is at rest and the growth probe fails, or after
  400 hold steps without progress. Test: trefoil with L/s = 12 stops at `sEff/sTarget = 0.7313` (ropelength 16.4:
  12/16.4 = 0.732), reference kkt 2·10⁻⁹.
* Rest is declared from the frictionless KKT residual of the current shape, computed in the engine in the unit of
  `lab.kkt` (ring force (2π/N)³/L0): bending force projected on {lengths kept, contacts within 0.25 % of touching not
  closing}; exact tridiagonal projection on the lengths, FISTA with restart on the non-negative contact multipliers
  (≤ 600 iterations, 6–12 ms at N = 260 with 250 contacts). It reproduces `lab.kkt` to 3 digits (2110/2110,
  0.708/0.706, 5.72·10⁻⁵/5.72·10⁻⁵ along a run). `done` when the residual < 0.01. It is evaluated when the cheap
  per-substep estimate is small, or every 8 steps while the motion is below 2·10⁻³ L0 per step.
* `done` always comes: a mirror of G7 (mean of the largest displacement over the last 240 steps < 1.3·10⁻⁴ L0) stops
  the run with `'equilibrium'` if the residual is < 0.05 and with the honest label `'stalled'` otherwise.
* After `done`, `step()` returns immediately (`moved = 0`), `x` is not touched.

## 7. Stiffness multipliers (Stir)

`m_i ≤ 1` scale the explicit force. For `m_i > 1` the part above 1 is an XPBD compliant constraint
`x_{i−1} − 2x_i + x_{i+1} = 0` with compliance `1/((m_i−1)h²)`, multipliers accumulated over the sweeps of one
projection, so a ×10⁴ window is practically rigid without shrinking the time step. While multipliers > 1 are set the
equilibrium is slightly biased (single-substep XPBD) and the energy guards are off; after `setStiffMul(null)` the
engine is the plain one. Test: window ×10⁴ of width N/100 travelling 0.1 vertex/step once around the trefoil (N = 256):
knot kept, clearance ≥ 1.000, Ê 4.009 → max 4.087 during the wave → rest 4.0087 in 55 steps.

## 8. API extras

`info`: `{step, moved, movedMean, sEff, E, contacts, dt, done, reason, dFar, sub, rej, res, guard, boostRej, …}`;
`rod.kktResidual()` → `{res, nActive}`; `setTarget(s)` (smaller: `sEff = min(sEff, s)` at once; larger: swelling),
`setStiffMul(arr|null)`; reasons `'equilibrium' | 'jammed' | 'stalled'`.

## 9. Parameters (opts, defaults)

`omega 0.8`, `zeta 2.2`, `boost 4` (0 = plain XPBD), `cc 1.9`, `cg 5`, `ce 0.25`, `sigma 10`, `minSpan 6`,
`freeFrac 0` (1 = boost only on a contact-free rod), `nSub 12`, `nSubMax 96`, `capL0 0.4`, `capFar 0.45`,
`grow 0.06`, `growThin 0.4`, `eqSteps 20`, `restRes 0.01`, `restSteps 3`, `actTol 2.5e-3`, `kktIters 600`,
`altIt 3`, `holdSteps 400`, `thetaCap 2.6`, `form 'theta2'`.

## 10. Complexity

Per substep O(N + active pairs): 1 (plain) or 3 (boost) projections, each 1–2 tridiagonal solves and edge loops,
3 filter solves, 3 boost solves, contact sweeps over the active list with lazy bounds. List rebuild O(N + candidates).
No allocation in the hot loops (typed arrays; pair arrays grow by doubling).

BATTERY_TABLES

## 12. Known weaknesses

WEAKNESSES

## 13. Ideas not done

* Boost consistent with contacts: solve the small LCP for the contact multipliers in the boosted metric
  (`A = J_c G J_cᵀ` from the closed-form Green function of `L+ε` on the cycle, C ≤ ~80 contacts), so that the boosted
  displacement has smooth "tent" reactions instead of anchored vertices; this should remove the thrash that now
  switches the boost off on knots with a few contacts (figure-eight lift), and is the main lever for speed.
* Change of variables to a hierarchical basis (plain PBD in y, x = S y): every constraint projection is then
  automatically consistent with the non-diagonal mass, at O(log N) per constraint.
* Coarse-grained broad phase for s/L0 > 10 (blocks of ~s/2L0 segments), closest-point tracking per strand pair.
* Warm-started multipliers for the stiff joints (unbiased equilibrium under stiffMul).
