'use strict';
// lab_selftest.js — самопроверка lab.js на аналитических случаях. Запуск: node lab_selftest.js
// Печатает JSON {ok, failed, n, ms, checks:[{name, ok, value}]}; код возврата 1 при провале.

const fs = require('fs');
const path = require('path');
const L = require('./lab.js');

const PI = Math.PI;
const checks = [];
function check(name, ok, value) { checks.push({ name, ok: !!ok, value: value === undefined ? null : value }); }
function group(name, fn) {
  const t0 = Number(process.hrtime.bigint()) / 1e6;
  try { fn(); } catch (e) { check(name + ' [exception]', false, String(e && e.stack || e).slice(0, 400)); }
  if (process.env.LAB_VERBOSE) console.error(name + ': ' + Math.round(Number(process.hrtime.bigint()) / 1e6 - t0) + ' мс');
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const hr = () => Number(process.hrtime.bigint()) / 1e6;
const r3 = v => +v.toPrecision(6);

// ---------- формы ----------
function sample(N, f) {
  const x = new Float64Array(3 * N);
  for (let i = 0; i < N; i++) { const p = f(2 * PI * i / N); x[3 * i] = p[0]; x[3 * i + 1] = p[1]; x[3 * i + 2] = p[2]; }
  return x;
}
function flat(pts) { const x = new Float64Array(3 * pts.length); pts.forEach((p, i) => { x[3 * i] = p[0]; x[3 * i + 1] = p[1]; x[3 * i + 2] = p[2] || 0; }); return x; }
// N точек через равные длины дуги вдоль плотной замкнутой ломаной
function resample(pts, N) {
  const M = pts.length / 3, cum = [0];
  for (let i = 0; i < M; i++) { const a = 3 * i, b = 3 * ((i + 1) % M); cum.push(cum[i] + Math.hypot(pts[b] - pts[a], pts[b + 1] - pts[a + 1], pts[b + 2] - pts[a + 2])); }
  const out = new Float64Array(3 * N);
  let k = 0;
  for (let i = 0; i < N; i++) {
    const t = cum[M] * i / N;
    while (cum[k + 1] < t) k++;
    const f = (t - cum[k]) / (cum[k + 1] - cum[k]), a = 3 * k, b = 3 * ((k + 1) % M);
    for (let c = 0; c < 3; c++) out[3 * i + c] = pts[a + c] + f * (pts[b + c] - pts[a + c]);
  }
  return out;
}
const circle = (N, R) => sample(N, t => [R * Math.cos(t), R * Math.sin(t), 0]);
// эллипс: N точек точно на кривой через равные длины дуги (квадратура Гаусса + Ньютон), без шума пересэмплирования
function ellipse(N, a, b) {
  const v = t => Math.sqrt(a * a * Math.sin(t) ** 2 + b * b * Math.cos(t) ** 2);
  const gx = [0, 0.5384693101056831, -0.5384693101056831, 0.9061798459386640, -0.9061798459386640], gw = [0.5688888888888889, 0.4786286704993665, 0.4786286704993665, 0.2369268850561891, 0.2369268850561891];
  const integ = (t0, t1) => { let sum = 0; const m = 8, h = (t1 - t0) / m; for (let k = 0; k < m; k++) { const c = t0 + (k + 0.5) * h; for (let q = 0; q < 5; q++) sum += gw[q] * v(c + 0.5 * h * gx[q]); } return sum * 0.5 * h; };
  let len = 0; const K = 16384; for (let k = 0; k < K; k++) len += v(2 * PI * k / K); len *= 2 * PI / K;
  const x = new Float64Array(3 * N); let t = 0;
  for (let i = 0; i < N; i++) {
    x[3 * i] = a * Math.cos(t); x[3 * i + 1] = b * Math.sin(t);
    let tn = t + len / N / v(t);
    for (let it = 0; it < 30; it++) { const d = (integ(t, tn) - len / N) / v(tn); tn -= d; if (Math.abs(d) < 1e-16) break; }
    t = tn;
  }
  return x;
}
const torus = (p, q, R, r) => t => [(R + r * Math.cos(q * t)) * Math.cos(p * t), (R + r * Math.cos(q * t)) * Math.sin(p * t), r * Math.sin(q * t)];
const torusKnot = (N, p, q) => resample(sample(20000, torus(p, q, 2, 0.8)), N);
const fig8 = N => resample(sample(20000, t => [(2 + Math.cos(2 * t)) * Math.cos(3 * t), (2 + Math.cos(2 * t)) * Math.sin(3 * t), Math.sin(4 * t)]), N);
// прямоугольник W×H со скруглением r (r = H/2 — стадион): плотная ломаная по контуру, затем равные дуги
function roundedRect(N, W, H, r) {
  const pts = [], n = 4000, hw = W / 2 - r, hh = H / 2 - r;
  const arc = (cx, cy, a0) => { for (let k = 0; k < n; k++) { const a = a0 + (PI / 2) * k / n; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), 0]); } };
  const line = (x0, y0, x1, y1) => { for (let k = 0; k < n; k++) { const f = k / n; pts.push([x0 + f * (x1 - x0), y0 + f * (y1 - y0), 0]); } };
  line(-hw, -H / 2, hw, -H / 2); arc(hw, -hh, -PI / 2);
  if (hh > 0) line(W / 2, -hh, W / 2, hh); arc(hw, hh, 0);
  line(hw, H / 2, -hw, H / 2); arc(-hw, hh, PI / 2);
  if (hh > 0) line(-W / 2, hh, -W / 2, -hh); arc(-hw, -hh, PI);
  return resample(flat(pts), N);
}
function rotation(rng) {                                  // случайный поворот (кватернион)
  let q = [rng() - 0.5, rng() - 0.5, rng() - 0.5, rng() - 0.5];
  const l = Math.hypot(q[0], q[1], q[2], q[3]); q = q.map(v => v / l);
  const [w, a, b, c] = q;
  return [[1 - 2 * (b * b + c * c), 2 * (a * b - c * w), 2 * (a * c + b * w)],
    [2 * (a * b + c * w), 1 - 2 * (a * a + c * c), 2 * (b * c - a * w)],
    [2 * (a * c - b * w), 2 * (b * c + a * w), 1 - 2 * (a * a + b * b)]];
}
function transform(x, R, shift, scale) {
  const out = new Float64Array(x.length);
  for (let i = 0; i < x.length; i += 3) for (let c = 0; c < 3; c++) out[i + c] = scale * (R[c][0] * x[i] + R[c][1] * x[i + 1] + R[c][2] * x[i + 2]) + shift[c];
  return out;
}
function noisy(x, amp, rng) { const y = Float64Array.from(x); for (let k = 0; k < y.length; k++) y[k] += amp * (2 * rng() - 1); return y; }
function maxAbs(v) { let m = 0; for (let k = 0; k < v.length; k++) { const a = Math.abs(v[k]); if (a > m) m = a; } return m; }
function loadLift(name) {
  const f = path.join(__dirname, '..', 'out', 'rodlab', name + '.json');
  if (!fs.existsSync(f)) return null;
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  j.x = Float64Array.from(j.x);
  return j;
}

const t00 = hr();

// ================================================================ edgeStats, angles, bendSum, normE
group('edges/angles', () => {
  const tri = flat([[0, 0, 0], [3, 0, 0], [3, 4, 0]]);
  const es = L.edgeStats(tri);
  check('edgeStats: треугольник 3-4-5', es.N === 3 && near(es.L0, 4, 1e-15) && near(es.maxRelErr, 0.25, 1e-15) && es.minEdge === 3 && es.maxEdge === 5, es);
  const c = circle(100, 2), ec = L.edgeStats(c);
  check('edgeStats: правильный 100-угольник', rel(ec.L0, 4 * Math.sin(PI / 100)) < 1e-14 && ec.maxRelErr < 1e-13 && ec.N === 100, ec);
  const at = L.angles(tri);
  check('angles: внешние углы треугольника 3-4-5', near(at[1], PI / 2, 1e-15) && near(at[2], PI - Math.atan(3 / 4), 1e-15) && near(at[0], PI - Math.atan(4 / 3), 1e-15), Array.from(at));
  let worst = 0;
  for (const N of [4, 7, 64, 1024]) { const th = L.angles(circle(N, 1.7)); for (let i = 0; i < N; i++) worst = Math.max(worst, Math.abs(th[i] - 2 * PI / N)); }
  check('angles: правильные N-угольники, θ = 2π/N', worst < 1e-13, worst);
  // малый угол 1e-8: atan2 не теряет точность
  const eps = 1e-8, sm = L.angles(flat([[0, 0, 0], [1, 0, 0], [1 + Math.cos(eps), Math.sin(eps), 0], [0.5, 5, 0]]));
  check('angles: малый угол 1e-8', Math.abs(sm[1] - eps) < 1e-16, sm[1]);
  // вне плоскости: угол между (1,0,0) и (0,0,1)
  const sp = L.angles(flat([[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 3, 3]]));
  check('angles: прямой угол вне плоскости', near(sp[1], PI / 2, 1e-15), sp[1]);
  worst = 0;
  for (const N of [16, 256, 1024]) { const x = circle(N, 3); worst = Math.max(worst, Math.abs(L.normE(x) - 1), Math.abs(L.bendSum(x) - 4 * PI * PI / N) * N); }
  check('bendSum/normE: окружность, Ê = 1', worst < 1e-11, worst);
  // дважды пройденная окружность: Ê = 4
  const N = 200, dbl = sample(N, t => [Math.cos(2 * t), Math.sin(2 * t), 0.01 * Math.sin(t)]);
  check('normE: двойная окружность, Ê ≈ 4', near(L.normE(dbl), 4, 2e-3), L.normE(dbl));
  const tk = torusKnot(120, 2, 3), R = rotation(L.mulberry32(5));
  check('normE: инвариантность к повороту, сдвигу, масштабу', rel(L.normE(tk), L.normE(transform(tk, R, [3, -2, 7], 7))) < 1e-12, L.normE(tk));
  check('normE: трилистник (тор) > 4', L.normE(tk) > 4, L.normE(tk));
});

