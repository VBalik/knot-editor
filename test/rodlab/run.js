#!/usr/bin/env node
'use strict';
// run.js — батарея проверок физичности ядра ROD (норма: test/rodlab/SPEC.md, раздел 3).
//
//   node test/rodlab/run.js <engine.js> [--only S1,S5] [--quick] [--out file.json] [--verbose]
//        [--input dump.json] [--trace file.json] [--trace-every M] [--max-steps n] [--max-sec s] [--opts '{json}']
//        [--check-every k] [--samples] [--strict-g5]
//
// Все прогоны идут через runToRest(engine, input, limits): шаги ядра, эталонные замеры из lab.js, требования G1..G8.
// Человеку — таблица в stderr, машине — полный JSON в stdout (или в --out). Сбой ядра в одном сценарии — провал
// этого сценария (violated: ['crash']), батарея идёт дальше. Код возврата 0 — всё прошло, 1 — есть провалы.
//
//   --quick        малые N (S1 64/256; S2, S4, S5, S6, S9, S10 — N = 128; S3 128; S7 trefoil, figure8; S8 unknot50_s1;
//                  S11 trefoil, rand30; S12 trefoil, 150 шагов ведения), предел 60 с на прогон (без --quick: 300 с и 200000 шагов)
//   --input f.json один лифт формата dump_lifts.js через runToRest, полный отчёт с рядом замеров (samples)
//   --trace f.json вершины каждые M шагов (--trace-every, по умолчанию 10; при > 240 кадров прореживается вдвое)
//   --opts json    настройки ядра (makeRod opts);  --check-every k — свой шаг эталонных замеров
//   --samples      приложить ряд замеров к каждому случаю;  --strict-g5 — G5 по букве SPEC (см. ниже)
//
// Модуль: { runToRest, runBattery, runScenario, runCase, SCENARIOS, loadEngine, formatTable, checkEvery }.
// Запись отчёта: {id, case, pass, violated[], violatedOther[] (S9, S10: требования вне зачёта), why{id: текст},
//   metrics{steps, sec, engineSec, msPerStep (только время step()), normE, normE0, minClear, minClearAtRest, maxJ,
//   maxJRev, maxRev, kkt, kktLow, kktRel, kktRule, kktJudged, kktPushing, edgeErrMax, edgeErrRest, idleMax,
//   idleMinMean, movedMax, energyRises, detOk, det, isCircle, radSpread, flat, reason, done, sEffRatio, swellSteps,
//   centerShift, rotDrift, checks, checkEvery, checkShare, ...}}; строки summary: true — сводки сценария (S5, S8, S11).
//
// Уточнения к тексту SPEC (как именно считается):
//  G1  ошибка длин — относительно rod.L0: max(|minEdge − L0|, |maxEdge − L0|)/L0 по lab.edgeStats.
//  G2  lab.clearance(x, rod.sEff) раз в k шагов (k от N, см. checkEvery), всегда на первом шаге, в момент
//      sEff = sTarget и в покое.
//  G3  lab.knotInvariant в те же моменты; несовпадение при согласных проекциях — нарушение; несогласные проекции
//      в пути считаются отдельно (invUncertain), в покое инвариант обязан быть определён и совпасть.
//  G4  считается по энергии той формы, которую ядро объявило (lab.bendEnergy(x, rod.energyForm)), на каждом шаге,
//      когда и до, и после шага sEff = sTarget и рёбра уже выровнены (ошибка длин ≤ 1e-3·L0).
//  G5  окна по 50 шагов с перекрытием в половину, целиком после набухания; окно с путём < 1e-5·L0 не считается.
//      Индекс J из SPEC не отличает дребезг от гладкого движения по дуге (эталонное ядро на трилистнике даёт 0.20–0.29
//      в первые 50 шагов при косинусе между соседними шагами ≥ 0.98), поэтому нарушение — J > 0.2 И развороты
//      (Δ_t·Δ_{t+1} < 0) больше чем на 2 % пути окна; --strict-g5 — по букве SPEC. В метриках: maxJ, maxJRev, maxRev.
//      После done ядро шагают ещё трижды: вершины не должны сдвинуться ни на бит.
//  G6  lab.kkt(x, sEff, form), единица (2π/N)³/L0: без давящих контактов (nPushing = 0) — resLow ≤ 0.05, с давящими —
//      resRel ≤ 1e-3 (текст SPEC). В метриках: kkt (= res), kktLow, kktRel, kktRule, kktJudged; в таблице — kktJudged.
//  G7  скользящее окно 301 шаг по наибольшему смещению вершины за шаг: среднее < 1e-4·L0 — простой.
//  G8  NaN/Inf в координатах или info; смещение вершины за шаг > 0.6·L0.
const fs = require('fs');
const path = require('path');
const lab = require('./lab.js');
const gen = require('./gen.js');

const hr = function () { return Number(process.hrtime.bigint()) / 1e6; };          // мс
const sig = function (v, n) { return typeof v === 'number' && isFinite(v) ? +v.toPrecision(n || 4) : v; };

// шаг эталонных замеров: clearance + knotInvariant стоят ~N²; при целевой скорости ядра (≈1.15 мкс на вершину)
// это меньше 30 % времени прогона. Если ядро быстрее цели, runToRest сам удваивает шаг замеров.
function checkEvery(N) { return Math.max(20, Math.ceil(N / 30)); }

function loadEngine(file) {
  const mod = require(path.resolve(file));
  if (!mod || typeof mod.makeRod !== 'function') throw new Error('engine module must export { name, makeRod }: ' + file);
  return { name: mod.name || path.basename(file, '.js'), makeRod: mod.makeRod, file: path.resolve(file) };
}

// жёсткая часть поля смещений D вокруг xPrev: вектор поворота ω (рад), Σ r×(D − t) = I·ω
function rigidOmega(xPrev, D, N) {
  let cx = 0, cy = 0, cz = 0, tx = 0, ty = 0, tz = 0;
  for (let i = 0; i < N; i++) { cx += xPrev[3 * i]; cy += xPrev[3 * i + 1]; cz += xPrev[3 * i + 2]; tx += D[3 * i]; ty += D[3 * i + 1]; tz += D[3 * i + 2]; }
  cx /= N; cy /= N; cz /= N; tx /= N; ty /= N; tz /= N;
  let lx = 0, ly = 0, lz = 0, a = 0, b = 0, c = 0, d = 0, e = 0, f = 0;
  for (let i = 0; i < N; i++) {
    const rx = xPrev[3 * i] - cx, ry = xPrev[3 * i + 1] - cy, rz = xPrev[3 * i + 2] - cz;
    const dx = D[3 * i] - tx, dy = D[3 * i + 1] - ty, dz = D[3 * i + 2] - tz;
    lx += ry * dz - rz * dy; ly += rz * dx - rx * dz; lz += rx * dy - ry * dx;
    a += ry * ry + rz * rz; b += rx * rx + rz * rz; c += rx * rx + ry * ry; d -= rx * ry; e -= rx * rz; f -= ry * rz;
  }
  const det = a * (b * c - f * f) - d * (d * c - f * e) + e * (d * f - b * e);
  if (!(Math.abs(det) > 1e-300)) return [0, 0, 0];
  return [
    (lx * (b * c - f * f) - d * (ly * c - f * lz) + e * (ly * f - b * lz)) / det,
    (a * (ly * c - f * lz) - lx * (d * c - f * e) + e * (d * lz - ly * e)) / det,
    (a * (b * lz - ly * f) - d * (d * lz - ly * e) + lx * (d * f - b * e)) / det
  ];
}
function centroid(x) {
  const N = x.length / 3; let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < N; i++) { cx += x[3 * i]; cy += x[3 * i + 1]; cz += x[3 * i + 2]; }
  return [cx / N, cy / N, cz / N];
}

