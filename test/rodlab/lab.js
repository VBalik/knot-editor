'use strict';
// lab.js — эталонная библиотека измерений для новой физики нити (ROD). Норма: test/rodlab/SPEC.md.
// Полный перебор, ясность важнее скорости. Позиции — плоский Float64Array x длины 3N (замкнутая ломаная).
// Без зависимостей. Самопроверка: node lab_selftest.js
//
//   edgeStats(x)                 → {N, L0, maxRelErr, minEdge, maxEdge}
//   angles(x)                    → Float64Array(N) углов излома θ_i
//   bendSum(x), normE(x)         → Σθ², Ê = N·Σθ²/4π²
//   bendEnergy(x, form, m?), bendGrad(x, form, m?)   form: 'theta2' | 'cos' | 'tan'
//   segSeg(x, i, j)              → {d, u, v}
//   sReq(a, s)                   → s·sin(min(a/s, π/2))
//   clearance(x, s)              → {clear, kind, i, j, d, a, sreq, u, v}
//   thickness(x)                 → {tau, kind, i, j, d, a, u, v}
//   farMinDist(x, s)             → {d, i, j, u, v, a}
//   knotInvariant(x)             → {det1, det2, alex2a, alex2b, crossings, ok, crossingsAll, used}
//   sameKnotInvariant(a, b)      → boolean
//   circleMetrics(x)             → {radSpread, flat, isCircle, radius, center}
//   kkt(x, s, form, m?, opts?)   → {res, resRms, nActive, lambdaMin, Fring, resLow, resRel, resMoment, converged, …}
//   jitterIndex(disp)            → {J, pathMean}
//   mulberry32(seed)             → rng()

const PI = Math.PI, HALF_PI = Math.PI / 2;

function nOf(x) {
  const N = Math.floor(x.length / 3);
  if (N * 3 !== x.length || N < 3) throw new Error('lab: x must be a flat array of length 3N, N >= 3');
  return N;
}

// ---------------------------------------------------------------- рёбра и углы

function edgeLengths(x) {
  const N = nOf(x), len = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = 3 * i, b = 3 * ((i + 1) % N);
    len[i] = Math.hypot(x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]);
  }
  return len;
}

// {N, L0 (среднее ребро), maxRelErr = max| |e_i| − L0 | / L0, minEdge, maxEdge}
function edgeStats(x) {
  const len = edgeLengths(x), N = len.length;
  let sum = 0, mn = Infinity, mx = 0;
  for (let i = 0; i < N; i++) { sum += len[i]; if (len[i] < mn) mn = len[i]; if (len[i] > mx) mx = len[i]; }
  const L0 = sum / N;
  let err = 0;
  for (let i = 0; i < N; i++) { const e = Math.abs(len[i] - L0) / L0; if (e > err) err = e; }
  return { N, L0, maxRelErr: err, minEdge: mn, maxEdge: mx };
}

// угол излома θ_i в вершине i: между рёбрами (i−1→i) и (i→i+1), atan2(|a×b|, a·b)
function angles(x) {
  const N = nOf(x), th = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const p = 3 * ((i + N - 1) % N), c = 3 * i, n = 3 * ((i + 1) % N);
    const ax = x[c] - x[p], ay = x[c + 1] - x[p + 1], az = x[c + 2] - x[p + 2];
    const bx = x[n] - x[c], by = x[n + 1] - x[c + 1], bz = x[n + 2] - x[c + 2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    th[i] = Math.atan2(Math.sqrt(cx * cx + cy * cy + cz * cz), ax * bx + ay * by + az * bz);
  }
  return th;
}

// Σθ²
function bendSum(x) {
  const th = angles(x);
  let s = 0;
  for (let i = 0; i < th.length; i++) s += th[i] * th[i];
  return s;
}

// Ê = N·Σθ²/4π² (1 на окружности)
function normE(x) { return nOf(x) * bendSum(x) / (4 * PI * PI); }

// ---------------------------------------------------------------- энергия изгиба и её градиент

function formTerm(form, th) {
  if (form === 'theta2') return th * th;
  if (form === 'cos') { const sh = Math.sin(th / 2); return 4 * sh * sh; }        // 2(1−cos θ)
  if (form === 'tan') { const t = Math.tan(th / 2); return 4 * t * t; }
  throw new Error('lab: unknown energy form ' + form);
}

// w(θ) = (dE/dθ)/sin θ — общий множитель градиента
function formW(form, th, sinTh) {
  if (form === 'theta2') return th < 1e-4 ? 2 * (1 + th * th / 6) : 2 * th / sinTh;
  if (form === 'cos') return 2;
  if (form === 'tan') { const ch = Math.cos(th / 2), c2 = ch * ch; return 2 / (c2 * c2); }
  throw new Error('lab: unknown energy form ' + form);
}

// E = Σ m_i·f(θ_i): 'theta2' → θ², 'cos' → 2(1−cos θ), 'tan' → 4·tan²(θ/2)
function bendEnergy(x, form, stiffMul) {
  const th = angles(x);
  let E = 0;
  for (let i = 0; i < th.length; i++) E += (stiffMul ? stiffMul[i] : 1) * formTerm(form, th[i]);
  return E;
}

// точный градиент bendEnergy по всем 3N координатам (длины рёбер НЕ фиксированы)
function bendGrad(x, form, stiffMul) {
  const N = nOf(x), G = new Float64Array(3 * N);
  for (let i = 0; i < N; i++) {
    const m = stiffMul ? stiffMul[i] : 1;
    if (m === 0) continue;
    const p = 3 * ((i + N - 1) % N), c = 3 * i, n = 3 * ((i + 1) % N);
    let ax = x[c] - x[p], ay = x[c + 1] - x[p + 1], az = x[c + 2] - x[p + 2];
    let bx = x[n] - x[c], by = x[n + 1] - x[c + 1], bz = x[n + 2] - x[c + 2];
    const la = Math.sqrt(ax * ax + ay * ay + az * az), lb = Math.sqrt(bx * bx + by * by + bz * bz);
    if (!(la > 0) || !(lb > 0)) continue;                    // вырожденное ребро: угол не определён
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const cr = Math.sqrt(cx * cx + cy * cy + cz * cz), dot = ax * bx + ay * by + az * bz;
    const th = Math.atan2(cr, dot), sinTh = cr / (la * lb), cosTh = dot / (la * lb);
    const w = m * formW(form, th, sinTh);
    ax /= la; ay /= la; az /= la; bx /= lb; by /= lb; bz /= lb;
    // dE/da = −w(b̂ − cosθ·â)/|a|,  dE/db = −w(â − cosθ·b̂)/|b|;  a = x_i − x_{i−1}, b = x_{i+1} − x_i
    const ka = -w / la, kb = -w / lb;
    const gax = ka * (bx - cosTh * ax), gay = ka * (by - cosTh * ay), gaz = ka * (bz - cosTh * az);
    const gbx = kb * (ax - cosTh * bx), gby = kb * (ay - cosTh * by), gbz = kb * (az - cosTh * bz);
    G[p] -= gax; G[p + 1] -= gay; G[p + 2] -= gaz;
    G[c] += gax - gbx; G[c + 1] += gay - gby; G[c + 2] += gaz - gbz;
    G[n] += gbx; G[n + 1] += gby; G[n + 2] += gbz;
  }
  return G;
}

// ---------------------------------------------------------------- отрезок–отрезок

const _ss = new Float64Array(3);                       // результат segSegRaw: d², u, v
const _cs = new Float64Array(5), _ct = new Float64Array(5), _cd = new Float64Array(5);
function clamp01(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }

// Ближайшие точки отрезков [x(i0),x(i1)] и [x(j0),x(j1)] (смещения в x). Минимум выпуклой квадратичной формы на
// квадрате [0,1]² — это либо внутренняя стационарная точка, либо одна из 4 задач «конец — отрезок»; берём лучший из
// 5 кандидатов. Ничьи (параллельные отрезки) усредняются: среднее минимумов выпуклой функции — тоже минимум,
// у параллельных перекрывающихся отрезков это середина перекрытия.
function segSegRaw(x, i0, i1, j0, j1) {
  const p1x = x[i0], p1y = x[i0 + 1], p1z = x[i0 + 2];
  const d1x = x[i1] - p1x, d1y = x[i1 + 1] - p1y, d1z = x[i1 + 2] - p1z;
  const p2x = x[j0], p2y = x[j0 + 1], p2z = x[j0 + 2];
  const d2x = x[j1] - p2x, d2y = x[j1 + 1] - p2y, d2z = x[j1 + 2] - p2z;
  const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z;
  const b = d1x * d2x + d1y * d2y + d1z * d2z;
  const c = d1x * rx + d1y * ry + d1z * rz, f = d2x * rx + d2y * ry + d2z * rz;
  _cs[0] = 0; _ct[0] = e > 0 ? clamp01(f / e) : 0;
  _cs[1] = 1; _ct[1] = e > 0 ? clamp01((b + f) / e) : 0;
  _ct[2] = 0; _cs[2] = a > 0 ? clamp01(-c / a) : 0;
  _ct[3] = 1; _cs[3] = a > 0 ? clamp01((b - c) / a) : 0;
  let nc = 4;
  const den = a * e - b * b;
  if (den > 1e-14 * a * e) {
    // у почти параллельных отрезков s и t из формул Крамера несут ошибку ~1e-16/sin²φ каждая и не согласованы
    // между собой; t берём точным минимумом по t при найденном s — тогда ошибка расстояния ~1e-16·|d1|/sin φ
    const s = (b * f - c * e) / den;
    if (s > 0 && s < 1) {
      const t = (f + s * b) / e;
      if (t > 0 && t < 1) { _cs[4] = s; _ct[4] = t; nc = 5; }
    }
  }
  let best = Infinity;
  for (let k = 0; k < nc; k++) {
    const s = _cs[k], t = _ct[k];
    const wx = rx + s * d1x - t * d2x, wy = ry + s * d1y - t * d2y, wz = rz + s * d1z - t * d2z;
    const q = wx * wx + wy * wy + wz * wz;
    _cd[k] = q; if (q < best) best = q;
  }
  const lim = best * (1 + 1e-12) + 1e-300;
  let su = 0, sv = 0, m = 0;
  for (let k = 0; k < nc; k++) if (_cd[k] <= lim) { su += _cs[k]; sv += _ct[k]; m++; }
  su /= m; sv /= m;
  if (m > 1) {
    const wx = rx + su * d1x - sv * d2x, wy = ry + su * d1y - sv * d2y, wz = rz + su * d1z - sv * d2z;
    best = wx * wx + wy * wy + wz * wz;
  }
  _ss[0] = best; _ss[1] = su; _ss[2] = sv;
}