// ================================================================ bendEnergy, bendGrad
function fdGrad(x, form, m, coords, h) {
  const out = new Float64Array(coords.length), y = Float64Array.from(x);
  coords.forEach((k, q) => { const v = y[k]; y[k] = v + h; const ep = L.bendEnergy(y, form, m); y[k] = v - h; const em = L.bendEnergy(y, form, m); y[k] = v; out[q] = (ep - em) / (2 * h); });
  return out;
}
group('bend', () => {
  const N = 12, th = 2 * PI / N, x = circle(N, 1.3);
  const m = Float64Array.from({ length: N }, (_, i) => i + 1), sm = N * (N + 1) / 2;
  const an = { theta2: th * th, cos: 2 * (1 - Math.cos(th)), tan: 4 * Math.tan(th / 2) ** 2 };
  let worst = 0;
  for (const f of ['theta2', 'cos', 'tan']) worst = Math.max(worst, rel(L.bendEnergy(x, f), N * an[f]), rel(L.bendEnergy(x, f, m), sm * an[f]));
  check('bendEnergy: три формы на 12-угольнике, с множителями и без', worst < 1e-13, worst);
  const big = circle(2000, 1), e2 = L.bendEnergy(big, 'theta2');
  check('bendEnergy: при малых углах формы совпадают', rel(e2, L.bendEnergy(big, 'cos')) < 1e-5 && rel(e2, L.bendEnergy(big, 'tan')) < 1e-5 && rel(e2, L.bendSum(big)) < 1e-15, [e2, L.bendEnergy(big, 'cos'), L.bendEnergy(big, 'tan')]);
  let bad = false; try { L.bendEnergy(x, 'nope'); } catch (e) { bad = true; }
  check('bendEnergy: неизвестная форма — исключение', bad);
  // конечные разности: шумный трилистник, случайные множители (включая 0 и 1e4)
  const rng = L.mulberry32(11), tk = noisy(torusKnot(40, 2, 3), 0.08, rng);
  const mm = Float64Array.from({ length: 40 }, () => 0.2 + 3 * rng()); mm[5] = 0; mm[17] = 1e4;
  const all = Array.from({ length: 120 }, (_, k) => k);
  for (const f of ['theta2', 'cos', 'tan']) {
    for (const [tag, mul] of [['m=1', null], ['m случайные', mm]]) {
      const g = L.bendGrad(tk, f, mul), fd = fdGrad(tk, f, mul, all, 1e-6);
      let err = 0; for (let k = 0; k < 120; k++) err = Math.max(err, Math.abs(g[k] - fd[k]));
      check('bendGrad: конечные разности, ' + f + ', ' + tag, err / maxAbs(g) < 1e-6, err / maxAbs(g));
    }
  }
  // острые углы (до ~150°) и почти прямые стыки (ветка малых углов θ < 1e-4)
  const zig = flat([[0, 0, 0], [1, 0.1, 0.2], [0.2, 0.3, 0.1], [1.2, 0.5, -0.3], [0.1, 1.5, 0.4], [-1, 0.7, 0.9], [-0.4, 0.2, -0.5]]);
  const st = noisy(roundedRect(48, 6, 2, 1), 2e-6, L.mulberry32(3));
  for (const f of ['theta2', 'cos', 'tan']) {
    const g = L.bendGrad(zig, f), fd = fdGrad(zig, f, null, Array.from({ length: 21 }, (_, k) => k), 1e-6);
    let err = 0; for (let k = 0; k < 21; k++) err = Math.max(err, Math.abs(g[k] - fd[k]));
    const g2 = L.bendGrad(st, f), c2 = Array.from({ length: 144 }, (_, k) => k), fd2 = fdGrad(st, f, null, c2, 1e-6);
    let err2 = 0; for (let k = 0; k < 144; k++) err2 = Math.max(err2, Math.abs(g2[k] - fd2[k]));
    check('bendGrad: конечные разности, ' + f + ', острые углы и почти прямые стыки', err / maxAbs(g) < 1e-6 && err2 / maxAbs(g2) < 1e-6, [err / maxAbs(g), err2 / maxAbs(g2), 'min θ=' + Math.min(...L.angles(st)).toExponential(1)]);
  }
  // инвариантности: сдвиг (Σg = 0), поворот (Σx×g = 0), масштаб (Σx·g = 0)
  worst = 0;
  for (const f of ['theta2', 'cos', 'tan']) {
    const g = L.bendGrad(tk, f, mm); let s = [0, 0, 0], tq = [0, 0, 0], sc = 0;
    for (let i = 0; i < 40; i++) {
      const a = 3 * i; for (let c = 0; c < 3; c++) s[c] += g[a + c];
      tq[0] += tk[a + 1] * g[a + 2] - tk[a + 2] * g[a + 1]; tq[1] += tk[a + 2] * g[a] - tk[a] * g[a + 2]; tq[2] += tk[a] * g[a + 1] - tk[a + 1] * g[a];
      sc += tk[a] * g[a] + tk[a + 1] * g[a + 1] + tk[a + 2] * g[a + 2];
    }
    worst = Math.max(worst, maxAbs(s) / maxAbs(g), maxAbs(tq) / maxAbs(g), Math.abs(sc) / maxAbs(g));
  }
  check('bendGrad: Σg = 0, Σx×g = 0, Σx·g = 0 (сдвиг, поворот, масштаб)', worst < 1e-10, worst);
  // градиент на правильном N-угольнике равен нулю (следствие масштабной инвариантности) — поэтому Fring аналитический
  worst = 0;
  for (const N2 of [16, 256, 1024]) for (const f of ['theta2', 'cos', 'tan']) { const c = circle(N2, 1); worst = Math.max(worst, maxAbs(L.bendGrad(c, f)) * L.edgeStats(c).L0); }
  check('bendGrad: на правильном N-угольнике тождественный ноль', worst < 1e-9, worst);
});

