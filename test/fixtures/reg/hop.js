// hop.js — «выход из локального минимума Ê и поиск соседнего, более низкого» (лаборатория, ядро ROD напрямую).
// Форма покоя узла → циклы: фазы под силой (груши и/или одно самоотталкивание) → чистая P до покоя → Ê нового покоя.
// Мера: секунды процессора (и шаги) до первого покоя ниже исходного, лестница Ê покоя по времени, время до кольца.
//   node hop.js <форма.json {verts|x}> '<cfg json>' [tag]            итог — одна строка JSON в stdout и в hop.jsonl (HOP_OUT)
// cfg: ratio   — L/s (1000/Thick.; по умолчанию 1000 = Thick. 1)
//      seq     — фазы одного цикла, массив настроек приёма pear (stirlab.runPear): {K,A,w,v,Z,bg,steps,jam,jamStop,mix,…}
//      settle  — 'calm' (как в браузере: сторож замирания win 150 / x 0.03 / kkt 1.5) | 'rest' (строгий покой ядра)
//      cycles  — предел циклов; budget — предел секунд процессора; low — доля: «ниже» значит Ê < low·Ê прошлого лучшего (0.97)
//      stopLower — кончить на первом покое ниже исходного (замер «время до соседнего минимума»)
//      shift   — сдвиг раскладки груш между циклами, доля N (по умолчанию 0: груши идут дальше со своих мест)
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../../..'), SL = require(path.join(ROOT, 'rodlab/stirlab.js')), lab = require(path.join(ROOT, 'rodlab/lab.js'));
const a = process.argv.slice(2), cfg = JSON.parse(a[1] || '{}'), tag = a[2] || '';
const st = SL.loadState(a[0], cfg.ratio ? { ratio: cfg.ratio } : cfg.thin ? { thin: true } : {}), ctx = SL.makeCtx(st);      // ratio — L/s явно; thin — лифт стенда (sTarget при Thick. 5) к толщине приложения по числу пересечений; иначе sTarget из файла (формы {verts} — L/1000)
ctx.maxSec = cfg.budget || 600;
const N = ctx.N, CALM = Object.assign({ win: 150, every: 10, x: 0.03, kkt: 1.5 }, cfg.calm || {});
function radius(x) { let cx = 0, cy = 0, cz = 0, m = 0; for (let i = 0; i < N; i++) { cx += x[3 * i]; cy += x[3 * i + 1]; cz += x[3 * i + 2]; } cx /= N; cy /= N; cz /= N; for (let i = 0; i < N; i++) { const q = Math.hypot(x[3 * i] - cx, x[3 * i + 1] - cy, x[3 * i + 2] - cz); if (q > m) m = q; } return m; }
function cpu() { return process.cpuUsage(ctx.cpu0).user / 1e6; }
// чистая P: до строгого покоя ядра либо до срабатывания сторожа замирания (порт calmCheck страницы); возвращает {steps, why}
function settleP(mode) {
  const rod = ctx.rod; if (rod.setExt) rod.setExt(null); rod.setStiffMul(null); rod.setTarget(ctx.s);
  const need = Math.round(CALM.win / CALM.every), cap = need + 1, ring = []; for (let q = 0; q < cap; q++) ring.push(new Float64Array(3 * N));
  let k = 0, sk = 0, kktN = -1, kktStep = -1e9, why = 'rest';
  while (!rod.done && k < 40000 && cpu() < ctx.maxSec) {
    const info = rod.step(); k++;
    if (k % 10 === 0 && lab.normE(rod.x) < 1.02) { why = 'circle'; break; }
    if (mode !== 'calm' || rod.sEff < rod.sTarget) continue;
    const kn = rod.stats ? rod.stats.kkts : -1; if (kn !== kktN) { kktN = kn; kktStep = k; }
    if (k % CALM.every !== 0) continue;
    const cur = ring[sk % cap]; cur.set(rod.x); const q = sk++; if (q < need) continue;
    const old = ring[(q - need) % cap]; let m = 0; for (let i = 0; i < 3 * N; i += 3) { const dx = cur[i] - old[i], dy = cur[i + 1] - old[i + 1], dz = cur[i + 2] - old[i + 2], d = dx * dx + dy * dy + dz * dz; if (d > m) m = d; }
    if (Math.sqrt(m) / Math.max(1e-12, radius(rod.x)) < CALM.x && info && info.kkt <= CALM.kkt && k - kktStep <= 2 * CALM.every + 8) { why = 'calm'; break; }
  }
  if (k >= 40000) why = 'cap'; if (cpu() >= ctx.maxSec) why = 'budget';
  ctx.steps += k; ctx.Erest = lab.normE(rod.x); return { steps: k, why };
}
const t00 = cpu(), s0 = settleP(cfg.settle || 'calm'), E0 = lab.normE(ctx.rod.x), X0 = SL.shadowMin(ctx.rod.x), tStart = cpu();
ctx.Erest = E0;
if (cfg.save) fs.writeFileSync(cfg.save, JSON.stringify({ name: st.name, x: Array.from(ctx.rod.x), sTarget: ctx.s, E: E0, X: X0, N }));      // форма покоя — старт следующих опытов
const low = cfg.low || 0.97, seq = cfg.seq || [{ K: 4, A: 10, w: 0.02, v: 0.25, bg: 1, steps: 2000 }];
const ENG = require(path.join(ROOT, 'rodlab/engines/rod.js')); let bestX = Float64Array.from(ctx.rod.x), backs = 0;      // rollback: раунд, кончившийся покоем не ниже лучшего, откатывается к лучшей форме (груши при этом идут дальше со своих мест — раскладка другая)
const rows = []; let best = E0, tLower = null, stepsLower = null, drvAll = 0, pAll = 0, circle = false, nLower = 0, stopWhy = 'cycles';
for (let c = 0; c < (cfg.cycles === undefined ? 40 : cfg.cycles); c++) {
  let drv = 0, Ef = NaN, Xf = NaN, ph = [];
  for (const p of seq) {
    const pc = Object.assign({ stay: true, laps: 1e6, shadow: true, exitFrac: 0 }, p); if (cfg.shift) pc.offset = (pc.offset || 0) + c * cfg.shift;
    if (cfg.restart) { ctx.pearStep = 0; const g = 0.6180339887 * c; pc.offset = (pc.offset || 0) + (g - Math.floor(g)) / (pc.K || 4); }      // как в странице 5.09: каждый раунд груши встают заново в k·N/K, раскладка сдвинута на долю шага между грушами по номеру раунда
    const tp = cpu(), r = SL.runPear(ctx, pc); drv += r.drvSteps + (r.freeSteps || 0);
    ph.push({ n: r.drvSteps, sec: +(cpu() - tp).toFixed(1), loose: r.loose ? 1 : 0, jam: r.jamMean, rho: r.rho, jamStopped: r.jamStopped ? 1 : 0, probes: r.probes, free: r.freeSteps, rej: r.rej, extLow: r.extLow, Edrv: r.Edrv, trace: r.trace });
    if (r.loose) break;
  }
  Ef = +lab.normE(ctx.rod.x).toFixed(1); Xf = SL.shadowMin(ctx.rod.x);
  const tk = cpu(), sp = settleP(cfg.settle || 'calm'), E = lab.normE(ctx.rod.x), X = SL.shadowMin(ctx.rod.x), t = cpu();
  drvAll += drv; pAll += sp.steps; circle = E < 1.02;
  const lower = E < low * best;
  rows.push({ c, t: +(t - tStart).toFixed(1), drv, Ef, Xf, p: sp.steps, pSec: +(t - tk).toFixed(1), pWhy: sp.why, E: +E.toFixed(2), X, lower: lower ? 1 : 0, ph });
  if (lower) { nLower++; if (tLower === null) { tLower = +(t - tStart).toFixed(1); stepsLower = drvAll + pAll; } best = E; bestX = Float64Array.from(ctx.rod.x); }
  else if (cfg.rollback && !circle && sp.why !== 'budget') { ctx.rod = ENG.makeRod({ x: Float64Array.from(bestX), sTarget: ctx.s }); ctx.Erest = best; backs++; rows[rows.length - 1].back = 1; }
  if (process.env.HOP_VERBOSE) console.error(tag, JSON.stringify(rows[rows.length - 1]));
  if (circle) { stopWhy = 'circle'; break; }
  if (cfg.stopLower && tLower !== null) { stopWhy = 'lower'; break; }
  if (t >= ctx.maxSec) { stopWhy = 'budget'; break; }
}
const m = SL.measure(ctx);
const sum = { tag, start: path.basename(a[0]), N, ratio: +(ctx.per / ctx.s).toFixed(1), cfg, E0: +E0.toFixed(2), X0, settle0: s0, tLower, stepsLower, nLower, Ebest: +best.toFixed(2), backs, Eend: +lab.normE(ctx.rod.x).toFixed(2), circle, tEnd: +(cpu() - tStart).toFixed(1), drv: drvAll, p: pAll, cycles: rows.length, stopWhy, invOk: m.invOk, ladder: rows.map(r => [r.t, r.E]), rows };
console.log(JSON.stringify(sum));
fs.appendFileSync(process.env.HOP_OUT || path.join(__dirname, 'hop.jsonl'), JSON.stringify(sum) + '\n');