// G3, точная часть: за один шаг (вершины идут по прямой от старого положения к новому) никакие два несмежных отрезка
// (cd ≥ 2) не должны пройти друг сквозь друга. Инвариант узла этого не видит, если тип узла не изменился (тривиальный
// узел остался тривиальным) или если прядь прошла туда и обратно между замерами.
// Список близких пар отрезков (расстояние < cut) перестраивается, когда накопленное смещение съело половину запаса:
// пара вне списка была дальше cut, с тех пор каждая точка сдвинулась не больше чем на cum, значит, сейчас она дальше
// cut − 2·cum и за шаг со смещением m ≤ cut/2 − cum пересечься не может. Для пары из списка: расстояние между
// точками отрезков меняется за шаг не больше чем на V = max по концам |D_a − D_c| (относительное смещение концов);
// d > V — пересечения нет, иначе «осторожное продвижение» по времени шага: t += d(t)/V, пока t < 1; d(t) ≤ 1e-6·L0 —
// пряди сошлись (прошли друг сквозь друга или коснулись осями).
function makeSweep(N, L0) {
  let pi = new Int32Array(1024), pj = new Int32Array(1024), pd = new Float64Array(1024), np = 0, cut = 0, cum = Infinity;
  const tmp = new Float64Array(12), dn = new Float64Array(N), mid = new Float64Array(3 * N), hl = new Float64Array(N);
  const st = { builds: 0, pairsMax: 0, exact: 0, ccd: 0, uncertain: 0, ms: 0 };
  function push(i, j, d) {
    if (np === pi.length) { const a = new Int32Array(2 * np), b = new Int32Array(2 * np), c = new Float64Array(2 * np); a.set(pi); b.set(pj); c.set(pd); pi = a; pj = b; pd = c; }
    pi[np] = i; pj[np] = j; pd[np] = d; np++;
  }
  function build(x, cutoff) {
    np = 0; cut = cutoff; cum = 0; st.builds++;
    let hmax = 0;
    for (let i = 0; i < N; i++) {
      const a = 3 * i, b = 3 * ((i + 1) % N);
      mid[a] = 0.5 * (x[a] + x[b]); mid[a + 1] = 0.5 * (x[a + 1] + x[b + 1]); mid[a + 2] = 0.5 * (x[a + 2] + x[b + 2]);
      hl[i] = 0.5 * Math.hypot(x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]); if (hl[i] > hmax) hmax = hl[i];
    }
    const inv = 1 / (cutoff + 2 * hmax), cells = new Map(), key = function (ix, iy, iz) { return ix * 4194304 + iy * 2048 + iz; };   // столкновения ключей лишь добавляют кандидатов
    const cx = new Int32Array(N), cy = new Int32Array(N), cz = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      cx[i] = Math.floor(mid[3 * i] * inv); cy[i] = Math.floor(mid[3 * i + 1] * inv); cz[i] = Math.floor(mid[3 * i + 2] * inv);
      const k = key(cx[i], cy[i], cz[i]); let b = cells.get(k); if (!b) { b = []; cells.set(k, b); } b.push(i);
    }
    for (let i = 0; i < N; i++) for (let ax = -1; ax <= 1; ax++) for (let ay = -1; ay <= 1; ay++) for (let az = -1; az <= 1; az++) {
      const b = cells.get(key(cx[i] + ax, cy[i] + ay, cz[i] + az)); if (!b) continue;
      for (let q = 0; q < b.length; q++) {
        const j = b[q]; if (j <= i) continue;
        const cd = j - i < N - (j - i) ? j - i : N - (j - i); if (cd < 2) continue;
        if (cx[j] !== cx[i] + ax || cy[j] !== cy[i] + ay || cz[j] !== cz[i] + az) continue;   // чужая ячейка под тем же ключом: её пара найдётся в своей
        const mx = mid[3 * i] - mid[3 * j], my = mid[3 * i + 1] - mid[3 * j + 1], mz = mid[3 * i + 2] - mid[3 * j + 2], lim = cutoff + hl[i] + hl[j];
        if (mx * mx + my * my + mz * mz >= lim * lim) continue;
        const d = lab.segSeg(x, i, j).d; if (d < cutoff) push(i, j, d);
      }
    }
    if (np > st.pairsMax) st.pairsMax = np;
  }
  // prev — вершины до шага, D — смещения за шаг, m — наибольшее смещение вершины; возвращает null или {i, j, t, d0}
  function check(prev, D, m) {
    if (!(m > 0)) return null;
    const t0 = hr();
    if (!(cum + m < 0.5 * cut)) build(prev, Math.max(3 * L0, 12 * m));
    for (let v = 0; v < N; v++) dn[v] = Math.sqrt(D[3 * v] * D[3 * v] + D[3 * v + 1] * D[3 * v + 1] + D[3 * v + 2] * D[3 * v + 2]);
    let hit = null;
    for (let q = 0; q < np && !hit; q++) {
      const i = pi[q], j = pj[q], i1 = i + 1 === N ? 0 : i + 1, j1 = j + 1 === N ? 0 : j + 1;
      const mi = dn[i] > dn[i1] ? dn[i] : dn[i1], mj = dn[j] > dn[j1] ? dn[j] : dn[j1];
      if (pd[q] - 2 * cum > mi + mj) continue;
      let V = 0;
      for (let e = 0; e < 4; e++) {
        const a = 3 * (e < 2 ? i : i1), c = 3 * (e % 2 ? j1 : j), wx = D[a] - D[c], wy = D[a + 1] - D[c + 1], wz = D[a + 2] - D[c + 2], w = wx * wx + wy * wy + wz * wz;
        if (w > V) V = w;
      }
      V = Math.sqrt(V);
      const d0 = lab.segSeg(prev, i, j).d; st.exact++;
      if (d0 > V) continue;
      st.ccd++;
      let t = 0, res = -2;
      for (let it = 0; it < 400; it++) {
        for (let k = 0; k < 3; k++) { tmp[k] = prev[3 * i + k] + t * D[3 * i + k]; tmp[3 + k] = prev[3 * i1 + k] + t * D[3 * i1 + k]; tmp[6 + k] = prev[3 * j + k] + t * D[3 * j + k]; tmp[9 + k] = prev[3 * j1 + k] + t * D[3 * j1 + k]; }
        const d = lab.segSeg(tmp, 0, 2).d;
        if (!(d > 1e-6 * L0)) { res = t; break; }
        t += d / V;
        if (t >= 1) { res = -1; break; }
      }
      if (res === -2) st.uncertain++; else if (res >= 0) hit = { i, j, t: res, d0 };
    }
    cum += m;
    st.ms += hr() - t0;
    return hit;
  }
  return { check, stats: st };
}

// ---------------------------------------------------------------- общий прогон