// ================================================================ segSeg
// независимая реализация (Ericson, Real-Time Collision Detection) — для сверки
function ericson(p1, q1, p2, q2) {
  const d1 = [q1[0] - p1[0], q1[1] - p1[1], q1[2] - p1[2]], d2 = [q2[0] - p2[0], q2[1] - p2[1], q2[2] - p2[2]], r = [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cl = v => Math.min(1, Math.max(0, v));
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  let s, t;
  if (a <= 1e-300 && e <= 1e-300) { s = t = 0; }
  else if (a <= 1e-300) { s = 0; t = cl(f / e); }
  else {
    const c = dot(d1, r);
    if (e <= 1e-300) { t = 0; s = cl(-c / a); }
    else {
      const b = dot(d1, d2), den = a * e - b * b;
      s = den > 0 ? cl((b * f - c * e) / den) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = cl(-c / a); } else if (t > 1) { t = 1; s = cl((b - c) / a); }
    }
  }
  const w = [r[0] + s * d1[0] - t * d2[0], r[1] + s * d1[1] - t * d2[1], r[2] + s * d1[2] - t * d2[2]];
  return { d: Math.sqrt(dot(w, w)), s, t };
}
group('segSeg', () => {
  const h = 0.37;
  const cases = [
    ['перпендикулярные скрещивающиеся', [[-1, 0, 0], [1, 0, 0], [0, -1, h], [0, 1, h]], h, 0.5, 0.5],
    ['параллельные с перекрытием (середина перекрытия)', [[0, 0, 0], [1, 0, 0], [0.5, h, 0], [1.5, h, 0]], h, 0.75, 0.25],
    ['параллельные без перекрытия', [[0, 0, 0], [1, 0, 0], [2, 1, 0], [3, 1, 0]], Math.SQRT2, 1, 0],
    ['антипараллельные, один внутри другого', [[0, 0, 0], [3, 0, 0], [2, h, 0], [1, h, 0]], h, 0.5, 0.5],
    ['конец против середины', [[0, 0, 0], [1, 0, 0], [0.3, 0.2, 0], [0.3, 1, 0]], 0.2, 0.3, 0],
    ['пересекающиеся', [[0, 0, 0], [2, 2, 0], [0, 2, 0], [2, 0, 0]], 0, 0.5, 0.5],
    ['вырожденный отрезок-точка', [[0, 0, 0], [0, 0, 0], [1, -1, 0], [1, 1, 0]], 1, null, 0.5],
    ['два вырожденных отрезка', [[0, 0, 0], [0, 0, 0], [1, 2, 2], [1, 2, 2]], 3, null, null],
    ['на одной прямой, встык', [[0, 0, 0], [1, 0, 0], [1.5, 0, 0], [4, 0, 0]], 0.5, 1, 0]
  ];
  for (const [name, pts, d, u, v] of cases) {
    const r = L.segSeg(flat(pts), 0, 2);
    const ok = near(r.d, d, 1e-14) && (u === null || near(r.u, u, 1e-14)) && (v === null || near(r.v, v, 1e-14)) && isFinite(r.u) && isFinite(r.v);
    check('segSeg: ' + name, ok, r);
  }
  // случайные пары, включая почти параллельные и разные масштабы: оптимальность + сверка с независимой реализацией
  const rng = L.mulberry32(7);
  let worstOpt = 0, worstEr = 0, worstSym = 0, nanSeen = false, worstBf = 0;
  for (let it = 0; it < 20000; it++) {
    const sc = Math.pow(10, 6 * rng() - 3), p = () => [sc * (2 * rng() - 1), sc * (2 * rng() - 1), sc * (2 * rng() - 1)];
    const A = p(), B = p(), C = p(); let D = p();
    if (it % 3 === 0) { const e = Math.pow(10, -1 - 9 * rng()), k = 0.3 + 2 * rng() * (rng() < 0.5 ? 1 : -1); D = [C[0] + k * (B[0] - A[0]) + e * sc * (rng() - 0.5), C[1] + k * (B[1] - A[1]) + e * sc * (rng() - 0.5), C[2] + k * (B[2] - A[2]) + e * sc * (rng() - 0.5)]; }
    const x = flat([A, B, C, D]), r = L.segSeg(x, 0, 2), q = L.segSeg(x, 2, 0);
    if (!(r.d >= 0) || !(r.u >= 0 && r.u <= 1 && r.v >= 0 && r.v <= 1)) nanSeen = true;
    worstSym = Math.max(worstSym, Math.abs(r.d - q.d) / sc);
    const er = ericson(A, B, C, D);
    worstEr = Math.max(worstEr, (r.d - er.d) / sc);          // не хуже независимой реализации
    // расстояние в возвращённых (u,v) совпадает с d; никакая пробная точка не ближе
    const P = c => A[c] + r.u * (B[c] - A[c]), Q = c => C[c] + r.v * (D[c] - C[c]);
    const dd = Math.hypot(P(0) - Q(0), P(1) - Q(1), P(2) - Q(2));
    worstOpt = Math.max(worstOpt, Math.abs(dd - r.d) / sc);
    if (it % 20 === 0) {
      let bf = Infinity;
      for (let a = 0; a <= 24; a++) for (let b = 0; b <= 24; b++) {
        const s = a / 24, t = b / 24;
        bf = Math.min(bf, Math.hypot(A[0] + s * (B[0] - A[0]) - C[0] - t * (D[0] - C[0]), A[1] + s * (B[1] - A[1]) - C[1] - t * (D[1] - C[1]), A[2] + s * (B[2] - A[2]) - C[2] - t * (D[2] - C[2])));
      }
      worstBf = Math.max(worstBf, (r.d - bf) / sc);
    }
  }
  check('segSeg: 20000 случайных пар — нет NaN, u,v ∈ [0,1]', !nanSeen);
  check('segSeg: d совпадает с расстоянием в (u,v); симметрия (i,j)↔(j,i)', worstOpt < 1e-12 && worstSym < 1e-12, [worstOpt, worstSym]);
  check('segSeg: не хуже независимой реализации (Ericson) и перебора по сетке 25×25', worstEr < 1e-12 && worstBf < 1e-12, [worstEr, worstBf]);
  // индексы по модулю N
  const c = circle(10, 1), a = L.segSeg(c, 9, 4), b = L.segSeg(c, -1, 14);
  check('segSeg: индексы по модулю N (замыкающий отрезок)', near(a.d, b.d, 1e-15) && near(a.d, 2 * Math.cos(PI / 10), 1e-14) && near(a.u, 0.5, 1e-12) && near(a.v, 0.5, 1e-12), a);
});

// ================================================================ sReq, tauPair
group('sReq', () => {
  const ok = near(L.sReq(0.3, 1), Math.sin(0.3), 1e-16) && L.sReq(PI / 2, 1) === 1 && L.sReq(5, 1) === 1 && near(L.sReq(PI / 3, 2), 1, 1e-15) &&
    near(L.sReq(0.4, 15), 15 * Math.sin(0.4 / 15), 1e-15) && L.sReq(0.7, Infinity) === 0.7 && L.sReq(0, 3) === 0;
  check('sReq: значения s·sin(min(a/s, π/2))', ok, [L.sReq(0.3, 1), L.sReq(PI / 3, 2), L.sReq(5, 1)]);
  let mono = true, cont = 0;
  for (let k = 1; k < 400; k++) { const a = 0.01 * k; if (L.sReq(a + 0.01, 1) < L.sReq(a, 1) - 1e-16) mono = false; if (L.sReq(1, 0.01 * k + 0.01) < L.sReq(1, 0.01 * k) - 1e-16) mono = false; }
  cont = Math.abs(L.sReq(PI / 2 * (1 - 1e-9), 1) - L.sReq(PI / 2 * (1 + 1e-9), 1));
  check('sReq: монотонность по a и по s, непрерывность в a = πs/2', mono && cont < 1e-15, cont);
  // tauPair
  // обусловленность корня ~ 1/(1 − d/a): при d → a толщина пары уходит в бесконечность, точность падает законно
  let worst = 0;
  for (const s0 of [0.2, 1, 2.3, 50, 1e4]) for (const a of [0.01, 0.3, 1.7]) {
    if (a / s0 >= PI / 2) continue;
    const d = s0 * Math.sin(a / s0);
    worst = Math.max(worst, rel(L.tauPair(d, a), s0) * Math.min(1, (1 - d / a) / 1e-5));
  }
  check('tauPair: корень s·sin(a/s) = d восстанавливает s', worst < 1e-10, worst);
  check('tauPair: ветви d ≥ a → ∞, d ≤ 2a/π → d', L.tauPair(1, 1) === Infinity && L.tauPair(1.2, 1) === Infinity && L.tauPair(0.5, 1) === 0.5 && L.tauPair(2 / PI, 1) === 2 / PI && rel(L.tauPair(2 / PI * (1 + 1e-9), 1), 2 / PI) < 1e-8,
    [L.tauPair(0.5, 1), L.tauPair(2 / PI * (1 + 1e-9), 1)]);
});

