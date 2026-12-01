# Engine "pd" — notes

Entry of the rod-physics tournament. File: `test/rodlab/engines/pd.js` (one self-contained file, CommonJS export
`{name:'pd', makeRod}`, no dependencies, no DOM, no `Math.random`, no clock). The file is assembled from the chunks in
`test/out/proto_pd/src/*.js` by `test/out/proto_pd/build.sh` (plain concatenation; the chunks are scratch material).

## 1. Model and discrete energy

* Closed polygon `x_0..x_{N-1}`, all edges of length `L0 = perimeter(input)/N`. Internally everything is in units of
  `L0` and relative to the centroid of the input (`rod.x = c0 + L0*X`), so scaling and translating the input changes
  nothing but round-off.
* Energy (declared `energyForm: 'cos'`): `E = sum_i m_i |x_{i-1} - 2 x_i + x_{i+1}|^2 / L0^2`, which equals
  `sum m_i 2(1 - cos theta_i)` on the manifold of unit edges (Kratky–Porod chain). It is quadratic in `x`, so the
  bending operator `K = 2 D2^T diag(m) D2` is a constant cyclic pentadiagonal matrix (per coordinate).
  `info.E` is `sum theta_i^2` of the current shape, as the SPEC asks.
* No twist, no stretching, no long-range repulsion, no friction: contact reactions act along the line of closest
  points only.
* Clearance model = SPEC section 1: required distance `s_req(a) = s*sin(min(a/s, pi/2))` for vertex pairs and segment
  pairs with cyclic index distance >= 2; `a` is the arc between the closest points.

## 2. Integrator (the same physics and stepping rule as the seed `flow3`)

Overdamped dynamics, one backward-Euler step with all constraints inside the solve:

    (I/dt + K + Kgeo) D + J^T nu - C^T mu = -g,   J D = kappa (1 - |e|),   C D >= -gap,  mu >= 0,  mu (C D + gap) = 0

`g = K x`, `J` = edge-length Jacobian (unit tangents), `C` = contact rows (closest points frozen, normal `n`),
`Kgeo` = tension stiffness of the edge constraints `nu_i (I - t t^T)` on the edge difference (only for tension,
`nu_i > 0`, multipliers of the previous accepted step) — it is the positive part of the constraint curvature and makes
the model exact enough for Newton-like steps at large `dt`.

* `dt` is not fixed. Every step it is chosen so that the largest vertex displacement is about the trust radius
  `delta`: `dt` is updated from the previous step with a secant exponent (`m ~ dt^p`), re-solved in the same step (at
  most 3 times) only if the displacement came out below `0.3 delta`; if it came out larger, the step is scaled by
  `delta/m` (a scaled implicit step is still a descent step of the quadratic model) and `dt` is reduced for the next
  step. Near equilibrium `dt` runs to `dtMax = 1e13` and the step becomes a Newton step.
* `delta <= min(0.4 L0, 0.36 dmin)`, `dmin` = current smallest distance between non-adjacent pieces of the rope (all
  segment pairs with `cd >= 2` and vertex pairs with `cd = 2`). After a rejected trial `delta` is halved, after an
  accepted one multiplied by 1.5.
* A trial is `x + al*D`, then an exact retraction onto the edge manifold (Newton on `|e_i| = 1` with the minimum-norm
  correction, `(J J^T) y = c` is a cyclic tridiagonal system — order independent, no Gauss–Seidel), then the checks:
  displacement `< 0.49 dmin`, clearance, energy (both the minimised `E` and the reported `sum theta^2` must not grow
  once the rope is at full thickness and its edges are equal). Up to 6 trials per `step()`.
* Rigid translation and rotation of every displacement field are removed (no drift of the centre or of the axes).

## 3. Linear algebra (the route that is NOT Schur-PCG)

**Bending + edge lengths: direct.** Unknowns are ordered per vertex `(dx, dy, dz, nu_i)`; the KKT matrix
`[[A, J^T], [J, 0]]` is then a cyclic symmetric quasi-definite band of scalar half-bandwidth 8 (`K` couples `i` with
`i±2`, `J` couples edge `i` with vertices `i, i+1`). It is factored as `L D L^T` without pivoting (pivots of the
displacement rows are positive, of the multiplier rows negative; the signs are checked). The wrap-around is handled
by a bordered factorisation: vertices `N-2, N-1` form a dense 8x8 corner, their 8 rows are carried along the band.
Cost: about 600 N multiply-adds per factorisation, 130 N per solve (measured, loaded machine: N=1300: 0.64 ms and
0.29 ms). The edge constraints are therefore exact in every solve — nothing has to converge for them.