// input: {name, x, N, sTarget, expect:{det, unknot}, stiffMul?}.
// limits: {maxSteps (200000), maxSec (300), checkEvery, engineOpts, allowJam, verbose, noKkt, drift, strictG5,
//          onStep(rod, step, x, info), trace:{every, max, frames:[]},
//          drive:{steps, before(rod, t, setStiff), after(rod, setStiff)} — после первого покоя ядро «ведут» drive.steps
//          шагов (S10: бегущее окно жёсткости), потом снова ждут покоя; G4, G5, G7 на время ведения не считаются}.
// Возвращает {pass, violated[], metrics{}, final:{x, rod} (не для JSON), samples[]}.
function runToRest(engine, input, limits) {
  limits = Object.assign({ maxSteps: 200000, maxSec: 300 }, limits || {});
  const x0 = Float64Array.from(input.x), N = x0.length / 3, n3 = 3 * N;
  const viol = new Map();                                    // id → первое описание
  const flag = function (id, what) { if (!viol.has(id)) viol.set(id, what || ''); };
  const m = {};                                              // метрики
  const refInv = lab.knotInvariant(x0);
  const inputEdge = lab.edgeStats(x0);
  let curStiff = input.stiffMul ? Float64Array.from(input.stiffMul) : null;
  const tStart = hr();
  const rod = engine.makeRod({ x: Float64Array.from(x0), sTarget: input.sTarget, stiffMul: curStiff ? Float64Array.from(curStiff) : undefined, opts: limits.engineOpts });
  const L0 = rod.L0, form = rod.energyForm, Rring = N * L0 / (2 * Math.PI);
  if (['theta2', 'cos', 'tan'].indexOf(form) < 0) throw new Error('engine reports unknown energyForm: ' + form);
  const setStiff = function (arr) { curStiff = arr ? Float64Array.from(arr) : null; rod.setStiffMul(arr); };
  // G1: длина нити — та, что у входа (SPEC §2: L0 = периметр/N). Без этого ядро могло бы тихо удлинить нить.
  if (!(Math.abs(L0 / inputEdge.L0 - 1) <= 1e-6)) flag('G1', 'rod.L0 = ' + sig(L0 / inputEdge.L0, 9) + ' x input perimeter/N (the thread length was changed)');
  const sweep = limits.noSweep ? null : makeSweep(N, L0);

  let kCheck = limits.checkEvery || checkEvery(N);
  const prev = Float64Array.from(rod.x);
  const WIN = 50, ring = [], hann = new Float64Array(WIN);
  for (let i = 0; i < WIN; i++) ring.push(new Float64Array(n3));
  const IDLE = 301, idleBuf = new Float64Array(IDLE);
  let idleSum = 0, idleN = 0, idleRun = 0, idleMax = 0, g7MinMean = Infinity;
  let step = 0, tEng = 0, tChk = 0, nChk = 0;
  let reached = rod.sEff >= rod.sTarget ? 0 : -1;            // шаг, после которого sEff = sTarget (0 — с самого начала)
  let equalizedAt = inputEdge.maxRelErr <= 1e-3 && Math.abs(inputEdge.L0 - L0) <= 1e-3 * L0 ? 0 : -1;
  let phaseStart = 0;                                        // с этого шага идёт «свободная» фаза (после ведения)
  let ePrev = lab.bendEnergy(prev, form, curStiff), ePrevOk = reached === 0 && equalizedAt === 0;
  let sPrev = rod.sEff, sTargetPrev = rod.sTarget;
  let minClear = Infinity, minClearStep = -1, edgeErrMax = 0, movedMax = 0, maxJ = 0, nJ = 0, maxJRev = 0, maxRev = 0, curvedJ = 0;
  let rises = 0, riseMax = 0, invUncertain = 0, movedMismatch = 0, lastClear = NaN, maxZ = 0, maxZTop = 0, maxZStep = -1;
  let stopReason = '', restCount = 0, driveLeft = 0, driveState = limits.drive ? 'wait' : 'none', firstRestStep = -1;
  const omega = [0, 0, 0], c0 = centroid(prev);
  const samples = [];
  const trace = limits.trace || null;
  if (trace) { trace.frames = trace.frames || []; trace.every = trace.every || 10; trace.max = trace.max || 240; }
  const pushFrame = function () {
    if (!trace) return;
    trace.frames.push({ step, sEff: rod.sEff, x: Array.from(rod.x, function (v) { return +v.toPrecision(7); }) });
    if (trace.frames.length > trace.max) { trace.frames = trace.frames.filter(function (f, i) { return i % 2 === 0; }); trace.every *= 2; }
  };
  pushFrame();
  let tLog = hr();

  // эталонный замер: запрет и инвариант
  function check(atRest) {
    const t0 = hr(), x = rod.x;
    const cl = lab.clearance(x, rod.sEff), inv = lab.knotInvariant(x);
    tChk += hr() - t0; nChk++;
    lastClear = cl.clear;
    if (cl.clear < minClear) { minClear = cl.clear; minClearStep = step; }
    if (!(cl.clear >= 0.90)) flag('G2', 'clear ' + sig(cl.clear) + ' at step ' + step + ' (' + cl.kind + ' ' + cl.i + ',' + cl.j + ')');
    const same = lab.sameKnotInvariant(refInv, inv);
    if (!same) { if (inv.ok) flag('G3', 'knot invariant changed at step ' + step + ': det ' + refInv.det1 + ' -> ' + inv.det1); else invUncertain++; }
    if (limits.keepSamples !== false) samples.push({ step, sEff: sig(rod.sEff / rod.sTarget, 6), clear: sig(cl.clear, 6), E: sig(lab.normE(x), 7), det: inv.det1, invOk: inv.ok });
    if (atRest) {
      if (!(cl.clear >= 0.999)) flag('G2', 'clear at rest ' + sig(cl.clear, 6));
      if (!same || !inv.ok) flag('G3', 'knot invariant at rest: det ' + refInv.det1 + ' -> ' + inv.det1 + (inv.ok ? '' : ' (projections disagree)'));
    }
    return { cl, inv };
  }
  // окно дрожания: последние n шагов (n ≤ 50). J — индекс из SPEC; rev — доля пути (по парам соседних шагов),
  // на которой вершина развернулась (Δ_t·Δ_{t+1} < 0). Гладкое движение по дуге даёт J до 0.3 при rev ≈ 0
  // (хорда короче дуги), дребезг и колебания — rev от 2/период и выше; нарушением считается J > 0.2 при rev > 0.02
  // (limits.strictG5 — по букве SPEC, только J > 0.2).
  function jitter(n) {
    const win = [];
    for (let q = n - 1; q >= 0; q--) win.push(ring[(step - q) % WIN]);
    const j = lab.jitterIndex(win);
    if (j.pathMean < 1e-5 * L0) return;
    nJ++;
    let wAll = 0, wRev = 0;
    for (let t = 0; t + 1 < n; t++) {
      const a = win[t], b = win[t + 1];
      for (let i = 0; i < N; i++) {
        const k = 3 * i, dot = a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2];
        const w = Math.sqrt(a[k] * a[k] + a[k + 1] * a[k + 1] + a[k + 2] * a[k + 2]) + Math.sqrt(b[k] * b[k] + b[k + 1] * b[k + 1] + b[k + 2] * b[k + 2]);
        wAll += w; if (dot < 0) wRev += w;
      }
    }
    const rev = wAll > 0 ? wRev / wAll : 0;
    // амплитуда колебания с периодом 2 шага поперёк пути вершины: x_t = гладкий путь + (−1)^t·a даёт смещения
    // Δ_t = гладкая часть ∓ 2a·(−1)^t. Берётся часть Δ_t поперёк местного направления пути τ_t ∝ Δ_{t−1} + 2Δ_t + Δ_{t+1}
    // (в этой сумме колебание с периодом 2 сокращается; неровный шаг по времени вдоль кривого пути поперечной части не
    // даёт), затем a = |Σ w_t(−1)^t e_t| / 2Σw_t с окном Ханна w_t (гасит вклад гладкой части).
    // zRms — среднеквадратичное по вершинам, zTop — наибольшее; в единицах L0.
    let z2 = 0, zmx = 0;
    if (n >= 12) {
      const nn = n - 2; let sw = 0;
      for (let t = 0; t < nn; t++) { const w = Math.sin(Math.PI * (t + 0.5) / nn); hann[t] = (t % 2 ? -1 : 1) * w * w; sw += w * w; }
      for (let i = 0; i < N; i++) {
        const k = 3 * i; let ax = 0, ay = 0, az = 0;
        for (let t = 1; t + 1 < n; t++) {
          const p = win[t - 1], c = win[t], q = win[t + 1], h = hann[t - 1];
          const tx = p[k] + 2 * c[k] + q[k], ty = p[k + 1] + 2 * c[k + 1] + q[k + 1], tz = p[k + 2] + 2 * c[k + 2] + q[k + 2], tt = tx * tx + ty * ty + tz * tz;
          const f = tt > 0 ? (c[k] * tx + c[k + 1] * ty + c[k + 2] * tz) / tt : 0;
          ax += h * (c[k] - f * tx); ay += h * (c[k + 1] - f * ty); az += h * (c[k + 2] - f * tz);
        }
        const z = (ax * ax + ay * ay + az * az) / (4 * sw * sw);
        z2 += z; if (z > zmx) zmx = z;
      }
    }
    const zRms = Math.sqrt(z2 / N) / L0, zTop = Math.sqrt(zmx) / L0;
    if (zRms > maxZ) { maxZ = zRms; maxZStep = step; }
    if (zTop > maxZTop) maxZTop = zTop;
    if (j.J > maxJ) { maxJ = j.J; maxJRev = rev; }
    if (rev > maxRev) maxRev = rev;
    if (j.J > 0.2) {
      const where = 'jitter index ' + sig(j.J, 3) + ' in steps ' + (step - n + 1) + '..' + step + ', reversals on ' + sig(100 * rev, 2) + ' % of the path';
      if (rev > 0.02 || limits.strictG5) flag('G5', where); else { curvedJ++; if (!m.g5Note) m.g5Note = where + ' — smooth curved motion, not counted'; }
    }
  }

  let last = null;
  for (;;) {
    if (driveState === 'on') limits.drive.before(rod, limits.drive.steps - driveLeft, setStiff);
    const t0 = hr();
    const info = rod.step();
    tEng += hr() - t0;
    step++;
    const x = rod.x;
    // --- смещения, G8
    const D = ring[step % WIN];
    let moved = 0, finite = x.length === n3;
    for (let i = 0; i < N && finite; i++) {
      const a = 3 * i, dx = x[a] - prev[a], dy = x[a + 1] - prev[a + 1], dz = x[a + 2] - prev[a + 2];
      D[a] = dx; D[a + 1] = dy; D[a + 2] = dz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (!(d2 < Infinity)) finite = false; else if (d2 > moved) moved = d2;
    }
    if (!finite || !(rod.sEff > 0 && rod.sEff < Infinity) || (info && (info.moved !== info.moved || info.E !== info.E))) {
      flag('G8', 'NaN/Inf at step ' + step); stopReason = 'nan'; break;
    }
    moved = Math.sqrt(moved);
    if (sweep) {
      const hit = sweep.check(prev, D, moved);
      if (hit) flag('G3', 'segments ' + hit.i + ' and ' + hit.j + ' pass through each other during step ' + step + ' (at ' + sig(100 * hit.t, 3) + ' % of the step; distance before the step ' + sig(hit.d0 / L0, 3) + '·L0)');
    }
    if (moved > movedMax) movedMax = moved;
    if (moved > 0.6 * L0) flag('G8', 'moved ' + sig(moved / L0, 3) + '·L0 at step ' + step);
    if (info && Math.abs(info.moved - moved) > 0.1 * moved + 1e-9 * L0) movedMismatch++;
    if (limits.drift) { const w = rigidOmega(prev, D, N); omega[0] += w[0]; omega[1] += w[1]; omega[2] += w[2]; }
    prev.set(x);
    // --- длины, G1
    const es = lab.edgeStats(x), edgeErr = Math.max(Math.abs(es.minEdge - L0), Math.abs(es.maxEdge - L0)) / L0;
    if (equalizedAt < 0 && edgeErr <= 1e-3) equalizedAt = step;
    if (step > 50) {
      if (edgeErr > edgeErrMax) edgeErrMax = edgeErr;
      if (edgeErr > 1e-3) flag('G1', 'edge error ' + sig(edgeErr, 3) + '·L0 at step ' + step);
    }
    // --- набухание
    const sNow = rod.sEff, atTarget = sNow >= rod.sTarget;
    if (sNow < sPrev * (1 - 1e-12) && rod.sTarget === sTargetPrev) flag('sEffDecrease', 'sEff decreased at step ' + step);
    const justReached = atTarget && reached < 0;
    if (justReached) reached = step;
    if (!atTarget) reached = -1;
    sPrev = sNow; sTargetPrev = rod.sTarget;
    // --- энергия, G4
    const free = driveState !== 'on' && driveState !== 'justOff';
    const E = lab.bendEnergy(x, form, curStiff);
    const eOk = atTarget && !justReached && equalizedAt >= 0 && equalizedAt < step && free;
    if (eOk && ePrevOk && E > ePrev * (1 + 1e-6)) { rises++; const r = E / ePrev - 1; if (r > riseMax) riseMax = r; flag('G4', 'energy rose by ' + sig(r, 3) + ' at step ' + step); }
    ePrev = E; ePrevOk = atTarget && equalizedAt >= 0 && free;
    if (driveState === 'justOff') driveState = 'off';
    // --- простои, G7 (вне ведения)
    if (driveState !== 'on') {
      const q = (step - phaseStart - 1) % IDLE;
      if (idleN >= IDLE) idleSum -= idleBuf[q]; else idleN++;
      idleBuf[q] = moved; idleSum += moved;
      if (idleN >= IDLE) { const mean = idleSum / IDLE; if (mean < g7MinMean) g7MinMean = mean; if (mean < 1e-4 * L0) flag('G7', 'mean motion ' + sig(mean / L0, 3) + '·L0 per step over steps ' + (step - IDLE + 1) + '..' + step); }
      if (moved < 1e-4 * L0) { idleRun++; if (idleRun > idleMax) idleMax = idleRun; } else idleRun = 0;
    }
    // --- дрожание, G5: окна по 50 шагов с перекрытием в половину, целиком после набухания и ведения
    const winFrom = Math.max(phaseStart, reached < 0 ? Infinity : reached);
    if (driveState !== 'on' && step % 25 === 0 && step - WIN >= winFrom) jitter(WIN);
    if (limits.onStep) limits.onStep(rod, step, x, info);
    if (trace && step % trace.every === 0) pushFrame();
    // --- замер
    const isDone = !!rod.done;
    if (step === 1 || justReached || (step % kCheck === 0 && !isDone)) {
      check(false);
      if (nChk >= 5 && tChk > 0.3 * (hr() - tStart) && !limits.checkEvery && kCheck < 16 * checkEvery(N)) kCheck *= 2;
    }
    if (limits.verbose && hr() - tLog > 2000) {
      tLog = hr();
      process.stderr.write('    ' + (input.name || '') + ' step ' + step + ' moved ' + sig(moved / L0, 3) + '·L0  Ê ' + sig(lab.normE(x), 6) + '  sEff ' + sig(sNow / rod.sTarget, 4) + '  clear ' + sig(lastClear, 5) + '  ' + Math.round((hr() - tStart) / 1000) + ' s' + (driveState === 'on' ? '  [drive ' + driveLeft + ']' : '') + '\n');
    }
    last = info;
    // --- ведение (S10)
    if (driveState === 'on') {
      if (--driveLeft <= 0) { limits.drive.after(rod, setStiff); driveState = 'justOff'; phaseStart = step; idleN = 0; idleSum = 0; idleRun = 0; ePrevOk = false; }
      if (step >= limits.maxSteps) { stopReason = 'maxSteps'; break; }
      if (hr() - tStart > limits.maxSec * 1000) { stopReason = 'timeout'; break; }
      continue;
    }
    if (isDone) {
      if (driveState === 'wait') {                           // первый покой: начинаем вести
        firstRestStep = step; driveState = 'on'; driveLeft = limits.drive.steps;
        continue;
      }
      const tail = Math.min(WIN, step - winFrom);
      if (tail >= 10 && step % 25 !== 0) jitter(tail);
      break;
    }
    if (step >= limits.maxSteps) { stopReason = 'maxSteps'; break; }
    if (hr() - tStart > limits.maxSec * 1000) { stopReason = 'timeout'; break; }
  }

  // --- итог
  const done = !!rod.done && stopReason === '';
  const xEnd = Float64Array.from(rod.x);
  if (trace && (!trace.frames.length || trace.frames[trace.frames.length - 1].step !== step)) pushFrame();
  m.steps = step; m.done = done; m.reason = done ? (rod.reason || '') : stopReason;
  if (!done) flag('noDone', 'no rest: ' + stopReason + ' after ' + step + ' steps');
  if (done && rod.reason === 'stalled') flag('stalled', 'engine stopped without equilibrium (reason stalled)');
  if (done && rod.reason === 'jammed' && !limits.allowJam) flag('jammed', 'thread does not fit: sEff/sTarget = ' + sig(rod.sEff / rod.sTarget, 4));
  // покой тоньше заданного допустим только как честный 'jammed' (SPEC §1, §5: sEff достигает sTarget точно); иначе ядро,
  // которое вообще не набухает, проходило бы всё (G4 и G5 считаются только после sEff = sTarget)
  if (done && rod.reason !== 'jammed' && !(rod.sEff >= rod.sTarget)) flag('sEffShort', 'rest declared (' + (rod.reason || 'no reason') + ') at sEff/sTarget = ' + sig(rod.sEff / rod.sTarget, 6) + ' < 1');
  let fin = null;
  if (stopReason !== 'nan') {
    fin = check(done);
    const es = lab.edgeStats(xEnd), edgeRest = Math.max(Math.abs(es.minEdge - L0), Math.abs(es.maxEdge - L0)) / L0;
    m.edgeErrRest = sig(edgeRest, 3);
    if (done && edgeRest > 1e-4) flag('G1', 'edge error at rest ' + sig(edgeRest, 3) + '·L0');
    if (done) {
      // G5: в покое вершины неподвижны
      let restMoved = 0;
      for (let q = 0; q < 3; q++) {
        const inf = rod.step(), x = rod.x;
        for (let k = 0; k < n3; k++) { const d = Math.abs(x[k] - xEnd[k]); if (d > restMoved || d !== d) restMoved = d !== d ? Infinity : d; }
        if (inf && inf.moved > restMoved) restMoved = inf.moved;
      }
      m.restMoved = restMoved;
      if (restMoved !== 0) flag('G5', 'vertices move after done: ' + sig(restMoved / L0, 3) + '·L0');
      // G6: честный покой
      if (!limits.noKkt) {
        const t0 = hr();
        try {
          const k = lab.kkt(xEnd, rod.sEff, form, curStiff);
          m.kkt = sig(k.res, 3); m.kktLow = sig(k.resLow, 3); m.kktRel = sig(k.resRel, 3); m.kktMoment = sig(k.resMoment, 3);
          m.kktActive = k.nActive; m.kktPushing = k.nPushing; m.kktConverged = k.converged;
          const pushing = k.nPushing > 0, judged = pushing ? k.resRel : k.resLow, lim = pushing ? 1e-3 : 0.05;
          m.kktRule = pushing ? 'resRel<=1e-3' : 'resLow<=0.05'; m.kktJudged = sig(judged, 3);
          if (!(judged <= lim)) flag('G6', (pushing ? 'resRel ' : 'resLow ') + sig(judged, 3) + ' > ' + lim + ' (res ' + sig(k.res, 3) + ', resLow ' + sig(k.resLow, 3) + ', resRel ' + sig(k.resRel, 3) + ', pushing contacts ' + k.nPushing + ')');
        } catch (e) { m.kkt = null; m.kktError = String(e && e.message || e); flag('G6', 'kkt failed: ' + m.kktError); }
        m.kktMs = Math.round(hr() - t0);
      }
    }
    const cm = lab.circleMetrics(xEnd);
    m.isCircle = cm.isCircle; m.radSpread = sig(cm.radSpread, 3); m.flat = sig(cm.flat, 3);
    m.normE = sig(lab.normE(xEnd), 7);
    m.minClearAtRest = sig(fin.cl.clear, 7);
    m.det = fin.inv.det1; m.invOk = fin.inv.ok;
    const exp = input.expect && typeof input.expect.det === 'number' && input.expect.det < 3e7 ? input.expect.det : null;
    m.detOk = lab.sameKnotInvariant(refInv, fin.inv) && fin.inv.ok && (exp === null || fin.inv.det1 === exp);
    const c1 = centroid(xEnd);
    m.centerShift = sig(Math.hypot(c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]) / Rring, 3);
    if (limits.drift) m.rotDrift = sig(Math.hypot(omega[0], omega[1], omega[2]), 3);
  }
  m.sec = sig((hr() - tStart) / 1000, 4); m.engineSec = sig(tEng / 1000, 4); m.msPerStep = sig(tEng / Math.max(1, step), 4);
  m.normE0 = sig(lab.normE(x0), 7);
  m.minClear = sig(minClear, 7); m.minClearStep = minClearStep;
  m.maxJ = sig(maxJ, 3); m.maxJRev = sig(maxJRev, 3); m.maxRev = sig(maxRev, 3); m.jWindows = nJ; m.jCurvedWindows = curvedJ;
  m.maxZ = sig(maxZ, 3); m.maxZTop = sig(maxZTop, 3); m.maxZStep = maxZStep;
  if (sweep) { const q = sweep.stats; m.sweep = { builds: q.builds, pairsMax: q.pairsMax, exact: q.exact, ccd: q.ccd, uncertain: q.uncertain, share: sig(q.ms / Math.max(1e-9, hr() - tStart), 2) }; }
  m.edgeErrMax = sig(edgeErrMax, 3);
  m.idleMax = idleMax; m.idleMinMean = g7MinMean === Infinity ? null : sig(g7MinMean / L0, 3);
  m.movedMax = sig(movedMax / L0, 3);
  m.energyRises = rises; m.energyRiseMax = sig(riseMax, 3);
  m.sEffRatio = sig(rod.sEff / rod.sTarget, 6); m.swellSteps = reached;
  m.N = N; m.L0 = sig(L0, 8); m.L0ratio = sig(L0 / inputEdge.L0, 9); m.sOverL0 = sig(rod.sTarget / L0, 4); m.energyForm = form;
  m.checks = nChk; m.checkEvery = kCheck; m.checkShare = sig(tChk / Math.max(1e-9, hr() - tStart), 2);
  m.invUncertain = invUncertain; m.refInvOk = refInv.ok; m.movedMismatch = movedMismatch;
  if (firstRestStep >= 0) m.firstRestStep = firstRestStep;
  if (last) m.lastInfo = { moved: sig(last.moved / L0, 3), E: sig(last.E, 7), contacts: last.contacts, dt: sig(last.dt, 3) };
  const violated = Array.from(viol.keys()), why = {};
  for (const e of viol) why[e[0]] = e[1];
  const res = { pass: violated.length === 0, violated, why, metrics: m, samples };
  Object.defineProperty(res, 'final', { value: { x: xEnd, rod }, enumerable: false });
  return res;
}