// ================================================================ clearance, thickness, farMinDist
// «в лоб» по тексту SPEC, с независимым расстоянием отрезков
function clearNaive(x, s) {
  const N = x.length / 3, L0 = L.edgeStats(x).L0, P = i => [x[3 * (i % N)], x[3 * (i % N) + 1], x[3 * (i % N) + 2]];
  const cd = (i, j) => Math.min(Math.abs(i - j), N - Math.abs(i - j));
  let best = Infinity;
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
    if (cd(i, j) < 2) continue;
    const a = P(i), b = P(j);
    best = Math.min(best, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / L.sReq(cd(i, j) * L0, s));
    const e = ericson(P(i), P(i + 1), P(j), P(j + 1)), dl = Math.abs((j + e.t) - (i + e.s));
    best = Math.min(best, e.d / L.sReq(L0 * Math.min(dl, N - dl), s));
  }
  return best;
}
function tauNaive(x) {
  const N = x.length / 3, L0 = L.edgeStats(x).L0, P = i => [x[3 * (i % N)], x[3 * (i % N) + 1], x[3 * (i % N) + 2]];
  const cd = (i, j) => Math.min(Math.abs(i - j), N - Math.abs(i - j));
  const tp = (d, a) => {                                    // бисекцией, независимо от tauPair
    if (d >= a) return Infinity; if (d <= 2 * a / PI) return d;
    let lo = 2 * a / PI, hi = 1e9 * a;
    for (let k = 0; k < 200; k++) { const m = Math.sqrt(lo * hi); if (m * Math.sin(a / m) <= d) lo = m; else hi = m; }
    return lo;
  };
  let best = Infinity;
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
    if (cd(i, j) < 2) continue;
    const a = P(i), b = P(j);
    best = Math.min(best, tp(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), cd(i, j) * L0));
    const e = ericson(P(i), P(i + 1), P(j), P(j + 1)), dl = Math.abs((j + e.t) - (i + e.s));
    best = Math.min(best, tp(e.d, L0 * Math.min(dl, N - dl)));
  }
  return best;
}
group('clearance/thickness', () => {
  // окружность: минимум на паре противоположных отрезков, d = 2R·cos(π/N)
  let worst = 0, kinds = [];
  for (const N of [64, 256]) {
    const R = 1.5, x = circle(N, R), c = L.clearance(x, 2 * R), L0 = 2 * R * Math.sin(PI / N);
    const expect = 2 * R * Math.cos(PI / N) / L.sReq(N / 2 * L0, 2 * R);
    worst = Math.max(worst, Math.abs(c.clear - expect)); kinds.push(c.kind + ':' + Math.min(c.j - c.i, N - c.j + c.i));
    const t = L.thickness(x);
    worst = Math.max(worst, Math.abs(t.tau / (2 * R) - Math.cos(PI / N)));
  }
  check('clearance/thickness: окружность, τ = 2R·cos(π/N), clear(2R) = cos(π/N)/sin(…)', worst < 1e-12 && kinds.every(k => k.startsWith('ss')), [worst, kinds]);
  // пятиугольник: минимум на паре вершин через одну
  { const x = circle(5, 1), c = L.clearance(x, 10), L0 = 2 * Math.sin(PI / 5), expect = 2 * Math.sin(2 * PI / 5) / (10 * Math.sin(2 * L0 / 10));
    check('clearance: пятиугольник, минимум на паре вершин (vv)', c.kind === 'vv' && near(c.clear, expect, 1e-13) && near(c.a, 2 * L0, 1e-13) && near(c.sreq, 10 * Math.sin(2 * L0 / 10), 1e-13), c); }
  // сверка с реализацией «в лоб» и отсечение пар не меняет ответа
  const rng = L.mulberry32(21);
  const shapes = [['трилистник', noisy(torusKnot(150, 2, 3), 0.02, rng)], ['восьмёрка', noisy(fig8(131), 0.02, rng)], ['T(3,5)', noisy(torusKnot(240, 3, 5), 0.01, rng)], ['эллипс', noisy(ellipse(90, 2, 1), 0.003, rng)]];
  const lift = loadLift('rand30'); if (lift) shapes.push(['лифт rand30', lift.x]);
  let w1 = 0, w2 = 0, w3 = 0, w4 = 0;
  for (const [, x] of shapes) {
    const tau = L.thickness(x).tau;
    w3 = Math.max(w3, rel(tau, L.thickness(x, { noPrune: true }).tau)); w4 = Math.max(w4, rel(tau, tauNaive(x)));
    for (const s of [0.3 * tau, tau, 2.5 * tau, 40 * tau]) {
      const c = L.clearance(x, s).clear;
      w1 = Math.max(w1, rel(c, L.clearance(x, s, { noPrune: true }).clear)); w2 = Math.max(w2, rel(c, clearNaive(x, s)));
    }
  }
  check('clearance: отсечение пар не меняет ответ; совпадает с реализацией «в лоб» по тексту SPEC', w1 < 1e-13 && w2 < 1e-9, [w1, w2]);
  check('thickness: отсечение пар не меняет ответ; совпадает с реализацией «в лоб» (бисекция)', w3 < 1e-13 && w4 < 1e-9, [w3, w4]);
  // связь clearance ↔ thickness: clear(x, τ) = 1, по обе стороны — по разные стороны от 1
  let w = 0, sides = true;
  for (const [, x] of shapes) { const tau = L.thickness(x).tau; w = Math.max(w, Math.abs(L.clearance(x, tau).clear - 1)); sides = sides && L.clearance(x, 0.98 * tau).clear > 1 && L.clearance(x, 1.02 * tau).clear < 1; }
  check('clearance(x, τ(x)) = 1; меньше τ — допустимо, больше — нет', w < 1e-9 && sides, w);
  // масштаб
  { const x = shapes[0][1], y = transform(x, rotation(rng), [5, 1, -3], 7), tau = L.thickness(x).tau;
    check('clearance/thickness: поворот, сдвиг и масштаб ×7', rel(L.thickness(y).tau, 7 * tau) < 1e-10 && rel(L.clearance(y, 7 * 1.3 * tau).clear, L.clearance(x, 1.3 * tau).clear) < 1e-10, [tau, L.thickness(y).tau / 7]); }
  // эллипс 2:1: толщину задаёт радиус кривизны b²/a на концах большой оси → τ → 2b²/a = 1
  { const t400 = L.thickness(ellipse(400, 2, 1)).tau, t1600 = L.thickness(ellipse(1600, 2, 1)).tau;
    check('thickness: эллипс 2:1 → 2b²/a = 1 (кривизна), сходимость по N', Math.abs(t400 - 1) < 0.02 && Math.abs(t1600 - 1) < 0.005 && Math.abs(t1600 - 1) < Math.abs(t400 - 1), [t400, t1600]); }
  // стадион: прямые пряди на расстоянии h, торцы радиуса h/2 → τ = h
  { const h = 1.5, x = roundedRect(300, 8, h, h / 2), t = L.thickness(x), c = L.clearance(x, 2 * h);
    check('thickness: стадион (пряди на h, торцы h/2) → τ = h (вписанная ломаная тоньше на O((L0/r)²)); clearance(2h) = 0.5', t.tau <= h + 1e-9 && near(t.tau, h, 1e-3 * h) && near(c.clear, 0.5, 1e-9), [t.tau, c.clear, t.kind, t.i, t.j]); }
  // скруглённый прямоугольник: τ = min(H, 2r)
  { const a = L.thickness(roundedRect(600, 10, 3, 0.5)).tau, b = L.thickness(roundedRect(600, 10, 3, 1)).tau, c = L.thickness(roundedRect(600, 10, 1.2, 0.6)).tau, d = L.thickness(roundedRect(600, 10, 1.9, 0.9)).tau;
    check('thickness: скруглённый прямоугольник → min(H, 2r)', near(a, 1, 2e-3) && near(b, 2, 2e-3) && near(c, 1.2, 2e-3) && near(d, 1.8, 2e-3), [a, b, c, d]); }
  // farMinDist
  { const h = 1, x = roundedRect(300, 7, h, h / 2), f = L.farMinDist(x, h), f2 = L.farMinDist(x, 2 * h), c2 = L.clearance(x, 2 * h);
    check('farMinDist: стадион → расстояние между прямыми прядями h', near(f.d, h, 1e-9) && near(f2.d, h, 1e-9) && near(c2.clear * 2 * h, f2.d, 1e-9) && f.a >= PI * h / 2 * (1 - 1e-9), f); }
  { const N = 256, x = circle(N, 1), f = L.farMinDist(x, 1), L0 = 2 * Math.sin(PI / N);
    check('farMinDist: окружность, s = R → хорда дуги πs/2 (√2·R)', Math.abs(f.d - Math.SQRT2) < 2 * L0 && f.d >= Math.SQRT2 - 1e-9, f);
    const none = L.farMinDist(x, 100);
    check('farMinDist: «чужих» пар нет → Infinity', none.d === Infinity && none.i === -1 && none.j === -1, none); }
  { // тонкий трилистник на торе (трубка 0.35): пряди сходятся на 2·0.35; при πs/2 больше этого ответ — именно оно
    const N = 240, x = resample(sample(20000, torus(2, 3, 2, 0.35)), N), L0 = L.edgeStats(x).L0, s = 0.5, P = i => [x[3 * (i % N)], x[3 * (i % N) + 1], x[3 * (i % N) + 2]];
    let bf = Infinity;
    for (let i = 0; i < N; i++) for (let j = i + 2; j < N; j++) { const cdd = Math.min(j - i, N - j + i); if (cdd < 2) continue; const e = ericson(P(i), P(i + 1), P(j), P(j + 1)), dl = (j + e.t) - (i + e.s); if (L0 * Math.min(dl, N - dl) >= PI * s / 2) bf = Math.min(bf, e.d); }
    const f = L.farMinDist(x, s);
    check('farMinDist: тонкий трилистник — расстояние между прядями ≈ 0.7, сверка с независимым перебором', rel(f.d, bf) < 1e-12 && near(f.d, 0.7, 0.03) && Math.min(f.j - f.i, N - f.j + f.i) > 20, [f.d, bf, f.i, f.j]); }
});