// {d, u, v}: ближайшие точки отрезков [x_i,x_{i+1}] и [x_j,x_{j+1}] (индексы по модулю N), u,v ∈ [0,1]
function segSeg(x, i, j) {
  const N = nOf(x);
  i = ((i % N) + N) % N; j = ((j % N) + N) % N;
  segSegRaw(x, 3 * i, 3 * ((i + 1) % N), 3 * j, 3 * ((j + 1) % N));
  return { d: Math.sqrt(_ss[0]), u: _ss[1], v: _ss[2] };
}

// ---------------------------------------------------------------- запрет самосближения

// требуемое расстояние между точками нити на расстоянии a вдоль неё: s·sin(min(a/s, π/2))
function sReq(a, s) {
  if (s === Infinity) return a;
  const t = a / s;
  return t >= HALF_PI ? s : s * Math.sin(t);
}

// середины и полудлины отрезков — для точного отсечения далёких пар
function segBounds(x, N) {
  const mid = new Float64Array(3 * N), hl = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = 3 * i, b = 3 * ((i + 1) % N);
    mid[a] = 0.5 * (x[a] + x[b]); mid[a + 1] = 0.5 * (x[a + 1] + x[b + 1]); mid[a + 2] = 0.5 * (x[a + 2] + x[b + 2]);
    hl[i] = 0.5 * Math.hypot(x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]);
  }
  return { mid, hl };
}

// clear(x,s) = min d/s_req(a) по (а) парам вершин с cd ≥ 2 и (б) парам отрезков с cd ≥ 2 (SPEC §1, дискретная норма).
// Перебор O(N²); отсечение далёких пар точное (d/s_req ≥ d/s), opts.noPrune отключает его (для сверки).
function clearance(x, s, opts) {
  const N = nOf(x), L0 = edgeStats(x).L0, noPrune = !!(opts && opts.noPrune);
  const half = Math.floor(N / 2);
  const sq = new Float64Array(half + 1);
  for (let k = 1; k <= half; k++) sq[k] = sReq(k * L0, s);
  let best = Infinity;
  const rec = { clear: Infinity, kind: '', i: -1, j: -1, d: Infinity, a: 0, sreq: 0, u: 0, v: 0 };
  // (а) пары вершин
  for (let i = 0; i < N; i++) {
    const xi = x[3 * i], yi = x[3 * i + 1], zi = x[3 * i + 2];
    for (let j = i + 2; j < N; j++) {
      let cd = j - i; if (cd > N - cd) cd = N - cd;
      if (cd < 2) continue;
      const dx = x[3 * j] - xi, dy = x[3 * j + 1] - yi, dz = x[3 * j + 2] - zi;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (!noPrune) { const lim = best * s; if (d2 >= lim * lim) continue; }
      const d = Math.sqrt(d2), r = d / sq[cd];
      if (r < best) { best = r; rec.kind = 'vv'; rec.i = i; rec.j = j; rec.d = d; rec.a = cd * L0; rec.sreq = sq[cd]; rec.u = 0; rec.v = 0; }
    }
  }
  // (б) пары отрезков
  const { mid, hl } = segBounds(x, N);
  for (let i = 0; i < N; i++) {
    const i0 = 3 * i, i1 = 3 * ((i + 1) % N);
    for (let j = i + 2; j < N; j++) {
      if (i === 0 && j === N - 1) continue;                  // cd = 1
      const j0 = 3 * j, j1 = 3 * ((j + 1) % N);
      if (!noPrune) {
        const mx = mid[i0] - mid[j0], my = mid[i0 + 1] - mid[j0 + 1], mz = mid[i0 + 2] - mid[j0 + 2];
        const lim = best * s + hl[i] + hl[j];
        if (mx * mx + my * my + mz * mz >= lim * lim) continue;
      }
      segSegRaw(x, i0, i1, j0, j1);
      const d = Math.sqrt(_ss[0]), u = _ss[1], v = _ss[2];
      const dl = (j + v) - (i + u), a = L0 * (dl < N - dl ? dl : N - dl);
      const sr = sReq(a, s), r = d / sr;
      if (r < best) { best = r; rec.kind = 'ss'; rec.i = i; rec.j = j; rec.d = d; rec.a = a; rec.sreq = sr; rec.u = u; rec.v = v; }
    }
  }
  rec.clear = best;
  return rec;
}

// 1 − sinc(t) и его производная без потери точности при малых t (прямая формула теряет все знаки при t → 0)
function omSinc(t) {
  if (t >= 1) return 1 - Math.sin(t) / t;
  const q = t * t;
  return q / 6 * (1 - q / 20 * (1 - q / 42 * (1 - q / 72 * (1 - q / 110 * (1 - q / 156 * (1 - q / 210 * (1 - q / 272 * (1 - q / 342 * (1 - q / 420)))))))));
}
function dOmSinc(t) {
  if (t >= 0.1) return (Math.sin(t) - t * Math.cos(t)) / (t * t);
  const q = t * t;
  return t / 3 * (1 - q / 10 * (1 - q / 28 * (1 - q / 54 * (1 - q / 88))));
}

// толщина пары τ_p(d,a): ∞ при d ≥ a; d при d ≤ 2a/π; иначе корень s·sin(a/s) = d
function tauPair(d, a) {
  if (!(d < a)) return Infinity;
  if (d <= 2 * a / PI) return d;
  // 1 − sinc(t) = one на (0, π/2], t = a/s. one = (a − d)/a считается точно (d > a/2 — разность без округления);
  // через ρ = d/a и sin t − ρt при d → a терялось до 1e-16/(1 − ρ) относительной точности.
  const one = (a - d) / a;
  // h(t) = 1 − sinc(t) выпукла и возрастает на (0, π/2]; старт справа от корня (из sinc ≤ 1 − t²/6 + t⁴/120,
  // в виде без вычитания близких чисел), поэтому Ньютон сходится монотонно справа, без перелёта.
  let t = Math.sqrt(120 * one / (10 + Math.sqrt(100 - 120 * one)));
  if (!(t < HALF_PI)) t = HALF_PI;
  for (let it = 0; it < 80; it++) {
    const dt = (omSinc(t) - one) / dOmSinc(t);
    t -= dt;
    if (!(Math.abs(dt) > 1e-15 * t)) break;
  }
  return a / t;
}

// толщина τ(x) = min τ_p по тем же двум наборам пар, что и clearance
function thickness(x, opts) {
  const N = nOf(x), L0 = edgeStats(x).L0, noPrune = !!(opts && opts.noPrune);
  let best = Infinity;
  const rec = { tau: Infinity, kind: '', i: -1, j: -1, d: Infinity, a: 0, u: 0, v: 0 };
  // τ_p < best ⇔ d < s_req(a, best); τ_p ≥ d всегда — отсечение по d ≥ best точное
  for (let i = 0; i < N; i++) {
    const xi = x[3 * i], yi = x[3 * i + 1], zi = x[3 * i + 2];
    for (let j = i + 2; j < N; j++) {
      let cd = j - i; if (cd > N - cd) cd = N - cd;
      if (cd < 2) continue;
      const dx = x[3 * j] - xi, dy = x[3 * j + 1] - yi, dz = x[3 * j + 2] - zi;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (!noPrune && d2 >= best * best) continue;
      const d = Math.sqrt(d2), a = cd * L0;
      if (!noPrune && d >= sReq(a, best)) continue;
      const t = tauPair(d, a);
      if (t < best) { best = t; rec.kind = 'vv'; rec.i = i; rec.j = j; rec.d = d; rec.a = a; rec.u = 0; rec.v = 0; }
    }
  }
  const { mid, hl } = segBounds(x, N);
  for (let i = 0; i < N; i++) {
    const i0 = 3 * i, i1 = 3 * ((i + 1) % N);
    for (let j = i + 2; j < N; j++) {
      if (i === 0 && j === N - 1) continue;
      const j0 = 3 * j, j1 = 3 * ((j + 1) % N);
      if (!noPrune) {
        const mx = mid[i0] - mid[j0], my = mid[i0 + 1] - mid[j0 + 1], mz = mid[i0 + 2] - mid[j0 + 2];
        const lim = best + hl[i] + hl[j];
        if (mx * mx + my * my + mz * mz >= lim * lim) continue;
      }
      segSegRaw(x, i0, i1, j0, j1);
      const d = Math.sqrt(_ss[0]), u = _ss[1], v = _ss[2];
      const dl = (j + v) - (i + u), a = L0 * (dl < N - dl ? dl : N - dl);
      if (!noPrune && d >= sReq(a, best)) continue;
      const t = tauPair(d, a);
      if (t < best) { best = t; rec.kind = 'ss'; rec.i = i; rec.j = j; rec.d = d; rec.a = a; rec.u = u; rec.v = v; }
    }
  }
  rec.tau = best;
  return rec;
}

