// «Насколько груши разрыхляют плотный узел»: заданное число шагов под грушами (расклад без случайности: K груш равномерно по нити, чётные в одну сторону,
// нечётные в другую, скорость одна; правило «по требованию» включено, проб нет), затем чистая P до покоя. Мера — Ê формы покоя после груш (ниже — лучше).
//   node loosen.js <форма.json> '<cfg json>' <шагов> [tag]     итог — строка в loosen.jsonl
'use strict';
const fs = require('fs'), SL = require('../../rodlab/stirlab.js'), lab = require('../../rodlab/lab.js');
const a = process.argv.slice(2), st = SL.loadState(a[0], {}), ctx = SL.makeCtx(st), cfg0 = JSON.parse(a[1] || '{}'), steps = +(a[2] || 8000), tag = a[3] || '';
ctx.maxSec = +(process.env.MAXSEC || 900); SL.settle(ctx); const m0 = SL.measure(ctx); ctx.Erest = m0.E; ctx.steps = 0;
const cfg = Object.assign({ K: 4, w: 0.05, A: 10, v: 0.25, bg: 1, laps: 40, steps, stay: true, exitFrac: 0.12, shadow: true, jam: { d: 1.5, r0: 0.10, r1: 0.03, tau: 200, wait: 100 } }, cfg0);
const t0 = process.cpuUsage(), r = SL.runPear(ctx, cfg), tDrv = process.cpuUsage(t0).user / 1e6, x = ctx.rod.x, Ef = lab.normE(x), Xf = SL.shadowMin(x);
const back = SL.back(ctx), m = SL.measure(ctx), sec = process.cpuUsage(t0).user / 1e6;
const sum = { tag, start: a[0], cfg: cfg0, steps, E0: +m0.E.toFixed(2), drv: r.drvSteps, loose: !!r.loose, Eforce: +Ef.toFixed(1), Xforce: Xf, rho: r.rho, jamMean: r.jamMean, Erest: +m.E.toFixed(2), Xrest: SL.shadowMin(ctx.rod.x), circle: m.circle, backSteps: back, secDrv: +tDrv.toFixed(1), sec: +sec.toFixed(1), invOk: m.invOk, rej: r.rej };
console.log(JSON.stringify(sum)); fs.appendFileSync('loosen.jsonl', JSON.stringify(sum) + '\n');