// ---------------------------------------------------------------- сценарии

// один случай сценария: прогон + свои условия. extra(res, add) добавляет нарушения сценария; only — список
// требований, которые входят в pass (остальные уходят в violatedOther).
function runCase(ctx, id, input, lim, extra, only) {
  const limits = Object.assign({}, ctx.limits, lim || {});
  if (ctx.traceAll) limits.trace = { every: ctx.traceEvery || 10 };
  let out;
  const t0 = hr();
  try {
    const res = runToRest(ctx.engine, input, limits);
    const add = function (idv, what) { if (res.violated.indexOf(idv) < 0) { res.violated.push(idv); res.why[idv] = what || ''; } };
    if (extra) extra(res, add);
    out = { id, case: input.name, pass: false, violated: res.violated, why: res.why, metrics: res.metrics };
    if (only) {
      out.violatedOther = res.violated.filter(function (v) { return /^G\d$/.test(v) && only.indexOf(v) < 0; });
      out.violated = res.violated.filter(function (v) { return out.violatedOther.indexOf(v) < 0; });
    }
    out.pass = out.violated.length === 0;
    // детерминизм: тот же вход второй раз за батарею (S5 и база S6) обязан дать ту же траекторию бит в бит
    const memo = ctx.memo[input.name];
    if (memo && res.metrics.done && (!lim || lim.repeatOk)) {
      let same = memo.steps === res.metrics.steps && memo.x.length === res.final.x.length;
      for (let k = 0; same && k < memo.x.length; k++) if (memo.x[k] !== res.final.x[k]) same = false;
      out.metrics.repeatIdentical = same;
      if (!same) { out.violated.push('nondeterministic'); out.why.nondeterministic = 'second run of the same input differs (steps ' + memo.steps + ' vs ' + res.metrics.steps + ')'; out.pass = false; }
    } else if (res.metrics.done && (!lim || lim.repeatOk)) ctx.memo[input.name] = { steps: res.metrics.steps, x: res.final.x };
    if (ctx.keepSamples) out.samples = res.samples;
    Object.defineProperty(out, 'final', { value: res.final, enumerable: false });
    if (ctx.traceAll) ctx.traces[id + ':' + input.name] = { N: input.N, every: limits.trace.every, frames: limits.trace.frames };
  } catch (e) {
    out = { id, case: input.name, pass: false, violated: ['crash'], why: { crash: String(e && e.stack || e).split('\n').slice(0, 4).join(' | ') }, metrics: { sec: sig((hr() - t0) / 1000, 3) } };
  }
  ctx.report(out);
  return out;
}
function summary(ctx, id, name, violated, why, metrics) {
  const out = { id, case: name, pass: violated.length === 0, violated, why: why || {}, metrics: metrics || {}, summary: true };
  ctx.report(out);
  return out;
}