// ================================================================ knotInvariant
const KN = {};
group('knotInvariant', () => {
  const inv = x => L.knotInvariant(x);
  const expect = (name, x, det, alex) => {
    const k = inv(x); KN[name] = { x, k };
    check('knotInvariant: ' + name + ' → det ' + det + ', Δ(2) ~ ' + alex, k.ok && k.det1 === det && k.det2 === det && k.alex2a === alex && k.alex2b === alex, k);
  };
  check('knotInvariant: модули — простые чуть ниже 2^26', L.PRIMES.every(p => { if (!(p < 2 ** 26 && p > 2 ** 26 - 100)) return false; for (let d = 2; d * d <= p; d++) if (p % d === 0) return false; return true; }), L.PRIMES);
  expect('T(2,3) трилистник', torusKnot(120, 2, 3), 3, 3);
  expect('T(2,5)', torusKnot(200, 2, 5), 5, 11);
  expect('T(2,7)', torusKnot(280, 2, 7), 7, 43);
  expect('восьмёрка 4_1', fig8(160), 5, 1);
  expect('T(3,4) = 8_19', torusKnot(300, 3, 4), 3, 39);
  expect('T(3,5) = 10_124 (det 1, но не тривиальный)', torusKnot(400, 3, 5), 1, 151);
  expect('окружность', circle(64, 1), 1, 1);
  expect('тривиальный: T(1,9), девять витков', torusKnot(300, 1, 9), 1, 1);
  // плоская кривая со многими самопересечениями: нисходящие высоты → тривиальный узел; чередующиеся → T(4,7)
  const planar = t => [(3 + 2 * Math.cos(7 * t)) * Math.cos(4 * t), (3 + 2 * Math.cos(7 * t)) * Math.sin(4 * t)];
  const desc = sample(700, t => { const p = planar(t); return [p[0], p[1], 2 * (1 - t / (2 * PI))]; });
  expect('тривиальный: нисходящая диаграмма, ' + L.knotInvariant(desc).crossings + ' пересечений', desc, 1, 1);
  const alt = sample(700, t => { const p = planar(t); return [p[0], p[1], 0.8 * Math.sin(7 * t)]; });
  { // T(4,7): Δ = (t^28−1)(t−1)/((t^4−1)(t^7−1)); Δ(2) = (2^28−1)/(15·127) = 140911; det = 7 (p чётное → det = q)
    const k = inv(alt); KN.t47 = { x: alt, k };
    check('knotInvariant: те же проекции с чередующимися высотами — T(4,7), Δ(2) = 140911', k.ok && k.alex2a === 140911 && k.alex2b === 140911 && k.det1 === 7 && k.det2 === 7, k); }
  // инвариантность: повороты + сдвиг + масштаб, шум, сдвиг и разворот нумерации, зеркало
  const rng = L.mulberry32(99);
  let allSame = true, n = 0;
  for (const name of ['T(2,3) трилистник', 'восьмёрка 4_1', 'T(3,5) = 10_124 (det 1, но не тривиальный)', 'тривиальный: T(1,9), девять витков', 't47']) {
    const { x, k } = KN[name], N = x.length / 3;
    for (let it = 0; it < 12; it++) {
      const y = transform(x, rotation(rng), [10 * rng(), -3, 4 * rng()], 0.05 + 20 * rng()), ky = inv(y);
      n++; if (!ky.ok || !L.sameKnotInvariant(k, ky)) allSame = false;
    }
    const tau = L.thickness(x).tau, far = L.farMinDist(x, tau).d;
    for (let it = 0; it < 4; it++) { const ky = inv(noisy(x, 0.05 * Math.min(far, tau), rng)); n++; if (!ky.ok || !L.sameKnotInvariant(k, ky)) allSame = false; }
    const sh = new Float64Array(3 * N), rv = new Float64Array(3 * N), mi = Float64Array.from(x);
    for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) { sh[3 * i + c] = x[3 * ((i + 37) % N) + c]; rv[3 * i + c] = x[3 * (N - 1 - i) + c]; }
    for (let i = 0; i < N; i++) mi[3 * i + 2] = -mi[3 * i + 2];
    for (const y of [sh, rv, mi]) { const ky = inv(y); n++; if (!ky.ok || !L.sameKnotInvariant(k, ky)) allSame = false; }
  }
  check('knotInvariant: не меняется при поворотах, сдвиге, масштабе, шуме, смене нумерации и зеркале (' + n + ' вариантов)', allSame);
  const same = L.sameKnotInvariant, K = name => KN[name].k;
  check('sameKnotInvariant: различает T(2,5)/4_1 (det 5 у обоих), 10_124/тривиальный (det 1 у обоих), 3_1/8_19 (det 3)',
    !same(K('T(2,5)'), K('восьмёрка 4_1')) && !same(K('T(3,5) = 10_124 (det 1, но не тривиальный)'), K('окружность')) && !same(K('T(2,3) трилистник'), K('T(3,4) = 8_19')) &&
    same(K('окружность'), K('тривиальный: T(1,9), девять витков')) && same(K('T(2,3) трилистник'), L.knotInvariant(torusKnot(333, 2, 3))) && !same(K('окружность'), null));
  // лифты приложения (если есть): det совпадает с тем, что посчитало приложение
  const names = ['trefoil', 'figure8', 'cinquefoil', 'septafoil', 'rand12', 'rand30', 'rand60', 'unknot50_s1', 'unknot100_s1', 'unknot200_s1', 'monster', 'gordian'];
  const got = [];
  let okAll = true, ms = 0;
  for (const nm of names) { const j = loadLift(nm); if (!j) continue; const t0 = hr(), k = inv(j.x); ms = Math.max(ms, hr() - t0); got.push(nm + ':' + k.det1 + '/' + k.alex2a + '/n' + k.crossings); if (!k.ok || (typeof j.det === 'number' && (k.det1 !== j.det || k.det2 !== j.det)) || k.alex2a !== k.alex2b || (j.unknot === true && k.alex2a !== 1)) okAll = false; }
  check('knotInvariant: лифты приложения из test/out/rodlab (' + got.length + ' шт.) — det как у приложения, проекции согласны', okAll, got.length ? got.join(' ') + ' | max ' + ms.toFixed(0) + ' мс' : 'файлов нет — пропущено');
});

// ================================================================ circleMetrics
group('circleMetrics', () => {
  const rng = L.mulberry32(4), R = rotation(rng);
  const c = L.circleMetrics(transform(circle(200, 2.5), R, [3, 4, 5], 1));
  check('circleMetrics: окружность в произвольной плоскости', c.isCircle && c.radSpread < 1e-12 && c.flat < 1e-12 && near(c.radius, 2.5, 1e-12), c);
  const e1 = L.circleMetrics(ellipse(300, 1.05, 1)), e2 = L.circleMetrics(ellipse(300, 1.1, 1));
  check('circleMetrics: эллипс 1.05:1 — ещё окружность, 1.1:1 — уже нет', e1.isCircle && near(e1.radSpread, 0.05 / 1.025, 2e-3) && !e2.isCircle && near(e2.radSpread, 0.1 / 1.05, 3e-3), [e1.radSpread, e2.radSpread]);
  const w1 = L.circleMetrics(transform(sample(300, t => [Math.cos(t), Math.sin(t), 0.01 * Math.sin(3 * t)]), R, [0, 0, 0], 3));
  const w2 = L.circleMetrics(transform(sample(300, t => [Math.cos(t), Math.sin(t), 0.03 * Math.sin(3 * t)]), R, [0, 0, 0], 3));
  check('circleMetrics: волна из плоскости 1 % — окружность (flat 0.02), 3 % — нет (flat 0.06)', w1.isCircle && near(w1.flat, 0.02, 1e-3) && !w2.isCircle && near(w2.flat, 0.06, 1e-3), [w1.flat, w2.flat]);
  const t = L.circleMetrics(torusKnot(200, 2, 3));
  check('circleMetrics: трилистник — не окружность', !t.isCircle, [t.radSpread, t.flat]);
});