// минимальное расстояние между «чужими» прядями: пары отрезков (cd ≥ 2), у которых расстояние вдоль нити между
// ближайшими точками a ≥ πs/2 (для них s_req = s). Нет таких пар → d = Infinity, i = j = −1.
function farMinDist(x, s) {
  const N = nOf(x), L0 = edgeStats(x).L0, amin = HALF_PI * s * (1 - 1e-12);
  const { mid, hl } = segBounds(x, N);
  let best = Infinity, bi = -1, bj = -1, bu = 0, bv = 0, ba = 0;
  for (let i = 0; i < N; i++) {
    const i0 = 3 * i, i1 = 3 * ((i + 1) % N);
    for (let j = i + 2; j < N; j++) {
      if (i === 0 && j === N - 1) continue;
      let cd = j - i; if (cd > N - cd) cd = N - cd;
      if ((cd + 1) * L0 < amin) continue;                    // вся пара ближе вдоль нити, чем πs/2
      const j0 = 3 * j, j1 = 3 * ((j + 1) % N);
      const mx = mid[i0] - mid[j0], my = mid[i0 + 1] - mid[j0 + 1], mz = mid[i0 + 2] - mid[j0 + 2];
      const lim = best + hl[i] + hl[j];
      if (mx * mx + my * my + mz * mz >= lim * lim) continue;
      segSegRaw(x, i0, i1, j0, j1);
      const u = _ss[1], v = _ss[2];
      const dl = (j + v) - (i + u), a = L0 * (dl < N - dl ? dl : N - dl);
      if (a < amin) continue;
      const d = Math.sqrt(_ss[0]);
      if (d < best) { best = d; bi = i; bj = j; bu = u; bv = v; ba = a; }
    }
  }
  return { d: best, i: bi, j: bj, u: bu, v: bv, a: ba };
}

// ---------------------------------------------------------------- инвариант узла

// два простых чуть ниже 2^26: произведение остатков < 2^52, a + b·c < 2^53 — всё точно в double
const P1 = 67108859, P2 = 67108837;
// три фиксированных направления общего положения (все заметно наклонены к осям и плоскостям координат)
const DIRS = [[0.2718, 0.5772, 0.7693], [-0.6180, 0.3141, 0.7213], [0.4142, -0.7321, 0.5403]].map(function (d) {
  const l = Math.hypot(d[0], d[1], d[2]); return [d[0] / l, d[1] / l, d[2] / l];
});

function mulmod(a, b, p) {                               // a, b ∈ [0, p), p < 2^26
  const v = a * b;
  let r = v - Math.floor(v / p) * p;
  if (r < 0) r += p; else if (r >= p) r -= p;
  return r;
}
function powmod(a, e, p) {                               // e ≥ 0 целое
  let r = 1, b = a % p;
  while (e > 0) { if (e & 1) r = mulmod(r, b, p); b = mulmod(b, b, p); e = Math.floor(e / 2); }
  return r;
}
function invmod(a, p) { return powmod(a, p - 2, p); }    // p простое, a ≢ 0

// Диаграмма проекции вдоль dir: пересечения проекций несмежных отрезков, верх/низ по глубине вдоль dir.
// Возвращает n и для каждого пересечения: under[k] — номер по порядку нижних проходов вдоль узла (он же номер дуги,
// начинающейся после прохода), over[k] — дуга верхней пряди, sign[k] = ±1.
function buildDiagram(x, dir) {
  const N = nOf(x);
  // ортонормированный базис (e1, e2, dir)
  const ref = Math.abs(dir[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0];
  let e1 = [dir[1] * ref[2] - dir[2] * ref[1], dir[2] * ref[0] - dir[0] * ref[2], dir[0] * ref[1] - dir[1] * ref[0]];
  const l1 = Math.hypot(e1[0], e1[1], e1[2]); e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
  const e2 = [dir[1] * e1[2] - dir[2] * e1[1], dir[2] * e1[0] - dir[0] * e1[2], dir[0] * e1[1] - dir[1] * e1[0]];
  const px = new Float64Array(N + 1), py = new Float64Array(N + 1), pz = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const k = 3 * (i % N), X = x[k], Y = x[k + 1], Z = x[k + 2];
    px[i] = X * e1[0] + Y * e1[1] + Z * e1[2];
    py[i] = X * e2[0] + Y * e2[1] + Z * e2[2];
    pz[i] = X * dir[0] + Y * dir[1] + Z * dir[2];
  }
  let span = 0;
  for (let i = 0; i < N; i++) span = Math.max(span, Math.abs(px[i] - px[0]), Math.abs(py[i] - py[0]), Math.abs(pz[i] - pz[0]));
  const pos = [], cid = [], isOver = [], sign = [];
  let n = 0, degenerate = false;
  for (let i = 0; i < N; i++) {
    const ax = px[i], ay = py[i], ex = px[i + 1] - ax, ey = py[i + 1] - ay;
    const jEnd = i === 0 ? N - 1 : N;                       // (0, N−1) — соседи
    if (i + 2 >= jEnd) continue;
    let o1 = ex * (py[i + 2] - ay) - ey * (px[i + 2] - ax);
    for (let j = i + 2; j < jEnd; j++) {
      const o2 = ex * (py[j + 1] - ay) - ey * (px[j + 1] - ax);
      if ((o1 < 0 && o2 > 0) || (o1 > 0 && o2 < 0)) {            // без произведения: оно теряет знак при масштабе < 1e-77
        const cx = px[j], cy = py[j], fx = px[j + 1] - cx, fy = py[j + 1] - cy;
        const o3 = fx * (ay - cy) - fy * (ax - cx), o4 = fx * (py[i + 1] - cy) - fy * (px[i + 1] - cx);
        if ((o3 < 0 && o4 > 0) || (o3 > 0 && o4 < 0)) {
          const s = o3 / (o3 - o4), t = o1 / (o1 - o2);
          const zi = pz[i] + s * (pz[i + 1] - pz[i]), zj = pz[j] + t * (pz[j + 1] - pz[j]);
          const iOver = zi > zj, cr = ex * fy - ey * fx;       // (dir_i × dir_j)·dir
          if (!(Math.abs(zi - zj) > 1e-13 * span)) degenerate = true;   // пряди пересекаются: верх/низ не определён
          pos.push(i + s); cid.push(n); isOver.push(iOver ? 1 : 0);
          pos.push(j + t); cid.push(n); isOver.push(iOver ? 0 : 1);
          sign.push((cr > 0) === iOver ? 1 : -1);              // знак (верх × низ)
          n++;
        }
      }
      o1 = o2;
    }
  }
  const under = new Int32Array(n), over = new Int32Array(n);
  if (n > 0) {
    const ord = new Int32Array(2 * n);
    for (let k = 0; k < 2 * n; k++) ord[k] = k;
    const posA = Float64Array.from(pos);
    ord.sort(function (a, b) { return posA[a] - posA[b]; });
    let k = 0;
    for (let q = 0; q < 2 * n; q++) {
      const id = ord[q];
      if (isOver[id]) over[cid[id]] = k === 0 ? n - 1 : k - 1;   // до первого нижнего прохода — дуга n−1
      else under[cid[id]] = k++;
    }
  }
  return { n, under, over, sign: Int8Array.from(sign), degenerate };
}

// det по модулю p (с точностью до знака) разреженной матрицы m×m: исключение Гаусса с выбором ведущего элемента
// по Марковицу (самый пустой столбец, в нём самая короткая строка). Строки — отсортированные по столбцу пары
// (cols[r], vals[r], len[r]); массивы портятся. Диаграмма плоская, поэтому заполнение мало и счёт быстрый.
function detModSparse(m, cols, vals, len, p) {
  if (m === 0) return 1;
  const invp = 1 / p;
  const colCnt = new Int32Array(m), colRows = new Array(m);
  for (let c = 0; c < m; c++) colRows[c] = [];
  for (let r = 0; r < m; r++) for (let k = 0; k < len[r]; k++) { colCnt[cols[r][k]]++; colRows[cols[r][k]].push(r); }
  const rowAlive = new Uint8Array(m).fill(1), colAlive = new Uint8Array(m).fill(1), stamp = new Int32Array(m);
  let sc = new Int32Array(64), sv = new Float64Array(64);
  const cand = [], candPos = [];
  let det = 1;
  for (let step = 1; step <= m; step++) {
    let j = -1, bc = 0x7fffffff;
    for (let c = 0; c < m; c++) if (colAlive[c] && colCnt[c] < bc) { bc = colCnt[c]; j = c; }
    if (bc <= 0) return 0;
    // строки с ненулём в столбце j
    cand.length = 0; candPos.length = 0;
    let pi = -1, pl = 0x7fffffff;
    const list = colRows[j];
    for (let q = 0; q < list.length; q++) {
      const r = list[q];
      if (!rowAlive[r] || stamp[r] === step) continue;
      stamp[r] = step;
      const rc = cols[r];
      let lo = 0, hi = len[r] - 1, at = -1;
      while (lo <= hi) { const md = (lo + hi) >> 1; if (rc[md] === j) { at = md; break; } if (rc[md] < j) lo = md + 1; else hi = md - 1; }
      if (at < 0) continue;
      if (len[r] < pl) { pl = len[r]; pi = cand.length; }
      cand.push(r); candPos.push(at);
    }
    if (pi < 0) return 0;
    const ri = cand[pi], pc = cols[ri], pv = vals[ri], plen = len[ri], piv = pv[candPos[pi]];
    det = mulmod(det, piv, p);
    const inv = invmod(piv, p);
    for (let q = 0; q < cand.length; q++) {
      if (q === pi) continue;
      const r = cand[q], rc = cols[r], rv = vals[r], rlen = len[r];
      const nf = p - mulmod(rv[candPos[q]], inv, p);        // −(a_rj / a_ij) mod p, в (0, p)
      if (sc.length < rlen + plen) { sc = new Int32Array(2 * (rlen + plen)); sv = new Float64Array(2 * (rlen + plen)); }
      let ia = 0, ib = 0, k = 0;
      while (ia < rlen || ib < plen) {
        const ca = ia < rlen ? rc[ia] : 0x7fffffff, cb = ib < plen ? pc[ib] : 0x7fffffff;
        if (ca < cb) { sc[k] = ca; sv[k++] = rv[ia++]; continue; }
        let v = (ca === cb ? rv[ia] : 0) + nf * pv[ib];       // < 2^26 + 2^52
        v -= Math.floor(v * invp) * p;
        if (v < 0) v += p; else if (v >= p) v -= p;
        if (ca === cb) {
          if (cb === j || v === 0) { if (cb !== j) colCnt[cb]--; } else { sc[k] = cb; sv[k++] = v; }
          ia++; ib++;
        } else {                                              // заполнение
          sc[k] = cb; sv[k++] = v; colCnt[cb]++; colRows[cb].push(r); ib++;
        }
      }
      if (rc.length < k) { cols[r] = new Int32Array(2 * k); vals[r] = new Float64Array(2 * k); }
      cols[r].set(sc.subarray(0, k)); vals[r].set(sv.subarray(0, k)); len[r] = k;
    }
    for (let k = 0; k < plen; k++) colCnt[pc[k]]--;
    rowAlive[ri] = 0; colAlive[j] = 0;
  }
  return det;
}

