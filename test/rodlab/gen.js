// rodlab/gen.js — генераторы входов для стенда новой физики нити (см. SPEC.md). CommonJS, без зависимостей.
// Каждый генератор возвращает {name, x:Float64Array(3N), N, L0, sTarget, D, expect:{det, unknot, note}, meta}.
// Масштаб как в приложении: длина нити L = N·L0 = 25 (opts.L), sTarget = L/200 (opts.ratio = L/s), D = sTarget/3.
// Рёбра базовых генераторов равны до ~1e-12; центр масс вершин — в нуле.
'use strict';

const L_DEF = 25, RATIO_DEF = 200;

// ---------- ГСЧ ----------
function mulberry32(seed){
  let a = seed >>> 0;
  return function(){
    a = (a + 0x6D2B79F5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// нормальное N(0,1), усечённое на 3σ (выбросы не должны менять тип узла)
function gauss(rnd){
  for(;;){ const u = 1 - rnd(), v = rnd(), z = Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v); if(Math.abs(z) <= 3) return z; }
}

// ---------- геометрия ----------
function toFlat(points){
  if(points instanceof Float64Array) return points;
  if(points.length && typeof points[0] === 'number') return Float64Array.from(points);
  const M = points.length, P = new Float64Array(3*M);
  for(let i=0;i<M;i++){ const p = points[i];
    if(Array.isArray(p) || ArrayBuffer.isView(p)){ P[3*i]=p[0]; P[3*i+1]=p[1]; P[3*i+2]=p[2]||0; }
    else { P[3*i]=p.x; P[3*i+1]=p.y; P[3*i+2]=p.z||0; } }
  return P;
}
// длины рёбер замкнутой ломаной: {N, L (периметр), L0 (среднее), min, max, relSpread=(max−min)/L0}
function edgeStats(x){
  const N = x.length/3; let L = 0, mn = Infinity, mx = 0;
  for(let i=0;i<N;i++){ const j=(i+1)%N, d=Math.hypot(x[3*j]-x[3*i], x[3*j+1]-x[3*i+1], x[3*j+2]-x[3*i+2]); L+=d; if(d<mn) mn=d; if(d>mx) mx=d; }
  return {N, L, L0:L/N, min:mn, max:mx, relSpread:(mx-mn)/(L/N)};
}
function centroid(x){ const N=x.length/3; let cx=0, cy=0, cz=0; for(let i=0;i<N;i++){ cx+=x[3*i]; cy+=x[3*i+1]; cz+=x[3*i+2]; } return [cx/N, cy/N, cz/N]; }

// решение циклической трёхдиагональной системы: диагональ 2, связь k↔k+1 равна off[k] (off[N−1] — замыкающая); Шерман–Моррисон
function solveCyclic(off, rhs){
  const n = rhs.length, al = off[n-1], gam = -2, bb = new Float64Array(n).fill(2), cp = new Float64Array(n), x = new Float64Array(n), z = new Float64Array(n);
  bb[0] = 2-gam; bb[n-1] = 2-al*al/gam;
  const tri = (r, out) => { let bet = bb[0]; out[0] = r[0]/bet;
    for(let j=1;j<n;j++){ cp[j] = off[j-1]/bet; bet = bb[j]-off[j-1]*cp[j]; out[j] = (r[j]-off[j-1]*out[j-1])/bet; }
    for(let j=n-2;j>=0;j--) out[j] -= cp[j+1]*out[j+1]; };
  tri(rhs, x); const u = new Float64Array(n); u[0] = gam; u[n-1] = al; tri(u, z);
  const f = (x[0]+al*x[n-1]/gam)/(1+z[0]+al*z[n-1]/gam);
  for(let i=0;i<n;i++) x[i] -= f*z[i];
  return x;
}
// выравнивание рёбер замкнутой ломаной наименьшими смещениями (на месте): ньютоновская проекция на |e_k| = ℓ, ℓ свободна,
// шаг ограничен 0.3·ℓ. Возвращает {iters, spread}
function equalizeEdges(x){
  const N = x.length/3, u = new Float64Array(3*N), len = new Float64Array(N), g = new Float64Array(N), off = new Float64Array(N), one = new Float64Array(N).fill(1);
  let spread = Infinity, it = 0;
  for(; it<400; it++){
    let sum = 0, mn = Infinity, mx = 0;
    for(let k=0;k<N;k++){ const j=(k+1)%N, ex=x[3*j]-x[3*k], ey=x[3*j+1]-x[3*k+1], ez=x[3*j+2]-x[3*k+2], l=Math.hypot(ex, ey, ez);
      len[k] = l; sum += l; if(l<mn) mn = l; if(l>mx) mx = l; u[3*k] = ex/l; u[3*k+1] = ey/l; u[3*k+2] = ez/l; }
    const ell = sum/N; spread = (mx-mn)/ell; if(spread < 1e-13) break;
    for(let k=0;k<N;k++){ const j=(k+1)%N; g[k] = len[k]-ell; off[k] = -(u[3*k]*u[3*j]+u[3*k+1]*u[3*j+1]+u[3*k+2]*u[3*j+2]); }
    const y1 = solveCyclic(off, g), y2 = solveCyclic(off, one); let s1 = 0, s2 = 0; for(let k=0;k<N;k++){ s1 += y1[k]; s2 += y2[k]; }
    const dl = s1/s2, dx = new Float64Array(3*N); let m = 0;
    for(let k=0;k<N;k++){ const p=(k-1+N)%N, lk = y1[k]-dl*y2[k], lp = y1[p]-dl*y2[p];
      const ax = u[3*k]*lk-u[3*p]*lp, ay = u[3*k+1]*lk-u[3*p+1]*lp, az = u[3*k+2]*lk-u[3*p+2]*lp;
      dx[3*k] = ax; dx[3*k+1] = ay; dx[3*k+2] = az; const d = Math.hypot(ax, ay, az); if(d > m) m = d; }
    const sc = m > 0.3*ell ? 0.3*ell/m : 1; for(let i=0;i<3*N;i++) x[i] += sc*dx[i];
  }
  return {iters:it, spread};
}

// Равнохордовый ресэмпл замкнутой ломаной (или плотно заданной кривой) в N вершин, все N хорд (включая замыкающую)
// равны до ~1e-12. points — Float64Array(3M) | [[x,y,z],…] | [{x,y,z},…]; info (необязательно) получает {method, maxMove, iters}.
// 1) 'march': вершины НА исходной ломаной, первая — points[0]; хорда c ищется делением пополам (N шагов «первая точка
//    впереди на расстоянии c» возвращаются ровно в начало). Годится для гладких кривых и ломаных с пологими изломами.
// 2) 'project' (если марш не замкнулся: изломы круче 90° делают его разрывным): N точек через равные дуги ломаной и
//    выравнивание рёбер наименьшими смещениями — вершины сходят с ломаной на долю хорды только у крутых изломов (maxMove).
function resampleClosed(points, N, info){
  const P = toFlat(points), M = (P.length/3)|0;
  if(M < 3 || N < 3 || P.length !== 3*M) throw new Error('resampleClosed: bad input');
  const cum = new Float64Array(M+1);
  for(let i=0;i<M;i++){ const j=(i+1)%M; cum[i+1] = cum[i]+Math.hypot(P[3*j]-P[3*i], P[3*j+1]-P[3*i+1], P[3*j+2]-P[3*i+2]); }
  const T = cum[M], out = new Float64Array(3*N);
  // перелёт конца N-й хорды за начало в «номерах отрезков» (<0 — недолёт; +∞ — хорда длиннее кривой)
  function march(c, fill){
    const c2 = c*c; let seg = 0, t = 0, px = P[0], py = P[1], pz = P[2];
    if(fill){ out[0]=px; out[1]=py; out[2]=pz; }
    for(let k=1;k<=N;k++){
      let s = seg, found = false;
      for(; s <= seg+M; s++){
        const a = s%M, b = (s+1)%M;
        const bx = P[3*b]-px, by = P[3*b+1]-py, bz = P[3*b+2]-pz;
        if(bx*bx+by*by+bz*bz < c2) continue;                 // конец отрезка ещё внутри сферы
        const ex = P[3*b]-P[3*a], ey = P[3*b+1]-P[3*a+1], ez = P[3*b+2]-P[3*a+2], A2 = ex*ex+ey*ey+ez*ez;
        if(A2 === 0) continue;
        const wx = P[3*a]-px, wy = P[3*a+1]-py, wz = P[3*a+2]-pz;
        const B = wx*ex+wy*ey+wz*ez, C = wx*wx+wy*wy+wz*wz-c2;
        let u = (-B + Math.sqrt(Math.max(0, B*B - A2*C)))/A2;  // выход из сферы — больший корень
        const u0 = (s === seg)? t : 0; if(u < u0) u = u0; if(u > 1) u = 1;
        seg = s; t = u; px = P[3*a]+u*ex; py = P[3*a+1]+u*ey; pz = P[3*a+2]+u*ez; found = true; break;
      }
      if(!found) return Infinity;
      if(fill && k < N){ out[3*k]=px; out[3*k+1]=py; out[3*k+2]=pz; }
    }
    return seg + t - M;
  }
  let hi = T/N, lo = hi/2, guard = 0, bracket = true;        // N хорд длины T/N проходят дугу ≥ T
  while(march(lo, false) >= 0){ hi = lo; lo /= 2; if(++guard > 60){ bracket = false; break; } }
  if(bracket){
    for(let it=0; it<200 && hi-lo > 1e-16*hi; it++){ const m = 0.5*(lo+hi); if(m <= lo || m >= hi) break; if(march(m, false) >= 0) hi = m; else lo = m; }
    if(isFinite(march(0.5*(lo+hi), true)) && edgeStats(out).relSpread <= 1e-9){ if(info){ info.method = 'march'; info.maxMove = 0; info.iters = 0; } return out; }
  }
  // запасной путь: равные дуги + выравнивание рёбер
  for(let k=0, seg=0; k<N; k++){ const sv = k*T/N; while(seg < M-1 && cum[seg+1] <= sv) seg++;
    const j = (seg+1)%M, w = (sv-cum[seg])/(cum[seg+1]-cum[seg] || 1);
    out[3*k] = P[3*seg]+w*(P[3*j]-P[3*seg]); out[3*k+1] = P[3*seg+1]+w*(P[3*j+1]-P[3*seg+1]); out[3*k+2] = P[3*seg+2]+w*(P[3*j+2]-P[3*seg+2]); }
  const start = Float64Array.from(out), r = equalizeEdges(out);
  if(!(r.spread <= 1e-9)) throw new Error('resampleClosed: edges not equalized (spread '+r.spread.toExponential(2)+') for N='+N);
  let mv = 0; for(let k=0;k<N;k++) mv = Math.max(mv, Math.hypot(out[3*k]-start[3*k], out[3*k+1]-start[3*k+1], out[3*k+2]-start[3*k+2]));
  if(info){ info.method = 'project'; info.maxMove = mv; info.iters = r.iters; }
  return out;
}

// ---------- эталонные меры (вспомогательные; нормативные thickness/clearance — в lab.js) ----------
function segSeg(P, i, i2, j, j2){   // ближайшие точки отрезков [i,i2] и [j,j2] → [d, u, v]; при равных кандидатах
  // (параллельные отрезки) берётся середина — как в эталоне lab.js
  const p1x=P[3*i], p1y=P[3*i+1], p1z=P[3*i+2], d1x=P[3*i2]-p1x, d1y=P[3*i2+1]-p1y, d1z=P[3*i2+2]-p1z;
  const p2x=P[3*j], p2y=P[3*j+1], p2z=P[3*j+2], d2x=P[3*j2]-p2x, d2y=P[3*j2+1]-p2y, d2z=P[3*j2+2]-p2z;
  const rx=p1x-p2x, ry=p1y-p2y, rz=p1z-p2z;
  const a=d1x*d1x+d1y*d1y+d1z*d1z, e=d2x*d2x+d2y*d2y+d2z*d2z, b=d1x*d2x+d1y*d2y+d1z*d2z, c=d1x*rx+d1y*ry+d1z*rz, f=d2x*rx+d2y*ry+d2z*rz;
  const cl = t => t < 0 ? 0 : (t > 1 ? 1 : t);
  const cu = [0, 1, a > 0 ? cl(-c/a) : 0, a > 0 ? cl((b-c)/a) : 0], cv = [e > 0 ? cl(f/e) : 0, e > 0 ? cl((b+f)/e) : 0, 0, 1];
  const den = a*e-b*b;
  if(den > 1e-14*a*e){ const u=(b*f-c*e)/den, v=(a*f-b*c)/den; if(u > 0 && u < 1 && v > 0 && v < 1){ cu.push(u); cv.push(v); } }
  const q2 = (u, v) => { const wx=rx+u*d1x-v*d2x, wy=ry+u*d1y-v*d2y, wz=rz+u*d1z-v*d2z; return wx*wx+wy*wy+wz*wz; };
  const q = cu.map((u, k) => q2(u, cv[k])); let best = Math.min(...q);
  const lim = best*(1+1e-12)+1e-300; let su = 0, sv = 0, m = 0;
  for(let k=0;k<q.length;k++) if(q[k] <= lim){ su += cu[k]; sv += cv[k]; m++; }
  su /= m; sv /= m; if(m > 1) best = q2(su, sv);
  return [Math.sqrt(best), su, sv];
}
// толщина пары (SPEC §1): ∞ при d ≥ a; d при d ≤ 2a/π; иначе корень s·sin(a/s) = d
function tauPair(d, a){
  if(d >= a) return Infinity; if(d <= 2*a/Math.PI) return d;
  let lo = 0, hi = Math.PI/2; const r = d/a;
  for(let k=0;k<60;k++){ const m = 0.5*(lo+hi); if(Math.sin(m)/m > r) lo = m; else hi = m; }
  return a/(0.5*(lo+hi));
}
// толщина τ(x) по дискретному определению SPEC (полный перебор O(N²), L0 = периметр/N) и минимальное расстояние
// между «чужими» прядями strand (пары отрезков с d ≤ 2a/π). → {tau, strand}
function genThickness(x){
  const N = x.length/3, st = edgeStats(x), L0 = st.L0, pad = 2*st.max;
  let tau = Infinity, strand = Infinity;
  for(let i=0;i<N;i++){ const i2=(i+1)%N;
    for(let j=i+2;j<N;j++){ const cd = Math.min(j-i, N-(j-i)); if(cd < 2) continue; const j2=(j+1)%N;
      const dv = Math.hypot(x[3*j]-x[3*i], x[3*j+1]-x[3*i+1], x[3*j+2]-x[3*i+2]);
      if(dv - pad >= tau) continue;                          // τ_p ≥ d ≥ dv − 2·ребро
      const tv = tauPair(dv, cd*L0); if(tv < tau) tau = tv;
      const [d, u, v] = segSeg(x, i, i2, j, j2);
      let dl = Math.abs((j+v)-(i+u)); dl = Math.min(dl, N-dl); const a = dl*L0;
      const ts = tauPair(d, a); if(ts < tau) tau = ts;
      if(d <= 2*a/Math.PI && d < strand) strand = d; } }
  return {tau, strand};
}

const DIR_DEF = [0.3217, 0.5479, 0.7721];
// пересечения проекции вдоль dir: [{i, s, j, u, over:'i'|'j'}] (отрезки i<j, параметры s,u∈(0,1))
function projCrossings(x, dir){
  const N = x.length/3; let d = dir || DIR_DEF; const dl = Math.hypot(d[0],d[1],d[2]); d = [d[0]/dl, d[1]/dl, d[2]/dl];
  const ax = Math.abs(d[0]) < 0.9 ? [1,0,0] : [0,1,0];
  let e1 = [d[1]*ax[2]-d[2]*ax[1], d[2]*ax[0]-d[0]*ax[2], d[0]*ax[1]-d[1]*ax[0]]; const l1 = Math.hypot(e1[0],e1[1],e1[2]); e1 = [e1[0]/l1, e1[1]/l1, e1[2]/l1];
  const e2 = [d[1]*e1[2]-d[2]*e1[1], d[2]*e1[0]-d[0]*e1[2], d[0]*e1[1]-d[1]*e1[0]];
  const X = new Float64Array(N), Y = new Float64Array(N), Z = new Float64Array(N);
  for(let i=0;i<N;i++){ const a=x[3*i], b=x[3*i+1], c=x[3*i+2]; X[i]=a*e1[0]+b*e1[1]+c*e1[2]; Y[i]=a*e2[0]+b*e2[1]+c*e2[2]; Z[i]=a*d[0]+b*d[1]+c*d[2]; }
  const cr = [];
  for(let i=0;i<N;i++){ const i2=(i+1)%N, ax1=X[i], ay1=Y[i], bx=X[i2]-ax1, by=Y[i2]-ay1;
    const lox=Math.min(ax1,X[i2]), hix=Math.max(ax1,X[i2]), loy=Math.min(ay1,Y[i2]), hiy=Math.max(ay1,Y[i2]);
    for(let j=i+2;j<N;j++){ if(i === 0 && j === N-1) continue; const j2=(j+1)%N, cx=X[j], cy=Y[j];
      if((cx<lox && X[j2]<lox) || (cx>hix && X[j2]>hix) || (cy<loy && Y[j2]<loy) || (cy>hiy && Y[j2]>hiy)) continue;
      const dx=X[j2]-cx, dy=Y[j2]-cy, den=bx*dy-by*dx; if(Math.abs(den) < 1e-300) continue;
      const s=((cx-ax1)*dy-(cy-ay1)*dx)/den, u=((cx-ax1)*by-(cy-ay1)*bx)/den;
      if(s > 0 && s < 1 && u > 0 && u < 1){ const zi=Z[i]+s*(Z[i2]-Z[i]), zj=Z[j]+u*(Z[j2]-Z[j]); cr.push({i, s, j, u, over: zi > zj ? 'i' : 'j'}); } } }
  return cr;
}
function crossingCount(x, dir){ return projCrossings(x, dir).length; }
const DET_P = [67108859, 67108837, 67108819];   // простые < 2^26: произведения точны в double
function detModP(M, n, p){
  const A = M.map(r => Float64Array.from(r, v => ((v%p)+p)%p)); let det = 1;
  const pw = (b, e) => { let r = 1; b %= p; while(e > 0){ if(e & 1) r = (r*b)%p; b = (b*b)%p; e = Math.floor(e/2); } return r; };
  for(let c=0;c<n;c++){ let piv = -1; for(let r=c;r<n;r++) if(A[r][c] !== 0){ piv = r; break; }
    if(piv < 0) return 0;
    if(piv !== c){ const t = A[piv]; A[piv] = A[c]; A[c] = t; det = (p-det)%p; }
    const Ac = A[c], inv = pw(Ac[c], p-2); det = (det*Ac[c])%p;
    for(let r=c+1;r<n;r++){ const Ar = A[r]; if(Ar[c] === 0) continue; const f = (Ar[c]*inv)%p;
      for(let k=c;k<n;k++) Ar[k] = (Ar[k] - (f*Ac[k])%p + p)%p; } }
  return det;
}
// определитель узла |Δ(−1)| замкнутой ломаной по проекции вдоль dir (матрица раскраски; точно — КТО по трём простым).
// Число при |det| < 2^53, иначе десятичная строка. Меньше трёх пересечений — 1.
function knotDet(x, dir){
  const cr = projCrossings(x, dir), n = cr.length; if(n < 3) return 1;
  const ev = [];
  cr.forEach((c, k) => { ev.push({pos:c.i+c.s, k, over:c.over === 'i'}); ev.push({pos:c.j+c.u, k, over:c.over === 'j'}); });
  ev.sort((a, b) => a.pos - b.pos);
  const M = []; for(let k=0;k<n;k++) M.push(new Float64Array(n));
  let arc = 0;                                               // новая дуга начинается после каждого прохода «под»
  for(const e of ev){ if(e.over) M[e.k][arc] += 2; else { M[e.k][arc] -= 1; arc = (arc+1)%n; M[e.k][arc] -= 1; } }
  const m = n-1, sub = M.slice(0, m).map(r => r.subarray(0, m));
  let xr = 0n, Pm = 1n;
  for(const p of DET_P){ const r = BigInt(detModP(sub, m, p)), pb = BigInt(p);
    let t = ((r - xr) % pb + pb) % pb, inv = 1n, b = Pm % pb, e = pb - 2n;   // t·Pm ≡ r − xr (mod p)
    while(e > 0n){ if(e & 1n) inv = (inv*b) % pb; b = (b*b) % pb; e >>= 1n; }
    xr += Pm*((t*inv) % pb); Pm *= pb; }
  if(xr > Pm - xr) xr = Pm - xr;
  return xr <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(xr) : xr.toString();
}

// амплитуды моды Фурье m кривой, близкой к окружности в плоскости xy (центр — центр масс вершин), в долях среднего радиуса:
// r(φ) ≈ R(1 + inC·cos mφ + inS·sin mφ), z(φ) ≈ zMean + R(outC·cos mφ + outS·sin mφ). Суммы взвешены по dφ: вершины на
// равных хордах неравномерны по φ, и сумма без весов завышает плоскую моду вдвое. → {R, inC, inS, outC, outS}
function modeAmp(x, m){
  const N = x.length/3, c = centroid(x), ph = new Float64Array(N), r = new Float64Array(N);
  for(let i=0;i<N;i++){ const X = x[3*i]-c[0], Y = x[3*i+1]-c[1]; ph[i] = Math.atan2(Y, X); r[i] = Math.hypot(X, Y); }
  let W = 0, R = 0, ic = 0, is = 0, oc = 0, os = 0;
  for(let i=0;i<N;i++){ let w = ph[(i+1)%N]-ph[(i-1+N)%N]; while(w > Math.PI) w -= 2*Math.PI; while(w < -Math.PI) w += 2*Math.PI; w *= 0.5;
    const cm = Math.cos(m*ph[i]), sm = Math.sin(m*ph[i]), z = x[3*i+2]-c[2];
    W += w; R += w*r[i]; ic += w*r[i]*cm; is += w*r[i]*sm; oc += w*z*cm; os += w*z*sm; }
  R /= W; const k = 2/(W*R);
  return {R, inC:k*ic, inS:k*is, outC:k*oc, outS:k*os};
}

// ---------- сборка результата ----------
function denseCount(N){ return Math.min(400000, Math.max(8192, 64*N)); }
function finish(name, x, N, opts, expect, meta){             // масштаб к L, центр масс в нуль
  const o = opts || {}, L = o.L > 0 ? o.L : L_DEF, ratio = o.ratio > 0 ? o.ratio : RATIO_DEF;
  const k = L/edgeStats(x).L; for(let i=0;i<x.length;i++) x[i] *= k;
  const c = centroid(x); for(let i=0;i<N;i++){ x[3*i]-=c[0]; x[3*i+1]-=c[1]; x[3*i+2]-=c[2]; }
  const sTarget = L/ratio;
  return {name: name + '_N' + N + (ratio !== RATIO_DEF ? '_r' + ratio : ''), x, N, L0: L/N, sTarget, D: sTarget/3, expect,
    meta: Object.assign({L, ratio, scale:k}, meta || {})};
}
function fromParam(fn, period, N){                           // плотная выборка fn(t)→[x,y,z], t∈[0,period), затем равные хорды
  const M = denseCount(N), P = new Float64Array(3*M);
  for(let j=0;j<M;j++){ const q = fn(period*j/M); P[3*j]=q[0]; P[3*j+1]=q[1]; P[3*j+2]=q[2]; }
  return resampleClosed(P, N);
}
// подбор размера a: build(a)(t) — кривая с АБСОЛЮТНЫМИ деталями (зазор в единицах s), периметр N-ломаной должен стать L
function fitLength(build, period, N, L){
  let a = 1, x = null;
  for(let it=0; it<60; it++){ x = fromParam(build(a), period, N); const per = edgeStats(x).L; if(Math.abs(per/L-1) < 1e-12) break; a *= L/per; }
  return {x, a};
}
const lenOf = o => (o && o.L > 0) ? o.L : L_DEF;
const sOf = o => lenOf(o)/((o && o.ratio > 0) ? o.ratio : RATIO_DEF);

// ---------- генераторы ----------
// правильный N-угольник (точно, без ресэмпла): Ê = 1
function circle(N, opts){
  const x = new Float64Array(3*N);
  for(let i=0;i<N;i++){ const f = 2*Math.PI*i/N; x[3*i] = Math.cos(f); x[3*i+1] = Math.sin(f); }
  const r = finish('circle', x, N, opts, {det:1, unknot:true, note:'regular N-gon in the xy plane; rest shape, E^=1'});
  r.meta.R = r.meta.scale; return r;
}
// окружность + мода Фурье: 'in' — радиус R(1+amp·cos mφ) в плоскости; 'out' — z = amp·R·cos mφ. meta.R — базовый радиус
function fourierCircle(N, m, amp, mode, opts){
  if(amp === undefined) amp = 0.05; mode = mode || 'in';
  if(mode !== 'in' && mode !== 'out') throw new Error("fourierCircle: mode must be 'in' or 'out'");
  const fn = mode === 'in'
    ? f => { const r = 1 + amp*Math.cos(m*f); return [r*Math.cos(f), r*Math.sin(f), 0]; }
    : f => [Math.cos(f), Math.sin(f), amp*Math.cos(m*f)];
  const r = finish('fourier_' + mode + '_m' + m + '_a' + amp, fromParam(fn, 2*Math.PI, N), N, opts,
    {det:1, unknot:true, note:'circle + Fourier mode m=' + m + ' (' + (mode === 'in' ? 'in-plane radius' : 'out-of-plane z') + '), amplitude ' + amp + '·R; relaxes to a circle'},
    {m, amp, mode});
  r.meta.R = r.meta.scale; return r;
}
// эллипс с отношением полуосей axisRatio (большая ось — x)
function ellipse(N, axisRatio, opts){
  if(axisRatio === undefined) axisRatio = 2;
  return finish('ellipse' + axisRatio, fromParam(f => [axisRatio*Math.cos(f), Math.sin(f), 0], 2*Math.PI, N), N, opts,
    {det:1, unknot:true, note:'planar ellipse ' + axisRatio + ':1; relaxes to a circle'}, {axisRatio});
}
// плоская лемниската Героно (проход под 90° в центре), пряди в проходе разведены по z на gapOverS·sTarget гладким
// плосковершинным бугром (±gap/2 каждой пряди, полуширина max(3·gap, 4·L0)); тривиальный узел с одним пересечением
function lemniscateGap(N, gapOverS, opts){
  if(gapOverS === undefined) gapOverS = 1.5;
  const L = lenOf(opts), g = gapOverS*sOf(opts), w = Math.max(3*g, 4*L/N);
  const cd = (t, c) => { let d = Math.abs(t-c) % (2*Math.PI); return Math.min(d, 2*Math.PI-d); };
  const build = a => { const bump = tau => { const q = a*Math.SQRT2*tau/w, q2 = q*q; return Math.exp(-q2*q2); };
    return t => [a*Math.sin(t), a*Math.sin(t)*Math.cos(t), 0.5*g*(bump(cd(t, 0)) - bump(cd(t, Math.PI)))]; };
  const {x, a} = fitLength(build, 2*Math.PI, N, L);
  return finish('lemgap' + gapOverS, x, N, opts,
    {det:1, unknot:true, note:'planar figure-eight curve, one crossing, z gap ' + gapOverS + '·s; trivial, must slide open to a circle'},
    {gapOverS, gap:g, bumpHalfWidth:w, a});
}
// двойное кольцо — торическая кривая (2,1): два оборота вокруг оси, один вокруг трубки; e = h = eOverS·s (по умолчанию 1.2),
// расстояние между двумя витками 2·e; тривиальный узел с одним пересечением
function doubleRing(N, opts){
  const o = opts || {}, L = lenOf(o), k = o.eOverS > 0 ? o.eOverS : 1.2, e = k*sOf(o), h = e;
  const build = R => f => { const r = R + e*Math.cos(f/2); return [r*Math.cos(f), r*Math.sin(f), h*Math.sin(f/2)]; };
  const {x, a} = fitLength(build, 4*Math.PI, N, L);
  return finish('dring' + (k !== 1.2 ? '_e' + k : ''), x, N, opts,
    {det:1, unknot:true, note:'(2,1) torus curve: circle wound twice, strands ' + (2*k) + '·s apart, one crossing; trivial, opens to a single circle'},
    {eOverS:k, e, h, R:a});
}
function gcd(a, b){ a = Math.abs(a); b = Math.abs(b); while(b){ const t = a%b; a = b; b = t; } return a; }
const _torusCache = new Map();
function torusFn(p, q, r){ return f => { const c = 1 + r*Math.cos(q*f); return [c*Math.cos(p*f), c*Math.sin(p*f), r*Math.sin(q*f)]; }; }
// малый радиус r/R с наибольшей толщиной на единицу длины (скан + золотое сечение на ломаной из 240 вершин; не зависит от N)
function torusBestR(p, q){
  const key = p + ',' + q; if(_torusCache.has(key)) return _torusCache.get(key);
  const NE = 240, f = r => { const x = fromParam(torusFn(p, q, r), 2*Math.PI, NE); return genThickness(x).tau/edgeStats(x).L; };
  let best = 0.5, bv = -1;
  for(let r=0.1; r<=0.901; r+=0.05){ const v = f(r); if(v > bv){ bv = v; best = r; } }
  let lo = Math.max(0.05, best-0.05), hi = Math.min(0.95, best+0.05); const G = (Math.sqrt(5)-1)/2;
  let c = hi-G*(hi-lo), d = lo+G*(hi-lo), fc = f(c), fd = f(d);
  for(let it=0; it<12; it++){ if(fc > fd){ hi = d; d = c; fd = fc; c = hi-G*(hi-lo); fc = f(c); } else { lo = c; c = d; fc = fd; d = lo+G*(hi-lo); fd = f(d); } }
  const r = Math.round(0.5*(lo+hi)*1000)/1000; _torusCache.set(key, r); return r;
}
// торический узел T(p,q): p оборотов вокруг оси, q — вокруг трубки (T(2,3) — трилистник). opts.rOverR — свой малый радиус
function torusKnot(p, q, N, opts){
  if(gcd(p, q) !== 1) throw new Error('torusKnot: gcd(p,q) must be 1 (otherwise it is a link)');
  const o = opts || {}, r = o.rOverR > 0 ? o.rOverR : torusBestR(p, q);
  const ap = Math.abs(p), aq = Math.abs(q), unknot = ap === 1 || aq === 1;
  const det = unknot ? 1 : (ap%2 === 0 ? aq : (aq%2 === 0 ? ap : 1));
  return finish('torus' + p + '_' + q + (o.rOverR > 0 ? '_rr' + r : ''), fromParam(torusFn(p, q, r), 2*Math.PI, N), N, opts,
    {det, unknot, note:'torus knot T(' + p + ',' + q + '), r/R=' + r + (ap === 2 && aq === 3 ? ' (trefoil; E^ at rest about 4.0-4.3 for L/s=200)' : '')},
    {p, q, rOverR:r});
}
// узел-восьмёрка 4_1: (2+cos 2t)cos 3t, (2+cos 2t)sin 3t, zAmp·sin 4t
function figure8Knot(N, opts){
  const o = opts || {}, h = o.zAmp > 0 ? o.zAmp : 1;
  return finish('fig8' + (h !== 1 ? '_z' + h : ''), fromParam(t => { const c = 2 + Math.cos(2*t); return [c*Math.cos(3*t), c*Math.sin(3*t), h*Math.sin(4*t)]; }, 2*Math.PI, N), N, opts,
    {det:5, unknot:false, note:'figure-eight knot 4_1 (parametric)'}, {zAmp:h});
}

// ---------- преобразования входа (возвращают новый вход; исходный не меняется) ----------
function derive(input, suffix, x, patch, metaPatch){
  return Object.assign({}, input, {name: input.name + suffix, x, expect: Object.assign({}, input.expect),
    meta: Object.assign({}, input.meta, metaPatch || {})}, patch || {});
}
// гауссов шум по вершинам: каждая вершина сдвигается на случайный вектор, СКО его длины = ampOverL0·L0 (по координате
// ampOverL0·L0/√3, усечение 3σ). Рёбра становятся неравными (так задумано); L0 := периметр/N; sTarget и D прежние
function noisy(input, ampOverL0, seed){
  const rnd = mulberry32(seed === undefined ? 1 : seed), N = input.N, x = Float64Array.from(input.x), sg = ampOverL0*input.L0/Math.sqrt(3);
  for(let i=0;i<3*N;i++) x[i] += sg*gauss(rnd);
  return derive(input, '+noise' + ampOverL0 + 's' + (seed === undefined ? 1 : seed), x, {L0: edgeStats(x).L/N}, {noise:{ampOverL0, seed, sigmaCoord:sg, L0src:input.L0}});
}
// пила: вершины поочерёдно сдвигаются на ±ampOverL0·L0 вдоль локальной нормали (нормаль кривизны, знак протянут
// непрерывно вдоль нити; при нечётном N на замыкании два соседа одного знака). L0 := периметр/N
function sawtooth(input, ampOverL0){
  const N = input.N, s = input.x, x = Float64Array.from(s), nrm = new Float64Array(3*N), A = ampOverL0*input.L0;
  let px = 0, py = 0, pz = 0;
  for(let i=0;i<N;i++){ const a = (i-1+N)%N, b = (i+1)%N;
    let tx = s[3*b]-s[3*a], ty = s[3*b+1]-s[3*a+1], tz = s[3*b+2]-s[3*a+2]; const tl = Math.hypot(tx, ty, tz) || 1; tx/=tl; ty/=tl; tz/=tl;
    let nx = s[3*a]-2*s[3*i]+s[3*b], ny = s[3*a+1]-2*s[3*i+1]+s[3*b+1], nz = s[3*a+2]-2*s[3*i+2]+s[3*b+2];
    let dt = nx*tx+ny*ty+nz*tz; nx-=dt*tx; ny-=dt*ty; nz-=dt*tz; let nl = Math.hypot(nx, ny, nz);
    if(nl < 1e-9*input.L0){                                  // прямой участок: прежняя нормаль без касательной составляющей, иначе любая поперечная
      nx = px; ny = py; nz = pz; dt = nx*tx+ny*ty+nz*tz; nx-=dt*tx; ny-=dt*ty; nz-=dt*tz; nl = Math.hypot(nx, ny, nz);
      if(nl < 1e-6){ const ax = Math.abs(tx) < 0.9 ? [1,0,0] : [0,1,0]; nx = ty*ax[2]-tz*ax[1]; ny = tz*ax[0]-tx*ax[2]; nz = tx*ax[1]-ty*ax[0]; nl = Math.hypot(nx, ny, nz); } }
    nx/=nl; ny/=nl; nz/=nl;
    if(i > 0 && nx*px+ny*py+nz*pz < 0){ nx = -nx; ny = -ny; nz = -nz; }
    nrm[3*i] = nx; nrm[3*i+1] = ny; nrm[3*i+2] = nz; px = nx; py = ny; pz = nz; }
  for(let i=0;i<N;i++){ const sgn = (i%2 === 0) ? A : -A; x[3*i] += sgn*nrm[3*i]; x[3*i+1] += sgn*nrm[3*i+1]; x[3*i+2] += sgn*nrm[3*i+2]; }
  return derive(input, '+saw' + ampOverL0, x, {L0: edgeStats(x).L/N}, {saw:{ampOverL0, L0src:input.L0}});
}
// масштаб ×k: координаты, L0, sTarget и D
function scaled(input, k){
  const x = Float64Array.from(input.x, v => v*k);
  return derive(input, '*' + k, x, {L0: input.L0*k, sTarget: input.sTarget*k, D: input.D*k}, {scaledBy:k});
}
// случайный поворот (равномерный кватернион) и сдвиг порядка L/2π; meta.rot — матрица 3×3 по строкам, meta.shift — сдвиг:
// x' = rot·x + shift. opts.shift=false — только поворот
function rotated(input, seed, opts){
  const rnd = mulberry32(seed === undefined ? 1 : seed), N = input.N, s = input.x, x = new Float64Array(3*N);
  const u1 = rnd(), u2 = 2*Math.PI*rnd(), u3 = 2*Math.PI*rnd(), a = Math.sqrt(1-u1), b = Math.sqrt(u1);
  const qx = a*Math.sin(u2), qy = a*Math.cos(u2), qz = b*Math.sin(u3), qw = b*Math.cos(u3);
  const R = [1-2*(qy*qy+qz*qz), 2*(qx*qy-qz*qw), 2*(qx*qz+qy*qw),
             2*(qx*qy+qz*qw), 1-2*(qx*qx+qz*qz), 2*(qy*qz-qx*qw),
             2*(qx*qz-qy*qw), 2*(qy*qz+qx*qw), 1-2*(qx*qx+qy*qy)];
  const sc = (opts && opts.shift === false) ? 0 : N*input.L0/(2*Math.PI), t = [sc*(2*rnd()-1), sc*(2*rnd()-1), sc*(2*rnd()-1)];
  for(let i=0;i<N;i++){ const X = s[3*i], Y = s[3*i+1], Z = s[3*i+2];
    x[3*i] = R[0]*X+R[1]*Y+R[2]*Z+t[0]; x[3*i+1] = R[3]*X+R[4]*Y+R[5]*Z+t[1]; x[3*i+2] = R[6]*X+R[7]*Y+R[8]*Z+t[2]; }
  return derive(input, '+rot' + (seed === undefined ? 1 : seed), x, null, {rot:R, shift:t});
}
// циклический сдвиг нумерации: новая вершина i = старая (i+shift) mod N
function relabeled(input, shift){
  const N = input.N, s = input.x, x = new Float64Array(3*N);
  for(let i=0;i<N;i++){ const j = (((i+shift)%N)+N)%N; x[3*i] = s[3*j]; x[3*i+1] = s[3*j+1]; x[3*i+2] = s[3*j+2]; }
  return derive(input, '+shift' + shift, x, null, {relabelShift:shift});
}
// разворот нумерации: новая вершина i = старая (N−i) mod N (вершина 0 остаётся первой)
function reversed(input){
  const N = input.N, s = input.x, x = new Float64Array(3*N);
  for(let i=0;i<N;i++){ const j = (N-i)%N; x[3*i] = s[3*j]; x[3*i+1] = s[3*j+1]; x[3*i+2] = s[3*j+2]; }
  return derive(input, '+rev', x, null, {reversed:true});
}

// вход из дампа лифта приложения test/out/rodlab/<name>.json (dump_lifts.js) в виде, общем с генераторами;
// name — имя дампа или путь к json. expect: det и unknot диаграммы
function loadDump(name, dir){
  const fs = require('fs'), path = require('path');
  const file = /\.json$/.test(name) ? name : path.join(dir || path.join(__dirname, '..', 'out', 'rodlab'), name + '.json');
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  return {name:r.name, x:Float64Array.from(r.x), N:r.N, L0:r.L0, sTarget:r.sTarget, D:r.D,
    expect:{det:r.det, unknot:r.unknot, note:'application lift (' + r.crossings + ' crossings)'}, meta:Object.assign({crossings:r.crossings}, r.info || {})};
}

module.exports = { resampleClosed, circle, fourierCircle, ellipse, lemniscateGap, doubleRing, torusKnot, figure8Knot,
  noisy, sawtooth, scaled, rotated, relabeled, reversed, mulberry32,
  // вспомогательные
  edgeStats, genThickness, tauPair, knotDet, crossingCount, projCrossings, modeAmp, equalizeEdges, loadDump };
