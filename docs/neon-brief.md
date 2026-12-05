# Briefing for an outside reviewer: escaping local minima when untangling knots

Status of the code described here: branch `v3`, version 5.20 (2026-12-05). The project history and every
measured number are in `PROMPT-v2.md` (Russian, 5000+ lines; read the sections named below, not the whole file).
`CLAUDE.md` is the short project guide (Russian).

**Your role: analyze and propose. Do not edit, create or delete files in this repository.**

## 1. Goal

`index.html` is a single-page web app (three.js r128, no build): the user draws or imports a knot diagram in 2D,
it is lifted into 3D, and a physical thread relaxes it. The project's working hypothesis: *a stiff, slippery,
self-avoiding thread, relaxed by physics plus a "stir" perturbation, always reaches the round circle when the knot
is trivial (an unknot), however entangled the drawing.* For non-trivial knots the goal is the lowest energy shape
found (no topology change is ever allowed).

The hard part is not the descent; it is that dense trivial knots stop in genuine local minima of the bending
energy (interlocked loops held by contacts, a "tensegrity"), and we need perturbations that reliably find a lower
neighbouring minimum without ever letting strands pass through each other.

## 2. Test case: the double Haken unknot

The owner wants ideas tested on the **double Haken knot**: the connected sum of two copies of Haken's Gordian
unknot. It is a trivial knot with **282 crossings**.

- Diagram: `test/fixtures/hard/double_gordian.json` (fields `verts`, `arrows`, `cross`, `pd`; one component, 282
  crossings). Built by `test/doublehk.py` from `test/fixtures/hard/gordian.json` (Regina `ExampleLink.gordian`,
  141 crossings) with spherogram `Link.connected_sum` and an orthogonal layout. The owner's own hand drawing of the
  same knot (photo) is not in the repository (the repo is public); it imports to the same crossing count and det 1.
- Run through the app's real code path (Node, no browser; needs Node 22+ and `cd test && npm ci`):
  - import check: `cd test && HK_FILE=fixtures/hard/double_gordian.json node harness.js pdknot.js`
  - Physics, then Stir until a circle: add `HK_RUN=1 UK_STIR=8 HK_CALM=1`; `HK_SAVE=<json>` keeps the final 3D
    points, `HK_START=<json {verts}>` continues from a saved shape, `HK_TRACE=25` traces a Stir round.
  - The single Haken knot is the same command with `fixtures/hard/gordian.json`.