const SCENARIOS = {
  // S1 окружность: done за ≤ 30 шагов, форма не изменилась, Ê = 1
  S1: function (ctx) {
    const out = [];
    for (const N of ctx.quick ? [64, 256] : [64, 256, 1024]) {
      const inp = gen.circle(N);
      out.push(runCase(ctx, 'S1', inp, null, function (res, add) {
        const x = res.final.x, R = inp.meta.R;
        let dev = 0;
        for (let i = 0; i < N; i++) dev = Math.max(dev, Math.hypot(x[3 * i] - inp.x[3 * i], x[3 * i + 1] - inp.x[3 * i + 1], x[3 * i + 2] - inp.x[3 * i + 2]));
        res.metrics.shapeDev = sig(dev / R, 3);
        if (res.metrics.steps > 30) add('slowDone', 'done after ' + res.metrics.steps + ' steps (limit 30)');
        if (!(dev < 1e-6 * R)) add('shapeChanged', 'vertices moved by ' + sig(dev / R, 3) + '·R');
        if (!(Math.abs(res.metrics.normE - 1) <= 1e-3)) add('E', 'Ê = ' + res.metrics.normE);
      }));
    }
    return out;
  },
  // S2 окружность + мода Фурье: возврат без перелёта
  S2: function (ctx) {
    const out = [], N = ctx.quick ? 128 : 256;
    for (const mode of ['in', 'out']) for (const mm of [2, 3, 5, 10]) {
      const inp = gen.fourierCircle(N, mm, 0.05, mode);
      const amp = function (x) { const a = gen.modeAmp(x, mm); return mode === 'in' ? a.inC : a.outC; };
      const a0 = amp(inp.x);
      let minRatio = 1, to1R = -1, to1A = -1;
      out.push(runCase(ctx, 'S2', inp, {
        onStep: function (rod, step, x) {
          const r = amp(x) / a0;
          if (r < minRatio) minRatio = r;
          if (to1R < 0 && Math.abs(r * a0) <= 0.01) to1R = step;
          if (to1A < 0 && Math.abs(r) <= 0.01) to1A = step;
        }
      }, function (res, add) {
        res.metrics.amp0 = sig(a0, 4); res.metrics.ampMinRatio = sig(minRatio, 3);
        res.metrics.stepsTo1pctR = to1R; res.metrics.stepsTo1pctOfStart = to1A;
        if (minRatio < -0.02) add('overshoot', 'mode amplitude changed sign: ' + sig(minRatio, 3) + ' of the start');
        if (!(res.metrics.radSpread < 1e-3 && res.metrics.flat < 1e-3)) add('notCircle', 'radSpread ' + res.metrics.radSpread + ', flat ' + res.metrics.flat);
      }));
    }
    return out;
  },
  // S3 эллипс 2:1 → окружность
  S3: function (ctx) {
    const out = [];
    for (const N of ctx.quick ? [128] : [128, 512, 1300]) {
      out.push(runCase(ctx, 'S3', gen.ellipse(N, 2), null, function (res, add) {
        if (!(res.metrics.radSpread < 0.01)) add('notCircle', 'radSpread ' + res.metrics.radSpread);
      }));
    }
    return out;
  },
  // S4 тривиальные узлы с одним проходом → окружность (пряди обязаны скользить)
  S4: function (ctx) {
    const N = ctx.quick ? 128 : 256, chk = function (res, add) { if (!res.metrics.isCircle) add('notCircle', 'radSpread ' + res.metrics.radSpread + ', flat ' + res.metrics.flat); };
    return [runCase(ctx, 'S4', gen.lemniscateGap(N, 1.5), null, chk), runCase(ctx, 'S4', gen.doubleRing(N), null, chk)];
  },
  // S5 трилистник: det 3, покой, Ê(L/s = 200) ∈ [4.0, 4.3], сходимость по N
  S5: function (ctx) {
    const out = [], E = {};
    for (const ratio of [200, 60]) for (const N of ctx.quick ? [128] : [128, 256, 512]) {
      const r = runCase(ctx, 'S5', gen.torusKnot(2, 3, N, { ratio }), null, function (res, add) {
        if (res.metrics.det !== 3 || !res.metrics.detOk) add('det', 'det ' + res.metrics.det + ' (expected 3)');
        if (ratio === 200 && !(res.metrics.normE >= 4.0 && res.metrics.normE <= 4.3)) add('E-range', 'Ê = ' + res.metrics.normE + ' outside [4.0, 4.3]');
      });
      out.push(r);
      if (r.metrics.done) E[ratio + ':' + N] = r.metrics.normE;
    }
    if (!ctx.quick) {
      const v = [], why = {}, mt = {};
      for (const ratio of [200, 60]) {
        const a = E[ratio + ':256'], b = E[ratio + ':512'];
        if (a === undefined || b === undefined) { v.push('N-convergence'); why['N-convergence'] = 'runs at N = 256/512 did not reach rest'; continue; }
        const d = Math.abs(a - b) / b; mt['dE_r' + ratio] = sig(d, 3);
        if (!(d < 0.02)) { v.push('N-convergence'); why['N-convergence'] = 'Ê(256) = ' + a + ', Ê(512) = ' + b + ' at L/s = ' + ratio; }
      }
      out.push(summary(ctx, 'S5', 'convergence in N', Array.from(new Set(v)), why, mt));
    }
    return out;
  },
  // S6 инвариантности: поворот+сдвиг, сдвиг нумерации, разворот, масштаб
  S6: function (ctx) {
    const N = ctx.quick ? 128 : 256, base = gen.torusKnot(2, 3, N), out = [];
    const drift = function (res, add) {
      if (!(res.metrics.centerShift < 1e-3)) add('drift', 'centre moved by ' + res.metrics.centerShift + '·R');
      if (!(res.metrics.rotDrift < 1e-2)) add('rotDrift', 'rigid rotation accumulated: ' + res.metrics.rotDrift + ' rad');
    };
    const b = runCase(ctx, 'S6', base, { drift: true, repeatOk: true }, drift);
    out.push(b);
    for (const v of [gen.rotated(base, 1), gen.relabeled(base, 37), gen.reversed(base), gen.scaled(base, 7)]) {
      out.push(runCase(ctx, 'S6', v, { drift: true }, function (res, add) {
        drift(res, add);
        if (!b.metrics.done || !res.metrics.done) { add('compare', 'no rest in the base or the transformed run'); return; }
        const dE = Math.abs(res.metrics.normE - b.metrics.normE) / b.metrics.normE, dS = Math.abs(res.metrics.steps - b.metrics.steps) / b.metrics.steps;
        res.metrics.dE = sig(dE, 3); res.metrics.dSteps = sig(dS, 3);
        if (!(dE <= 0.01)) add('E-diff', 'Ê ' + res.metrics.normE + ' vs ' + b.metrics.normE);
        if (!(dS <= 0.15)) add('steps-diff', 'steps ' + res.metrics.steps + ' vs ' + b.metrics.steps);
      }));
    }
    return out;
  },
  // S7 лифты приложения
  S7: function (ctx) {
    const names = ctx.quick ? ['trefoil', 'figure8'] : ['trefoil', 'figure8', 'cinquefoil', 'septafoil', 'rand12', 'rand30', 'rand60'];
    return names.map(function (nm) {
      return runCase(ctx, 'S7', gen.loadDump(nm), { allowJam: true }, function (res, add) { if (!res.metrics.detOk) add('det', 'det ' + res.metrics.det); });
    });
  },
  // S8 тривиальные узлы приложения: доля окружностей, время
  S8: function (ctx) {
    const names = ctx.quick ? ['unknot50_s1'] : ['unknot50_s1', 'unknot50_s2', 'unknot50_s3', 'unknot100_s1', 'unknot100_s2', 'unknot100_s3', 'unknot200_s1', 'unknot200_s2', 'unknot200_s3'];
    const out = names.map(function (nm) { return runCase(ctx, 'S8', gen.loadDump(nm), { allowJam: true }); });
    const circ = out.filter(function (r) { return r.metrics.isCircle; }).length;
    const t200 = out.filter(function (r) { return /unknot200/.test(r.case); }).map(function (r) { return r.metrics.sec; });
    const v = [], why = {};
    if (t200.length && !(Math.max.apply(null, t200) <= 60) || out.some(function (r) { return /unknot200/.test(r.case) && !r.metrics.done; })) { v.push('goal200'); why.goal200 = '200 crossings: ' + t200.join(', ') + ' s (goal 60 s)'; }
    out.push(summary(ctx, 'S8', 'circles ' + circ + '/' + names.length, v, why, { circles: circ, of: names.length, sec200: t200 }));
    return out;
  },
  // S9 стресс: шум, почти нулевой зазор, пила. Только G1–G3, G8 и достижение покоя.
  S9: function (ctx) {
    const N = ctx.quick ? 128 : 256, tre = gen.torusKnot(2, 3, N), only = ['G1', 'G2', 'G3', 'G8'];
    const inputs = [gen.noisy(tre, 0.3, 1), gen.lemniscateGap(N, 0.02 * tre.L0 / tre.sTarget), gen.sawtooth(tre, 0.3)];
    if (!ctx.quick) inputs.push(gen.noisy(gen.loadDump('figure8'), 0.3, 1));
    return inputs.map(function (inp) { return runCase(ctx, 'S9', inp, { allowJam: true }, null, only); });
  },
  // S10 бегущее окно жёсткости ×1e4 шириной N/100, 0.1 вершины за шаг, один обход
  S10: function (ctx) {
    const inputs = ctx.quick ? [gen.torusKnot(2, 3, 128)] : [gen.loadDump('trefoil'), gen.loadDump('rand30')];
    return inputs.map(function (inp) {
      const N = inp.N, w = Math.max(1, N / 100), arr = new Float64Array(N);
      const drive = {
        steps: 10 * N,
        before: function (rod, t, setStiff) {
          const c = (0.1 * t) % N;
          for (let i = 0; i < N; i++) { let d = Math.abs(i - c); if (d > N - d) d = N - d; arr[i] = d <= w / 2 ? 1e4 : 1; }
          setStiff(arr);
        },
        after: function (rod, setStiff) { setStiff(null); }
      };
      const named = Object.assign({}, inp, { name: inp.name + '+wave' });
      return runCase(ctx, 'S10', named, { drive, allowJam: true }, null, ['G1', 'G2', 'G3', 'G6', 'G8']);
    });
  },
  // S11 производительность: мс/шаг на лифтах, рост ~линейный
  S11: function (ctx) {
    const names = ctx.quick ? ['trefoil', 'rand30'] : ['trefoil', 'rand30', 'unknot200_s1', 'perf2600'];
    const nSteps = ctx.quick ? 300 : 1000, tMax = ctx.quick ? 15 : 60, rows = [], out = [];
    for (const nm of names) {
      let r;
      try {
        const inp = gen.loadDump(nm), rod = ctx.engine.makeRod({ x: Float64Array.from(inp.x), sTarget: inp.sTarget, opts: ctx.limits.engineOpts });
        const t0 = hr();
        let n = 0, t = 0, bad = false;
        while (n < nSteps && !rod.done && hr() - t0 < tMax * 1000) {
          const a = hr(); const info = rod.step(); t += hr() - a; n++;
          if (info && info.moved !== info.moved) { bad = true; break; }
        }
        const x = rod.x;
        for (let k = 0; k < x.length && !bad; k++) if (!(Math.abs(x[k]) < Infinity)) bad = true;
        const ms = t / Math.max(1, n);
        rows.push({ N: inp.N, ms });
        const v = bad ? ['G8'] : [];
        r = { id: 'S11', case: nm, pass: v.length === 0, violated: v, why: bad ? { G8: 'NaN/Inf' } : {}, metrics: { N: inp.N, steps: n, sec: sig((hr() - t0) / 1000, 4), msPerStep: sig(ms, 4), usPerVertex: sig(1000 * ms / inp.N, 3), done: !!rod.done, reason: rod.reason || '', sEffRatio: sig(rod.sEff / rod.sTarget, 4) } };
      } catch (e) {
        r = { id: 'S11', case: nm, pass: false, violated: ['crash'], why: { crash: String(e && e.stack || e).split('\n').slice(0, 4).join(' | ') }, metrics: {} };
      }
      ctx.report(r); out.push(r);
    }
    const v = [], why = {}, mt = { table: rows.map(function (q) { return { N: q.N, msPerStep: sig(q.ms, 4) }; }) };
    if (rows.length >= 2) {                                  // наклон log(мс) по log(N), наименьшие квадраты
      let sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (const q of rows) { const a = Math.log(q.N), b = Math.log(q.ms); sx += a; sy += b; sxx += a * a; sxy += a * b; }
      const n = rows.length, slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
      mt.slope = sig(slope, 3);
      if (!(slope <= 1.5)) { v.push('nonlinear'); why.nonlinear = 'ms/step grows as N^' + sig(slope, 3); }
    }
    const tgt = function (N) { return 0.3 * N / 260; };      // ориентир SPEC: 0.3 мс при N = 260, 1.5 мс при N = 1300
    mt.targetOk = rows.every(function (q) { return q.ms <= tgt(q.N); });
    process.stderr.write('  S11 ms/step: ' + rows.map(function (q) { return 'N=' + q.N + ' ' + sig(q.ms, 3) + ' (target ' + sig(tgt(q.N), 2) + ')'; }).join(', ') + '\n');
    out.push(summary(ctx, 'S11', 'ms/step table', v, why, mt));
    return out;
  },
  // S12 ведомая фаза (SPEC §6): после первого покоя — самоотталкивание нити (repelForce из stirlab.js) через rod.setExt
  // на каждом шаге; во время ведения G1, G8 и непрерывная проверка прохода прядей — на каждом шаге стендом, эталонный
  // запрет (G2: clear ≥ 0.90) и инвариант узла (G3) — тоже на каждом шаге; покой при силе не объявляется. Потом
  // setExt(null) и обычные G1–G8 до покоя; у трилистника Ê покоя — как без ведения (1e-3).
  S12: function (ctx) {
    const stir = require('./stirlab.js');
    if (typeof ctx.engine.makeRod !== 'function') return [];
    const thin = function (inp) { const w = Math.max(1, 5 - 4 * (inp.meta.crossings || 0) / 100) / 5; return Object.assign({}, inp, { sTarget: inp.sTarget * w, name: inp.name + '+repel' }); };
    const inputs = ctx.quick ? [thin(gen.loadDump('trefoil'))] : [thin(gen.loadDump('trefoil')), thin(gen.loadDump('rand30'))];
    return inputs.map(function (inp) {
      const N = inp.N, F = new Float64Array(3 * N), refInv = lab.knotInvariant(inp.x), isTre = /^trefoil/.test(inp.name);
      let driving = false, eRest0 = NaN, drvSteps = 0, drvRej = 0, drvDone = 0, drvMinClear = Infinity, drvInvBad = 0, drvMovedMax = 0, noSetExt = false, eDrvMax = 0;
      const drive = {
        steps: ctx.quick ? 150 : 300,
        before: function (rod, t) {
          if (typeof rod.setExt !== 'function') { noSetExt = true; return; }
          if (t === 0) eRest0 = lab.normE(rod.x);
          driving = true;
          stir.repelForce(rod.x, N, rod.L0, 4 * inp.sTarget, 8, 100, F);
          rod.setExt(F);
        },
        after: function (rod) { driving = false; if (typeof rod.setExt === 'function') rod.setExt(null); }
      };
      return runCase(ctx, 'S12', inp, {
        drive, allowJam: true,
        onStep: function (rod, step, x, info) {
          if (!driving) return;
          drvSteps++; if (info && info.rejected) drvRej++; if (rod.done) drvDone++;
          if (info && info.moved > drvMovedMax) drvMovedMax = info.moved;
          const c = lab.clearance(x, rod.sEff).clear, inv = lab.knotInvariant(x), e = lab.normE(x);
          if (c < drvMinClear) drvMinClear = c;
          if (inv.ok && !lab.sameKnotInvariant(refInv, inv)) drvInvBad++;
          if (e > eDrvMax) eDrvMax = e;
        }
      }, function (res, add) {
        const mt = res.metrics;
        mt.drvSteps = drvSteps; mt.drvRejected = drvRej; mt.drvMinClear = sig(drvMinClear, 7); mt.drvMovedMax = sig(drvMovedMax / mt.L0, 3); mt.normERest0 = sig(eRest0, 7); mt.normEDrivenMax = sig(eDrvMax, 5);
        if (noSetExt) { add('noSetExt', 'the engine has no setExt'); return; }
        if (drvSteps < drive.steps) add('driveShort', 'only ' + drvSteps + ' driven steps of ' + drive.steps);
        if (drvDone > 0) add('doneWhileDriven', 'rest declared on ' + drvDone + ' driven steps');
        if (!(drvMinClear >= 0.90)) add('G2', 'clear ' + sig(drvMinClear) + ' during the driven phase');
        if (drvInvBad > 0) add('G3', 'knot invariant changed on ' + drvInvBad + ' driven steps');
        if (!mt.detOk) add('det', 'det ' + mt.det);
        if (isTre && mt.done && !(Math.abs(mt.normE / eRest0 - 1) <= 1e-3)) add('E-return', 'Ê at rest ' + mt.normE + ' after the driven phase, ' + sig(eRest0, 7) + ' before it');
      });
    });
  }
};

