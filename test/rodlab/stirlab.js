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
// --- КОПИЯ линии pear-soft (test/out/pear/pear-soft): добавлен приём pear — «груша» как внешняя сила (rod.setExt), см. runPear;
//     окружение PERT=<eps> PERTK=<k> — возмущение входа x·(1 + eps·sin(k·(i+1))) покоординатно (разные старты).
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
  let extLow = 0, extMin = 1, extZero = 0, fs = 1; const revive = !!cfg.revive;      // pear-soft: см. комментарий «сила потеряна» в runPear
  // выход: Ê под силой ниже exitE (окружность) или ниже доли exitFrac от Ê покоя до Stir (почти развязан — хвост снимет P)
  const exitE = Math.max(cfg.exitE || 2.5, (cfg.exitFrac || 0) * (ctx.Erest || lab.normE(x0)));
  for (; k < steps && !out(ctx); k++) {
    if (wave) { for (let w = 0; w < W; w++) cen[w] = off + w * N / W + dir * k * speed; waveProfile(K, N, cen, sig, mul); rod.setStiffMul(K); }
    if (rc0) { if (acc > 0.5 * skin) { if (rcRg) { rc = Math.max(rc0, rcRg * gyr(rod.x)); skin = Math.max(2 * L0, 0.15 * rc); } repelListBuild(rod.x, N, rc + skin, a0, P); acc = 0; } repelForceList(rod.x, N, L0, c, rc, amp, F, P); pairsSum += P.n; rcSum += rc / L0; }
    else repelForce(rod.x, N, L0, c, a0, amp, F);
    if (fs < 1) for (let q = 0; q < 3 * N; q++) F[q] *= fs;
    rod.setExt(F);
    const i = rod.step(); if (i.rejected) rej++; else acc += i.moved;
    if (i.extScale !== undefined && i.extScale < 1) { extLow++; if (i.extScale < extMin) extMin = i.extScale; }
    if (i.driven && i.extScale === 0) { extZero++; if (revive) { rod.setExt(null); fs = 1 / 1024; } } else if (fs < 1 && !i.rejected) fs = Math.min(1, 2 * fs);
    // развязался: под отталкиванием и окном жёсткости Ê окружности чуть выше 1, у любого настоящего узла и клубка — много выше
    if (k % 20 === 19 && lab.normE(rod.x) < exitE) { k++; loose = true; break; }
    if (cfg.trace && k % cfg.trace === cfg.trace - 1) trace.push([k + 1, +lab.normE(rod.x).toFixed(1), lab.knotInvariant(rod.x).crossings]);
  }
  if (wave) rod.setStiffMul(null);
  ctx.steps += k; ctx.lastShift = shiftR(x0, rod.x);
  const r = { drvSteps: k, rej: rej, shiftR: ctx.lastShift, Edrv: +lab.normE(rod.x).toFixed(3), loose: loose }; if (cfg.trace) r.trace = trace;
  if (rc0 && k) { r.pairs = Math.round(pairsSum / k); r.builds = P.builds; P.builds = 0; r.rcMean = +(rcSum / k).toFixed(1); }
  r.extLow = extLow; r.extMin = +extMin.toPrecision(3); r.extZero = extZero;
  return r;
}