// определитель минора матрицы Александера диаграммы при t (mod p), с точностью до знака.
// Строка пересечения: верхняя дуга 1−t; нижние дуги (входящая, выходящая): (t, −1) при знаке +, (−1, t) при −.
function alexDet(dg, t, p) {
  const n = dg.n, m = n - 1;
  if (m <= 0) return 1;
  const cols = new Array(m), vals = new Array(m), len = new Int32Array(m);
  const omt = (1 - t + p) % p, neg1 = p - 1;
  const rowOf = new Int32Array(n);
  for (let c = 0; c < n; c++) rowOf[dg.under[c]] = c;
  const ec = [0, 0, 0], ev = [0, 0, 0];
  for (let k = 0; k < m; k++) {                              // строка n−1 и столбец n−1 вычеркнуты
    const c = rowOf[k], pos = dg.sign[c] > 0;
    ec[0] = dg.over[c]; ev[0] = omt;
    ec[1] = (k + n - 1) % n; ev[1] = pos ? t : neg1;
    ec[2] = k; ev[2] = pos ? neg1 : t;
    // сложить одинаковые столбцы, выбросить столбец n−1 и нули, отсортировать
    const cc = [], vv = [];
    for (let a = 0; a < 3; a++) {
      if (ec[a] === m) continue;
      let at = cc.indexOf(ec[a]);
      if (at < 0) { cc.push(ec[a]); vv.push(ev[a]); } else vv[at] = (vv[at] + ev[a]) % p;
    }
    const idx = cc.map(function (_, q) { return q; }).filter(function (q) { return vv[q] !== 0; })
      .sort(function (a, b) { return cc[a] - cc[b]; });
    cols[k] = new Int32Array(8); vals[k] = new Float64Array(8); len[k] = idx.length;
    for (let q = 0; q < idx.length; q++) { cols[k][q] = cc[idx[q]]; vals[k][q] = vv[idx[q]]; }
  }
  return detModSparse(m, cols, vals, len, p);
}

// канонический представитель класса {±v·2^k}: минимум по знаку и k ∈ [−64, 64]
function canonPow2(v, p) {
  if (v === 0) return 0;
  const inv2 = (p + 1) / 2;
  let best = Math.min(v, p - v), a = v, b = v;
  for (let k = 0; k < 64; k++) {
    a = mulmod(a, 2, p); b = mulmod(b, inv2, p);
    best = Math.min(best, a, p - a, b, p - b);
  }
  return best;
}

// |Δ(−1)| mod p и Δ(2) mod p в каноническом виде для одной диаграммы.
// Минор даёт ±t^m·Δsym(t), Δsym(t) = Δsym(1/t); отношение значений при t = 2 и t = 1/2 равно ±4^m — отсюда m,
// и Δsym(2) = минор(2)·2^(−m) уже не зависит от диаграммы; дальше минимум по ±·2^k в окне.
function diagramInvariant(dg, p) {
  if (dg.n <= 1) return { det: 1, alex: 1, valid: true };
  const dm = alexDet(dg, p - 1, p);
  const det = Math.min(dm, p - dm);
  const r2 = alexDet(dg, 2, p), rh = alexDet(dg, (p + 1) / 2, p);
  if (r2 === 0 || rh === 0) return { det, alex: 0, valid: r2 === 0 && rh === 0 };
  // знак определителя при исключении теряется (у двух вычислений он свой), поэтому отношение равно ±4^m
  const ratio = mulmod(r2, invmod(rh, p), p), nratio = p - ratio, inv4 = invmod(4, p), inv2 = (p + 1) / 2;
  let up = 1, dn = 1, m = null;
  for (let k = 0; k <= dg.n + 2; k++) {
    if (ratio === up || nratio === up) { m = k; break; }
    if (ratio === dn || nratio === dn) { m = -k; break; }
    up = mulmod(up, 4, p); dn = mulmod(dn, inv4, p);
  }
  if (m === null) return { det, alex: canonPow2(r2, p), valid: false };
  const sym = mulmod(r2, powmod(m >= 0 ? inv2 : 2, Math.abs(m), p), p);
  return { det, alex: canonPow2(sym, p), valid: true };
}

// {det1, det2, alex2a, alex2b, crossings, ok}: |Δ(−1)| и канонический класс Δ(2) по модулям P1, P2 для трёх
// проекций; ok — все посчитанные проекции (не меньше двух) согласны; значения — согласованные (иначе большинство).
// ok = false также при нечисловых координатах (тогда все значения NaN) и когда в какой-то проекции пряди
// пересекаются (зазор по глубине в пересечении ≤ 1e-13 размера: верх/низ не определён).
// crossings — наименьшее число пересечений среди проекций, crossingsAll — по всем трём.
// opts.maxCrossings (по умолчанию 6000): третья, самая большая проекция пропускается, если она больше.
function knotInvariant(x, opts) {
  const maxC = (opts && opts.maxCrossings) || 6000;
  nOf(x);
  // NaN/Inf в координатах: пересечений «нет», и без этой проверки вышло бы «тривиальный узел, ok»
  for (let k = 0; k < x.length; k++) if (!isFinite(x[k])) return { det1: NaN, det2: NaN, alex2a: NaN, alex2b: NaN, crossings: 0, ok: false, crossingsAll: [0, 0, 0], used: 0 };
  const dgs = DIRS.map(function (d) { return buildDiagram(x, d); });
  const order = [0, 1, 2].sort(function (a, b) { return dgs[a].n - dgs[b].n; });
  const per = [];
  for (let q = 0; q < 3; q++) {
    const dg = dgs[order[q]];
    if (q >= 2 && dg.n > maxC) break;
    const a = diagramInvariant(dg, P1), b = diagramInvariant(dg, P2);
    per.push({ dir: order[q], n: dg.n, det1: a.det, det2: b.det, alex2a: a.alex, alex2b: b.alex, valid: a.valid && b.valid && !dg.degenerate });
  }
  const key = function (r) { return r.det1 + '|' + r.det2 + '|' + r.alex2a + '|' + r.alex2b; };
  const cnt = {};
  let pick = per[0], bestCnt = 0;
  for (const r of per) { const k = key(r); cnt[k] = (cnt[k] || 0) + 1; }
  for (const r of per) if (cnt[key(r)] > bestCnt) { bestCnt = cnt[key(r)]; pick = r; }
  const ok = per.length >= 2 && bestCnt === per.length && per.every(function (r) { return r.valid; });
  return {
    det1: pick.det1, det2: pick.det2, alex2a: pick.alex2a, alex2b: pick.alex2b,
    crossings: dgs[order[0]].n, ok,
    crossingsAll: dgs.map(function (d) { return d.n; }), used: per.length
  };
}

// совпадение инвариантов двух замеров (флаги ok вызывающий проверяет сам)
function sameKnotInvariant(a, b) {
  return !!a && !!b && a.det1 === b.det1 && a.det2 === b.det2 && a.alex2a === b.alex2a && a.alex2b === b.alex2b;
}

// ---------------------------------------------------------------- окружность

// собственные векторы симметричной 3×3 (Якоби); возвращает {val[3], vec[3][3]} по возрастанию val
function eigSym3(A) {
  const a = [A[0].slice(), A[1].slice(), A[2].slice()], v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 60; sweep++) {
    const off = a[0][1] * a[0][1] + a[0][2] * a[0][2] + a[1][2] * a[1][2];
    if (off < 1e-300) break;
    for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) {
      if (a[p][q] === 0) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 3; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq; }
    }
  }
  const idx = [0, 1, 2].sort(function (i, j) { return a[i][i] - a[j][j]; });
  return { val: idx.map(function (i) { return a[i][i]; }), vec: idx.map(function (i) { return [v[0][i], v[1][i], v[2][i]]; }) };
}

