#!/usr/bin/env node
// pearopt.js — серии опытов для подбора параметров Stir 2 («груши») на ядре ROD (стенд методик stirlab.js, без страницы).
// Просьба владельца (2026-12-02): «Прогони тесты на каком-то более простом варианте чем узел Хакена … чтобы оптимизировать параметры
// Stir 2: количество груш, их ширина, амплитуд и скорость (возможно разная для разных груш). Надо найти оптимум который ищет соседние
// низкие потенциалы в окрестностях переходя через потенциальные барьеры».
//
// Мера. Старт — форма ПОКОЯ узла (местный минимум энергии изгиба Ê). Один опыт = один раунд приёма (груши под самоотталкиванием, как
// кнопка Stir 2: случайные точки старта и стороны груш) + возврат к покою (P). Итог опыта — относительное изменение Ê покоя:
// d = E1/E0 − 1. «Перешёл барьер вниз» — d < −tol (tol = 0.5 %), «ушёл вверх» — d > +tol, иначе вернулся в тот же минимум.
// Сводка по набору параметров: доли вниз / вверх / на месте, средний выигрыш gain = mean(max(0, −d)) (программа хранит лучшую
// попытку, поэтому проигрыш раунда стоит только времени), шагов ядра на опыт и выигрыш на 1000 шагов. Тип узла и зазор после
// каждого опыта проверяет эталон (lab.js); опыт со сменой типа узла — ошибка стенда, в сводке считается отдельно.
//
//   node test/rodlab/pearopt.js run <план.json> <доля> <долей>     — посчитать свою долю опытов плана (дописывает <план>.<доля>.jsonl,
//                                                                    уже посчитанные опыты пропускает — прогон можно продолжать)
//   node test/rodlab/pearopt.js report <план.json> [--by knot]     — сводка по наборам параметров (и по узлам)
// План: {"starts":[{"file":"…/rest.json","knot":"k30s2","name":"k30s2_r3"}…], "seeds":[1,2,3],
//        "configs":[{"id":"default","m":"pear","cfg":{"K":4,"w":0.05,"A":10,"v":0.25}}, {"id":"stir1","m":"rwave","cfg":{…}}, …],
//        "base":{…общие поля приёма pear…}, "tol":0.005, "maxSec":300}
// Зерно опыта = f(зерно плана, номер старта): у всех наборов параметров на одном старте одни и те же случайные точки и стороны
// груш (общие случайные числа — разность наборов меньше шумит).
'use strict';
const fs = require('fs'), path = require('path');
const SL = require('./stirlab.js'), lab = require('./lab.js');

function loadPlan(file) { const P = JSON.parse(fs.readFileSync(file, 'utf8')); P.tol = P.tol || 0.005; P.seeds = P.seeds || [1]; P.base = P.base || {}; return P; }
function jobs(P) { const J = []; P.starts.forEach((s, si) => P.configs.forEach((c, ci) => P.seeds.forEach((sd) => J.push({ si, ci, sd, key: s.name + '|' + c.id + '|' + sd })))); return J; }
function outFile(planFile, shard) { return planFile.replace(/\.json$/, '') + '.' + shard + '.jsonl'; }
function readRows(planFile) {
  const dir = path.dirname(planFile), base = path.basename(planFile).replace(/\.json$/, ''), rows = [];
  for (const f of fs.readdirSync(dir)) { if (!f.startsWith(base + '.') || !f.endsWith('.jsonl')) continue; for (const l of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) { if (!l.trim()) continue; try { rows.push(JSON.parse(l)); } catch (e) { /* оборванная строка */ } } }
  return rows;
}

function runOne(P, job) {
  const s = P.starts[job.si], c = P.configs[job.ci];
  const st = SL.loadState(s.file, {}), ctx = SL.makeCtx(st); ctx.maxSec = P.maxSec || 300;
  const k0 = SL.settle(ctx), m0 = SL.measure(ctx); ctx.Erest = m0.E; ctx.steps = 0;
  const seed = (job.sd * 7919 + job.si * 104729 + 17) >>> 0;
  const cfg = Object.assign({}, c.m === 'pear' ? P.base : {}, c.cfg || {});
  if (c.m === 'pear' && cfg.seed === undefined) cfg.seed = seed;
  if (c.m === 'rwave' || c.m === 'wave') { if (cfg.offset === undefined) cfg.offset = lab.mulberry32(seed)(); }
  if (c.m === 'pear' && cfg.K === 0 && !cfg.steps) cfg.steps = Math.ceil((cfg.laps || 1) * ctx.N / (cfg.v || 0.25));   // одно самоотталкивание — столько же шагов, сколько шёл бы ход груш
  let r = {}, err = null; const t0 = process.cpuUsage();
  try { if (c.m !== 'none') r = SL.moves[c.m](ctx, cfg); } catch (e) { err = String(e && e.message || e).slice(0, 200); }
  const m1 = SL.measure(ctx), sec = process.cpuUsage(t0).user / 1e6;
  return { key: job.key, start: s.name, knot: s.knot, cfg: c.id, sd: job.sd, N: ctx.N, E0: +m0.E.toFixed(5), E1: +m1.E.toFixed(5), d: +(m1.E / m0.E - 1).toFixed(5), settle0: k0,
    steps: ctx.steps, drv: r.drvSteps || 0, back: r.back || 0, rej: r.rej || 0, loose: !!r.loose, shift: r.shiftR, Edrv: r.Edrv, extZero: r.extZero || 0, circle: m1.circle, invOk: m1.invOk, cross: m1.cross, clear: m1.clear, sec: +sec.toFixed(1), timedOut: sec > ctx.maxSec, err: err };
}

