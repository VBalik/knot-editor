'use strict';
// bitid.js — bit-identity check of two engine files: "a speed-up must not change the physics" (4.41: engine 4.41 against 4.40).
//   node test/rodlab/bitid.js <engine.js> [--set fast|all|ext|extra] [--only id,id] [--save f.json] [--cmp f.json]
//   Usage: run it on the reference engine with --save ref.json, then on the changed engine with --cmp ref.json.
//   Inputs: test/out/rodlab/*.json (node harness.js rodlab/dump_lifts.js) and, for the driven cases, the Haken knot at rest:
//   ENGINE=test/rodlab/engines/rod.js THIN=1 SAVE=test/out/stir/gordian_thin_rest.json node test/rodlab/stirlab.js test/out/rodlab/gordian.json '[{"m":"rest"}]'
//   PREWARM=1 — call makeRod.prewarm() first (if the engine has it); PREWARM=2 — call it twice.
// Every case: md5 over the bytes of rod.x after EVERY step (trajectory hash), md5 of the final coordinates, step count, end reason,
// engine counters. Two engines are bit-identical on a case when all of that is equal.
// Sets: all = the 11 cases of line B; ext = all + gordian thin 300 steps, unknot200_s1 thin, a mixed setExt/setStiffMul/setTarget
// script, makeRod.prewarm() in the middle of a live run, and instances interleaved step by step (each instance must give exactly
// the bits it gives alone: the fields soloA/soloB of those cases are computed in the same process and compared here).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
// ROOT = the test/ directory of the repository (found upwards from this file, so the tool may be moved, e.g. to test/rodlab/)
const ROOT = (function () { let d = __dirname; for (let k = 0; k < 6; k++) { if (fs.existsSync(path.join(d, 'rodlab', 'stirlab.js'))) return d; d = path.dirname(d); } throw new Error('bitid: test/rodlab/stirlab.js not found above ' + __dirname); })(), DUMPS = ROOT + '/out/rodlab';
const SL = require(ROOT + '/rodlab/stirlab.js');
const a = process.argv.slice(2), engFile = path.resolve(a.find(function (v) { return !v.startsWith('--') && v.endsWith('.js'); }));
const opt = function (n, d) { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : d; };
const eng = require(engFile);
if (process.env.PREWARM) {
  if (typeof eng.makeRod.prewarm === 'function') { const n = +process.env.PREWARM; for (let q = 0; q < n; q++) { const t0 = process.hrtime.bigint(), c0 = process.cpuUsage(); const r = eng.makeRod.prewarm(); console.log('prewarm call', q, 'returned', JSON.stringify(r), 'wall ms', (Number(process.hrtime.bigint() - t0) / 1e6).toFixed(0), 'cpu ms', (process.cpuUsage(c0).user / 1e3).toFixed(0)); } }
  else console.log('prewarm: the engine has none');
}
const SETS = {
  fast: [['trefoil', 'thin'], ['figure8', 'thin'], ['rand30', 'thin'], ['drv', 120], ['inter0', 0]],
  all: [['trefoil', 'thin'], ['figure8', 'thin'], ['rand12', 'thin'], ['rand30', 'thin'], ['rand30', 'thick'], ['rand60', 'thin'], ['unknot100_s1', 'thin'], ['rand30', 'thin', 'wave'], ['drv', 400], ['drvrc', 300], ['target', 0]]
};
SETS.ext = SETS.all.concat([['gordian', 'thin', 'cap300'], ['unknot200_s1', 'thin'], ['mixed', 0], ['premid', 0], ['inter0', 0], ['inter1', 0], ['inter2', 0]]);
SETS.extra = [['perf2600', 'thick', 'cap419']];      // row S11 perf2600 of the battery: the 419 steps that 4.40 makes in its 60 s
function buf(x) { return Buffer.from(x.buffer, x.byteOffset, x.byteLength); }
function load(name, mode) {
  const d = JSON.parse(fs.readFileSync(path.join(DUMPS, name + '.json'), 'utf8')); let s = d.sTarget;
  if (mode === 'thin') s *= Math.max(1, 5 - 4 * (d.crossings || 0) / 100) / 5;
  return { x: Float64Array.from(d.x), s: s };
}
function runKnot(name, mode, extra) {
  const d = load(name, mode), s = d.s;
  const h = crypto.createHash('md5'), c0 = process.cpuUsage();
  const rod = eng.makeRod({ x: d.x, sTarget: s }), N = rod.N; let k = 0;
  const cap = extra && extra.startsWith('cap') ? +extra.slice(3) : 60000;
  const one = function () { rod.step(); k++; h.update(buf(rod.x)); };
  while (!rod.done && k < cap) one();
  if (extra === 'wave') {
    const K = new Float64Array(N), sig = Math.max(1, 0.005 * N), cut = Math.ceil(4 * sig);
    for (let q = 0; q < N; q++) { K.fill(0); for (let dd = -cut; dd <= cut; dd++) K[((q + dd) % N + N) % N] = Math.exp(-dd * dd / (2 * sig * sig)); for (let i = 0; i < N; i++) K[i] = Math.exp(Math.log(1e4) * Math.min(1, K[i])); rod.setStiffMul(K); one(); }
    rod.setStiffMul(null); while (!rod.done && k < 120000) one();
  }
  return fin(rod, k, h, c0);
}
function fin(rod, k, h, c0) {
  const st = rod.stats || {};
  return { steps: k, reason: rod.reason, traj: h.digest('hex'), final: crypto.createHash('md5').update(buf(rod.x)).digest('hex'), sEff: rod.sEff, pcg: st.pcg, pcgI: st.pcgI, cols: st.cols, solves: st.solves, scans: st.scans, lists: st.lists, sec: +(process.cpuUsage(c0).user / 1e6).toFixed(2) };
}
function runDrv(steps, rc, hook) {       // the driven Stir step of test/out/perf/drv.js (stiffness window + self-repulsion on the Haken knot)
  if (!fs.existsSync(ROOT + '/out/stir/gordian_thin_rest.json')) throw new Error('bitid: test/out/stir/gordian_thin_rest.json is missing — see the header of this file for the command that makes it');
  const st = SL.loadState(ROOT + '/out/stir/gordian_thin_rest.json', {}), ctx = SL.makeCtx(st, engFile), c0 = process.cpuUsage();
  const cfg = { amp: 100, core: 4, a0: 8, mul: 1e4, waves: 1, speed: 0.1, width: 0.01, travel: steps * 0.1 / st.N, stay: true }; if (rc) cfg.rc = rc;
  const h = crypto.createHash('md5'), rod = ctx.rod, step0 = rod.step; let k = 0;
  rod.step = function () { const i = step0(); k++; h.update(buf(rod.x)); if (hook) hook(k); return i; };
  SL.runRepel(ctx, cfg, true);
  // … and the free relaxation after the drive is taken off (a bounded number of steps)
  rod.setExt(null); rod.setStiffMul(null); for (let q = 0; q < 60 && !rod.done; q++) rod.step();
  return fin(rod, k, h, c0);
}
function runTarget() {             // setTarget up and down in mid-run + restart from a rest state (the "fresh" branch of step())
  const d = JSON.parse(fs.readFileSync(path.join(DUMPS, 'figure8.json'), 'utf8'));
  const h = crypto.createHash('md5'), c0 = process.cpuUsage();
  let rod = eng.makeRod({ x: Float64Array.from(d.x), sTarget: d.sTarget }); let k = 0;
  const one = function () { rod.step(); k++; h.update(buf(rod.x)); };
  for (let q = 0; q < 30 && !rod.done; q++) one();
  rod.setTarget(d.sTarget * 0.6); for (let q = 0; q < 40 && !rod.done; q++) one();
  rod.setTarget(d.sTarget * 1.4); while (!rod.done && k < 20000) one();
  const x1 = Float64Array.from(rod.x), s1 = rod.sTarget;
  rod = eng.makeRod({ x: x1, sTarget: s1 }); while (!rod.done && k < 40000) one();
  rod = eng.makeRod({ x: x1, sTarget: s1 * 4 }); while (!rod.done && k < 60000) one();     // does not fit → jammed
  return fin(rod, k, h, c0);
}
// a script that mixes every setter: external force (recomputed every step from rod.x), a travelling stiffness window, the target
// up and down while driven, bad arguments (must throw and change nothing), setExt(null) twice, back to the target, to rest
function runMixed() {
  const d = load('rand30', 'thin'), s = d.s, h = crypto.createHash('md5'), c0 = process.cpuUsage();
  const rod = eng.makeRod({ x: d.x, sTarget: s }), N = rod.N, L0 = rod.L0; let k = 0; const notes = [];
  const one = function () { const i = rod.step(); k++; h.update(buf(rod.x)); h.update(String(i.rejected) + ':' + String(i.moved)); };
  const F = new Float64Array(3 * N), K = new Float64Array(N), cen = [0];
  const force = function (amp) { SL.repelForce(rod.x, N, L0, 4 * s, 8, amp, F); rod.setExt(F); };
  const win = function (q, mul) { cen[0] = q; SL.waveProfile(K, N, cen, Math.max(1.5, 0.01 * N), mul); rod.setStiffMul(K); };
  const bad = function (f) { try { f(); notes.push('no throw'); } catch (e) { notes.push('throws'); } };
  for (let q = 0; q < 40 && !rod.done; q++) one();
  for (let q = 0; q < 40; q++) { win(100 + 0.5 * q, 1e4); force(50); if (q === 20) rod.setTarget(s * 1.3); one(); }
  bad(function () { rod.setExt(new Float64Array(3 * N - 3)); }); bad(function () { const G = Float64Array.from(F); G[7] = NaN; rod.setExt(G); }); bad(function () { rod.setExt('abc'); }); bad(function () { rod.setTarget(-1); });
  for (let q = 0; q < 10; q++) one();                       // the same force and window stay on
  rod.setExt(null); rod.setExt(null); for (let q = 0; q < 8; q++) one();      // window still on, no force
  rod.setStiffMul(null); for (let q = 0; q < 25 && !rod.done; q++) one();
  rod.setTarget(s * 0.8); for (let q = 0; q < 30 && !rod.done; q++) one();
  for (let q = 0; q < 20; q++) { force(200); one(); }       // force without a window
  win(300, 1e-2); rod.setStiffMul(K); rod.setStiffMul(K); for (let q = 0; q < 12; q++) one();      // a soft window, set twice, under the stale force
  rod.setExt(null); rod.setStiffMul(null); rod.setTarget(s); while (!rod.done && k < 20000) one();
  const r = fin(rod, k, h, c0); r.notes = notes.join(','); return r;
}
// makeRod.prewarm() in the middle of a live run (engines without it: the plain run) — must not disturb the live instance
function runPreMid() {
  const d = load('rand12', 'thin'), h = crypto.createHash('md5'), c0 = process.cpuUsage();
  const rod = eng.makeRod({ x: d.x, sTarget: d.s }); let k = 0;
  const one = function () { rod.step(); k++; h.update(buf(rod.x)); };
  for (let q = 0; q < 25 && !rod.done; q++) one();
  if (typeof eng.makeRod.prewarm === 'function') eng.makeRod.prewarm();
  while (!rod.done && k < 60000) one();
  return fin(rod, k, h, c0);
}
// two instances, alone and then interleaved step by step
function runInter(A, B, capA, capB) {
  const c0 = process.cpuUsage();
  const solo = function (d, cap) { const h = crypto.createHash('md5'), rod = eng.makeRod({ x: Float64Array.from(d.x), sTarget: d.s }); let k = 0; while (!rod.done && k < cap) { rod.step(); k++; h.update(buf(rod.x)); } return { k: k, h: h.digest('hex'), reason: rod.reason }; };
  const sA = solo(A, capA), sB = solo(B, capB);
  const hA = crypto.createHash('md5'), hB = crypto.createHash('md5'), rA = eng.makeRod({ x: Float64Array.from(A.x), sTarget: A.s }), rB = eng.makeRod({ x: Float64Array.from(B.x), sTarget: B.s }); let kA = 0, kB = 0;
  while ((!rA.done && kA < capA) || (!rB.done && kB < capB)) {
    if (!rA.done && kA < capA) { rA.step(); kA++; hA.update(buf(rA.x)); }
    if (!rB.done && kB < capB) { rB.step(); kB++; hB.update(buf(rB.x)); }
  }
  const tA = hA.digest('hex'), tB = hB.digest('hex'), st = rB.stats || {};
  return { steps: kA + kB, reason: rA.reason + '/' + rB.reason, traj: tA + tB, final: crypto.createHash('md5').update(buf(rA.x)).update(buf(rB.x)).digest('hex'), sEff: rA.sEff + rB.sEff, pcg: st.pcg, pcgI: st.pcgI, cols: st.cols, solves: st.solves, scans: st.scans, lists: st.lists,
    alone: tA === sA.h && tB === sB.h && kA === sA.k && kB === sB.k, sec: +(process.cpuUsage(c0).user / 1e6).toFixed(2) };
}
// the driven Stir instance with other instances stepped between its steps: one step of unknot100 after every driven step, and a
// whole trefoil run (construction to rest) nested after driven step 30
function runInter2() {
  const c0 = process.cpuUsage(), U = load('unknot100_s1', 'thin'), T = load('trefoil', 'thin'), n = 60;
  const soloD = runDrv(n, 8, null);
  const soloU = (function () { const h = crypto.createHash('md5'), rod = eng.makeRod({ x: Float64Array.from(U.x), sTarget: U.s }); for (let q = 0; q < n; q++) { rod.step(); h.update(buf(rod.x)); } return h.digest('hex'); })();
  const soloT = (function () { const h = crypto.createHash('md5'), rod = eng.makeRod({ x: Float64Array.from(T.x), sTarget: T.s }); let k = 0; while (!rod.done && k < 5000) { rod.step(); k++; h.update(buf(rod.x)); } return h.digest('hex') + k; })();
  const hU = crypto.createHash('md5'), rU = eng.makeRod({ x: Float64Array.from(U.x), sTarget: U.s }); let tT = '';
  const D = runDrv(n, 8, function (k) {
    if (k <= n) { rU.step(); hU.update(buf(rU.x)); }
    if (k === 30) { const h = crypto.createHash('md5'), rod = eng.makeRod({ x: Float64Array.from(T.x), sTarget: T.s }); let q = 0; while (!rod.done && q < 5000) { rod.step(); q++; h.update(buf(rod.x)); } tT = h.digest('hex') + q; }
  });
  const tU = hU.digest('hex');
  D.traj = D.traj + tU + tT; D.alone = D.traj === soloD.traj + soloU + soloT; D.sec = +(process.cpuUsage(c0).user / 1e6).toFixed(2);
  return D;
}
function runCase(c) {
  switch (c[0]) {
    case 'drv': return runDrv(c[1], 0, null);
    case 'drvrc': return runDrv(c[1], 8, null);
    case 'target': return runTarget();
    case 'mixed': return runMixed();
    case 'premid': return runPreMid();
    case 'inter0': return runInter(load('trefoil', 'thin'), load('figure8', 'thin'), 5000, 5000);
    case 'inter1': return runInter(load('rand30', 'thin'), load('rand60', 'thin'), 250, 150);
    case 'inter2': return runInter2();
    default: return runKnot(c[0], c[1], c[2]);
  }
}
let set = SETS[opt('--set', 'fast')]; const only = opt('--only', null), res = {}; let tot = 0;
if (only) { const want = only.split(','); set = SETS.ext.concat(SETS.extra).filter(function (c) { return want.indexOf(c.join(':')) >= 0; }); }
for (const c of set) { const id = c.join(':'), r = runCase(c); res[id] = r; tot += r.sec; }
const cmpF = opt('--cmp', null); let bad = 0;
const FIELDS = ['steps', 'reason', 'traj', 'final', 'sEff', 'pcg', 'pcgI', 'cols', 'solves', 'scans', 'lists', 'notes'];
if (cmpF) {
  const B = JSON.parse(fs.readFileSync(cmpF, 'utf8'));
  for (const id in res) {
    const r = res[id], b = B[id]; if (!b) { console.log(id.padEnd(24), 'NO BASE'); bad++; continue; }
    const diff = []; for (const f of FIELDS) if (r[f] !== b[f]) diff.push(f + ' ' + b[f] + ' -> ' + r[f]);
    if (r.alone === false) diff.push('INTERLEAVED INSTANCES DIFFER FROM THE SAME INSTANCES ALONE');
    if (diff.length) bad++;
    console.log(id.padEnd(24), 'steps', String(r.steps).padStart(5), String(r.reason).padEnd(11), r.final.slice(0, 12), diff.length ? 'DIFFERENT: ' + diff.join('; ') : 'IDENTICAL', ' cpu', r.sec.toFixed(2), 's (base ' + b.sec.toFixed(2) + ', x' + (r.sec / b.sec).toFixed(2) + ')');
  }
  console.log(bad ? 'BIT IDENTITY BROKEN in ' + bad + ' case(s)' : 'ALL ' + Object.keys(res).length + ' CASES BIT-IDENTICAL', ' total cpu', tot.toFixed(2), 's');
} else for (const id in res) { if (res[id].alone === false) { bad++; console.log(id, 'INTERLEAVED INSTANCES DIFFER FROM THE SAME INSTANCES ALONE'); } console.log(id.padEnd(24), JSON.stringify(res[id])); }
const sv = opt('--save', null); if (sv) fs.writeFileSync(sv, JSON.stringify(res, null, 1));
process.exit(bad ? 1 : 0);