// {radSpread = (max−min)/mean расстояния до центроида, flat = размах вдоль наименьшей главной оси / mean радиус,
//  isCircle = radSpread < 0.08 && flat < 0.05}
function circleMetrics(x) {
  const N = nOf(x);
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < N; i++) { cx += x[3 * i]; cy += x[3 * i + 1]; cz += x[3 * i + 2]; }
  cx /= N; cy /= N; cz /= N;
  let rmin = Infinity, rmax = 0, rsum = 0;
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < N; i++) {
    const d = [x[3 * i] - cx, x[3 * i + 1] - cy, x[3 * i + 2] - cz], r = Math.hypot(d[0], d[1], d[2]);
    rsum += r; if (r < rmin) rmin = r; if (r > rmax) rmax = r;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b] / N;
  }
  const rmean = rsum / N, ax = eigSym3(C).vec[0];
  let hmin = Infinity, hmax = -Infinity;
  for (let i = 0; i < N; i++) {
    const h = (x[3 * i] - cx) * ax[0] + (x[3 * i + 1] - cy) * ax[1] + (x[3 * i + 2] - cz) * ax[2];
    if (h < hmin) hmin = h; if (h > hmax) hmax = h;
  }
  const radSpread = (rmax - rmin) / rmean, flat = (hmax - hmin) / rmean;
  return { radSpread, flat, isCircle: radSpread < 0.08 && flat < 0.05, radius: rmean, center: [cx, cy, cz] };
}

// ---------------------------------------------------------------- равновесие без трения (KKT)

// симметричная циклическая трёхдиагональная SPD-система: diag d[i], связь i↔i+1 (mod N) o[i]; N ≥ 3
function cycTriFactor(d, o) {
  const N = d.length, n = N - 1;
  const D = new Float64Array(n), Lm = new Float64Array(n);
  D[0] = d[0];
  for (let i = 1; i < n; i++) { Lm[i] = o[i - 1] / D[i - 1]; D[i] = d[i] - Lm[i] * o[i - 1]; }
  function tri(b, out) {                                 // решение ведущего блока n×n
    out[0] = b[0];
    for (let i = 1; i < n; i++) out[i] = b[i] - Lm[i] * out[i - 1];
    for (let i = 0; i < n; i++) out[i] /= D[i];
    for (let i = n - 2; i >= 0; i--) out[i] -= Lm[i + 1] * out[i + 1];
  }
  const w = new Float64Array(n), z = new Float64Array(n);
  w[0] += o[N - 1]; w[n - 1] += o[N - 2];
  tri(w, z);
  const schur = d[N - 1] - (w[0] * z[0] + (n > 1 ? w[n - 1] * z[n - 1] : 0));
  const y = new Float64Array(n);
  return function solve(b, out) {                        // out может совпадать с b
    const bl = b[N - 1];
    tri(b, y);
    const xl = (bl - (w[0] * y[0] + (n > 1 ? w[n - 1] * y[n - 1] : 0))) / schur;
    for (let i = 0; i < n; i++) out[i] = y[i] - z[i] * xl;
    out[N - 1] = xl;
  };
}

// активные контакты: пары вершин и пары отрезков (cd ≥ 2), толщина которых τ_p(d,a) ≤ s·(1+tol), то есть
// d ≤ s_req(a, s·(1+tol)) — пара станет связывающей, если s вырастет на долю tol. Для «чужих» прядей (a ≥ πs/2)
// это d ≤ s·(1+tol). Для ближних пар мерить запас отношением d/s_req(a,s) нельзя: при a ≪ s и d, и s_req равны a
// с точностью (a/s)²/6, поэтому в полосу 0.3 % попадали ВСЕ пары с a ≲ 0.13·s (при s/L0 ≥ 15 — каждая пара вершин
// через одну), и их ложные «реакции» прятали до 4/5 невязки неравновесных форм. rule = 'ratio' — прежнее правило
// d ≤ s_req(a,s)·(1+tol) (только для сравнения).
// Контакт k: сила μ_k·n̂ на точку P и −μ_k·n̂ на Q, n̂ = (P−Q)/d; по вершинам — барицентрические веса.
function activeContacts(x, s, tol, rule) {
  const N = nOf(x), L0 = edgeStats(x).L0, f = 1 + tol, ratio = rule === 'ratio';
  const lim = ratio ? function (a) { return sReq(a, s) * f; } : function (a) { return sReq(a, s * f); };
  const idx = [], wt = [], nrm = [], kind = [];
  const half = Math.floor(N / 2), sq = new Float64Array(half + 1);
  for (let k = 1; k <= half; k++) sq[k] = lim(k * L0);
  for (let i = 0; i < N; i++) for (let j = i + 2; j < N; j++) {
    let cd = j - i; if (cd > N - cd) cd = N - cd;
    if (cd < 2) continue;
    const dx = x[3 * i] - x[3 * j], dy = x[3 * i + 1] - x[3 * j + 1], dz = x[3 * i + 2] - x[3 * j + 2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > sq[cd] * sq[cd] || !(d2 > 0)) continue;
    const d = Math.sqrt(d2);
    idx.push(i, i, j, j); wt.push(1, 0, -1, 0); nrm.push(dx / d, dy / d, dz / d); kind.push(0);
  }
  const { mid, hl } = segBounds(x, N);
  for (let i = 0; i < N; i++) {
    const i0 = 3 * i, i1 = 3 * ((i + 1) % N);
    for (let j = i + 2; j < N; j++) {
      if (i === 0 && j === N - 1) continue;
      const j0 = 3 * j, j1 = 3 * ((j + 1) % N);
      const mx = mid[i0] - mid[j0], my = mid[i0 + 1] - mid[j0 + 1], mz = mid[i0 + 2] - mid[j0 + 2];
      const far = s * f + hl[i] + hl[j];
      if (mx * mx + my * my + mz * mz > far * far) continue;
      segSegRaw(x, i0, i1, j0, j1);
      const d = Math.sqrt(_ss[0]), u = _ss[1], v = _ss[2];
      const dl = (j + v) - (i + u), a = L0 * (dl < N - dl ? dl : N - dl);
      if (d > lim(a) || !(d > 0)) continue;
      const nx = (x[i0] + u * (x[i1] - x[i0]) - x[j0] - v * (x[j1] - x[j0])) / d;
      const ny = (x[i0 + 1] + u * (x[i1 + 1] - x[i0 + 1]) - x[j0 + 1] - v * (x[j1 + 1] - x[j0 + 1])) / d;
      const nz = (x[i0 + 2] + u * (x[i1 + 2] - x[i0 + 2]) - x[j0 + 2] - v * (x[j1 + 2] - x[j0 + 2])) / d;
      idx.push(i, (i + 1) % N, j, (j + 1) % N); wt.push(1 - u, u, -(1 - v), -v); nrm.push(nx, ny, nz); kind.push(1);
    }
  }
  return { M: kind.length, idx: Int32Array.from(idx), wt: Float64Array.from(wt), nrm: Float64Array.from(nrm), kind };
}

// убрать лишние строки контактов, не меняя множество достижимых сил: (1) повторы — одна и та же сила на те же
// вершины; (2) контакт между двумя соседними вершинами (концы одного ребра; так выглядит пара отрезков i, i+2
// при s ≳ 7.5·L0) — это сила вдоль ребра, она уже есть среди свободных множителей λ
function dedupeContacts(con, N) {
  const seen = new Map(), keep = [];
  for (let k = 0; k < con.M; k++) {
    const ent = [];
    for (let q = 0; q < 4; q++) {
      const w = con.wt[4 * k + q]; if (w === 0) continue;
      ent.push([con.idx[4 * k + q], w * con.nrm[3 * k], w * con.nrm[3 * k + 1], w * con.nrm[3 * k + 2]]);
    }
    ent.sort(function (p, q) { return p[0] - q[0]; });
    if (ent.length === 2) { const dd = ent[1][0] - ent[0][0]; if (dd === 1 || dd === N - 1) continue; }
    const key = ent.map(function (e) { return e[0]; }).join(',');
    let list = seen.get(key), dup = false;
    if (!list) { list = []; seen.set(key, list); }
    for (const o of list) {
      let d = 0;
      for (let q = 0; q < ent.length; q++) for (let c = 1; c < 4; c++) d = Math.max(d, Math.abs(ent[q][c] - o[q][c]));
      if (d < 1e-9) { dup = true; break; }
    }
    if (!dup) { list.push(ent); keep.push(k); }
  }
  const M = keep.length, idx = new Int32Array(4 * M), wt = new Float64Array(4 * M), nrm = new Float64Array(3 * M), kind = [];
  for (let m = 0; m < M; m++) {
    const k = keep[m];
    for (let q = 0; q < 4; q++) { idx[4 * m + q] = con.idx[4 * k + q]; wt[4 * m + q] = con.wt[4 * k + q]; }
    for (let c = 0; c < 3; c++) nrm[3 * m + c] = con.nrm[3 * k + c];
    kind.push(con.kind[k]);
  }
  return { M, idx, wt, nrm, kind };
}

// порядок исключения минимальной степени для симметричного разреженного шаблона (adj портится).
// Возвращает null, если оценка работы разложения Σ(степень²) превысила workMax (граф контактов слишком плотный).
function minDegreeOrder(n, adj, workMax) {
  const alive = new Uint8Array(n).fill(1), order = new Int32Array(n);
  let work = 0;
  for (let step = 0; step < n; step++) {
    let i = -1, bd = 0x7fffffff;
    for (let k = 0; k < n; k++) if (alive[k] && adj[k].size < bd) { bd = adj[k].size; i = k; if (bd === 0) break; }
    const nb = Array.from(adj[i]);
    work += nb.length * nb.length;
    if (work > workMax) return null;
    for (let a = 0; a < nb.length; a++) adj[nb[a]].delete(i);
    for (let a = 0; a < nb.length; a++) for (let c = a + 1; c < nb.length; c++) { adj[nb[a]].add(nb[c]); adj[nb[c]].add(nb[a]); }
    alive[i] = 0; adj[i] = null; order[step] = i;
  }
  order.work = work;
  return order;
}