function run(planFile, shard, n) {
  const P = loadPlan(planFile), J = jobs(P), done = new Set(readRows(planFile).map(r => r.key)), out = outFile(planFile, shard); let cnt = 0;
  for (let i = 0; i < J.length; i++) { if (i % n !== shard || done.has(J[i].key)) continue; const row = runOne(P, J[i]); fs.appendFileSync(out, JSON.stringify(row) + '\n'); cnt++; }
  console.log(JSON.stringify({ shard, of: n, ran: cnt, total: J.length }));
}

function stats(rows, tol) {
  const n = rows.length; if (!n) return null; let down = 0, up = 0, gain = 0, loss = 0, steps = 0, sec = 0, bad = 0, circle = 0, rej = 0, dmin = 0;
  for (const r of rows) { if (!r.invOk || r.err) bad++; if (r.d < -tol) down++; else if (r.d > tol) up++; gain += Math.max(0, -r.d); loss += Math.max(0, r.d); steps += r.steps; sec += r.sec; if (r.circle) circle++; rej += r.rej; if (r.d < dmin) dmin = r.d; }
  const pd = down / n, se = Math.sqrt(Math.max(pd * (1 - pd), 1 / (4 * n)) / n);
  return { n, down: +pd.toFixed(3), se: +se.toFixed(3), up: +(up / n).toFixed(3), same: +(1 - (down + up) / n).toFixed(3), gain: +(100 * gain / n).toFixed(3), loss: +(100 * loss / n).toFixed(3), best: +(100 * dmin).toFixed(2),
    steps: Math.round(steps / n), gainPerK: +(100 * gain / Math.max(1, steps) * 1000).toFixed(4), sec: +(sec / n).toFixed(1), circle, rej: Math.round(rej / n), bad };
}
function report(planFile, byKnot) {
  const P = loadPlan(planFile), rows = readRows(planFile), total = jobs(P).length, out = { plan: path.basename(planFile), rows: rows.length, total, tol: P.tol, configs: [] };
  for (const c of P.configs) { const rs = rows.filter(r => r.cfg === c.id), s = stats(rs, P.tol); if (!s) continue; const e = Object.assign({ id: c.id }, s);
    if (byKnot) { e.knots = {}; for (const k of [...new Set(rs.map(r => r.knot))]) { const q = stats(rs.filter(r => r.knot === k), P.tol); e.knots[k] = { n: q.n, down: q.down, up: q.up, gain: q.gain }; } }
    out.configs.push(e); }
  return out;
}

if (require.main === module) {
  const a = process.argv.slice(2);
  if (a[0] === 'run') run(path.resolve(a[1]), +(a[2] || 0), +(a[3] || 1));
  else if (a[0] === 'report') { const R = report(path.resolve(a[1]), a.includes('--by')); if (a.includes('--json')) console.log(JSON.stringify(R)); else {
      console.log(R.plan + ': ' + R.rows + ' of ' + R.total + ' runs, tol ' + R.tol);
      console.log(['config'.padEnd(26), 'n'.padStart(4), 'down'.padStart(6), '±'.padStart(5), 'up'.padStart(6), 'same'.padStart(6), 'gain%'.padStart(7), 'loss%'.padStart(7), 'best%'.padStart(7), 'steps'.padStart(7), 'gain/1k'.padStart(8), 'sec'.padStart(6), 'bad'.padStart(4)].join(' '));
      for (const c of R.configs) console.log([c.id.padEnd(26), String(c.n).padStart(4), c.down.toFixed(3).padStart(6), c.se.toFixed(3).padStart(5), c.up.toFixed(3).padStart(6), c.same.toFixed(3).padStart(6), c.gain.toFixed(3).padStart(7), c.loss.toFixed(3).padStart(7), c.best.toFixed(2).padStart(7), String(c.steps).padStart(7), c.gainPerK.toFixed(4).padStart(8), c.sec.toFixed(1).padStart(6), String(c.bad).padStart(4)].join(' ')); } }
  else { console.error('usage: node test/rodlab/pearopt.js run <plan.json> <shard> <nshards> | report <plan.json> [--by knot] [--json]'); process.exit(2); }
}
module.exports = { loadPlan, jobs, runOne, readRows, stats, report };
