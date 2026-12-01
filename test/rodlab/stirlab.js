#!/usr/bin/env node
// stirlab.js — лаборатория методик Stir на ядре ROD (общий судья для сравнения приёмов «расшевелить застрявший узел»).
// Все приёмы работают только через API ядра (setTarget, setStiffMul, step), поэтому тип узла и запрет 3×D держит само ядро;
// судья всё равно проверяет инвариант узла и зазор эталоном lab.js после каждого приёма.
//
//   node test/rodlab/stirlab.js <форма.json> '<программа json>'
//     форма: лифт test/out/rodlab/*.json {x, sTarget, crossings}, форма приложения {verts:[[x,y,z]…], ratio} или сохранённая этой
//     программой {x, sTarget}.
//     программа: массив приёмов [{"m":"pulse","top":16}, {"m":"wave","mul":1e4}, …]; {"repeat":k,"do":[…]} — повторить k раз
//     (останавливается на окружности).
//   окружение: THIN=1 — толщина приложения (sTarget·w/5, w = max(1, 5 − 4·C/100)); RATIO=n — sTarget = L/n; ENGINE=<путь к ядру>;
//     START=asis — не приводить к покою перед программой; SAVE=<файл> — конечная форма; MAXSEC=<сек> — предел времени процессора
//     на всю программу; QUIET=1 — только итог.
//
// Приёмы (каждый начинается из покоя при заданной толщине и кончается покоем при ней же, множители жёсткости сняты):
//   rest      — довести до покоя (P). {max}
//   pulse     — импульс толщины: набухнуть к L/top, пока набухание идёт охотно, вернуться. {top=16, gain=0.02, win=25, cap}
//   thin      — «тонкая нить»: s·k на время, покой там (или steps шагов), вернуться. {k=0.2, steps}
//   wave      — бегущие окна жёсткости: {mul=1e4, width=0.01 (доля N, сигма гауссова окна), waves=1, speed=0.1 (вершин/шаг),
//               travel=1/waves (доля N, которую проходит каждое окно), dir=1}; mul < 1 — мягкое окно.
//   disorder  — случайное гладкое поле жёсткости mul^u(i), u ∈ [0,1], перемешивается каждые period шагов. {mul=100, corr=0.03,
//               period=40, rounds=10, seed=1}
//   breathe   — «дыхание» толщины: k циклов s → s·up → s без ожидания покоя наверху. {up=2, hold=30, k=3}
//   pulsewave — окна жёсткости на набухшей нити: набухнуть как в pulse (до top), там прогнать wave, вернуться. {top, +поля wave}
// Модуль: require('./stirlab.js') → {loadState, makeCtx, moves, measure, runProgram}.
'use strict';
const fs = require('fs');
const path = require('path');
const lab = require('./lab.js');

function loadState(file, opt) {
  const J = JSON.parse(fs.readFileSync(file, 'utf8')); let x, s = J.sTarget;
  if (J.x) x = Float64Array.from(J.x);
  else if (J.verts) { const V = J.verts; x = new Float64Array(3 * V.length); V.forEach(function (v, i) { x[3 * i] = v[0]; x[3 * i + 1] = v[1]; x[3 * i + 2] = v[2]; }); }
  else throw new Error('stirlab: unknown state format: ' + file);
  const N = x.length / 3; let per = 0;
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; per += Math.hypot(x[3 * j] - x[3 * i], x[3 * j + 1] - x[3 * i + 1], x[3 * j + 2] - x[3 * i + 2]); }
  if (opt && opt.ratio) s = per / opt.ratio;
  else if (!s) s = per / (J.ratio || 1000);
  else if (opt && opt.thin) { const C = J.crossings || 0; s *= Math.max(1, 5 - 4 * C / 100) / 5; }
  return { name: path.basename(file, '.json'), x: x, s: s, N: N, per: per };
}