// LDLᵀ-разложение разреженной симметричной неотрицательно определённой матрицы в заданном порядке исключения.
// rows[i] — Map столбец→значение (полная симметричная запись) со свойством diag0 (исходная диагональ) или null,
// если i не входит в систему; rows портится. Зависимый столбец (ведущий элемент ≤ pivTol·diag0) получает x = 0.
// Возвращает solve(b) → x (b не портится).
function ldlFactor(n, rows, order, pivTol) {
  const recI = [], recD = [], recJ = [], recV = [];
  for (let q = 0; q < order.length; q++) {
    const i = order[q], ri = rows[i];
    if (!ri) continue;
    const d = ri.get(i) || 0, js = [], vs = [];
    for (const e of ri) if (e[0] !== i) { js.push(e[0]); vs.push(e[1]); }
    rows[i] = null;
    for (let a = 0; a < js.length; a++) rows[js[a]].delete(i);
    recI.push(i); recJ.push(js); recV.push(vs);
    if (!(d > pivTol * ri.diag0) || !(d > 0)) { recD.push(0); continue; }   // ri.diag0 — исходная диагональ столбца
    recD.push(d);
    for (let a = 0; a < js.length; a++) {
      const fa = vs[a] / d, ra = rows[js[a]];
      for (let c = 0; c < js.length; c++) ra.set(js[c], (ra.get(js[c]) || 0) - fa * vs[c]);
    }
  }
  const nrec = recI.length;
  return function solve(b) {
    const y = Float64Array.from(b), x = new Float64Array(n);
    for (let q = 0; q < nrec; q++) {
      const d = recD[q];
      if (d === 0) continue;
      const yi = y[recI[q]] / d, js = recJ[q], vs = recV[q];
      for (let a = 0; a < js.length; a++) y[js[a]] -= vs[a] * yi;
    }
    for (let q = nrec - 1; q >= 0; q--) {
      const d = recD[q];
      if (d === 0) continue;
      const js = recJ[q], vs = recV[q];
      let sum = y[recI[q]];
      for (let a = 0; a < js.length; a++) sum -= vs[a] * x[js[a]];
      x[recI[q]] = sum / d;
    }
    return x;
  };
}