**Contacts: local/global iteration (ADMM / projective dynamics) around that factor.** Every contact is split into its
two points; the auxiliary variables are the normal displacements `(eta_P, eta_Q)` of the two points, the local step is
the projection on the half-space `eta_Q - eta_P >= -gap` (closed form, one scalar multiplier `sigma` per contact), the
global step is one banded solve with the matrix `KKT + rho * sum (c_P c_P^T + c_Q c_Q^T)` — the penalty blocks couple
only the two vertices of one segment, so they stay inside the band and the factor is reused for all iterations of the
step. Anderson acceleration of depth 5 (option `aa`; `aa: 0` gives plain over-relaxation 1.6 — in my tests the two
are about equal). `rho = rhoK * (point stiffness of the ring at the current dt)`, `rhoK = 10`. The multipliers are warm-started from the previous step
(stored per pair), and — important — the iteration starts from the displacement field of the previous accepted step:
without that primal warm start a large `rho` damps the common normal motion of two touching strands and the number of
steps grows 5–10 times.

**Small contact sets: direct.** If there are at most `mDirect = max(12, min(48, 12000/N))` contact candidates, the
contact problem is solved exactly: one banded solve per contact gives the columns `W = M^-1 C^T`, the dense Schur
complement `S = C W` and the LCP `w = S mu + q >= 0, mu >= 0, mu.w = 0` is solved by block principal pivoting
(Kim–Park). This is what makes the end game of knots with a few point contacts (figure-eight, lemniscate) converge
quadratically. When the ADMM steps of an end game are rejected for energy, or are accepted but tiny while the rest
certificate says "not at rest", the limit is raised for 12 steps to `mDirectBig = max(48, min(400, 64000/N))` and the
ADMM budget is multiplied by 4 (never during a stiffness wave).

**Second-order correction.** The contact rows are linearised with frozen closest points. If the trial violates the
clearance, the true gaps of the trial are measured and the nonlinear error becomes an offset of the linear rows; the
contact problem is solved again with the same factor (direct path: no banded solve at all if the set is unchanged).
At most 2 rounds, then at most 3 sweeps of a position-level clean-up of the remaining violators (averaged Jacobi
projection — order independent — followed by the exact retraction).

## 4. Contact search (O(N + pairs))

* Near pairs (`cd <= cdS = ceil(pi*sT/2)+1`): index loops. Vertex pairs against a table `s_req(cd)`; segment pairs
  first by a 2-dot-product test "closest points are the facing ends" (then it is a vertex pair and is skipped), the
  full segment–segment distance only otherwise. Runs of joints with a turning angle below `0.9/s` are skipped as a
  whole: by the chord–arc bound (`chord >= arc * cos(Theta/2)` for total turning `Theta <= pi`) nothing inside such a
  run can be closer than 1.02 `s_req`. For a thin rope (`s < 1.2 L0`) the skip is off.
* Far pairs (`cd > cdS`, always `s_req = s`): Verlet list of segment pairs within `rcL = min(sT, 1.3 s) + slack +
  1.5 L0 + 0.2 s`, built from a hashed uniform grid of segment midpoints (cell = `rcL + L0`, 27 cells). The cheap
  coordinate prefilter the user asked for is applied there: `|dx|+|dy|+|dz| > sqrt(3) R` means farther than `R`, the
  exact distance is computed only for the survivors. The list is rebuilt when twice the largest displacement since
  the build eats the margin. Each step a pair of the list is skipped without any geometry while
  `d_last - 2 * (path since its last evaluation)` is still above the candidate limit.
* Candidates: pairs with `gap < 2.6 delta` (checked again after the step); the solve gets those that carry a force,
  are within `0.5 delta` (direct path: `0.2 delta`) or were found at the limit by the check of a trial.

## 5. No tunnelling