function makeCtx(st, engPath) {
  const eng = require(engPath ? path.resolve(engPath) : path.join(__dirname, 'engines/rod.js'));
  const rod = eng.makeRod({ x: st.x, sTarget: st.s });
  return { rod: rod, s: st.s, per: st.per, N: st.N, name: st.name, inv0: lab.knotInvariant(st.x), steps: 0, cpu0: process.cpuUsage(), maxSec: Infinity, rows: [] };
}
function cpuSec(ctx) { return process.cpuUsage(ctx.cpu0).user / 1e6; }
function out(ctx) { return cpuSec(ctx) > ctx.maxSec; }
function isCircle(x) { return lab.normE(x) < 1.02; }

function measure(ctx) {
  const x = ctx.rod.x, inv = lab.knotInvariant(x), c = lab.clearance(x, ctx.rod.sEff);
  const N = ctx.N; let cx = 0, cy = 0, cz = 0, r2 = 0;
  for (let i = 0; i < N; i++) { cx += x[3 * i]; cy += x[3 * i + 1]; cz += x[3 * i + 2]; } cx /= N; cy /= N; cz /= N;
  for (let i = 0; i < N; i++) r2 += (x[3 * i] - cx) * (x[3 * i] - cx) + (x[3 * i + 1] - cy) * (x[3 * i + 1] - cy) + (x[3 * i + 2] - cz) * (x[3 * i + 2] - cz);
  const size = +(Math.sqrt(r2 / N) / (ctx.per / (2 * Math.PI))).toFixed(3);      // радиус инерции в долях радиуса окружности той же длины
  return { E: +lab.normE(x).toFixed(4), cross: inv.crossings, size: size, invOk: !!inv.ok && lab.sameKnotInvariant(ctx.inv0, inv), clear: +(c.clear !== undefined ? c.clear : c).toFixed(6), circle: isCircle(x), reason: ctx.rod.reason || '' };
}

// довести до покоя; возвращает число шагов
function settle(ctx, max) {
  const rod = ctx.rod; let k = 0; const cap = max || 30000;
  while (!rod.done && k < cap && !out(ctx)) { rod.step(); k++; }
  ctx.steps += k; return k;
}
// набухание к L/top, пока идёт охотно; возвращает {steps, why}
function swellUp(ctx, cfg) {
  const rod = ctx.rod, top = cfg.top || 16, gain = cfg.gain === undefined ? 0.02 : cfg.gain, win = cfg.win || 25, cap = cfg.cap || Math.max(400, ctx.N);
  if (!(ctx.per / top > rod.sEff * 1.001)) return { steps: 0, why: 'already thick' };
  rod.setTarget(ctx.per / top);
  let k = 0, why = ''; const ring = [rod.sEff];
  while (k < cap && !out(ctx)) {
    rod.step(); k++; ring.push(rod.sEff);
    if (k % 10 === 0 && isCircle(rod.x)) { why = 'circle'; break; }
    if (rod.done) { why = rod.reason; break; }
    if (k >= win && ring[k] < ring[k - win] * (1 + gain)) { why = 'creep'; break; }
  }
  ctx.steps += k; return { steps: k, why: why || 'cap', fit: +(ctx.per / rod.sEff).toFixed(1) };
}
function back(ctx) { if (ctx.rod.setExt) ctx.rod.setExt(null); ctx.rod.setStiffMul(null); ctx.rod.setTarget(ctx.s); const k = settle(ctx); ctx.Erest = lab.normE(ctx.rod.x); return k; }