// ---------------------------------------------------------------- батарея и вывод

const COLS = [['id', 4], ['case', 30], ['pass', 5], ['steps', 7], ['sec', 7], ['ms/st', 7], ['Ê', 8], ['minClr', 7], ['restClr', 8], ['maxJ', 6], ['G6val', 9], ['edgeErr', 8], ['idle', 5], ['det', 4], ['circ', 5], ['reason', 11], ['violated', 0]];
function fmtRow(r) {
  const m = r.metrics || {};
  const cell = function (v, n) { return v === undefined || v === null ? '-' : typeof v === 'number' ? String(sig(v, n || 3)) : String(v); };
  const v = [r.id, r.case, r.pass ? 'ok' : 'FAIL', cell(m.steps, 7), cell(m.sec, 3), cell(m.msPerStep, 3), cell(m.normE, 5), cell(m.minClear, 4), cell(m.minClearAtRest, 6),
    cell(m.maxJ, 2), cell(m.kktJudged, 2), cell(m.edgeErrRest !== undefined ? Math.max(m.edgeErrMax || 0, m.edgeErrRest) : undefined, 2), cell(m.idleMax), m.detOk === undefined ? '-' : m.detOk ? 'ok' : 'BAD',
    m.isCircle === undefined ? '-' : m.isCircle ? 'yes' : 'no', cell(m.reason), (r.violated || []).join(',') + (r.violatedOther && r.violatedOther.length ? ' (' + r.violatedOther.join(',') + ')' : '')];
  return v.map(function (s, i) { const w = COLS[i][1]; return w ? (s.length > w ? s.slice(0, w) : s + ' '.repeat(w - s.length)) : s; }).join(' ');
}
function formatTable(results) {
  const head = COLS.map(function (c) { return c[1] ? c[0] + ' '.repeat(Math.max(0, c[1] - c[0].length)) : c[0]; }).join(' ');
  return [head].concat(results.map(fmtRow)).join('\n');
}