// ======================= «Груша» как сила (линия pear-soft) =======================
// Груша — участок нити, который отталкивает от себя все остальные вершины сильнее и/или с большего расстояния, чем обычное
// самоотталкивание Stir. Огибающая p_i ∈ [0,1] (у «мексиканской шляпы» есть отрицательные крылья) — гладкая шапочка полной
// ширины w·N вокруг центра, центры скользят вдоль нити. Сила пары (i, j), дуга > a0:
//   g = W·fac·λ³/(r² + λ²c²)²  при r < λ·rc,   fac = bg + a_i + a_j (не меньше 0),   λ = 1 + Z·max(p_i⁺, p_j⁺)
//   a_i = A·p_i при p_i > 0;  a_i = lobe·bg·p_i при p_i < 0 (крылья шляпы: на флангах слабее стандартного);
//   W = amp·L0⁴/N — вес стандартного самоотталкивания; bg = 1 — стандартное отталкивание включено, 0 — работают только груши.
//   (а) A > 0, Z = 0: только амплитуда — стандартная сила пары, умноженная на 1 + A·(p_i + p_j);
//   (б) Z > 0: «запретная зона растёт» — та же по величине сила, растянутая по расстоянию в λ раз (ядро λc, радиус λ·rc);
//   (в) B > 0: отдельный короткий шар радиуса Rb = Zb·max(L0, s) вокруг вершин груши: добавка B·L0·max(p_i⁺, p_j⁺)·(1 − r/Rb)²·r̂
//       (масштаб max(L0, s), как у rc: у тонкой нити s ≪ L0, и шар в единицах s оказался бы меньше ребра).
// Всё — простые циклы по Float64Array без выделений памяти на шаге (годится для переноса в страницу).
// формы: 0 gauss (σ = h/2, h = w·N/2 — полуширина), 1 hann (приподнятый косинус на |d| ≤ h), 2 mex (шляпа, σ = h: шапочка на
// |d| < h, крылья до −0.446 за её пределами)
function pearEnvelope(p, N, cen, K, h, shape) {
  p.fill(0);
  const cut = shape === 0 ? Math.ceil(2 * h) : shape === 1 ? Math.ceil(h) : Math.ceil(4 * h), cutN = Math.min(cut, (N - 1) >> 1);
  for (let k = 0; k < K; k++) {
    const c = cen[k], c0 = Math.round(c);
    for (let d = -cutN; d <= cutN; d++) {
      const i = ((c0 + d) % N + N) % N, u = (c0 + d - c) / h; let q;
      if (shape === 0) q = Math.exp(-2 * u * u);
      else if (shape === 1) q = u > -1 && u < 1 ? 0.5 + 0.5 * Math.cos(Math.PI * u) : 0;
      else q = (1 - u * u) * Math.exp(-0.5 * u * u);
      p[i] += q;
    }
  }
  for (let i = 0; i < N; i++) if (p[i] > 1) p[i] = 1;
}
// список пар: пара берётся, если r < max(Rv[i], Rv[j]); Rv — радиус действия вершины (у вершин груши он больше), Rmax — наибольший
function pearListBuild(x, N, a0, Rv, Rmax, P) {
  const S3 = Math.sqrt(3), RL1 = S3 * Rmax; let n = 0, cap = P.ij.length >> 1;
  for (let i = 0; i < N; i++) {
    const xi = x[3 * i], yi = x[3 * i + 1], zi = x[3 * i + 2], Ri = Rv[i];
    for (let j = i + a0 + 1; j < N; j++) {
      if (N - (j - i) <= a0) break;
      const dx = xi - x[3 * j], dy = yi - x[3 * j + 1], dz = zi - x[3 * j + 2], m = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
      if (m > RL1) continue;                                   // дешёвый отсев по сумме модулей
      const R = Ri > Rv[j] ? Ri : Rv[j];
      if (m > S3 * R || dx * dx + dy * dy + dz * dz > R * R) continue;
      if (n === cap) { const nw = new Int32Array(4 * cap); nw.set(P.ij); P.ij = nw; cap *= 2; }
      P.ij[2 * n] = i; P.ij[2 * n + 1] = j; n++;
    }
  }
  P.n = n; P.builds++; return n;
}
// сила: W = amp·L0⁴/N; av — добавка амплитуды вершины, lam — множитель зоны вершины (1 + Z·p⁺), pe — p⁺ (для шара),
// inp — признак «вершина в груше» (p ≠ 0): пары без такого признака считаются как стандартное самоотталкивание
function pearForceList(x, c, rc, W, bg, av, lam, pe, inp, ballB, ballR, F, P) {
  F.fill(0); const c2 = c * c, rc2 = rc * rc, wb = W * bg, bR2 = ballR * ballR, ij = P.ij;
  for (let q = 0, n = P.n; q < n; q++) {
    const i = ij[2 * q], j = ij[2 * q + 1], i3 = 3 * i, j3 = 3 * j, dx = x[i3] - x[j3], dy = x[i3 + 1] - x[j3 + 1], dz = x[i3 + 2] - x[j3 + 2], r2 = dx * dx + dy * dy + dz * dz;
    let g;
    if ((inp[i] | inp[j]) === 0) {                                // обычная пара: стандартное самоотталкивание
      if (wb === 0 || r2 > rc2) continue;
      const t = r2 + c2; g = wb / (t * t);
    } else {                                                   // пара груши
      const l = lam[i] > lam[j] ? lam[i] : lam[j], l2 = l * l; let f = bg + av[i] + av[j]; g = 0;
      if (f > 0 && r2 <= rc2 * l2) { const t = r2 + c2 * l2; g = W * f * l * l2 / (t * t); }
      if (ballB > 0 && r2 < bR2) { const pm = pe[i] > pe[j] ? pe[i] : pe[j]; if (pm > 0) { const r = Math.sqrt(r2), u = 1 - r / ballR; g += ballB * pm * u * u / (r + 1e-300); } }
      if (g === 0) continue;
    }
    F[i3] += g * dx; F[i3 + 1] += g * dy; F[i3 + 2] += g * dz; F[j3] -= g * dx; F[j3 + 1] -= g * dy; F[j3 + 2] -= g * dz;
  }
}
// «Тень» нити: число самопересечений её проекций на три главные плоскости инерции → [c01, c02, c12] (правило страницы shadowFree —
// «у одной из проекций пересечений нет»; здесь со счётом: наименьшее из трёх — мера запутанности формы под силой)
function jacobi3(A) {
  const a = A.map(function (r) { return r.slice(); }), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 60; it++) {
    let p = 0, q = 1, m = Math.abs(a[0][1]); if (Math.abs(a[0][2]) > m) { m = Math.abs(a[0][2]); p = 0; q = 2; } if (Math.abs(a[1][2]) > m) { m = Math.abs(a[1][2]); p = 1; q = 2; } if (m < 1e-14) break;
    const th = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]), c = Math.cos(th), sn = Math.sin(th);
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - sn * y; a[k][q] = sn * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - sn * y; a[q][k] = sn * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - sn * y; v[k][q] = sn * x + c * y; }
  }
  return { vals: [a[0][0], a[1][1], a[2][2]], vecs: [[v[0][0], v[1][0], v[2][0]], [v[0][1], v[1][1], v[2][1]], [v[0][2], v[1][2], v[2][2]]] };
}
function shadowCross(x, stopAt) {      // stopAt — считать в каждой плоскости не дальше этого числа (дешёвая проверка «не больше k»)
  const n = x.length / 3, lim = stopAt === undefined ? Infinity : stopAt; let cx = 0, cy = 0, cz = 0; for (let i = 0; i < n; i++) { cx += x[3 * i]; cy += x[3 * i + 1]; cz += x[3 * i + 2]; } cx /= n; cy /= n; cz /= n;
  let a = 0, b = 0, d = 0, e = 0, f = 0, g = 0; for (let i = 0; i < n; i++) { const X = x[3 * i] - cx, Y = x[3 * i + 1] - cy, Z = x[3 * i + 2] - cz; a += X * X; b += X * Y; d += X * Z; e += Y * Y; f += Y * Z; g += Z * Z; }
  const ev = jacobi3([[a, b, d], [b, e, f], [d, f, g]]), o = [0, 1, 2].sort(function (i, j) { return ev.vals[j] - ev.vals[i]; }), out = [], U = new Float64Array(n), V = new Float64Array(n);
  for (const pl of [[0, 1], [0, 2], [1, 2]]) {
    const u = ev.vecs[o[pl[0]]], w = ev.vecs[o[pl[1]]]; let c = 0;
    for (let i = 0; i < n; i++) { U[i] = x[3 * i] * u[0] + x[3 * i + 1] * u[1] + x[3 * i + 2] * u[2]; V[i] = x[3 * i] * w[0] + x[3 * i + 1] * w[1] + x[3 * i + 2] * w[2]; }
    for (let i = 0; i < n && c <= lim; i++) {
      const i2 = (i + 1) % n, ax = U[i], ay = V[i], bx = U[i2], by = V[i2], ex = bx - ax, ey = by - ay, lox = Math.min(ax, bx), hix = Math.max(ax, bx), loy = Math.min(ay, by), hiy = Math.max(ay, by);
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue; const j2 = (j + 1) % n, px = U[j], py = V[j], qx = U[j2], qy = V[j2];
        if ((px < lox && qx < lox) || (px > hix && qx > hix) || (py < loy && qy < loy) || (py > hiy && qy > hiy)) continue;
        const fx = qx - px, fy = qy - py, den = ex * fy - ey * fx; if (den === 0) { if ((px - ax) * ey - (py - ay) * ex === 0) c++; continue; }
        const t1 = ((px - ax) * fy - (py - ay) * fx) / den, t2 = ((px - ax) * ey - (py - ay) * ex) / den; if (t1 >= -1e-9 && t1 <= 1 + 1e-9 && t2 >= -1e-9 && t2 <= 1 + 1e-9) c++;
      }
    }
    out.push(c);
  }
  return out;
}
function shadowMin(x, stopAt) { const c = shadowCross(x, stopAt); return Math.min(c[0], c[1], c[2]); }
// фаза под грушами. cfg: K (число груш, 0 — без груш), w (полная ширина, доля N), v (вершин/шаг), laps, dir ('alt'|'same'),
//   offset (сдвиг фаз, доля N), shape ('gauss'|'hann'|'mex'), lobe, A, Z, B, Zb; стандартное отталкивание: amp, bg (1|0), core, a0,
//   rc, rcRg; «жёсткая груша»: smul (множитель жёсткости в центре груши), swidth (σ, доля N); отдельное окно жёсткости нынешнего
//   Stir: wave:{mul, width, speed, dir, offset, waves}; выход: exitE, exitFrac; steps — явное число шагов; trace — шаг трассы;
//   shadow:true — выход, как в странице, когда «тень» без самопересечений (раз в 20 шагов).
//   ОБЪЕДИНЕНИЕ С P (слова владельца 2026-12-02: «Stir 2 нужно применять вместе с основным алгоритмом Physics»): mix:{…} — посреди хода
//   сила снимается и идёт чистая P («проба»), затем сила возвращается (если P не привела к кольцу):
//     on — шагов под силой между пробами (0 — без расписания); off — шагов P в пробе; drop — проба и тогда, когда «тень» под силой
//     дала новый рекорд ≤ drop·(тень на прошлой пробе) (0 — выкл.; chk — как часто считать тень, по умолчанию 50 шагов);
//     goX — проба продолжается до покоя, если к её концу тень ≤ goX; goE — или Ê ≤ goE·(Ê покоя до хода); goFall — или Ê за последнюю
//     треть пробы упала больше чем на goFall (доля); full:true — каждая проба до покоя; capP — предел шагов продолжения (по умолчанию 6000);
//     x0:'rest' — опора первой пробы по drop — «тень» формы на старте хода (иначе первая проба идёт на шаге minGap и задаёт опору сама);
//     застой: on > 0 вместе с drop — проба и тогда, когда проб не было on шагов; goXd — такая проба идёт сразу до покоя, если «тень» под
//     силой не больше goXd (рыхлый узел: покой дёшев), иначе — обычная короткая.
//   В итоге хода: probes, freeSteps (шаги P внутри хода), mixWhy ('circle' — проба дошла до кольца).
//   Плавные варианты: fade:{X0, p, min, chk} — сила всей фазы умножается на g = max(min, (X/X0)^p), X — «тень» под силой (раз в chk
//   шагов): по мере распутывания Stir сам уступает место изгибу (P); pulse:{period, duty} — сила включена долю duty периода, остальное
//   время идут шаги чистой P (груши при этом продолжают скользить). gainSteps — шагов без силы, gainMean — средний множитель.
function runPear(ctx, cfg) {
  const rod = ctx.rod, N = ctx.N, L0 = rod.L0, s = ctx.s; if (!rod.setExt) throw new Error('stirlab: this engine has no setExt');
  const amp = cfg.amp === undefined ? 100 : cfg.amp, bg = cfg.bg === undefined ? 1 : (cfg.bg ? 1 : 0), c = (cfg.core === undefined ? 4 : cfg.core) * s, a0 = cfg.a0 === undefined ? 8 : cfg.a0;
  const K = cfg.K === undefined ? 2 : cfg.K, h = Math.max(2, (cfg.w === undefined ? 0.05 : cfg.w) * N / 2), v = cfg.v || 0.25, laps = cfg.laps || 1;
  const shape = ({ gauss: 0, hann: 1, mex: 2 })[cfg.shape || 'gauss']; if (shape === undefined) throw new Error('stirlab: unknown pear shape ' + cfg.shape);
  const A = cfg.A === undefined ? 10 : cfg.A, Z = cfg.Z || 0, lobe = cfg.lobe === undefined ? 1 : cfg.lobe, ballB = (cfg.B || 0) * L0, ballR = (cfg.Zb || 0) * Math.max(L0, s);
  const off = (cfg.offset || 0) * N, W = amp * L0 * L0 * L0 * L0 / N, F = ctx.F || (ctx.F = new Float64Array(3 * N));
  const p = new Float64Array(N), av = new Float64Array(N), lam = new Float64Array(N).fill(1), pe = new Float64Array(N), inp = new Uint8Array(N), Rv = new Float64Array(N), cen = new Float64Array(Math.max(1, K)), dirs = new Int8Array(Math.max(1, K));
  // старты, стороны и скорости груш. По умолчанию — как раньше: равномерно по нити (offset), стороны чередуются, скорость общая (v).
  // seed — как в странице (кнопка Stir 2): у каждой груши случайная точка старта и случайная сторона (сначала точка, потом сторона);
  // vs:[…] — своя скорость каждой груши (вершин за шаг, по кругу, если груш больше); vspread:s — скорости v·(1 − s) … v·(1 + s) равномерно
  // по грушам. Длина хода (laps) по-прежнему считается по общей скорости v.
  const vk = new Float64Array(Math.max(1, K)), c0 = new Float64Array(Math.max(1, K)), prnd = cfg.seed !== undefined ? lab.mulberry32(cfg.seed) : null; let vmax = v;
  for (let k = 0; k < K; k++) {
    c0[k] = prnd ? prnd() * N : off + k * N / K;
    dirs[k] = prnd ? (prnd() < 0.5 ? -1 : 1) : (cfg.dir === 'same' ? 1 : cfg.dir === 'neg' ? -1 : (k % 2 ? -1 : 1));
    if (cfg.c0s) { c0[k] = cfg.c0s[k]; dirs[k] = cfg.dirs[k]; }      // 5.08-exp: явные старты и стороны груш — сверка хода со страницей (pdknot.js, HK_AB)
    vk[k] = cfg.vs ? cfg.vs[k % cfg.vs.length] : (cfg.vspread ? v * (1 + cfg.vspread * (K > 1 ? 2 * k / (K - 1) - 1 : 0)) : v);
    if (vk[k] > vmax) vmax = vk[k];
  }
  // жёсткость: окна вместе с грушами (smul) и/или отдельное окно нынешнего Stir (wave)
  const smul = cfg.smul || 0, ssig = Math.max(1.5, (cfg.swidth === undefined ? 0.01 : cfg.swidth) * N), wv = cfg.wave || null;
  const wmul = wv ? (wv.mul === undefined ? 1e4 : wv.mul) : 0, wsig = wv ? Math.max(1.5, (wv.width === undefined ? 0.01 : wv.width) * N) : 0, wW = wv ? (wv.waves || 1) : 0, wspeed = wv ? (wv.speed || 0.1) : 0, wdir = wv && wv.dir === -1 ? -1 : 1, woff = wv ? (wv.offset || 0) * N : 0;
  const Km = (smul || wv) ? new Float64Array(N) : null, Kt = (smul && wv) ? new Float64Array(N) : null, wcen = wv ? new Array(wW) : null, pcen = smul ? new Array(K) : null;
  const steps = cfg.steps || Math.ceil(laps * N / (K ? v : (wspeed || v)));
  const rc0 = (cfg.rc === undefined ? 8 : cfg.rc) * Math.max(L0, s), rcRg = cfg.rcRg === undefined ? 0.3 : cfg.rcRg; let rc = rc0, skin = Math.max(2 * L0, 0.15 * rc);
  const P = ctx.P || (ctx.P = { ij: new Int32Array(1 << 16), n: 0, builds: 0 }); P.builds = 0;
  const gyr = function (x) { let cx = 0, cy = 0, cz = 0, r2 = 0; for (let i = 0; i < N; i++) { cx += x[3 * i]; cy += x[3 * i + 1]; cz += x[3 * i + 2]; } cx /= N; cy /= N; cz /= N; for (let i = 0; i < N; i++) { const a = x[3 * i] - cx, b = x[3 * i + 1] - cy, c2 = x[3 * i + 2] - cz; r2 += a * a + b * b + c2 * c2; } return Math.sqrt(r2 / N); };
  const moving = K > 0 && (Z > 0 || ballB > 0 || !bg);      // список зависит от положения груш
  const x0 = Float64Array.from(rod.x); let k = 0, rej = 0, loose = false, acc = Infinity, travel = Infinity, pairsSum = 0, rcSum = 0, extMin = 1, extLow = 0, tF = 0n; const trace = [];
  const exitE = Math.max(cfg.exitE || 2.5, (cfg.exitFrac || 0) * (ctx.Erest || lab.normE(x0)));
  // фазы груш и окна продолжаются между повторами приёма (счётчик ведомых шагов ctx.pearStep): окно, идущее медленнее груш, не
  // прыгает назад в начале следующего повтора
  const k0 = ctx.pearStep || 0;
  // «Сила потеряна» (находка этой линии, ядро до 5.01-exp): после ~24 отклонённых ведомых шагов подряд ядро убавляло внешнюю
  // силу до точного нуля (extBack = 0) и вернуть её уже не могло (возврат ×2 за принятый шаг от нуля оставался нулём) — дальше
  // весь ход шёл без силы, хотя setExt вызывается каждый шаг (info.extScale = 0). С 5.01-exp ядро возвращает силу само (с 1/1024,
  // rod.NOTES §20), и по умолчанию стенд, как и страница, ничего не добавляет. revive:true — прежнее лекарство через API для
  // старых ядер: setExt(null) (сбрасывает убавление) и своя плавная подача силы множителем fs = 1/1024, ×2 за принятый шаг до 1.
  let extZero = 0, fs = 1; const revive = cfg.revive === true;
  const mix = cfg.mix || null, MX = { probes: 0, free: 0, why: '', since: 0, lastX: Infinity, go: 0, log: [], Eref: ctx.Erest || lab.normE(rod.x) };      // Eref — Ê последнего покоя (старт хода или покой, до которого дошла проба): опора правила goE
  if (mix && mix.x0 === 'rest') MX.lastX = shadowMin(rod.x);      // опора первой пробы — «тень» формы покоя на старте хода (без пробы на шаге minGap)
  const probe = function (forceGo) {      // чистая P посреди хода; true — ход кончен (кольцо или покой при full-выходе)
    rod.setExt(null); if (Km) rod.setStiffMul(null);
    const off = mix.off || 100, capP = mix.capP || 6000, E0p = lab.normE(rod.x); let n = 0, Ethird = E0p, go = !!mix.full || !!forceGo, circle = false;
    while (!rod.done && !out(ctx)) {
      rod.step(); n++;
      if (n % 10 === 0 && isCircle(rod.x)) { circle = true; break; }
      if (!go && n === Math.floor(2 * off / 3)) Ethird = lab.normE(rod.x);
      if (!go && n >= off) {
        const E = lab.normE(rod.x), X = shadowMin(rod.x, (mix.goX || 0) + 1);
        if ((mix.goX !== undefined && X <= mix.goX) || (mix.goE && E <= mix.goE * MX.Eref) || (mix.goFall && E < Ethird * (1 - mix.goFall))) go = true; else break;
      }
      if (go && n >= off + capP) break;
    }
    if (!circle && rod.done && isCircle(rod.x)) circle = true;
    MX.probes++; MX.free += n; if (go) MX.go++; MX.since = 0; acc = Infinity; travel = Infinity; fs = 1; jhold = k + jwait;
    const Ee = lab.normE(rod.x); MX.lastX = shadowMin(rod.x); if (rod.done) MX.Eref = Ee; MX.log.push([k, n, +E0p.toFixed(1), +Ee.toFixed(2), MX.lastX, go ? 1 : 0, rod.done ? 1 : 0]);
    if (circle) { MX.why = 'circle'; return true; }
    return false;
  };
  const fade = cfg.fade || null, pulse = cfg.pulse || null; let gain = 1, gainSum = 0, gainOff = 0;
  // jam:{d, r0, r1, tau, wait, chk} — «груши по требованию» (5.07-exp; то же правило — JAM в rodPear страницы): амплитуда груш A и зона Z умножаются на
  // gJ = clamp((ρ − r1)/(r0 − r1), 0, 1), где ρ — сглаженная (время tau шагов) зажатость: доля вершин, рядом с которыми (ближе d·s) есть чужая прядь —
  // вершина дальше max(a0, π·s/L0) рёбер по нити (мера не зависит от числа вершин и толщины). Первые wait шагов хода и после каждой пробы P ρ не меряется.
  // Нить зажата (плотное начало узла Хакена: ρ ≈ 0.2–0.35) — груши в полную силу; пряди разошлись (ρ → 0) — груш нет, остаётся одно стандартное
  // самоотталкивание (нужен bg = 1: список пар тогда полный).
  const jam = cfg.jam || null, jd2 = jam ? Math.pow((jam.d === undefined ? 1.5 : jam.d) * s, 2) : 0, jr0 = jam ? (jam.r0 === undefined ? 0.10 : jam.r0) : 0, jr1 = jam ? (jam.r1 === undefined ? 0.03 : jam.r1) : 0, jtau = jam ? (jam.tau || 200) : 0, jchk = jam ? (jam.chk || 1) : 0;
  const jwait = jam ? (jam.wait === undefined ? 100 : jam.wait) : 0, jarc = jam ? Math.max(a0, Math.ceil(Math.PI * s / L0)) : 0, jmk = jam ? new Uint8Array(N) : null; let jhold = jwait;
  let gJ = 1, rhoS = -1, gJSum = 0, gJZero = 0, jamStopped = false; const jlog = [];
  // jam.pause:{every, len, win} — «пауза груш» (5.08-exp): груши сами мнут узел и держат зажатость высокой, даже когда без них пряди уже разошлись бы.
  // Поэтому после every шагов работы груш (gJ > 0) они останавливаются на len шагов (остаётся одно стандартное самоотталкивание — шаги дешёвые), и зажатость
  // берётся как средняя за последние win шагов паузы: не зажата — груши так и стоят, зажата — возвращаются по обычной формуле.
  const jpz = jam && jam.pause ? jam.pause : null, jpEvery = jpz ? (jpz.every || 3000) : 0, jpLen = jpz ? (jpz.len || 300) : 0, jpWin = jpz ? (jpz.win || 50) : 0; let jpSince = 0, jpK = -1, jpBuf = [], jpN = 0, jpIdle = 0;
  for (; k < steps && !out(ctx); k++) {
    const kk = k0 + k;
    if (fade && k % (fade.chk || 50) === 0) { const X0 = fade.X0 || 30, X = shadowMin(rod.x, X0 + 1); gain = X >= X0 ? 1 : Math.max(fade.min === undefined ? 0.003 : fade.min, Math.pow(X / X0, fade.p === undefined ? 2 : fade.p)); }
    const offNow = !!pulse && (k % pulse.period) >= pulse.duty * pulse.period;
    if (offNow) {      // шаг чистой P посреди хода: груши скользят дальше, список пар обновится по пройденному пути
      if (Km) rod.setStiffMul(null);
      rod.setExt(null); const i = rod.step(); if (i.rejected) rej++; else acc += (i.moved || 0); travel += vmax; gainOff++;
      if (k % 20 === 19) { const E = lab.normE(rod.x); if (E < 1.02 || E < exitE) { k++; loose = true; break; } if (cfg.shadow && shadowMin(rod.x, 0) === 0) { k++; loose = true; break; } }
      if (cfg.onStep && cfg.onStep(k + 1, rod, i, ctx) === false) { k++; break; }
      continue;
    }
    if (mix) {
      let fire = mix.on > 0 && MX.since >= mix.on, forceGo = false;
      if (fire && mix.goXd !== undefined) { if (mix.looseOnly && k % (mix.chk || 50) !== 0) fire = false; else { forceGo = shadowMin(rod.x, mix.goXd) <= mix.goXd; if (mix.looseOnly && !forceGo) fire = false; } }      // застой (проб не было on шагов): узел под силой уже рыхлый («тень» ≤ goXd) — проба сразу до покоя; looseOnly — плотному узлу проб по застою нет вовсе (его покой дорог)
      if (!fire && mix.drop > 0 && MX.since >= (mix.minGap || 200) && k % (mix.chk || 50) === 0) { const X = shadowMin(rod.x, Math.floor(mix.drop * MX.lastX) + 1); if (X <= mix.drop * MX.lastX) fire = true; }
      if (fire && probe(forceGo)) break;
      MX.since++;
    }
    if (Km) {
      if (wv) { for (let q = 0; q < wW; q++) wcen[q] = woff + q * N / wW + wdir * kk * wspeed; waveProfile(Km, N, wcen, wsig, wmul); }
      if (smul) { for (let q = 0; q < K; q++) pcen[q] = c0[q] + dirs[q] * kk * vk[q]; if (wv) { waveProfile(Kt, N, pcen, ssig, smul); for (let i = 0; i < N; i++) if (Kt[i] > Km[i]) Km[i] = Kt[i]; } else waveProfile(Km, N, pcen, ssig, smul); }
      rod.setStiffMul(Km);
    }
    const t0 = process.hrtime.bigint();
    if (K) {
      for (let q = 0; q < K; q++) cen[q] = c0[q] + dirs[q] * kk * vk[q];
      pearEnvelope(p, N, cen, K, h, shape);
      for (let i = 0; i < N; i++) { const q = p[i]; inp[i] = q !== 0 ? 1 : 0; if (q > 0) { av[i] = A * gJ * q; pe[i] = q; lam[i] = 1 + Z * gJ * q; } else { av[i] = lobe * bg * q; pe[i] = 0; lam[i] = 1; } }
    }
    if (acc > 0.5 * skin || (moving && travel >= 1)) {
      const x = rod.x; rc = Math.max(rc0, rcRg ? rcRg * gyr(x) : 0); skin = Math.max(2 * L0, 0.15 * rc); let Rmax = 0;
      for (let i = 0; i < N; i++) {        // радиус вершины: с запасом на сдвиг груши на одну вершину до следующей сборки
        const pm = Math.max(pe[i], pe[(i + 1) % N], pe[(i + N - 1) % N]); let R = bg ? rc : 0;
        if (pm > 0) R = Math.max(R, rc * (1 + Z * pm), ballR);
        if (R > 0) R += skin; Rv[i] = R; if (R > Rmax) Rmax = R;
      }
      pearListBuild(x, N, a0, Rv, Rmax, P); acc = 0; travel = 0;
    }
    pearForceList(rod.x, c, rc, W, bg, av, lam, pe, inp, ballB, ballR, F, P); pairsSum += P.n; rcSum += rc / L0;
    if (jam) {
      if (k % jchk === 0 && k >= jhold) { const x = rod.x, ij = P.ij; jmk.fill(0);
        for (let q = 0; q < P.n; q++) { const ia = ij[2 * q], ib = ij[2 * q + 1], a = 3 * ia, b = 3 * ib, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2]; if (dx * dx + dy * dy + dz * dz < jd2) { let da = ib - ia; if (da < 0) da = -da; if ((da > N - da ? N - da : da) > jarc) { jmk[ia] = 1; jmk[ib] = 1; } } }
        let c2 = 0; for (let i = 0; i < N; i++) c2 += jmk[i];
        const rho = c2 / N;
        if (jpK >= 0) {      // идёт пауза груш: множитель держится нулём, зажатость копится; конец паузы — решение по средней за последние win шагов
          jpBuf.push(rho); if (jpBuf.length > jpWin) jpBuf.shift();
          if (k - jpK >= jpLen && jpBuf.length >= jpWin) { let m = 0; for (const v of jpBuf) m += v; rhoS = m / jpBuf.length; gJ = rhoS >= jr0 ? 1 : rhoS <= jr1 ? 0 : (rhoS - jr1) / (jr0 - jr1); jpK = -1; jpSince = 0; jpN++; if (gJ === 0) jpIdle++; if (cfg.jamLog) jlog.push([k, 'pause→', +rhoS.toFixed(3), +gJ.toFixed(2)]); }
        } else {
          rhoS = rhoS < 0 ? rho : rhoS + (rho - rhoS) * Math.min(1, jchk / jtau); gJ = rhoS >= jr0 ? 1 : rhoS <= jr1 ? 0 : (rhoS - jr1) / (jr0 - jr1);
          if (jpz) { if (gJ > 0) jpSince += jchk; if (jpSince >= jpEvery) { jpK = k; jpBuf = []; gJ = 0; } }
        }
        if (cfg.jamLog && k % cfg.jamLog === 0) jlog.push([k, +rhoS.toFixed(3), +gJ.toFixed(2)]); }
      gJSum += gJ; if (gJ === 0) gJZero++;
      if (cfg.jamStop && gJ === 0 && k > 0) { jamStopped = true; break; }      // опыт «время до расцепления»: ход кончается, как только груши встали
    }
    tF += process.hrtime.bigint() - t0;
    if (fs * gain < 1) { const g = fs * gain; for (let q = 0; q < 3 * N; q++) F[q] *= g; }
    gainSum += gain;
    rod.setExt(F);
    const i = rod.step(); if (i.rejected) rej++; else acc += i.moved; travel += vmax;
    if (i.extScale !== undefined && i.extScale < 1) { extLow++; if (i.extScale < extMin) extMin = i.extScale; }
    if (i.driven && i.extScale === 0) { extZero++; if (revive) { rod.setExt(null); fs = 1 / 1024; } } else if (fs < 1 && !i.rejected) fs = Math.min(1, 2 * fs);
    if (k % 20 === 19 && lab.normE(rod.x) < exitE) { k++; loose = true; break; }
    if (cfg.shadow && k % 20 === 19 && shadowMin(rod.x, 0) === 0) { k++; loose = true; break; }
    if (cfg.trace && k % cfg.trace === cfg.trace - 1) trace.push([k + 1, +lab.normE(rod.x).toFixed(1), lab.knotInvariant(rod.x).crossings]);
    if (cfg.onStep && cfg.onStep(k + 1, rod, i, ctx) === false) { k++; break; }      // наблюдатель опыта (функция, не из JSON): снимки, пробы; false — кончить ход
  }
  if (Km) rod.setStiffMul(null);
  ctx.pearStep = k0 + k;
  ctx.steps += k + MX.free; ctx.lastShift = shiftR(x0, rod.x);
  const r = { drvSteps: k, rej: rej, shiftR: ctx.lastShift, Edrv: +lab.normE(rod.x).toFixed(3), loose: loose }; if (cfg.trace) r.trace = trace;
  if (fade || pulse) { r.gainSteps = gainOff; r.gainMean = +(gainSum / Math.max(1, k - gainOff)).toFixed(3); }
  if (jam) { r.jamMean = +(gJSum / Math.max(1, k)).toFixed(3); r.jamZero = gJZero; r.rho = +rhoS.toFixed(3); if (jamStopped) r.jamStopped = true; if (jpz) { r.pauses = jpN; r.pausesIdle = jpIdle; } if (cfg.jamLog) r.jamLog = jlog; }
  if (mix) { r.probes = MX.probes; r.freeSteps = MX.free; r.probesGo = MX.go; r.mixWhy = MX.why; if (cfg.mixLog) r.mixLog = MX.log; ctx.freeSteps = (ctx.freeSteps || 0) + MX.free; if (MX.why === 'circle') r.loose = true; }
  if (k) { r.pairs = Math.round(pairsSum / k); r.builds = P.builds; r.rcMean = +(rcSum / k).toFixed(1); r.msForce = +(Number(tF) / 1e6 / k).toFixed(3); r.extLow = extLow; r.extMin = +extMin.toPrecision(3); r.extZero = extZero; }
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
  // груши (скользящие участки усиленного отталкивания) — см. runPear; stay — не возвращаться к покою после хода
  pear: function (ctx, cfg) { const r = runPear(ctx, cfg); if (!cfg.stay || r.loose) r.back = back(ctx); return r; },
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
  const st = loadState(file, { thin: env.THIN === '1', ratio: env.RATIO ? +env.RATIO : 0 });
  if (env.PERT) { const e = +env.PERT, q = +(env.PERTK || 1), x = st.x; for (let k = 0; k < x.length; k++) x[k] *= 1 + e * Math.sin(q * (k + 1)); }      // другой старт: возмущение входа порядка округления
  const ctx = makeCtx(st, env.ENGINE);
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
module.exports = { loadState, makeCtx, moves, measure, runProgram, settle, swellUp, back, runWave, waveProfile, isCircle, repelForce, runRepel, shiftR, runPear, pearEnvelope, pearListBuild, pearForceList, shadowCross, shadowMin };