// самоотталкивание нити (переделанный приём прежней физики): U = (1/N)·Σ по парам вершин с дугой > a0 от L0²/(r² + c²);
// сила в единицах ядра (внутренняя сила изгиба там −L0²/2·∇Σθ²): F = amp·(L0²/2)·(−∇U). Мягкое ядро c ~ s: вблизи контакта
// сила гладкая (контакт держит само ядро), вдали — дальнодействие 1/r³, которое раздвигает клубок.
function repelForce(x, N, L0, c, a0, amp, F) {
  F.fill(0); const c2 = c * c, w = amp * L0 * L0 * L0 * L0 / N;
  for (let i = 0; i < N; i++) {
    const xi = x[3 * i], yi = x[3 * i + 1], zi = x[3 * i + 2]; let fx = 0, fy = 0, fz = 0;
    for (let j = i + a0 + 1; j < N; j++) {
      if (N - (j - i) <= a0) break;
      const dx = xi - x[3 * j], dy = yi - x[3 * j + 1], dz = zi - x[3 * j + 2], q = dx * dx + dy * dy + dz * dz + c2, g = w / (q * q);
      fx += g * dx; fy += g * dy; fz += g * dz; F[3 * j] -= g * dx; F[3 * j + 1] -= g * dy; F[3 * j + 2] -= g * dz;
    }
    F[3 * i] += fx; F[3 * i + 1] += fy; F[3 * i + 2] += fz;
  }
}
// То же с радиусом действия rc: пары дальше rc не считаются. Отсев — идея пользователя: сумма модулей разностей координат
// больше √3·R ⇒ расстояние заведомо больше R (точное расстояние не вычисляется). Список пар в радиусе rc + skin строится
// раз в несколько шагов (пока вершины не сдвинулись в сумме на skin/2), сила считается только по списку.
function repelListBuild(x, N, R, a0, P) {
  const RL1 = Math.sqrt(3) * R, R2 = R * R; let n = 0, cap = P.ij.length >> 1;
  for (let i = 0; i < N; i++) {
    const xi = x[3 * i], yi = x[3 * i + 1], zi = x[3 * i + 2];
    for (let j = i + a0 + 1; j < N; j++) {
      if (N - (j - i) <= a0) break;
      let dx = xi - x[3 * j], dy = yi - x[3 * j + 1], dz = zi - x[3 * j + 2];
      if ((dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy) + (dz < 0 ? -dz : dz) > RL1) continue;      // дешёвый отсев
      if (dx * dx + dy * dy + dz * dz > R2) continue;
      if (n === cap) { const nw = new Int32Array(4 * cap); nw.set(P.ij); P.ij = nw; cap *= 2; }
      P.ij[2 * n] = i; P.ij[2 * n + 1] = j; n++;
    }
  }
  P.n = n; P.builds++; return n;
}
function repelForceList(x, N, L0, c, rc, amp, F, P) {
  F.fill(0); const c2 = c * c, rc2 = rc * rc, w = amp * L0 * L0 * L0 * L0 / N, ij = P.ij;
  for (let q = 0, n = P.n; q < n; q++) {
    const i = ij[2 * q], j = ij[2 * q + 1], dx = x[3 * i] - x[3 * j], dy = x[3 * i + 1] - x[3 * j + 1], dz = x[3 * i + 2] - x[3 * j + 2], r2 = dx * dx + dy * dy + dz * dz;
    if (r2 > rc2) continue;
    const t = r2 + c2, g = w / (t * t);
    F[3 * i] += g * dx; F[3 * i + 1] += g * dy; F[3 * i + 2] += g * dz; F[3 * j] -= g * dx; F[3 * j + 1] -= g * dy; F[3 * j + 2] -= g * dz;
  }
}
// фаза под самоотталкиванием: steps шагов; wave (поля как у приёма wave) — одновременно бежит окно жёсткости
function runRepel(ctx, cfg, wave) {
  const rod = ctx.rod, N = ctx.N, L0 = rod.L0; if (!rod.setExt) throw new Error('stirlab: this engine has no setExt');
  const amp = cfg.amp === undefined ? 10 : cfg.amp, c = (cfg.core === undefined ? 1 : cfg.core) * ctx.s, a0 = cfg.a0 === undefined ? 3 : cfg.a0, F = ctx.F || (ctx.F = new Float64Array(3 * N));
  let steps = cfg.steps || 600, K = null, cen = null, sig = 0, W = 0, speed = 0, dir = 1, off = 0, mul = 1;
  if (wave) { mul = cfg.mul === undefined ? 1e4 : cfg.mul; sig = Math.max(1.5, (cfg.width === undefined ? 0.01 : cfg.width) * N); W = cfg.waves || 1; speed = cfg.speed || 0.1; dir = cfg.dir === -1 ? -1 : 1; off = (cfg.offset || 0) * N; steps = Math.ceil((cfg.travel === undefined ? 1 / W : cfg.travel) * N / speed); K = new Float64Array(N); cen = new Array(W); }
  // радиус действия: rc (в max(L0, s)) и, если задано rcRg, не меньше доли rcRg радиуса инерции узла — плотному клубку хватает
  // короткого радиуса (и шаги дешевле), раскрытую петлю с зацепом раздвигает только дальнодействие; пересчитывается при сборке списка
  const rc0 = cfg.rc ? cfg.rc * Math.max(L0, ctx.s) : 0, rcRg = cfg.rcRg || 0; let rc = rc0, skin = rc ? Math.max(2 * L0, 0.15 * rc) : 0;
  const P = rc ? (ctx.P || (ctx.P = { ij: new Int32Array(1 << 16), n: 0, builds: 0 })) : null; let acc = Infinity, pairsSum = 0, rcSum = 0;
  const gyr = function (x) { let cx = 0, cy = 0, cz = 0, r2 = 0; for (let i = 0; i < N; i++) { cx += x[3 * i]; cy += x[3 * i + 1]; cz += x[3 * i + 2]; } cx /= N; cy /= N; cz /= N; for (let i = 0; i < N; i++) { const a = x[3 * i] - cx, b = x[3 * i + 1] - cy, c2 = x[3 * i + 2] - cz; r2 += a * a + b * b + c2 * c2; } return Math.sqrt(r2 / N); };
  const x0 = Float64Array.from(rod.x); let k = 0, rej = 0, loose = false; const trace = [];
  // выход: Ê под силой ниже exitE (окружность) или ниже доли exitFrac от Ê покоя до Stir (почти развязан — хвост снимет P)
  const exitE = Math.max(cfg.exitE || 2.5, (cfg.exitFrac || 0) * (ctx.Erest || lab.normE(x0)));
  for (; k < steps && !out(ctx); k++) {
    if (wave) { for (let w = 0; w < W; w++) cen[w] = off + w * N / W + dir * k * speed; waveProfile(K, N, cen, sig, mul); rod.setStiffMul(K); }
    if (rc0) { if (acc > 0.5 * skin) { if (rcRg) { rc = Math.max(rc0, rcRg * gyr(rod.x)); skin = Math.max(2 * L0, 0.15 * rc); } repelListBuild(rod.x, N, rc + skin, a0, P); acc = 0; } repelForceList(rod.x, N, L0, c, rc, amp, F, P); pairsSum += P.n; rcSum += rc / L0; }
    else repelForce(rod.x, N, L0, c, a0, amp, F);
    rod.setExt(F);
    const i = rod.step(); if (i.rejected) rej++; else acc += i.moved;
    // развязался: под отталкиванием и окном жёсткости Ê окружности чуть выше 1, у любого настоящего узла и клубка — много выше
    if (k % 20 === 19 && lab.normE(rod.x) < exitE) { k++; loose = true; break; }
    if (cfg.trace && k % cfg.trace === cfg.trace - 1) trace.push([k + 1, +lab.normE(rod.x).toFixed(1), lab.knotInvariant(rod.x).crossings]);
  }
  if (wave) rod.setStiffMul(null);
  ctx.steps += k; ctx.lastShift = shiftR(x0, rod.x);
  const r = { drvSteps: k, rej: rej, shiftR: ctx.lastShift, Edrv: +lab.normE(rod.x).toFixed(3), loose: loose }; if (cfg.trace) r.trace = trace;
  if (rc0 && k) { r.pairs = Math.round(pairsSum / k); r.builds = P.builds; P.builds = 0; r.rcMean = +(rcSum / k).toFixed(1); }
  return r;
}