function runScenario(ctx, id) {
  if (!SCENARIOS[id]) throw new Error('unknown scenario ' + id);
  try { return SCENARIOS[id](ctx); }
  catch (e) {                                                // сбой вне прогона (генератор, файл лифта)
    const r = { id, case: 'scenario', pass: false, violated: ['crash'], why: { crash: String(e && e.stack || e).split('\n').slice(0, 4).join(' | ') }, metrics: {} };
    ctx.report(r);
    return [r];
  }
}

// opts: {only:[ids], quick, verbose, maxSteps, maxSec, engineOpts, checkEvery, trace, quiet}
function runBattery(engine, opts) {
  opts = opts || {};
  const results = [], t0 = hr();
  const ctx = {
    engine, quick: !!opts.quick, keepSamples: !!opts.keepSamples, traceAll: !!opts.trace, traceEvery: opts.traceEvery, traces: {}, memo: {},
    limits: { maxSteps: opts.maxSteps || 200000, maxSec: opts.maxSec || (opts.quick ? 60 : 300), verbose: !!opts.verbose, engineOpts: opts.engineOpts, checkEvery: opts.checkEvery, strictG5: !!opts.strictG5 },
    report: function (r) { results.push(r); if (!opts.quiet) process.stderr.write(fmtRow(r) + '\n'); }
  };
  const ids = opts.only && opts.only.length ? opts.only : Object.keys(SCENARIOS);
  if (!opts.quiet) process.stderr.write('engine ' + engine.name + (opts.quick ? ' (quick)' : '') + '\n' + formatTable([]) + '\n');
  for (const id of ids) runScenario(ctx, id);
  const failed = results.filter(function (r) { return !r.pass; }).map(function (r) { return r.id + ':' + r.case; });
  const byId = {};
  for (const r of results) { byId[r.id] = byId[r.id] === undefined ? r.pass : byId[r.id] && r.pass; }
  return { engine: engine.name, file: engine.file, quick: !!opts.quick, node: process.version, totalSec: sig((hr() - t0) / 1000, 4), pass: failed.length === 0, scenarios: byId, failed, results, traces: opts.trace ? ctx.traces : undefined };
}

