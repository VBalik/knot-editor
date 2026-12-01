#!/usr/bin/env node
// perfbench.js — замер скорости ядра ROD на наборе узлов приложения (время процессора, а не часов: машина может быть занята).
//   node test/rodlab/perfbench.js <engine.js> [--set quick|std|full] [--out f.json] [--base f.json] [--reps k]
// Каждый узел идёт до покоя, считается время процессора, шаги, мс/шаг; для сравнения ядер — конечная Ê, причина конца, зазор и
// тип узла по эталону lab.js (ускорение не должно менять физику: исход и Ê должны совпасть с базой в пределах закрепления ломаной,
// ~3e-4 относительных). --base печатает отношение времени к базовому замеру и расхождения исходов. --reps k — лучшее из k (шум).
// Наборы: quick (≈15 с) — trefoil, figure8, rand12, rand30, unknot100 тонкой нитью; std (≈1.5 мин) — + rand30/rand60 толстой и
// тонкой, monster, unknot200, волна жёсткости на rand30; full (≈4 мин) — + gordian тонкой, perf2600 тонкой.
'use strict';
const fs = require('fs'), path = require('path');
const lab = require('./lab.js');
const DUMPS = path.resolve(__dirname, '../out/rodlab');
const SETS = {
  quick: [['trefoil', 'thin'], ['figure8', 'thin'], ['rand12', 'thin'], ['rand30', 'thin'], ['unknot100_s1', 'thin']],
  std: [['trefoil', 'thin'], ['figure8', 'thin'], ['rand12', 'thin'], ['rand30', 'thin'], ['rand30', 'thick'], ['rand60', 'thin'], ['rand60', 'thick'], ['monster', 'thin'], ['unknot100_s1', 'thin'], ['unknot200_s1', 'thin'], ['rand30', 'thin', 'wave']],
  full: [['trefoil', 'thin'], ['figure8', 'thin'], ['rand12', 'thin'], ['rand30', 'thin'], ['rand30', 'thick'], ['rand60', 'thin'], ['rand60', 'thick'], ['monster', 'thin'], ['unknot100_s1', 'thin'], ['unknot200_s1', 'thin'], ['rand30', 'thin', 'wave'], ['gordian', 'thin'], ['perf2600', 'thin']]
};
function runCase(eng, name, mode, extra) {
  const d = JSON.parse(fs.readFileSync(path.join(DUMPS, name + '.json'), 'utf8')); let s = d.sTarget;
  if (mode === 'thin') s *= Math.max(1, 5 - 4 * (d.crossings || 0) / 100) / 5;
  const x0 = Float64Array.from(d.x), inv0 = lab.knotInvariant(x0), c0 = process.cpuUsage();
  const rod = eng.makeRod({ x: x0, sTarget: s }), N = rod.N; let k = 0, maxMs = 0;
  const one = function () { const t = process.hrtime.bigint(); rod.step(); k++; const ms = Number(process.hrtime.bigint() - t) / 1e6; if (ms > maxMs && k > 10) maxMs = ms; };
  while (!rod.done && k < 60000) one();
  if (extra === 'wave') {       // один обход окна жёсткости ×1e4 (1 вершина за шаг, как Stir приложения), затем покой
    const K = new Float64Array(N), sig = Math.max(1, 0.005 * N), cut = Math.ceil(4 * sig);
    for (let q = 0; q < N; q++) { K.fill(0); for (let dd = -cut; dd <= cut; dd++) K[((q + dd) % N + N) % N] = Math.exp(-dd * dd / (2 * sig * sig)); for (let i = 0; i < N; i++) K[i] = Math.exp(Math.log(1e4) * Math.min(1, K[i])); rod.setStiffMul(K); one(); }
    rod.setStiffMul(null); while (!rod.done && k < 120000) one();
  }
  const sec = process.cpuUsage(c0).user / 1e6, inv = lab.knotInvariant(rod.x), c = lab.clearance(rod.x, rod.sEff);
  return { id: name + ':' + mode + (extra ? ':' + extra : ''), N: N, steps: k, sec: +sec.toFixed(3), msStep: +(1000 * sec / k).toFixed(3), maxStepMs: +maxMs.toFixed(1), reason: rod.reason, E: +lab.normE(rod.x).toFixed(5), clear: +(c.clear !== undefined ? c.clear : c).toFixed(6), invOk: !!inv.ok && lab.sameKnotInvariant(inv0, inv) };
}
function main() {
  const a = process.argv.slice(2), engFile = a.find(function (v) { return !v.startsWith('--') && v.endsWith('.js'); });
  const opt = function (n, d) { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : d; };
  if (!engFile) { console.error('usage: node test/rodlab/perfbench.js <engine.js> [--set quick|std|full] [--out f.json] [--base f.json] [--reps k]'); process.exit(2); }
  const eng = require(path.resolve(engFile)), set = SETS[opt('--set', 'std')], reps = +opt('--reps', 1), base = opt('--base', null) ? JSON.parse(fs.readFileSync(opt('--base'), 'utf8')) : null;
  runCase(eng, 'trefoil', 'thin');      // прогрев JIT
  const rows = []; let tot = 0, totB = 0, bad = 0;
  for (const c of set) {
    let best = null; for (let r = 0; r < reps; r++) { const v = runCase(eng, c[0], c[1], c[2]); if (!best || v.sec < best.sec) best = v; }
    const b = base ? base.rows.find(function (q) { return q.id === best.id; }) : null; let note = '';
    if (b) { best.ratio = +(best.sec / b.sec).toFixed(3); totB += b.sec; if (best.reason !== b.reason) note += ' REASON ' + b.reason + '->' + best.reason; if (Math.abs(best.E - b.E) > 3e-4 * b.E) note += ' E ' + b.E + '->' + best.E; }
    if (!best.invOk) note += ' KNOT TYPE CHANGED'; if (best.clear < 0.999) note += ' CLEARANCE ' + best.clear; if (note) bad++;
    tot += best.sec; rows.push(best);
    console.log(best.id.padEnd(24), 'N', String(best.N).padStart(5), 'steps', String(best.steps).padStart(6), 'sec', best.sec.toFixed(2).padStart(7), 'ms/step', best.msStep.toFixed(2).padStart(7), 'max', String(best.maxStepMs).padStart(6), best.reason.padEnd(11), 'E', String(best.E).padStart(10), b ? 'x' + best.ratio : '', note);
  }
  console.log('TOTAL', tot.toFixed(2), 's' + (base ? '  (base ' + totB.toFixed(2) + ' s, ratio ' + (tot / totB).toFixed(3) + ')' : '') + (bad ? '  DIFFERENCES: ' + bad : ''));
  const outF = opt('--out', null); if (outF) fs.writeFileSync(outF, JSON.stringify({ engine: engFile, node: process.version, total: +tot.toFixed(3), rows: rows }, null, 1));
  process.exit(bad ? 1 : 0);
}
if (require.main === module) main();
module.exports = { runCase, SETS };