// профиль окон жёсткости: K_i = mul^min(1, Σ гауссов) — как в приложении (swProfile)
function waveProfile(K, N, centers, sig, mul) {
  const cut = Math.ceil(4 * sig), lm = Math.log(mul); K.fill(0);
  for (const c of centers) { const c0 = Math.round(c); for (let d = -cut; d <= cut; d++) { const i = ((c0 + d) % N + N) % N, u = c0 + d - c; K[i] += Math.exp(-u * u / (2 * sig * sig)); } }
  for (let i = 0; i < N; i++) K[i] = Math.exp(lm * Math.min(1, K[i]));
}
function runWave(ctx, cfg) {
  const rod = ctx.rod, N = ctx.N, mul = cfg.mul === undefined ? 1e4 : cfg.mul, sig = Math.max(1.5, (cfg.width === undefined ? 0.01 : cfg.width) * N);
  const W = cfg.waves || 1, speed = cfg.speed || 0.1, dir = cfg.dir === -1 ? -1 : 1, travel = (cfg.travel === undefined ? 1 / W : cfg.travel) * N;
  const steps = Math.ceil(travel / speed), K = new Float64Array(N), cen = new Array(W), off = (cfg.offset || 0) * N; let k = 0;
  const x0 = Float64Array.from(rod.x);
  for (; k < steps && !out(ctx); k++) {
    for (let w = 0; w < W; w++) cen[w] = off + w * N / W + dir * k * speed;
    waveProfile(K, N, cen, sig, mul); rod.setStiffMul(K); rod.step();
    if (k % 20 === 19 && isCircle(rod.x)) { k++; break; }
  }
  rod.setStiffMul(null); ctx.steps += k; ctx.lastShift = shiftR(x0, rod.x); return k;
}
// среднеквадратичный сдвиг вершин между двумя формами в радиусах инерции первой (жёсткое движение ядро убирает само)
function shiftR(a, b) {
  const N = a.length / 3; let cx = 0, cy = 0, cz = 0, d2 = 0, r2 = 0;
  for (let i = 0; i < N; i++) { cx += a[3 * i]; cy += a[3 * i + 1]; cz += a[3 * i + 2]; } cx /= N; cy /= N; cz /= N;
  for (let i = 0; i < N; i++) { const k = 3 * i, dx = b[k] - a[k], dy = b[k + 1] - a[k + 1], dz = b[k + 2] - a[k + 2]; d2 += dx * dx + dy * dy + dz * dz; r2 += (a[k] - cx) * (a[k] - cx) + (a[k + 1] - cy) * (a[k + 1] - cy) + (a[k + 2] - cz) * (a[k + 2] - cz); }
  return +Math.sqrt(d2 / r2).toFixed(3);
}