// ================================================================ kkt
// штрафная энергия для независимого построения равновесия с контактом
function penalty(x, L0, s, ke, kc, form) {
  const N = x.length / 3; let E = L.bendEnergy(x, form); const G = L.bendGrad(x, form);
  for (let i = 0; i < N; i++) {
    const a = 3 * i, b = 3 * ((i + 1) % N), dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.hypot(dx, dy, dz), q = l / L0 - 1;
    E += ke * q * q; const k = 2 * ke * q / (L0 * l);
    G[b] += k * dx; G[b + 1] += k * dy; G[b + 2] += k * dz; G[a] -= k * dx; G[a + 1] -= k * dy; G[a + 2] -= k * dz;
  }
  let npen = 0;
  for (let i = 0; i < N; i++) for (let j = i + 2; j < N; j++) {
    let cd = j - i; if (cd > N - cd) cd = N - cd; if (cd < 2) continue;
    const sr = L.sReq(cd * L0, s), dx = x[3 * i] - x[3 * j], dy = x[3 * i + 1] - x[3 * j + 1], dz = x[3 * i + 2] - x[3 * j + 2], d = Math.hypot(dx, dy, dz);
    if (d >= sr) continue;
    npen++; const q = 1 - d / sr; E += kc * q * q; const k = -2 * kc * q / (sr * d);
    G[3 * i] += k * dx; G[3 * i + 1] += k * dy; G[3 * i + 2] += k * dz; G[3 * j] -= k * dx; G[3 * j + 1] -= k * dy; G[3 * j + 2] -= k * dz;
  }
  return { E, G, npen };
}
function lbfgs(x, fg, maxIter, gtol) {
  const n = x.length, m = 30, S = [], Y = [], RHO = [];
  let cur = fg(x), it = 0;
  for (; it < maxIter; it++) {
    if (maxAbs(cur.G) <= gtol) break;
    const q = Float64Array.from(cur.G), al = [];
    for (let k = S.length - 1; k >= 0; k--) { let a = 0; for (let c = 0; c < n; c++) a += S[k][c] * q[c]; a *= RHO[k]; al[k] = a; for (let c = 0; c < n; c++) q[c] -= a * Y[k][c]; }
    if (S.length) { const k = S.length - 1; let yy = 0; for (let c = 0; c < n; c++) yy += Y[k][c] * Y[k][c]; const ga = 1 / (RHO[k] * yy); for (let c = 0; c < n; c++) q[c] *= ga; } else for (let c = 0; c < n; c++) q[c] *= 1e-3;
    for (let k = 0; k < S.length; k++) { let b = 0; for (let c = 0; c < n; c++) b += Y[k][c] * q[c]; b *= RHO[k]; for (let c = 0; c < n; c++) q[c] += S[k][c] * (al[k] - b); }
    let dg = 0; for (let c = 0; c < n; c++) dg -= q[c] * cur.G[c];
    if (!(dg < 0)) { S.length = 0; Y.length = 0; RHO.length = 0; for (let c = 0; c < n; c++) q[c] = cur.G[c] * 1e-4; dg = 0; for (let c = 0; c < n; c++) dg -= q[c] * cur.G[c]; }
    let t = 1, nx, nxt, ok = false;
    for (let ls = 0; ls < 40; ls++) { nx = new Float64Array(n); for (let c = 0; c < n; c++) nx[c] = x[c] - t * q[c]; nxt = fg(nx); if (nxt.E <= cur.E + 1e-4 * t * dg) { ok = true; break; } t *= 0.5; }
    if (!ok) break;
    const sv = new Float64Array(n), yv = new Float64Array(n); let sy = 0;
    for (let c = 0; c < n; c++) { sv[c] = nx[c] - x[c]; yv[c] = nxt.G[c] - cur.G[c]; sy += sv[c] * yv[c]; }
    if (sy > 1e-300) { S.push(sv); Y.push(yv); RHO.push(1 / sy); if (S.length > m) { S.shift(); Y.shift(); RHO.shift(); } }
    x.set(nx); cur = nxt;
  }
  return { it, gmax: maxAbs(cur.G), E: cur.E, npen: cur.npen };
}
// доводка Ньютоном: гессиан конечными разностями градиента, регуляризация Левенберга–Марквардта.
// Шаг принимается по убыванию энергии; у самого минимума (разность энергий ниже округления) — по убыванию градиента.
function newton(x, fg, maxIter, gtol) {
  const n = x.length; let lam = 1e-2, cur = fg(x), it = 0;
  for (; it < maxIter && maxAbs(cur.G) > gtol; it++) {
    const H = new Float64Array(n * n), h = 1e-6, y = Float64Array.from(x);
    for (let k = 0; k < n; k++) { const v = y[k]; y[k] = v + h; const gp = fg(y).G; y[k] = v - h; const gm = fg(y).G; y[k] = v; for (let r = 0; r < n; r++) H[r * n + k] = (gp[r] - gm[r]) / (2 * h); }
    for (let r = 0; r < n; r++) for (let c = r + 1; c < n; c++) { const a = 0.5 * (H[r * n + c] + H[c * n + r]); H[r * n + c] = a; H[c * n + r] = a; }
    let done = false;
    for (let tr = 0; tr < 40 && !done; tr++) {
      const A = Float64Array.from(H), b = Float64Array.from(cur.G, v => -v);
      for (let r = 0; r < n; r++) A[r * n + r] += lam;
      for (let c = 0; c < n; c++) {                          // Гаусс с выбором по столбцу
        let pv = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r * n + c]) > Math.abs(A[pv * n + c])) pv = r;
        if (pv !== c) { for (let k = 0; k < n; k++) { const t = A[c * n + k]; A[c * n + k] = A[pv * n + k]; A[pv * n + k] = t; } const t = b[c]; b[c] = b[pv]; b[pv] = t; }
        const d = A[c * n + c]; if (d === 0) continue;
        for (let r = c + 1; r < n; r++) { const f = A[r * n + c] / d; if (f === 0) continue; for (let k = c; k < n; k++) A[r * n + k] -= f * A[c * n + k]; b[r] -= f * b[c]; }
      }
      for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < n; k++) s -= A[r * n + k] * b[k]; b[r] = A[r * n + r] !== 0 ? s / A[r * n + r] : 0; }
      const nx = Float64Array.from(x, (v, k) => v + b[k]), nxt = fg(nx), dE = nxt.E - cur.E, eps = 1e-13 * Math.abs(cur.E);
      if (dE < -eps || (Math.abs(dE) <= eps && maxAbs(nxt.G) < maxAbs(cur.G))) { x.set(nx); cur = nxt; lam = Math.max(lam / 4, 1e-10); done = true; } else lam *= 6;
    }
    if (!done) break;
  }
  return { it, gmax: maxAbs(cur.G), E: cur.E, npen: cur.npen };
}
// независимая сборка Jᵀλ + Cᵀμ по списку контактов
function assemble(x, con, lam, mu) {
  const N = x.length / 3, F = new Float64Array(3 * N);
  for (let i = 0; i < N; i++) {
    const a = 3 * i, b = 3 * ((i + 1) % N), l = Math.hypot(x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]);
    for (let c = 0; c < 3; c++) { const e = (x[b + c] - x[a + c]) / l; F[b + c] += lam[i] * e; F[a + c] -= lam[i] * e; }
  }
  for (let k = 0; k < con.M; k++) for (let q = 0; q < 4; q++) for (let c = 0; c < 3; c++) F[3 * con.idx[4 * k + q] + c] += mu[k] * con.wt[4 * k + q] * con.nrm[3 * k + c];
  return F;
}
group('kkt', () => {
  let worst = 0;
  for (const N of [64, 256, 1024]) for (const f of ['theta2', 'cos', 'tan']) worst = Math.max(worst, L.kkt(circle(N, 1), 0.01, f).res);
  check('kkt: окружность — равновесие (res ≈ 0), N = 64/256/1024, три формы', worst < 1e-5, worst);
  { const k = L.kkt(circle(256, 1), 0.01, 'theta2');
    check('kkt: Fring = (2π/N)³/L0, Fmoment = 4π/(N·L0)', rel(k.Fring, (2 * PI / 256) ** 3 / (2 * Math.sin(PI / 256))) < 1e-12 && rel(k.Fmoment, 4 * PI / (256 * 2 * Math.sin(PI / 256))) < 1e-12 && k.nActive === 0, [k.Fring, k.Fmoment]); }
  // эллипс 2:1: далеко от равновесия, в единицах Fring невязка не зависит от N
  const er = [64, 128, 512, 1300].map(N => L.kkt(ellipse(N, 2, 1), 0.01, 'theta2'));
  check('kkt: эллипс 2:1 — res ≫ 0.2 при любом N (единица не зависит от разбиения); resLow того же порядка', er.every(k => k.res > 5 && k.nActive === 0 && k.resLow > 5 && k.resLow <= k.res * 1.001) && rel(er[1].res, er[3].res) < 0.1 && rel(er[2].res, er[3].res) < 0.02, er.map(k => r3(k.res) + '/' + r3(k.resLow)));
  check('kkt: тот же эллипс в единице текста SPEC (4π/(N·L0)) — невязка падает как 1/N², при N ≥ 512 порог 0.05 пройден', er[3].resMoment < 0.05 && er[2].resMoment < 0.05 && er[0].resMoment > 0.05 && near(er[1].resMoment / er[2].resMoment, 16, 2), er.map(k => r3(k.resMoment)));
  { const a = ['theta2', 'cos', 'tan'].map(f => L.kkt(ellipse(128, 2, 1), 0.01, f).res);
    check('kkt: эллипс, три формы энергии дают близкую невязку', rel(a[0], a[1]) < 0.05 && rel(a[0], a[2]) < 0.05, a.map(r3)); }
  // окружность с модой m амплитуды ε·R: res ≈ 2·m⁴·ε·(1 − 1/m²)… — не зависит от N; resLow (гармоники ≤ 16) то же самое
  { const eps = 1e-3, out = [];
    let ok = true;
    for (const m of [2, 3, 5, 10]) {
      const x = resample(sample(200000, t => [(1 + eps * Math.cos(m * t)) * Math.cos(t), (1 + eps * Math.cos(m * t)) * Math.sin(t), 0]), 128), k = L.kkt(x, 1e-3, 'theta2');
      const ratio = k.res / (2 * m ** 4 * eps);
      out.push('m=' + m + ': res ' + r3(k.res) + ', resLow ' + r3(k.resLow) + ', resMoment ' + r3(k.resMoment));
      if (!(ratio > 0.4 && ratio < 1.1 && rel(k.res, k.resLow) < 0.02)) ok = false;
    }
    check('kkt: окружность с модой m амплитуды 1e-3·R — res ≈ 2m⁴ε, resLow совпадает с res', ok, out.join(' | ')); }
  // шум координат на шаге сетки: res растёт как N⁴·δ, гладкая часть resLow — нет
  { const rng = L.mulberry32(3), x = circle(1300, 1); for (let k = 0; k < x.length; k++) x[k] += 1e-9 * (2 * rng() - 1);
    const k = L.kkt(x, 1e-3, 'theta2');
    check('kkt: окружность N = 1300 с шумом координат 1e-9·R — res ≫ 0.05 (шум сетки), resLow ≪ 0.05', k.res > 5 && k.resLow < 0.01 && k.resMoment < 0.01, { res: r3(k.res), resLow: r3(k.resLow), resMoment: r3(k.resMoment), 'res/(N⁴δ)': r3(k.res / (1300 ** 4 * 1e-9)) }); }
  // множители жёсткости: окружность с неравномерной жёсткостью — не равновесие, с равномерной ×5 — равновесие
  { const N = 128, c = circle(N, 1), m5 = new Float64Array(N).fill(5), mv = Float64Array.from({ length: N }, (_, i) => 1 + 0.5 * Math.sin(4 * PI * i / N));
    const a = L.kkt(c, 0.01, 'theta2', m5).res, b = L.kkt(c, 0.01, 'theta2', mv).res;
    check('kkt: stiffMul передаётся в градиент (равномерный — равновесие, неравномерный — нет)', a < 1e-5 && b > 1, [a, b]); }
  // синтетика: g, заведомо уравновешенный натяжениями и расталкивающими контактами → res = 0; тянущими → res > 0.
  // Тонкий трилистник на торе: активны только контакты между «чужими» прядями (у трёх сближений).
  { const N = 240, x = resample(sample(20000, torus(2, 3, 2, 0.35)), N), s = 1.03 * L.farMinDist(x, 0.5).d, con = L.activeContacts(x, s, 3e-3), rng = L.mulberry32(8);
    let cdMin = N; for (let k = 0; k < con.M; k++) { const d = Math.abs(con.idx[4 * k] - con.idx[4 * k + 2]); cdMin = Math.min(cdMin, d, N - d); }
    const lam = Float64Array.from({ length: N }, () => 2 * rng() - 1), mu = Float64Array.from({ length: con.M }, () => rng() < 0.3 ? 0 : rng());
    const g = assemble(x, con, lam, mu), gneg = assemble(x, con, lam, mu.map(v => -v));
    const a = L.kkt(x, s, 'theta2', null, { g, vectors: true }), b = L.kkt(x, s, 'theta2', null, { g: gneg });
    check('kkt: синтетика — натяжения и расталкивающие контакты уравновешены (res ≈ 0), ' + con.M + ' контактов между прядями', con.M >= 6 && cdMin > 20 && a.nActive === con.M && a.res < 1e-4 && a.resRel < 1e-9 && a.converged, { res: a.res, resRel: a.resRel, iters: a.iters, pivots: a.pivots, nActive: a.nActive, nDistinct: a.nDistinct, cdMin });
    check('kkt: синтетика — тянущие (μ < 0) контакты не принимаются', b.resRel > 0.05 && b.res > 1 && b.nPushing === 0, { res: r3(b.res), resRel: r3(b.resRel), nPushing: b.nPushing });
    // условия оптимальности самого решения: r = g − Jᵀλ − Cᵀμ, J·r = 0, μ ≥ 0
    const F = assemble(x, a.contacts, a.lambda, a.mu); let dr = 0, jr = 0, mneg = 0;
    for (let k = 0; k < 3 * N; k++) dr = Math.max(dr, Math.abs(g[k] - F[k] - a.r[k]));
    for (let i = 0; i < N; i++) { const p = 3 * i, q = 3 * ((i + 1) % N), l = Math.hypot(x[q] - x[p], x[q + 1] - x[p + 1], x[q + 2] - x[p + 2]); jr = Math.max(jr, Math.abs(((x[q] - x[p]) * (a.r[q] - a.r[p]) + (x[q + 1] - x[p + 1]) * (a.r[q + 1] - a.r[p + 1]) + (x[q + 2] - x[p + 2]) * (a.r[q + 2] - a.r[p + 2])) / l)); }
    for (let k = 0; k < a.contacts.M; k++) mneg = Math.min(mneg, a.mu[k]);
    check('kkt: возвращённые r, λ, μ согласованы (r = g − Jᵀλ − Cᵀμ, J·r = 0, μ ≥ 0)', dr < 1e-12 && jr < 1e-12 && mneg === 0 && a.mu.length === a.contacts.M, [dr, jr, mneg]); }
  // вырожденный случай: двойная окружность, пряди касаются по всей длине («лестница» из сотен почти совпадающих
  // контактов), половина множителей — нули. Итерационный метод здесь застревает на 1e-4; нужна прямая доводка.
  for (const [N, sl] of [[200, 3], [600, 8]]) {
    const s0 = sl * 4 * PI / N, r = s0 / 2, x = resample(sample(100000, t => [(1 + r * Math.cos(t)) * Math.cos(2 * t), (1 + r * Math.cos(t)) * Math.sin(2 * t), r * Math.sin(t)]), N);
    const s = L.thickness(x).tau, con = L.activeContacts(x, s, 3e-3), rng = L.mulberry32(5);
    const lam = Float64Array.from({ length: N }, () => 2 * rng() - 1), mu = Float64Array.from({ length: con.M }, () => rng() < 0.5 ? 0 : rng());
    const g = assemble(x, con, lam, mu), t0 = hr(), a = L.kkt(x, s, 'theta2', null, { g }), ms = hr() - t0, it = L.kkt(x, s, 'theta2', null, { g, noDirect: true, maxIter: 3000 });
    check('kkt: двойная окружность N = ' + N + ', ' + con.M + ' контактов по всей длине, вырожденная уравновешенная нагрузка → res ≈ 0', con.M > N && a.converged && a.resRel < 1e-8 && a.res < 1e-3, { res: a.res, resRel: a.resRel, 'только итерации (resRel)': it.resRel, nDistinct: a.nDistinct, pivots: a.pivots, мс: Math.round(ms) });
  }
  // настоящее равновесие с контактом: трилистник, релаксация штрафной энергии (изгиб + жёсткие рёбра + штраф за
  // сближение пар вершин); её стационарная точка — равновесие с расталкивающими силами вдоль хорд → res ≈ 0
  for (const form of ['theta2', 'cos', 'tan']) {
    const N = 60, x = torusKnot(N, 2, 3), L0 = L.edgeStats(x).L0, s = N * L0 / 30, t0 = hr();
    const fg = y => penalty(y, L0, s, 100, 100, form);
    lbfgs(x, fg, 1500, 1e-9);
    const st = newton(x, fg, 80, 1e-12), tRelax = hr() - t0;
    const k = L.kkt(x, s, form), g = L.bendGrad(x, form), kneg = L.kkt(x, s, form, null, { g: g.map(v => -v) }), kfree = L.kkt(x, 0.3 * s, form), inv = L.knotInvariant(x);
    check('kkt: трилистник в равновесии с контактом (' + form + ') — res ≈ 0, контакты давят, узел цел',
      st.gmax < 1e-10 && st.npen > 0 && k.nPushing > 0 && k.converged && k.res < 1e-5 && k.resRel < 1e-7 && inv.det1 === 3 && inv.ok,
      { res: k.res, resRel: k.resRel, gradPen: st.gmax / k.Fring, nActive: k.nActive, nPushing: k.nPushing, штрафныхПар: st.npen, iters: k.iters, Ehat: r3(L.normE(x)), clear: r3(L.clearance(x, s).clear), 'мс релаксации': Math.round(tRelax) });
    check('kkt: тот же трилистник — без контактов (s×0.3) и с обратным знаком сил равновесия нет (' + form + ')', kfree.res > 1 && kfree.resRel > 0.01 && kneg.res > 1 && kneg.resRel > 0.1, { безКонтактов: r3(kfree.res), обратныйЗнак: r3(kneg.res), resRelБезКонтактов: r3(kfree.resRel) });
  }
});