Every accepted step satisfies `max_i |x_i_new - x_i_old| < 0.49 dmin` (measured on the final trial, after retraction
and clean-up; the trust radius `delta <= 0.36 dmin` makes that the normal case). `dmin` is the smallest distance
between two non-adjacent segments (`cd >= 2`) and between vertices two apart. Take the straight homotopy
`x(tau) = x_old + tau (x_new - x_old)`. A point of a segment is a convex combination of its end points, so it moves by
less than `0.49 dmin`; two points of two non-adjacent segments start at least `dmin` apart, hence stay more than
`0.02 dmin` apart for all `tau`: no two non-adjacent segments meet. Adjacent segments share a vertex and could only
overlap by folding flat, i.e. `x_{i+2}` reaching `x_i`; these two vertices also start `>= dmin` apart. So the
homotopy is an isotopy and the knot type is unchanged. Pairs outside the Verlet list are farther than the list
margin, which is larger than `2 delta`. The clearance of the trial is checked on top (all near pairs, all far
candidates) and the trial is rejected if the thickness falls below `sEff (1 - 5e-4)`.

## 6. Edge equalisation

Input edges may differ (lifts: 0.1..1.35 of the mean, kinks up to 179 degrees). I tried the equal-chord resampling
along the input polyline first (exact chord march, then a relaxation of the arc parameters): on the kinked lifts both
fail to close (the chord march is discontinuous at hairpins, the relaxation oscillates), and cutting a hairpin tip can
change the knot. So equalisation is done by the constraint solve itself, inside the same guarded steps: the rows are
`J D = kappa (1 - |e_i|)` with `kappa` chosen so that the pure equalisation response uses at most `eqRate = 0.7` of
the trust radius (one extra solve with the same factor), the retraction goes to the intermediate lengths. The
perimeter, and with it `L0`, is constant. While edges are unequal the energy test is off (as during swelling), and the
reported `sEff` is capped by the shortest edge (a short edge `l` is, for the reference `clearance`, the pair "ends of
the two neighbouring segments" at arc `L0`: thickness `tauPair(l, L0)`), so G2 holds from the first step.
If the input edges are equal within 1e-6 there is no equalisation phase and `L0 = perimeter/N` exactly (restart).
Measured: the edges are equal (1e-13) well before step 50 on all 16 lifts of the battery, including the thinnest
(`unknot200_s2`, start thickness 2.3e-5 of the target) — that one needs the fast swelling (`swell 0.35`,
`pushK 1`): with the slower first setting (0.2, 0.5) its edge error at step 51 was still 0.66 L0.

## 7. Swelling, tolerance band, rest

* `sEff0 = min(sT, 0.999 tau(input))`, or `sT` at once if `tau >= 0.998 sT` (restart from rest: no jump, no second
  swelling). `tau` is measured with the engine's own pair search (scan radius grows until the tightest pair is in).
* While `sEff < sT` the solve works with `sW = sEff (1 + g)`, `g = min(rate, pushK*delta/sEff)`: pairs below `sW`
  are pushed apart inside the implicit solve (a pair is opened by at most `pushK*delta` per step). After the step the
  reported `sEff` becomes the largest value the trial really satisfies (never decreases, reaches `sTarget` exactly).
  The rate adapts (x0.6 if less than 30 % of the requested growth was realised, x1.5 above 80 %, floor 1e-3).
* `jammed`: `sEff` grew by less than 0.5 % during 80 accepted steps. The verdict is provisional: the rope relaxes at
  that `sEff`, and when it comes to rest swelling is tried again (the relaxed knot may have room); it is final when a
  retry gained less than 1 %. (`rand60` at L/s = 200 is not jammed: it reaches full thickness this way.)
* After swelling the solver holds the middle of the tolerance band: `sW = sEff (1 - accTol/2)`, accepted clearance
  `>= 1 - accTol` (`accTol = 5e-4`), so second-order errors are absorbed without pushing; pairs in the lower half are
  pushed back only when the same step still lowers the energy (otherwise the trial is repeated holding them).
* Rest (`reason 'equilibrium'` or `'jammed'`), thresholds as in the reference check G6: with force-carrying
  contacts `|r|_max <= relTol * max(largest bending force of the shape, Fring)` (`relTol = 4e-4`, the battery asks
  1e-3), without them `|r|_max <= 0.003 Fring` (`Fring = (2 pi/N)^3/L0`):
  1. `r = g + J^T nu - C^T mu` of the step equations — the normal exit (`dt` is at its maximum by then);
  2. a rest certificate, tried when a step struggled or barely moved (at most every 5 steps): the least-squares
     problem of the reference check itself — free tensions (eliminated exactly, cyclic tridiagonal), non-negative
     forces of all contacts within the tolerance band 3e-3 — by accelerated projected gradient; any feasible `mu`
     gives an upper bound of the true residual, so stopping early is safe.
* `done` always comes: if no trial of two consecutive `step()` calls is accepted, or the energy fell by less than 1e-4
  (relative) within 120 steps, or the mean displacement stayed below 1e-4 L0 for 120 steps, the certificate is run
  with a large budget and the run ends as `'equilibrium'`/`'jammed'` or honestly as `'stalled'`.
* After `done`, `step()` returns the same info with `moved = 0` and changes nothing. `setStiffMul` and `setTarget`
  wake the engine (the trust radius is kept); `setTarget(smaller)` sets `sEff = min(sEff, s)` at once. With
  non-uniform stiffness the test "reported sum theta^2 must not grow" is off (the weighted energy is the Lyapunov
  function then).

## 8. Parameters (`opts`, all have defaults)

`cap 0.4`, `capPair 0.36`, `swell 0.35`, `pushK 1`, `eqRate 0.7`, `dt0 1e-2`, `dtMax 1e13`, `slackK 2.6`,
`actK 0.5`, `actKd 0.2`, `admm 6` (doubled up to x8 after an energy rejection with an unconverged contact solve),
`admmTol 2e-3`, `rhoK 10`, `aa 5`, `relax 1.6` (used with `aa 0`), `warm 1`, `mDirect -1` (by cost),
`mDirectBig -1` (by cost), `soc 2`, `proj 3`, `tries 6`, `relTol 4e-4`, `restTolFree 0.003`, `restTol 0.02`
(target of the certificate iteration only), `restGap 3e-3`, `certEvery 5`, `accTol 5e-4`, `geo 1`, `cgeo 0`
(experimental contact rotation stiffness, see 12), `creepTol 1e-4`, `stallWin 120`; `dbg`, `dbgAdmm` print traces
(test use only). `rod.debug()` returns counters (factorisations, solves, list builds, rejections by reason, ...).
`info` carries, besides the SPEC fields, `dFar` (smallest distance between foreign strands, world units), `res`
(last residual in `Fring`), `delta`, `tries`, `rej`, `admm`.

## 9. Complexity

Per step: pair scan O(N*cdS_active + list), one factorisation (600 N flops) per trial (correction rounds reuse it
when the contact set did not change), `k` banded solves (130 N flops each): `k = 1` without contacts, `<= admm`
(6..48) per solve stage on the ADMM path, `contacts + 1` on the direct path. Memory O(N + pairs) (+ `mDirectBig * 3N`
doubles for the direct columns). No allocation in the step loop except when a pair buffer grows or the list is
rebuilt (one `Map` to carry the multipliers over).

## 10. What I measured

All numbers below: final build, Node 22, machine shared with other heavy jobs (load average 4–8 on 4 cores), so
wall-clock is inflated 2–3 times and noisy; step counts are exact and reproducible.

**Seed curves (the curves of `seed/flow2`, `flow3`, N = 96; script `test/out/proto_pd/t_seed.js`)**

| curve | seed steps | pd steps (rejected trials) | result |
|---|---|---|---|
| ellipse 2:1, no contact | 61 | 26 (0) | circle |
| planar figure-eight unknot, no contact | 95 | 60 (0) | circle |
| the same with contact gap, L/s = 60 | 61 | 57 (0) | circle |
| doubly wound ring, L/s = 60 | 108–140 | 108 (0) | circle |
| trefoil, L/s = 60 | 58 (20 accepted) | 18 (2) | E^ = 4.0974 (seed 4.0974) |

**Battery `node test/rodlab/run.js test/rodlab/engines/pd.js` (complete, one sequential run, 295 s)**
Log: `test/out/proto_pd/final_all.log`, JSON: `final_all.json`.

| id | case | pass | steps | sec | E^ | min clear | G6 value | reason |
|---|---|---|---|---|---|---|---|---|
| S1 | circle N=64/256/1024 | ok | 1 | <0.1 | 1 | – | 1e-11 | equilibrium |
| S2 | 8 Fourier modes, N=256 | ok | 11–19 | <0.05 | 1 | – | <=0.003 | equilibrium, no overshoot |
| S3 | ellipse N=128/512/1300 | ok | 32/114/282 | 0.01/0.14/0.85 | 1 | – | 1e-3 | equilibrium |
| S4 | lemgap N=256; dring N=256 | ok | 187; 300 | 0.18; 0.21 | 1 | 0.9997 | 8e-4; 3e-4 | equilibrium (circle) |
| S5 | trefoil L/s=200, N=128/256/512 | ok | 30/53/95 | 0.16/0.31/0.28 | 4.0088/4.0087/4.0086 | 0.9995 | <=2e-4 | equilibrium |
| S5 | trefoil L/s=60, N=128/256/512 | ok | 28/47/81 | 0.11/0.26/0.37 | 4.0970/4.0966/4.0965 | 0.9995 | <=3e-4 | equilibrium |
| S6 | 5 variants of trefoil N=256 | ok | 53 each | 0.3–1.0 | 4.0087 each | 0.9995 | 8e-5 | equilibrium, identical |
| S7 | trefoil / figure8 / cinquefoil / septafoil / rand12 | ok | 113/207/163/134/506 | 0.9/2.0/1.2/1.0/1.8 | 4.0087/6.5688/4.1195/4.5231/4.0087 | 0.9995 | <=5e-4 | equilibrium |
| S7 | rand30 | FAIL G5 | 736 | 9.7 | 31.868 | 0.9995 | 5.1e-4 | equilibrium |
| S7 | rand60 | FAIL stalled, G6 | 1050 | 20 | 146.09 | 0.9995 | 2.4e-3 | stalled |
| S8 | unknot50 s1/s2/s3 | ok | 1412/1250/1871 | 4.1/3.0/4.4 | 1 | 0.9995 | <=1e-3 | circle |
| S8 | unknot100 s1/s2/s3 | ok | 1606/1211/1768 | 4.5/4.9/5.0 | 1 / 6.518 / 1 | 0.9995 | <=1e-3 | circle / not a circle / circle |
| S8 | unknot200 s1/s2/s3 | ok | 3220/4836/4006 | 23/43/25 | 1 | 0.9995 | <=4e-4 | circle |
| S9 | noise 0.3 (trefoil, figure8), saw 0.3, gap 0.0156 s | ok | 69/216/75/175 | <1 | – | 0.9995 | – | equilibrium |
| S10 | stiffness wave x1e4: trefoil; rand30 | ok | 2721; 6987 | 13; 80 | 4.0087; 30.232 | 0.9995 | 5e-4 | equilibrium |
| S11 | ms/step N=260/618/1333/2619 | table ok | – | – | – | – | – | 1.8 / 12.5 / 6.3 / 27 ms |

Battery verdict: failed scenarios `S7:rand30` (G5 only) and `S7:rand60` (stalled, G6); everything else passes,
S8 8/9 circles. G1 (edges 1e-13 after step 50, 0 at rest), G2 (min 0.9995 everywhere), G3 (knot invariant kept in
every run), G4 (no energy increase), G7 (largest idle run 17 steps), G8 hold in all runs.

**Cost** (best of 3, loaded machine; the primary metric is the number of banded operations):

| case | N | ms/step | factorisations/step | banded solves/step |
|---|---|---|---|---|
| ellipse, no contacts | 1300 | 2.0 | 1.02 | 1.0 |
| trefoil lift, whole run | 260 | 2.2 | 1.24 | 15.4 |
| rand30, first 300 steps | 618 | 5.6 | 1.11 | 17.6 |
| unknot200_s1, first 1000 steps | 1333 | 6.3 | 1.03 | 11.5 |

Micro-benchmark of the linear algebra alone (same machine): N=260: factor 0.13 ms, solve 0.06 ms; N=1300: 0.64 and
0.29 ms; N=2600: 1.28 and 0.41 ms — linear in N. The SPEC targets (0.3 ms at N=260, 1.5 ms at N=1300) are met only
without contacts on an idle machine; with contacts the step costs 10–18 banded solves and is 4–18 times over the
target (S11: 1.8 / 12.5 / 6.3 / 27 ms against 0.3 / 0.71 / 1.5 / 3).

Other checks (scripts in `test/out/proto_pd/`): restart from a rest shape rounded to Float32 — 5 steps, largest
vertex move 3.4e-4 L0, no second swelling, `L0` and the rope length unchanged, clearance 0.9996;
`setTarget(x2)` and `setTarget(x0.5)` on the fly — rest again in 27 and 12 steps, knot kept; thin and thick ropes
`s/L0 = 0.12, 0.51, 2.4, 10` (trefoil, N = 120..1000) — rest with E^ = 4.0004..4.035, all checks pass.

## 11. Known weaknesses

* **Cost with contacts.** The ADMM contact solve needs 6–48 banded solves per stage, the direct path one solve per
  contact. This is 4–18 times over the ms/step targets (see S11). The factor itself (600 N flops) is about a third
  of a contact-free step; the bordered treatment of the wrap-around is two thirds of it.
* **Tight knots with hundreds of force-carrying contacts** (rand30, rand60). The end game is not robust: ADMM is not
  accurate enough when the contact forces are thousands of times larger than the residual to be removed, the trust
  radius collapses after energy rejections and the run creeps. The engine then switches to exact contact solves
  (up to `mDirectBig` contacts) and otherwise stops honestly: rand60 ends `stalled` with a residual 2.4 times above
  the G6 limit after 1050 steps; rand30 reaches rest but its last 150 steps show reversing micro-motions (G5:
  reversals on 3.7 % of the path, limit 2 %).
* The model matrix has no contact curvature. The neglected terms are: `-mu * hess(d)` for frozen closest points
  (negative, safe) and the positive rotation stiffness from sliding closest points. An in-band form of the latter
  (`cgeo`) is implemented but switched off: it removed no rejections on rand30 and made cinquefoil stall.
* Compressive edge forces are not in the matrix (only tension), so near buckling the model is too stiff — slow but
  monotone.
* An unknot can end in a contact-held equilibrium that is not a circle (`unknot100_s2`, E^ = 6.52, G6 satisfied):
  this is a property of the frictionless model, the outcome depends on details of the path (with the slower swelling
  setting the same lift became a circle).
* The first accepted step of a restart from Float32 data raises the energy by about 2e-6 relative (the retraction
  of the rounding noise of the edges); not flagged by the battery.
* Near pairs cost O(N * cdS) when the rope is strongly curved everywhere (thick rope, `s/L0 = 26`: cdS = 42); the
  far list grows as (s/L0)^2 per segment. Not optimised (no coarse blocks for thick ropes).
* Step counts of the end game are sensitive to round-off (S6 quick, N=128: 31..42 steps for the relabelled copies;
  identical 53 at N=256).

## 12. Ideas I did not have time for

* Continuous collision detection instead of the bound `0.49 dmin`: thin starts (gap 1e-4 L0) would no longer limit
  the step to 1e-4 L0, the swelling/equalisation phase of the 200-crossing lifts (about 60 steps now) would shrink.
* A cheaper cyclic factorisation (the 8 border rows cost 2/3 of it): e.g. reuse of the factor for two steps with a
  defect correction, or a 3-vertex border with the lambda row of vertex N-2 dropped (it is identically zero).
* Per-contact penalty `rho_a = 1/S_aa` from a local Green's function (near pairs are much stiffer than far pairs),
  and residual balancing across steps.
* A sparse exact contact solve for line contacts (the Schur complement of neighbouring contacts along two parallel
  strands is banded after sorting the contacts along the rope) — would make the tight end games exact at O(pairs).
* The positive contact rotation stiffness done properly (2x2 block per contact through the closest-point
  parameters), with an inertia check of the factor to allow the compressive geometric terms as well.

## 13. Remarks on the lab kit (nothing was edited there)

* G5: the plain index `J` of the SPEC flags smooth motion along arcs (0.21–0.25 in the first 50 steps of every knot
  with consecutive steps aligned to cos >= 0.98). `run.js` already adds the reversal test; `--strict-g5` would fail
  every engine.
* G6: the SPEC text says `kkt <= 0.05`; `run.js` judges `resRel <= 1e-3` with pushing contacts and `resLow <= 0.05`
  without. For a gentle knot (trefoil L/s=200: largest bending force about 3 Fring) the relative rule is 15 times
  stricter than the SPEC text, for tight knots it is far more lenient. The engine follows `run.js`.
* G2 at step 1 with unequal input edges: the reference `clearance` measures arcs as index distance times the mean
  edge, so a short edge of the input alone is a clearance violation (pair of the two neighbouring segments). An
  engine must cap the reported `sEff` by the shortest edge until the edges are equal; the SPEC does not say so.
* S8 `goal200` and S11 depend on wall-clock of a shared machine: with three battery processes in parallel the
  200-crossing runs took 78/98/39 s, sequentially 23/43/25 s.
* Once a battery process (S10 rand30 wave followed by S11) ended with exit code 1 and without the summary lines; I
  could not reproduce it (the same scenarios passed in the next run, engine memory stays at about 70 MB), so it may
  have been killed from outside.
* S6 `steps-diff <= 15 %` is fragile for short runs (quick mode, N=128, 31 vs 37 steps).