const moves = {
  rest: function (ctx, cfg) { return { back: back(ctx) }; },      // снимает внешнюю силу и множители, возвращает толщину, ждёт покоя
  pulse: function (ctx, cfg) { const u = swellUp(ctx, cfg), b = back(ctx); return { up: u.steps, why: u.why, fit: u.fit, back: b }; },
  thin: function (ctx, cfg) {
    const rod = ctx.rod, k = cfg.k || 0.2; rod.setTarget(ctx.s * k);
    let n = 0; const cap = cfg.steps || 30000; while (!rod.done && n < cap && !out(ctx)) { rod.step(); n++; } ctx.steps += n;
    return { thinSteps: n, back: back(ctx) };
  },
  wave: function (ctx, cfg) { const w = runWave(ctx, cfg), sh = ctx.lastShift; return { waveSteps: w, shiftR: sh, back: back(ctx) }; },
  disorder: function (ctx, cfg) {
    const rod = ctx.rod, N = ctx.N, mul = cfg.mul || 100, period = cfg.period || 40, rounds = cfg.rounds || 10, rnd = lab.mulberry32(cfg.seed || 1);
    const K = new Float64Array(N), nb = Math.max(3, Math.round(1 / (cfg.corr || 0.03))), lm = Math.log(mul); let n = 0;
    for (let r = 0; r < rounds && !out(ctx); r++) {
      const knots = []; for (let b = 0; b < nb; b++) knots.push(rnd());
      for (let i = 0; i < N; i++) { const t = i * nb / N, b0 = Math.floor(t) % nb, b1 = (b0 + 1) % nb, f = t - Math.floor(t), u = knots[b0] + (knots[b1] - knots[b0]) * (0.5 - 0.5 * Math.cos(Math.PI * f)); K[i] = Math.exp(lm * (cfg.signed ? 2 * u - 1 : u)); }
      rod.setStiffMul(K); for (let q = 0; q < period && !out(ctx); q++) { rod.step(); n++; }
      if (isCircle(rod.x)) break;
    }
    ctx.steps += n; return { disSteps: n, back: back(ctx) };
  },
  breathe: function (ctx, cfg) {
    const rod = ctx.rod, up = cfg.up || 2, hold = cfg.hold || 30, kk = cfg.k || 3; let n = 0;
    for (let c = 0; c < kk && !out(ctx); c++) {
      rod.setTarget(Math.min(ctx.per / 12, ctx.s * up)); for (let q = 0; q < hold && !rod.done; q++) { rod.step(); n++; }
      rod.setTarget(ctx.s); for (let q = 0; q < hold && !rod.done; q++) { rod.step(); n++; }
      if (isCircle(rod.x)) break;
    }
    ctx.steps += n; return { brSteps: n, back: back(ctx) };
  },
  // самоотталкивание на steps шагов, затем покой без него. {amp=10, steps=600, core=1 (в s), a0=3, stay — не возвращаться к покою}
  repel: function (ctx, cfg) { const r = runRepel(ctx, cfg, false); if (!cfg.stay || r.loose) r.back = back(ctx); return r; },
  // окно жёсткости под самоотталкиванием (связка прежней физики «W1 + расталкивание»): поля wave + repel
  rwave: function (ctx, cfg) { const r = runRepel(ctx, cfg, true); if (!cfg.stay || r.loose) r.back = back(ctx); return r; },
  pulsewave: function (ctx, cfg) { const u = swellUp(ctx, cfg); let w = 0; if (u.why !== 'circle') w = runWave(ctx, cfg); return { up: u.steps, why: u.why, fit: u.fit, waveSteps: w, back: back(ctx) }; }
};