// ================================================================ jitterIndex
group('jitterIndex', () => {
  const N = 10, T = 50, mk = f => Array.from({ length: T }, (_, t) => { const d = new Float64Array(3 * N); for (let i = 0; i < N; i++) { const v = f(i, t); d[3 * i] = v[0]; d[3 * i + 1] = v[1]; d[3 * i + 2] = v[2]; } return d; });
  const drift = L.jitterIndex(mk(() => [0.01, 0.02, -0.02]));
  check('jitterIndex: равномерное движение → J = 0, pathMean = T·|Δ|', drift.J < 1e-12 && near(drift.pathMean, T * 0.03, 1e-12), drift);
  const osc = L.jitterIndex(mk((i, t) => [t % 2 ? 0.01 : -0.01, 0, 0]));
  check('jitterIndex: топтание ±δ → J = 1', near(osc.J, 1, 1e-12) && near(osc.pathMean, T * 0.01, 1e-12), osc);
  const mix = L.jitterIndex(mk((i, t) => i < 5 ? [0.01, 0, 0] : [t % 2 ? 0.01 : -0.01, 0, 0]));
  const mixW = L.jitterIndex(mk((i, t) => i < 5 ? [0.01, 0, 0] : [t % 2 ? 0.03 : -0.03, 0, 0]));
  check('jitterIndex: половина вершин идёт, половина топчется → 0.5; вес по пути (×3) → 0.75', near(mix.J, 0.5, 1e-12) && near(mixW.J, 0.75, 1e-12), [mix.J, mixW.J]);
  const still = L.jitterIndex(mk(() => [0, 0, 0])), empty = L.jitterIndex([]);
  check('jitterIndex: покой и пустое окно → J = 0, pathMean = 0', still.J === 0 && still.pathMean === 0 && empty.J === 0 && empty.pathMean === 0, [still, empty]);
  // дрейф + дрожь поперёк: |ΣΔ| = T·a, Σ|Δ| = T·√(a²+b²)
  const a = 0.01, b = 0.01, dj = L.jitterIndex(mk((i, t) => [a, t % 2 ? b : -b, 0]));
  check('jitterIndex: дрейф с поперечной дрожью той же амплитуды → 1 − 1/√2', near(dj.J, 1 - 1 / Math.SQRT2, 1e-12), dj.J);
  // медленный поворот кольца как целого за окно на 0.05 рад: почти прямое движение
  const c = circle(N, 1), rot = L.jitterIndex(mk((i, t) => { const a0 = 0.001 * t, a1 = 0.001 * (t + 1), x0 = c[3 * i], y0 = c[3 * i + 1]; return [x0 * (Math.cos(a1) - Math.cos(a0)) - y0 * (Math.sin(a1) - Math.sin(a0)), x0 * (Math.sin(a1) - Math.sin(a0)) + y0 * (Math.cos(a1) - Math.cos(a0)), 0]; }));
  check('jitterIndex: медленный поворот как целого → J ≈ 0', rot.J < 1e-3, rot.J);
});