function main() {
  const argv = process.argv.slice(2), o = { only: null };
  let engFile = null, outFile = null, inputFile = null, traceFile = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--only') o.only = argv[++i].split(',').map(function (s) { return s.trim().toUpperCase(); }).filter(Boolean);
    else if (a === '--quick') o.quick = true;
    else if (a === '--verbose') o.verbose = true;
    else if (a === '--out') outFile = argv[++i];
    else if (a === '--input') inputFile = argv[++i];
    else if (a === '--trace') traceFile = argv[++i];
    else if (a === '--trace-every') o.traceEvery = +argv[++i];
    else if (a === '--max-steps') o.maxSteps = +argv[++i];
    else if (a === '--max-sec') o.maxSec = +argv[++i];
    else if (a === '--check-every') o.checkEvery = +argv[++i];
    else if (a === '--opts') o.engineOpts = JSON.parse(argv[++i]);
    else if (a === '--samples') o.keepSamples = true;
    else if (a === '--strict-g5') o.strictG5 = true;
    else if (a[0] === '-') { process.stderr.write('unknown option ' + a + '\n'); process.exit(2); }
    else engFile = a;
  }
  if (!engFile) {
    process.stderr.write('usage: node test/rodlab/run.js <engine.js> [--only S1,S5] [--quick] [--out file.json] [--verbose]\n' +
      '       [--input dump.json] [--trace file.json] [--trace-every M] [--max-steps n] [--max-sec s] [--check-every k] [--opts json] [--samples] [--strict-g5]\n');
    process.exit(2);
  }
  const engine = loadEngine(engFile);
  let report, traces = null;
  if (inputFile) {                                           // один произвольный лифт, полный отчёт
    const inp = gen.loadDump(path.resolve(inputFile));
    const lim = { maxSteps: o.maxSteps || 200000, maxSec: o.maxSec || 300, verbose: !!o.verbose, engineOpts: o.engineOpts, checkEvery: o.checkEvery, allowJam: true, drift: true, strictG5: !!o.strictG5 };
    if (traceFile) lim.trace = { every: o.traceEvery || 10 };
    let r;
    try {
      const res = runToRest(engine, inp, lim);
      r = { id: 'IN', case: inp.name, pass: res.pass, violated: res.violated, why: res.why, metrics: res.metrics, samples: res.samples };
    } catch (e) { r = { id: 'IN', case: inp.name, pass: false, violated: ['crash'], why: { crash: String(e && e.stack || e) }, metrics: {} }; }
    process.stderr.write('engine ' + engine.name + '\n' + formatTable([r]) + '\n');
    for (const k in r.why) process.stderr.write('  ' + k + ': ' + r.why[k] + '\n');
    report = { engine: engine.name, file: engine.file, node: process.version, pass: r.pass, results: [r] };
    if (traceFile) traces = { N: inp.N, name: inp.name, every: lim.trace.every, frames: lim.trace.frames };
  } else {
    o.trace = !!traceFile;
    report = runBattery(engine, o);
    traces = report.traces; delete report.traces;
    process.stderr.write('\n' + (report.pass ? 'ALL PASS' : 'FAILED: ' + report.failed.join('; ')) + '  (' + report.totalSec + ' s)\n');
    for (const r of report.results) if (!r.pass) for (const k of r.violated) process.stderr.write('  ' + r.id + ' ' + r.case + ' — ' + k + ': ' + (r.why[k] || '') + '\n');
  }
  if (traceFile && traces) fs.writeFileSync(traceFile, JSON.stringify(traces));
  const json = JSON.stringify(report, null, 1);
  if (outFile) fs.writeFileSync(outFile, json); else process.stdout.write(json + '\n');
  process.exitCode = report.pass ? 0 : 1;
}

module.exports = { runToRest, runBattery, runScenario, runCase, SCENARIOS, loadEngine, formatTable, checkEvery };
if (require.main === module) main();