function runProgram(ctx, program, log) {
  for (const p of program) {
    if (ctx.circle || out(ctx)) break;
    if (p.repeat) { for (let r = 0; r < p.repeat && !ctx.circle && !out(ctx); r++) runProgram(ctx, p.do, log); continue; }
    const f = moves[p.m]; if (!f) throw new Error('stirlab: unknown move ' + p.m);
    const s0 = ctx.steps, c0 = cpuSec(ctx), r = f(ctx, p), m = measure(ctx);
    const row = Object.assign({ m: p.m }, r, { steps: ctx.steps - s0, sec: +(cpuSec(ctx) - c0).toFixed(1) }, m);
    ctx.rows.push(row); ctx.circle = m.circle; if (log) log(row, p);
    if (!m.invOk) throw new Error('stirlab: KNOT TYPE CHANGED after ' + JSON.stringify(p));
  }
  return ctx.rows;
}

function main() {
  const file = process.argv[2], prog = JSON.parse(process.argv[3] || '[]'), env = process.env;
  if (!file) { console.error('usage: node test/rodlab/stirlab.js <state.json> \'<program json>\''); process.exit(2); }
  const st = loadState(file, { thin: env.THIN === '1', ratio: env.RATIO ? +env.RATIO : 0 }), ctx = makeCtx(st, env.ENGINE);
  if (env.MAXSEC) ctx.maxSec = +env.MAXSEC;
  const quiet = env.QUIET === '1', log = quiet ? null : function (row, p) { console.log(JSON.stringify(Object.assign({ cfg: p }, row))); };
  let start = null;
  if (env.START !== 'asis') { const k = settle(ctx); start = Object.assign({ m: 'start', steps: k, sec: +cpuSec(ctx).toFixed(1) }, measure(ctx)); ctx.circle = start.circle; if (log) console.log(JSON.stringify(start)); }
  else start = Object.assign({ m: 'start(asis)' }, measure(ctx));
  ctx.Erest = start.E;
  runProgram(ctx, prog, log);
  const end = measure(ctx);
  console.log(JSON.stringify({ name: st.name, N: st.N, L_over_s: +(st.per / st.s).toFixed(1), E0: start.E, cross0: start.cross, E1: end.E, cross1: end.cross, circle: end.circle, invOk: end.invOk, clear: end.clear, moves: ctx.rows.length, steps: ctx.steps, sec: +cpuSec(ctx).toFixed(1), timedOut: out(ctx) }));
  if (env.SAVE) fs.writeFileSync(env.SAVE, JSON.stringify({ name: st.name, x: Array.from(ctx.rod.x), sTarget: ctx.s, N: st.N, from: path.basename(file) }));
}

if (require.main === module) main();
module.exports = { loadState, makeCtx, moves, measure, runProgram, settle, swellUp, back, runWave, waveProfile, isCircle, repelForce, runRepel, shiftR };