- Known behaviour (owner's 282-crossing drawing, version 5.09, Thick 1, from `PROMPT-v2.md` §5.09 and §5.10):
  Physics alone stops at rest after ~4200 steps with **477 crossings in projection** (a deep local minimum);
  Stir round + Physics → 41 crossings; second round + Physics → circle. Total **1909 s CPU** on a busy machine
  (N = 1853 vertices). Version 5.06 did not untangle it in 50 minutes. The time is the problem now: minutes, not
  seconds, and the number of rounds is not predictable.
- Single Haken knot (141 crossings, N ≈ 906): Physics rests at Ê ≈ 164–188 with 94–108 crossings. It descends a
  reproducible "ladder" of rest shapes Ê ≈ 173/157/144 → 87 → 67 → 35 → 17.6 → 17.1 → circle (§5.07); one Stir
  round untangles it on 5.09+, 150–340 s CPU.
- Note: the PD fixture was generated for this brief but not yet run through the app (Node is not installed on the
  machine where the brief was written). The first thing worth doing is the import check above.

## 3. Architecture map (all in `index.html` unless stated)

| Part | Where |
|---|---|
| 2D diagram, crossings, over/under | `crossings[]`, `diagramDet()` (~line 1946, exact determinant), image import `_ikRecognizeAt`, `ikApply` |
| Lift 2D → 3D | `liftFromDiagram(rnd)` (~2393): random heights per strand piece; each "try" is a different random lift; the lift is checked to reproduce the diagram |
| Physics engine **ROD** | block between `/*ROD-ENGINE-BEGIN*/` and `/*ROD-ENGINE-END*/` (~2591–4922), source `test/rodlab/engines/rod.js`, spec `test/rodlab/SPEC.md`, notes `test/rodlab/engines/rod.NOTES.md` (§12–17 most useful; §13 "what is not achieved") |
| Attempt loop / series of tries / workers | `rodStep()` (~7336), `attemptFinish()` (~7246); parallel series in Web Workers |
| Stir ("pears") | `STIRDBG` defaults (~6483), `SREP` (~6381), `swMake`, `swApply`, `rodPear`, `swTick`, `swExitFrac`, `stirVerdict`, `stirAutoNext`, `shadowFree` |
| Energy shown to user | Ê = normalized bending energy, 1 on a circle (`normE`) |
| Previous physics (comparison only) | `PHYS=old` in the test harness: soft self-repulsion + L-BFGS + annealing waves (versions ≤ 4.38) |
| Test harness | `test/harness.js` (loads the page in Node), `test/pdknot.js`, `test/unknot.js`, `test/rodlab/stirlab.js` (Stir methods lab), `test/rodlab/run.js` (engine battery), `test/rodlab/perfbench.js` |

## 4. Energy model and dynamics (ROD, since 4.39)

- Closed polyline of N equal edges L0; edge lengths are hard constraints (inextensible).
- **Energy = bending only**: E = Σ θ_i² (turning angle at each vertex, → ∫κ² ds). No torsion, no stretch, no
  friction, no long-range repulsion.
- **Hard exclusion**: centre lines of different parts never closer than s = 3·D (D = drawn thread diameter); for
  points close along the thread the requirement is s·sin(min(a/s, π/2)) (also bounds curvature radius ≥ s/2,
  i.e. thickness in the ropelength sense). Contact force is normal only (strands slide freely).
- The lift is thin; the thread then **swells** from lift thickness to s as fast as contacts allow.
- **Dynamics: overdamped gradient flow** on the constraint manifold. Each step is an implicit Euler step with
  constraints inside the linear solve: `(I/τ + K + K_geo + ρJᵀJ)Δ = f + Jᵀy + Cᵀμ`, `JΔ = r`, `CΔ ≥ −gap`, `μ ≥ 0`.
  τ is chosen adaptively from a trust radius δ (≤ 0.4·L0 and ≤ 0.36 of the smallest distance between
  non-adjacent segments). Near equilibrium it becomes a Newton step; the engine itself declares rest from a
  frictionless equilibrium residual (KKT least squares). Ends: `equilibrium`, `jammed`, `stalled`.
- Linear algebra: banded Cholesky for the cyclic pentadiagonal edge system + 6×6 Schur closure (O(N)); contacts by
  projected PCG on the dual (active set) with cluster or dense preconditioner; then exact length retraction.
  Neighbour search: hash grid + Verlet list with an L1 prefilter `|Δx|+|Δy|+|Δz| ≤ √3·R`.
- **Topology guarantee**: every accepted step moves each vertex < 0.49 of the minimum non-adjacent segment
  distance at step start, and the state is re-scanned. This is what forbids crossing changes; any proposal must
  keep an equivalent certificate.
- Determinism: no randomness or time inside the engine; same input → same trajectory bit for bit.
- API used by Stir: `rod.setExt(F|null)` (external force per vertex; "driven" step: energy check and rest
  detection are off, the exclusion and step certificate stay), `rod.setStiffMul(profile)`, `rod.setTarget(s)`.

## 5. How it escapes local minima today

1. **Tries**: several random lifts of the diagram, best Ê kept. Covers moderate cases (Goeritz unknot 10 crossings:
   circle in 6–8 of 10 lifts).
2. **Stir = "pears"** (5.08–5.10): 4 short windows (width 0.02 of length) slide along the thread at 0.25
   vertex/step, neighbours in opposite directions, evenly spaced, no randomness. Inside a pear, vertices get an
   extra soft self-repulsion `U = (1/N)·Σ L0²/(r² + c²)` (pairs with arc > 8 edges, r < rc, soft core c = 4·s,
   strength 10× the standard). The rest of the thread keeps ordinary physics all the time. A round ends when Ê
   under the force falls to 0.6 of the rest Ê it started from, or the projection ("shadow") on a principal plane
   has no self-crossings, or 6 laps pass; then plain Physics to rest. Rounds repeat automatically while the new rest
   is lower (stop after two failures in a row, max 8 rounds).
3. Observed physics of the escape: under the force Ê first **rises** (164 → 900–1500 on Haken) and the crossing
   count in projection rises (to 150–220), then collapses suddenly (95 → 9 in one lap). The pears are only needed
   in the dense phase; from rest shapes Ê ≤ 67 plain self-repulsion alone finishes the job faster.

## 6. What was tried and did not work (do not re-propose without a new twist)

From `PROMPT-v2.md` §4.15–4.40 and §5.01–5.09, and `stirlab.js` on the Haken rest shape (Ê 164.75, 94 crossings):
- Thickness pulse (swell ×2…×50, then return): frees small stuck unknots (Goeritz, 200-crossing random unknots) but
  Haken only 165 → 158; swells only ×3 and jams.
- Stiffness windows ×10⁴ alone (narrow, wide, many), soft windows ×0.01, random stiffness field, thin thread,
  self-repulsion alone (8 × 1500 steps): Ê 158–177, no untangling. Only the *combination* "slow narrow stiffness wave
  + self-repulsion" or pears works.
- Older physics (≤ 4.38): L-BFGS with H² gradient, annealing profiles, travelling profiles, "breathing", cycles,
  SONO (Pieranski) on top of the lift, saddle escape, hernia ("bulge") moves, Reidemeister moves in 3D, medial-sphere
  flow with exact trajectory certificate (branches v5/v7, archived as tags `archive/v5`, `archive/v7`) — none beat
  the current approach on Haken.
- Random pear placement (replaced by deterministic), Physics probes inside a round, "pears on demand", background
  repulsion of the whole thread: slower or caused stalls.
- Faster pears (> 0.1–0.25 vertex/step) fail on Haken within time limits.

## 7. Constraints

- Never change the knot type: any move must keep a no-crossing certificate (step bound + scan, or equivalent).
- Must run in a browser tab (JS, optionally WebAssembly, Web Workers OK); phone browsers too. No server.
- The engine is deterministic; `test/bench.js` hashes trajectories, so a physics change is a deliberate decision.
- Cost today: dense contact steps are 5–30 ms (Haken under Stir 23–32 ms, ~250–300 banded solves per step); 65–70 %
  of step time is contact linear algebra. Ideas that cut the number of steps or the cost of dense steps both count.
- For non-trivial knots Stir may lead to a higher minimum (best shape is kept); no global optimum is promised.

## 8. Research questions (please rank and answer these)

1. **Energy**: would adding a weak long-range term (Möbius / O'Hara energy, ropelength-type thickness term, tangent-
   point energy) to the *rest* energy, or using it only during Stir, give a landscape with fewer interlocked
   minima? What is the cheapest discrete form compatible with the hard exclusion and the step certificate?
2. **Perturbation design**: what replaces or improves pears — e.g. curvature-targeted kicks at the tightest
   clasps, contact-graph analysis to pick which loop to pull out, "pulling" the arc between two contacts,
   deliberate temporary lengthening (slack) then re-tensioning, localized thickness pulses on the jammed region?
3. **Search strategy**: basin hopping / Monte Carlo with acceptance on rest Ê, parallel tempering across workers,
   population of shapes, minima-hopping with adaptive kick size, using the reproducible energy "ladder" as
   milestones. How to decide when a round is hopeless early?
4. **Saddle search**: dimer / nudged elastic band / gentlest ascent on the constrained manifold to find the
   lowest saddle out of an interlocked minimum. Is it practical at N ≈ 2000 with inequality constraints?
5. **Multiscale**: coarse-to-fine (fewer vertices, thicker thread early, refine later), or a coarse topological
   simplification of the diagram first (Reidemeister / Dynnikov-type monotone simplification) with the 3D lift of
   the simplified diagram as a start. The double Haken is a connected sum — can the two summands be untangled
   independently, or the neck exploited?
6. **Dynamics**: is overdamped flow the right choice for escape, or would inertia (momentum, Langevin noise with a
   certificate) help cross small barriers? Any known results for knot tightening (SONO, KnotPlot, ridgerunner,
   Shonkwiler–Cantarella tight knots) that transfer?
7. **Speed**: the cheapest way to make dense contact steps faster (sparse direct factorization "band + contact
   chords", exact elimination + dense LCP, GPU), and step-count reductions.

## 9. What to return

A ranked list (best expected value first) of 5–10 ideas. For each: the idea in two or three sentences; why it
should work here (refer to specific mechanisms or file/function names above); expected effect on the double Haken
knot (circle yes/no, rough time); risk to the topology guarantee and how to keep a certificate; implementation
effort (S/M/L, which functions change); a minimal experiment to validate it with the existing harness
(`pdknot.js`, `stirlab.js`, `HK_START` rest shapes). Also list ideas you considered and rejected, with one line
each, and any errors you see in the reasoning above.