// Невязка условий равновесия без трения. g = bendGrad(x, form, stiffMul) (или opts.g).
// Ищется min |g − Jᵀλ − Cᵀμ|₂: λ свободны (N связей длины рёбер, λ_i > 0 — ребро распирает свои концы),
// μ ≥ 0 (активные контакты расталкивают точки по хорде). Решение в три приёма:
//  1) MPRGP (сопряжённые градиенты на грани + проекции) с точным исключением λ — быстро решает простые случаи;
//  2) если не сошлось — метод внутренней точки (прямо-двойственный, предиктор–корректор Мехротры) с прямым
//     разреженным LDLᵀ: почти совпадающие контакты дают спектр шириной 10^7 и больше, а в истинном равновесии
//     (r = 0) все ограничения μ ≥ 0 вырождены — итерационным методам и переборам граней это не по силам;
//  3) доводка: точное решение наименьших квадратов на найденной грани (несколько главных поворотов).
// Точность найденного минимума — порядка 1e-8 от наибольшей силы изгиба (поле converged; res — всегда верхняя
// оценка минимума, потому что соответствует допустимым μ ≥ 0).
// Возвращает {res = max_i|r_i|/Fring, resRms, nActive, lambdaMin, Fring, ...}; r_i — остаток в вершине i.
//
// Единица силы. Градиент изгиба на правильном N-угольнике равен нулю ТОЖДЕСТВЕННО (энергия углов не зависит от
// масштаба), поэтому «max|bendGrad| на кольце» численно — шум. Fring здесь — сила изгиба кольца в континуальном
// смысле: (B/2)κ³ на длину, B = 2·L0 (так Σθ² ↔ (B/2)∫κ²ds), на вершину: Fring = θ³/L0, θ = 2π/N.
// В этой единице невязка гладкой неравновесной формы не зависит от N (эллипс 2:1 — около 80).
// Мода m амплитуды ε·R на окружности даёт res ≈ 2·m⁴·ε, поэтому res очень чувствителен к шуму координат на
// шаге сетки: шум ±δ даёт res ≈ 0.018·N⁴·δ/R (N = 1300, δ = 1e-12·R — уже 0.05).
// Дополнительно:
//   resLow    — то же по гладкой части остатка (гармоники m ≤ 16 вдоль нумерации вершин): к шуму сетки не
//               чувствителен, медленные моды видит как res;
//   resRel    — max|r_i| / max(max|g_i|, Fring): доля от наибольшей силы изгиба в самой конфигурации (для
//               состояний с контактами, где силы на порядки больше силы кольца);
//   Fmoment, resMoment — единица из текста SPEC, 2θ/L0 = 4π/(N·L0) (момент кольца на плечо L0), и невязка в ней;
//               для гладкой формы она падает как 1/N² (эллипс 2:1 при N ≥ 256 даёт меньше 0.05).
// opts: g, tolAct (3e-3), lowModes (16), vectors (вернуть r, lambda, mu, contacts — контакты без повторов), noDirect, maxIter,
// workMax (8e6) — предел оценки работы разложения; выше него прямой решатель не запускается (converged = false,
// точность ~1e-4 от наибольшей силы); maxWork (4e7) — предел работы итераций (число итераций × (N + контактов)).
function kkt(x, s, form, stiffMul, opts) {
  opts = opts || {};
  const N = nOf(x), len = edgeLengths(x);
  let L0 = 0; for (let i = 0; i < N; i++) L0 += len[i]; L0 /= N;
  const thRing = 2 * PI / N, Fring = thRing * thRing * thRing / L0, Fmoment = 2 * thRing / L0;
  const g = opts.g ? Float64Array.from(opts.g) : bendGrad(x, form, stiffMul);
  let gm = 0; for (let k = 0; k < 3 * N; k++) { const a = Math.abs(g[k]); if (a > gm) gm = a; }
  // единичные рёбра и T = J·Jᵀ
  const e = new Float64Array(3 * N), dg = new Float64Array(N).fill(2), off = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = 3 * i, b = 3 * ((i + 1) % N), l = len[i] > 0 ? len[i] : 1;
    e[a] = (x[b] - x[a]) / l; e[a + 1] = (x[b + 1] - x[a + 1]) / l; e[a + 2] = (x[b + 2] - x[a + 2]) / l;
  }
  for (let i = 0; i < N; i++) { const a = 3 * i, b = 3 * ((i + 1) % N); off[i] = -(e[a] * e[b] + e[a + 1] * e[b + 1] + e[a + 2] * e[b + 2]); }
  const solveT = cycTriFactor(dg, off);
  const lam = new Float64Array(N);
  // v ← P·v = v − Jᵀ(JJᵀ)⁻¹J·v; множители остаются в lam
  function project(v) {
    for (let i = 0; i < N; i++) {
      const a = 3 * i, b = 3 * ((i + 1) % N);
      lam[i] = e[a] * (v[b] - v[a]) + e[a + 1] * (v[b + 1] - v[a + 1]) + e[a + 2] * (v[b + 2] - v[a + 2]);
    }
    solveT(lam, lam);
    for (let i = 0; i < N; i++) {
      const a = 3 * i, b = 3 * ((i + 1) % N), l = lam[i];
      v[b] -= l * e[a]; v[b + 1] -= l * e[a + 1]; v[b + 2] -= l * e[a + 2];
      v[a] += l * e[a]; v[a + 1] += l * e[a + 1]; v[a + 2] += l * e[a + 2];
    }
  }
  const conAll = activeContacts(x, s, opts.tolAct === undefined ? 3e-3 : opts.tolAct, opts.actRule), con = dedupeContacts(conAll, N);
  const M = con.M, idx = con.idx, wt = con.wt, nrm = con.nrm;
  function applyCT(mu, out) {                              // out = Cᵀμ
    out.fill(0);
    for (let k = 0; k < M; k++) {
      const m = mu[k]; if (m === 0) continue;
      const nx = m * nrm[3 * k], ny = m * nrm[3 * k + 1], nz = m * nrm[3 * k + 2];
      for (let q = 0; q < 4; q++) { const w = wt[4 * k + q], v = 3 * idx[4 * k + q]; out[v] += w * nx; out[v + 1] += w * ny; out[v + 2] += w * nz; }
    }
  }
  function applyC(vec, out) {                              // out = C·vec
    for (let k = 0; k < M; k++) {
      let ax = 0, ay = 0, az = 0;
      for (let q = 0; q < 4; q++) { const w = wt[4 * k + q], v = 3 * idx[4 * k + q]; ax += w * vec[v]; ay += w * vec[v + 1]; az += w * vec[v + 2]; }
      out[k] = ax * nrm[3 * k] + ay * nrm[3 * k + 1] + az * nrm[3 * k + 2];
    }
  }
  const mu = new Float64Array(M), r = new Float64Array(3 * N), tmp = new Float64Array(3 * N), grad = new Float64Array(M);
  let iters = 0, pivots = 0, converged = true;
  // остаток r = P(g − Cᵀμ) и градиент по μ: grad = −C·r; возвращает |r|²
  function residual(wantGrad) {
    applyCT(mu, tmp);
    let q = 0;
    for (let k = 0; k < 3 * N; k++) r[k] = g[k] - tmp[k];
    project(r);
    for (let k = 0; k < 3 * N; k++) q += r[k] * r[k];
    if (wantGrad) { applyC(r, grad); for (let k = 0; k < M; k++) grad[k] = -grad[k]; }
    return q;
  }
  const viol = function () {                                 // норма проекционного градиента
    let q = 0;
    for (let k = 0; k < M; k++) { const gk = grad[k]; if (mu[k] > 0 || gk < 0) q += gk * gk; }
    return Math.sqrt(q);
  };
  let tol = 0;
  if (M > 0) {
    const p = new Float64Array(M), Ap = new Float64Array(M), phi = new Float64Array(M);
    const applyH = function (v, out) { applyCT(v, tmp); project(tmp); applyC(tmp, out); };
    // оценка ‖H‖ степенным методом (детерминированный старт)
    let normH = 0;
    { const rnd = mulberry32(12345), v = new Float64Array(M), hv = new Float64Array(M);
      for (let k = 0; k < M; k++) v[k] = 0.5 + rnd();
      for (let it = 0; it < 30; it++) {
        let nv = 0; for (let k = 0; k < M; k++) nv += v[k] * v[k]; nv = Math.sqrt(nv);
        if (!(nv > 0)) break;
        for (let k = 0; k < M; k++) v[k] /= nv;
        applyH(v, hv);
        let rq = 0; for (let k = 0; k < M; k++) rq += v[k] * hv[k];
        normH = Math.max(normH, rq);
        v.set(hv);
      } }
    residual(true);
    let b2 = 0; for (let k = 0; k < M; k++) b2 += grad[k] * grad[k];
    // порог на проекционный градиент: относительный, но не ниже 1e-7 силы кольца и не ниже шума округления
    tol = Math.max((opts.tol || 1e-11) * Math.sqrt(b2), 1e-7 * Fring, 1e-13 * gm);
    converged = viol() <= tol;
    if (normH > 0 && !converged) {
      // --- 1) MPRGP
      const alphaBar = 1 / (1.1 * normH);
      const setPhi = function () { for (let k = 0; k < M; k++) phi[k] = mu[k] > 0 ? grad[k] : 0; };
      const mprgp = function (maxIter) {
        residual(true); setPhi(); p.set(phi);
        let sinceExact = 0, restarted = false, bestViol = Infinity, bestAt = iters;
        for (; iters < maxIter; iters++) {
          if (sinceExact >= 50) { residual(true); sinceExact = 0; }      // точный градиент вместо накопленного
          let phi2 = 0, beta2 = 0, phiT = 0;
          for (let k = 0; k < M; k++) {
            const gk = grad[k];
            if (mu[k] > 0) { phi2 += gk * gk; phiT += gk * (gk > 0 ? Math.min(mu[k] / alphaBar, gk) : gk); }
            else if (gk < 0) beta2 += gk * gk;
          }
          const ov = Math.sqrt(phi2 + beta2);
          if (ov <= tol) { converged = true; break; }
          if (ov < 0.9 * bestViol) { bestViol = ov; bestAt = iters; }
          else if (iters - bestAt > 2000) break;                         // застой
          if (beta2 <= phiT) {
            applyH(p, Ap);
            let pAp = 0, gp = 0, af = Infinity;
            for (let k = 0; k < M; k++) { pAp += p[k] * Ap[k]; gp += grad[k] * p[k]; if (p[k] > 0) { const a = mu[k] / p[k]; if (a < af) af = a; } }
            if (!(pAp > 0) || !(gp > 0)) {                     // направление выродилось: один перезапуск с точным градиентом
              if (restarted) break;
              residual(true); setPhi(); p.set(phi); sinceExact = 0; restarted = true; continue;
            }
            restarted = false;
            const acg = gp / pAp;
            if (acg <= af) {                                   // шаг сопряжённых градиентов на грани
              for (let k = 0; k < M; k++) { mu[k] -= acg * p[k]; if (mu[k] < 0) mu[k] = 0; grad[k] -= acg * Ap[k]; }
              setPhi();
              let ga = 0; for (let k = 0; k < M; k++) ga += phi[k] * Ap[k];
              const gamma = ga / pAp;
              for (let k = 0; k < M; k++) p[k] = mu[k] > 0 ? phi[k] - gamma * p[k] : 0;
              sinceExact++;
            } else {                                           // до границы, затем проекционный шаг (расширение)
              for (let k = 0; k < M; k++) { mu[k] -= af * p[k]; if (mu[k] < 0) mu[k] = 0; grad[k] -= af * Ap[k]; }
              for (let k = 0; k < M; k++) if (mu[k] > 0) { mu[k] -= alphaBar * grad[k]; if (mu[k] < 0) mu[k] = 0; }
              residual(true); setPhi(); p.set(phi); sinceExact = 0;
            }
          } else {                                             // пропорционирование: отпустить контакты с grad < 0
            for (let k = 0; k < M; k++) p[k] = (mu[k] > 0 || grad[k] >= 0) ? 0 : grad[k];
            applyH(p, Ap);
            let pAp = 0; for (let k = 0; k < M; k++) pAp += p[k] * Ap[k];
            if (!(pAp > 0)) break;                             // вырождение (в точной арифметике невозможно при β ≠ 0)
            const a = beta2 / pAp;
            for (let k = 0; k < M; k++) { mu[k] -= a * p[k]; grad[k] -= a * Ap[k]; }
            setPhi(); p.set(phi); sinceExact++;
          }
        }
      };
      // предел работы итераций: при десятках тысяч контактов (состояние грубо недопустимо, s много больше зазоров)
      // точный ответ не нужен — важно вернуть верхнюю оценку за секунды
      const itCap = Math.max(100, Math.floor((opts.maxWork || 4e7) / (N + M)));
      mprgp(Math.min(itCap, opts.maxIter || (opts.noDirect ? 20000 : 400)));
      // --- 2) внутренняя точка и 3) доводка на грани
      let order = null;
      const n = N + M, G = new Array(n), cvec = new Float64Array(n);
      if (!converged && !opts.noDirect) {
        // столбцы A = [Jᵀ Cᵀ] по вершинам: вершина → (столбец, вектор)
        const incC = new Array(N), incV = new Array(N);
        for (let v = 0; v < N; v++) { incC[v] = []; incV[v] = []; }
        for (let i = 0; i < N; i++) {
          const a = 3 * i, j = (i + 1) % N;
          incC[i].push(i); incV[i].push(-e[a], -e[a + 1], -e[a + 2]);
          incC[j].push(i); incV[j].push(e[a], e[a + 1], e[a + 2]);
        }
        for (let k = 0; k < M; k++) for (let q = 0; q < 4; q++) {
          const w = wt[4 * k + q]; if (w === 0) continue;
          const v = idx[4 * k + q], at = incC[v].length - 1;
          if (at >= 0 && incC[v][at] === N + k) { const o = 3 * at; incV[v][o] += w * nrm[3 * k]; incV[v][o + 1] += w * nrm[3 * k + 1]; incV[v][o + 2] += w * nrm[3 * k + 2]; }
          else { incC[v].push(N + k); incV[v].push(w * nrm[3 * k], w * nrm[3 * k + 1], w * nrm[3 * k + 2]); }
        }
        const adj = new Array(n), workMax = opts.workMax || 8e6;
        let est = 0; for (let v = 0; v < N; v++) est += incC[v].length * incC[v].length;   // размер самой G
        for (let a = 0; a < n; a++) { G[a] = new Map(); adj[a] = new Set(); }
        if (est <= workMax) for (let v = 0; v < N; v++) {
          const cs = incC[v], vs = incV[v];
          for (let a = 0; a < cs.length; a++) {
            cvec[cs[a]] += vs[3 * a] * g[3 * v] + vs[3 * a + 1] * g[3 * v + 1] + vs[3 * a + 2] * g[3 * v + 2];
            const ga = G[cs[a]];
            for (let c = 0; c < cs.length; c++) {
              ga.set(cs[c], (ga.get(cs[c]) || 0) + vs[3 * a] * vs[3 * c] + vs[3 * a + 1] * vs[3 * c + 1] + vs[3 * a + 2] * vs[3 * c + 2]);
              if (a !== c) adj[cs[a]].add(cs[c]);
            }
          }
        }
        order = est <= workMax ? minDegreeOrder(n, adj, workMax) : null;
        // граф контактов слишком плотный для прямого разложения (так бывает только далеко от покоя, когда s много
        // больше зазоров) — остаёмся с итерационным методом
        if (!order) mprgp(Math.min(itCap, opts.maxIter || 6000));
      }
      if (!converged && order) {
        // разложение G на грани (inF) или G + diag(dv) целиком
        const factor = function (inF, dv) {
          const rows = new Array(n);
          for (let a = 0; a < n; a++) {
            if (inF && a >= N && !inF[a - N]) { rows[a] = null; continue; }
            const m = new Map();
            for (const en of G[a]) if (!inF || en[0] < N || inF[en[0] - N]) m.set(en[0], en[1]);
            m.diag0 = m.get(a) || 0;
            if (dv && a >= N) m.set(a, m.diag0 + dv[a - N]);
            rows[a] = m;
          }
          return ldlFactor(n, rows, order, 1e-13);
        };
        // G·z − c без матрицы: Aᵀ(A·z − g)
        const az = new Float64Array(3 * N), zmu = new Float64Array(M), cz = new Float64Array(M);
        const gradZ = function (z, out) {
          for (let k = 0; k < M; k++) zmu[k] = z[N + k];
          applyCT(zmu, az);
          for (let i = 0; i < N; i++) { const a = 3 * i, b = 3 * ((i + 1) % N), l = z[i]; az[b] += l * e[a]; az[b + 1] += l * e[a + 1]; az[b + 2] += l * e[a + 2]; az[a] -= l * e[a]; az[a + 1] -= l * e[a + 1]; az[a + 2] -= l * e[a + 2]; }
          for (let k = 0; k < 3 * N; k++) az[k] -= g[k];
          for (let i = 0; i < N; i++) { const a = 3 * i, b = 3 * ((i + 1) % N); out[i] = e[a] * (az[b] - az[a]) + e[a + 1] * (az[b + 1] - az[a + 1]) + e[a + 2] * (az[b + 2] - az[a + 2]); }
          applyC(az, cz);
          for (let k = 0; k < M; k++) out[N + k] = cz[k];
        };
        const best = Float64Array.from(mu);
        let bestQ = residual(false);
        const consider = function () { const q = residual(true); if (q < bestQ) { bestQ = q; best.set(mu); } return q; };
        // --- внутренняя точка: min ½zᵀGz − cᵀz, z_k ≥ 0 для контактов; w — двойственные невязки
        const z = new Float64Array(n), w = new Float64Array(M), rd = new Float64Array(n), rhs = new Float64Array(n), dv = new Float64Array(M);
        const beta = gm > 0 ? gm : 1;
        for (let k = 0; k < M; k++) { z[N + k] = Math.max(mu[k], beta); w[k] = beta; }
        const dwA = new Float64Array(M), maxIpm = opts.maxIpm || 80;
        let tauPrev = Infinity, stall = 0;
        for (pivots = 0; pivots < maxIpm; pivots++) {
          gradZ(z, rd);
          let rdm = 0, tau = 0;
          for (let k = 0; k < M; k++) { rd[N + k] -= w[k]; tau += z[N + k] * w[k]; }
          for (let a = 0; a < n; a++) { const v = Math.abs(rd[a]); if (v > rdm) rdm = v; }
          tau /= M;
          if (rdm <= 1e-11 * beta && tau <= 1e-20 * beta * beta) break;
          if (tau > 0.5 * tauPrev) { if (++stall >= 6) break; } else stall = 0;
          tauPrev = tau;
          for (let k = 0; k < M; k++) dv[k] = w[k] / z[N + k];
          const solve = factor(null, dv);
          // предиктор
          for (let a = 0; a < n; a++) rhs[a] = -rd[a];
          for (let k = 0; k < M; k++) rhs[N + k] -= w[k];
          const da = solve(rhs);
          let al = 1;
          for (let k = 0; k < M; k++) {
            dwA[k] = -w[k] - dv[k] * da[N + k];
            if (da[N + k] < 0) al = Math.min(al, -z[N + k] / da[N + k]);
            if (dwA[k] < 0) al = Math.min(al, -w[k] / dwA[k]);
          }
          let tauA = 0;
          for (let k = 0; k < M; k++) tauA += (z[N + k] + al * da[N + k]) * (w[k] + al * dwA[k]);
          tauA /= M;
          const sig = Math.pow(tauA / tau, 3);
          // корректор
          for (let k = 0; k < M; k++) rhs[N + k] += (sig * tau - da[N + k] * dwA[k]) / z[N + k];
          const dz = solve(rhs);
          al = 1;
          for (let k = 0; k < M; k++) {
            dwA[k] = (sig * tau - da[N + k] * dwA[k]) / z[N + k] - w[k] - dv[k] * dz[N + k];
            if (dz[N + k] < 0) al = Math.min(al, -0.995 * z[N + k] / dz[N + k]);
            if (dwA[k] < 0) al = Math.min(al, -0.995 * w[k] / dwA[k]);
          }
          for (let a = 0; a < n; a++) z[a] += al * dz[a];
          for (let k = 0; k < M; k++) w[k] += al * dwA[k];
        }
        for (let k = 0; k < M; k++) mu[k] = z[N + k];
        consider();
        // --- доводка: точное решение на грани {μ_k > w_k}, при нужде несколько главных поворотов
        const inF = new Uint8Array(M), cand = new Float64Array(M);
        for (let k = 0; k < M; k++) inF[k] = z[N + k] > w[k] ? 1 : 0;
        const tolW = Math.max(1e-9 * gm, 1e-9 * Fring);
        for (let pass = 0; pass < 8; pass++) {
          const zf = factor(inF, null)(cvec);
          let zmax = 0; for (let k = 0; k < M; k++) { cand[k] = inF[k] ? zf[N + k] : 0; if (Math.abs(cand[k]) > zmax) zmax = Math.abs(cand[k]); }
          const tolMu = 1e-9 * zmax;
          for (let k = 0; k < M; k++) mu[k] = cand[k] > 0 ? cand[k] : 0;
          consider();
          let nbad = 0;
          for (let k = 0; k < M; k++) if (inF[k] ? cand[k] < -tolMu : grad[k] < -tolW) { inF[k] ^= 1; nbad++; }
          pivots++;
          if (nbad === 0) { converged = true; break; }
        }
        mu.set(best);
        if (!converged) { residual(true); converged = viol() <= Math.max(tol, 1e-8 * gm * Math.sqrt(M)); }
      }
    }
  }
  residual(true);                                            // точный остаток, λ и градиент для итоговых μ
  const optViol = M > 0 ? viol() : 0;
  let rmax = 0, r2 = 0, gmax = 0, lmin = Infinity, lmax = -Infinity, mumax = 0, npos = 0;
  for (let i = 0; i < N; i++) {
    const q = r[3 * i] * r[3 * i] + r[3 * i + 1] * r[3 * i + 1] + r[3 * i + 2] * r[3 * i + 2];
    const gq = g[3 * i] * g[3 * i] + g[3 * i + 1] * g[3 * i + 1] + g[3 * i + 2] * g[3 * i + 2];
    r2 += q; if (q > rmax) rmax = q; if (gq > gmax) gmax = gq;
    if (lam[i] < lmin) lmin = lam[i]; if (lam[i] > lmax) lmax = lam[i];
  }
  rmax = Math.sqrt(rmax); gmax = Math.sqrt(gmax);
  // гладкая часть остатка: гармоники m ≤ lowModes вдоль нумерации вершин (по каждой координате)
  const mc = Math.min(opts.lowModes || 16, Math.floor((N - 1) / 2)), rl = new Float64Array(3 * N);
  for (let c = 0; c < 3; c++) for (let m = 1; m <= mc; m++) {
    let a = 0, b = 0;
    const w = 2 * PI * m / N;
    for (let i = 0; i < N; i++) { a += r[3 * i + c] * Math.cos(w * i); b += r[3 * i + c] * Math.sin(w * i); }
    a *= 2 / N; b *= 2 / N;
    for (let i = 0; i < N; i++) rl[3 * i + c] += a * Math.cos(w * i) + b * Math.sin(w * i);
  }
  let rlow = 0;
  for (let i = 0; i < N; i++) { const q = rl[3 * i] * rl[3 * i] + rl[3 * i + 1] * rl[3 * i + 1] + rl[3 * i + 2] * rl[3 * i + 2]; if (q > rlow) rlow = q; }
  rlow = Math.sqrt(rlow);
  for (let k = 0; k < M; k++) if (mu[k] > mumax) mumax = mu[k];
  for (let k = 0; k < M; k++) if (mu[k] > 1e-9 * mumax) npos++;            // «давящие» контакты (без хвоста внутренней точки)
  const out = {
    res: rmax / Fring, resRms: Math.sqrt(r2 / N) / Fring, nActive: conAll.M, lambdaMin: lmin, Fring,
    lambdaMax: lmax, muMax: mumax, nPushing: npos, nDistinct: M, Fmoment, resMoment: rmax / Fmoment,
    resRel: rmax / Math.max(gmax, Fring), resLow: rlow / Fring, gMax: gmax, iters, pivots, converged, optViol: optViol / Fring
  };
  if (opts.vectors) { out.r = Float64Array.from(r); out.lambda = Float64Array.from(lam); out.mu = Float64Array.from(mu); out.contacts = con; }
  return out;
}