// ================================================================ mulberry32
group('mulberry32', () => {
  const a = L.mulberry32(42), b = L.mulberry32(42), c = L.mulberry32(43);
  const sa = Array.from({ length: 5 }, a), sb = Array.from({ length: 5 }, b), sc = Array.from({ length: 5 }, c);
  check('mulberry32: одно зерно — одна последовательность, другое зерно — другая', sa.every((v, i) => v === sb[i]) && sa.some((v, i) => v !== sc[i]), sa);
  check('mulberry32: закреплённые первые значения (seed 1)', (() => { const r = L.mulberry32(1); return r() === 0.6270739405881613 && r() === 0.002735721180215478; })(), (() => { const r = L.mulberry32(1); return [r(), r()]; })());
  const r = L.mulberry32(2026); let s = 0, s2 = 0, lo = 1, hi = 0; const n = 200000;
  for (let i = 0; i < n; i++) { const v = r(); s += v; s2 += v * v; if (v < lo) lo = v; if (v > hi) hi = v; }
  check('mulberry32: значения в [0,1), среднее 1/2, дисперсия 1/12', lo >= 0 && hi < 1 && near(s / n, 0.5, 3e-3) && near(s2 / n - (s / n) ** 2, 1 / 12, 2e-3), [lo, hi, s / n, s2 / n - (s / n) ** 2]);
});

// ================================================================ производительность
group('perf', () => {
  // запутанная кривая: случайный тригонометрический многочлен степени 40 с плоским спектром, N = 1300 (~900 пересечений)
  const rng = L.mulberry32(77), K = 40, co = [];
  for (let k = 1; k <= K; k++) co.push([0, 1, 2].map(() => [2 * rng() - 1, 2 * rng() - 1]));
  const tang = resample(sample(60000, t => [0, 1, 2].map(c => { let v = 0; for (let k = 1; k <= K; k++) v += co[k - 1][c][0] * Math.cos(k * t) + co[k - 1][c][1] * Math.sin(k * t); return v; })), 1300);
  const big = loadLift('unknot200_s1'), x = big ? big.x : tang, N = x.length / 3, tag = big ? 'лифт unknot200_s1' : 'случайная кривая';
  const best = fn => { let b = Infinity, out; for (let k = 0; k < 3; k++) { const t0 = hr(); out = fn(); b = Math.min(b, hr() - t0); } return [b, out]; };
  const tau = L.thickness(x).tau;
  const [tT] = best(() => L.thickness(x)), [tC] = best(() => L.clearance(x, 5 * tau)), [tCw] = best(() => L.clearance(x, 5 * tau, { noPrune: true })), [tTw] = best(() => L.thickness(x, { noPrune: true })), [tF] = best(() => L.farMinDist(x, tau));
  check('время: clearance и thickness при N = ' + N + ' (' + tag + ') < 300 мс даже без отсечения', tT < 300 && tC < 300 && tCw < 300 && tTw < 300, { thickness: r3(tT), clearance: r3(tC), 'clearance без отсечения': r3(tCw), 'thickness без отсечения': r3(tTw), farMinDist: r3(tF) });
  const [tK, kk] = best(() => L.knotInvariant(tang));
  check('время: knotInvariant, N = 1300, запутанная кривая, ' + kk.crossingsAll.join('/') + ' пересечений; три проекции согласны', kk.ok && kk.crossings > 600 && tK < 3000, { мс: r3(tK), det1: kk.det1, det2: kk.det2, alex2a: kk.alex2a, alex2b: kk.alex2b });
  if (big) { const [tB, kb] = best(() => L.knotInvariant(big.x)); check('время: knotInvariant, лифт unknot200_s1, ' + kb.crossingsAll.join('/') + ' пересечений', kb.ok && kb.det1 === 1 && kb.alex2a === 1 && tB < 3000, { мс: r3(tB) }); }
  // kkt с тысячами контактов. (а) Лифт далеко от покоя, s в сотню раз больше зазоров: контакты — плотные сгустки,
  // прямой решатель по оценке работы отключается, остаётся итерационный; нужен только конечный ответ за разумное время.
  let s = 5 * tau, con = L.activeContacts(x, s, 3e-3);
  for (let k = 0; k < 40 && con.M < 2500; k++) { s *= 1.3; con = L.activeContacts(x, s, 3e-3); }
  const t1 = hr(), q = L.kkt(x, s, 'theta2'), tQ = hr() - t1;
  check('время: kkt при N = ' + N + ', ' + q.nActive + ' активных контактов сгустками (далеко от покоя), настоящий градиент изгиба', isFinite(q.res) && q.resRel > 0.1 && tQ < 20000, { мс: r3(tQ), iters: q.iters, pivots: q.pivots, converged: q.converged, res: r3(q.res), resRel: r3(q.resRel), nPushing: q.nPushing });
  // (б) Правдоподобный покой тугого узла: двойная окружность N = 1300, s = 8·L0, касание по всей длине
  { const N2 = 1300, s0 = 8 * 4 * PI / N2, r = s0 / 2, y = resample(sample(100000, t => [(1 + r * Math.cos(t)) * Math.cos(2 * t), (1 + r * Math.cos(t)) * Math.sin(2 * t), r * Math.sin(t)]), N2);
    const s2 = L.thickness(y).tau, c2 = L.activeContacts(y, s2, 3e-3), r2 = L.mulberry32(5);
    const lam = Float64Array.from({ length: N2 }, () => 2 * r2() - 1), mu = Float64Array.from({ length: c2.M }, () => r2() < 0.5 ? 0 : r2());
    const g = assemble(y, c2, lam, mu), t0 = hr(), qs = L.kkt(y, s2, 'theta2', null, { g }), tS = hr() - t0;
    check('время: kkt при N = 1300, ' + c2.M + ' контактов по всей длине, уравновешенная нагрузка → res ≈ 0, решатель сошёлся', c2.M > 2500 && qs.converged && qs.resRel < 1e-8 && qs.res < 1e-2 && tS < 20000, { мс: r3(tS), M: c2.M, converged: qs.converged, iters: qs.iters, pivots: qs.pivots, nDistinct: qs.nDistinct, res: qs.res, resRel: qs.resRel }); }
});

const failed = checks.filter(c => !c.ok).length;
const lines = checks.map(c => ' ' + JSON.stringify(c));
console.log('{"ok":' + (failed === 0) + ',"failed":' + failed + ',"n":' + checks.length + ',"ms":' + Math.round(hr() - t00) + ',"checks":[\n' + lines.join(',\n') + '\n]}');
process.exit(failed === 0 ? 0 : 1);