// ---------------------------------------------------------------- дрожание

// disp — массив снимков смещений за шаг (каждый Float64Array 3N) в окне. Для вершины: путь = Σ_t|Δ_t|,
// чистое смещение = |Σ_t Δ_t|. J = 1 − Σ_v чистое / Σ_v путь (среднее по вершинам с весом пути): 0 — движение
// прямо, 1 — топтание на месте. pathMean — средний путь вершины за окно.
function jitterIndex(disp) {
  if (!disp || disp.length === 0) return { J: 0, pathMean: 0 };
  const n3 = disp[0].length, N = n3 / 3;
  const net = new Float64Array(n3), path = new Float64Array(N);
  for (let t = 0; t < disp.length; t++) {
    const d = disp[t];
    for (let i = 0; i < N; i++) {
      const a = d[3 * i], b = d[3 * i + 1], c = d[3 * i + 2];
      net[3 * i] += a; net[3 * i + 1] += b; net[3 * i + 2] += c;
      path[i] += Math.sqrt(a * a + b * b + c * c);
    }
  }
  let sp = 0, sn = 0;
  for (let i = 0; i < N; i++) { sp += path[i]; sn += Math.sqrt(net[3 * i] * net[3 * i] + net[3 * i + 1] * net[3 * i + 1] + net[3 * i + 2] * net[3 * i + 2]); }
  return { J: sp > 0 ? Math.max(0, 1 - sn / sp) : 0, pathMean: sp / N };
}

// ---------------------------------------------------------------- ГСЧ

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

module.exports = {
  edgeStats, angles, bendSum, normE, bendEnergy, bendGrad, segSeg, sReq, clearance, thickness, farMinDist,
  knotInvariant, sameKnotInvariant, circleMetrics, kkt, jitterIndex, mulberry32,
  // вспомогательное (сверх обязательного списка)
  tauPair, activeContacts, PRIMES: [P1, P2], DIRS
};
