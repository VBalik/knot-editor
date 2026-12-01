// rodlab/gen_selftest.js — самопроверка генераторов gen.js: равные рёбра, замкнутость, масштаб, тип узла, толщина.
// Запуск: node rodlab/gen_selftest.js   (печатает таблицу и итоговый JSON {ok, checked, fails})
'use strict';
const g = require('./gen.js');
const fails = [], rows = [];
const TILT_Z = [1.3e-3, 0.7e-3, 1];                          // «вид сверху» общего положения
const DIRS = [undefined, [0.61, -0.35, 0.71], [-0.2, 0.9, 0.39]];
function check(name, cond, msg){ if(!cond) fails.push(name + ': ' + msg); return !!cond; }
function eHat(x){                                            // Ê = N·Σθ²/4π²
  const N = x.length/3; let e = 0;
  for(let i=0;i<N;i++){ const a=(i-1+N)%N, b=(i+1)%N;
    const ux=x[3*i]-x[3*a], uy=x[3*i+1]-x[3*a+1], uz=x[3*i+2]-x[3*a+2], vx=x[3*b]-x[3*i], vy=x[3*b+1]-x[3*i+1], vz=x[3*b+2]-x[3*i+2];
    const cx=uy*vz-uz*vy, cy=uz*vx-ux*vz, cz=ux*vy-uy*vx, th=Math.atan2(Math.hypot(cx,cy,cz), ux*vx+uy*vy+uz*vz); e += th*th; }
  return N*e/(4*Math.PI*Math.PI);
}
// общие проверки базового генератора; want: {crossZ, tauMin (в единицах s), strand (в единицах s, ±3 %), L, ratio}
function base(inp, want){
  want = want || {}; const n = inp.name, x = inp.x, N = inp.N, st = g.edgeStats(x), L = want.L || 25, ratio = want.ratio || 200;
  let ok = true, fin = true; for(let i=0;i<x.length;i++) if(!isFinite(x[i])) fin = false;
  ok &= check(n, fin, 'non-finite coordinates');
  ok &= check(n, x instanceof Float64Array && x.length === 3*N, 'x must be Float64Array(3N)');
  ok &= check(n, st.relSpread <= 1e-9, 'edge spread ' + st.relSpread.toExponential(2) + ' > 1e-9 (closing edge included)');
  ok &= check(n, Math.abs(st.L/L-1) <= 1e-9, 'perimeter ' + st.L + ' != ' + L);
  ok &= check(n, Math.abs(inp.L0*N/L-1) <= 1e-12, 'L0 != L/N');
  ok &= check(n, Math.abs(inp.sTarget*ratio/L-1) <= 1e-12, 'sTarget != L/ratio');
  ok &= check(n, Math.abs(inp.D*3/inp.sTarget-1) <= 1e-12, 'D != sTarget/3');
  let cx=0, cy=0, cz=0; for(let i=0;i<N;i++){ cx+=x[3*i]; cy+=x[3*i+1]; cz+=x[3*i+2]; }
  ok &= check(n, Math.hypot(cx,cy,cz)/N <= 1e-9, 'centroid not at origin');
  const dets = DIRS.map(d => g.knotDet(x, d));
  ok &= check(n, dets.every(d => d === inp.expect.det), 'det ' + JSON.stringify(dets) + ' != expect ' + inp.expect.det);
  ok &= check(n, !inp.expect.unknot || inp.expect.det === 1, 'expect.unknot with det != 1');
  const crossZ = g.crossingCount(x, TILT_Z);
  if(want.crossZ !== undefined) ok &= check(n, crossZ === want.crossZ, 'top-view crossings ' + crossZ + ' != ' + want.crossZ);
  const th = g.genThickness(x), tS = th.tau/inp.sTarget, sS = th.strand/inp.sTarget;
  if(want.tauMin !== undefined) ok &= check(n, tS >= want.tauMin, 'thickness ' + tS.toFixed(3) + '·s < ' + want.tauMin + '·s');
  if(want.strand !== undefined) ok &= check(n, Math.abs(sS/want.strand-1) <= 0.03, 'strand distance ' + sS.toFixed(3) + '·s, want ' + want.strand + '·s');
  rows.push({name:n, N, L0:+inp.L0.toPrecision(6), s:+inp.sTarget.toPrecision(4), spread:st.relSpread.toExponential(1), 'tau/s':+tS.toFixed(3),
    'minStrand/s':isFinite(sS) ? +sS.toFixed(3) : '-', crossZ, det:dets[0], Ehat:+eHat(x).toFixed(4), ok:!!ok});
  return {st, th, crossZ, det:dets[0]};
}

const t0 = Date.now();
// --- окружность
for(const N of [64, 256, 1024]){ const c = g.circle(N); base(c, {crossZ:0, tauMin:50});
  let rmin = Infinity, rmax = 0; for(let i=0;i<N;i++){ const r = Math.hypot(c.x[3*i], c.x[3*i+1], c.x[3*i+2]); rmin = Math.min(rmin, r); rmax = Math.max(rmax, r); }
  check(c.name, (rmax-rmin)/rmax < 1e-13 && Math.abs(rmax/c.meta.R-1) < 1e-13, 'vertices not on one circle of radius meta.R');
  check(c.name, Math.abs(eHat(c.x)-1) < 1e-10, 'E^ != 1'); }
// --- моды Фурье: измеренная амплитуда моды = amp·R
for(const mode of ['in', 'out']) for(const m of [2, 3, 5, 10]){ const f = g.fourierCircle(256, m, 0.05, mode); base(f, {crossZ:0, tauMin:5});
  const A = g.modeAmp(f.x, m), a = mode === 'in' ? A.inC : A.outC, other = Math.max(Math.abs(A.inS), Math.abs(A.outS), Math.abs(mode === 'in' ? A.outC : A.inC));
  check(f.name, Math.abs(a/0.05-1) < 0.01 && other < 1e-6, 'mode amplitude ' + a.toFixed(5) + ' (other components ' + other.toExponential(1) + '), want 0.05');
  check(f.name, Math.abs(A.R/f.meta.R-1) < 2e-3, 'mean radius ' + A.R + ' vs meta.R ' + f.meta.R); }
// --- эллипс
for(const N of [128, 512, 1300]){ const e = g.ellipse(N); base(e, {crossZ:0, tauMin:10});
  let mx = 0, my = 0; for(let i=0;i<N;i++){ mx = Math.max(mx, Math.abs(e.x[3*i])); my = Math.max(my, Math.abs(e.x[3*i+1])); }
  check(e.name, Math.abs(mx/my-2) < 2e-3, 'axis ratio ' + (mx/my).toFixed(4)); }
// --- восьмёрка с зазором: одно пересечение, зазор в проходе = gapOverS·s
for(const [N, gap, o] of [[256, 1.5], [128, 1.5], [1024, 1.5], [256, 3], [256, 1.5, {ratio:60}], [256, 0.25], [256, 0.02*(25/256)/0.125]]){   // последний — зазор 0.02·L0 (S9)
  const l = g.lemniscateGap(N, gap, o); base(l, {crossZ:1, strand:gap, tauMin:0.97*gap, ratio:o && o.ratio}); }
// --- двойное кольцо: одно пересечение, витки на 2.4·s, два оборота вокруг оси
for(const [N, o] of [[256], [128], [1024], [256, {ratio:60}]]){
  const d = g.doubleRing(N, o); base(d, {crossZ:1, strand:2.4, tauMin:2.3, ratio:o && o.ratio});
  let w = 0; for(let i=0;i<N;i++){ const j=(i+1)%N; let da = Math.atan2(d.x[3*j+1], d.x[3*j]) - Math.atan2(d.x[3*i+1], d.x[3*i]); if(da > Math.PI) da -= 2*Math.PI; if(da < -Math.PI) da += 2*Math.PI; w += da; }
  check(d.name, Math.round(w/(2*Math.PI)) === 2, 'winding ' + (w/(2*Math.PI)).toFixed(3) + ' != 2'); }
// --- торические узлы
for(const [p, q, N, o, cz] of [[2,3,128,null,3], [2,3,256,null,3], [2,3,512,null,3], [2,3,128,{ratio:60},3], [2,3,256,{ratio:60},3], [2,3,512,{ratio:60},3],
    [2,5,256,null,5], [2,7,320,null,7], [3,4,320,null,8], [3,5,400,null,10], [3,2,256,null,4], [1,4,200,null,0], [2,3,256,{rOverR:0.5},3]]){
  const t = g.torusKnot(p, q, N, o); base(t, {crossZ:cz, tauMin:1, ratio:o && o.ratio}); }
{ let threw = false; try{ g.torusKnot(2, 4, 100); }catch(e){ threw = true; } check('torusKnot(2,4)', threw, 'a link must be rejected'); }
// --- узел-восьмёрка
for(const [N, o] of [[128], [256], [512], [256, {ratio:60}]]){ const f = g.figure8Knot(N, o); base(f, {crossZ:4, tauMin:1, ratio:o && o.ratio}); }
// --- opts.L
{ const c = g.torusKnot(2, 3, 200, {L:7, ratio:50}); base(c, {L:7, ratio:50, tauMin:1}); }

// --- преобразования
const tr = g.torusKnot(2, 3, 256), xform = [];
{ const a = g.noisy(tr, 0.3, 7), b = g.noisy(tr, 0.3, 7), c = g.noisy(tr, 0.3, 8), N = tr.N; let same = true, diff = false, ms = 0, mxd = 0;
  for(let i=0;i<3*N;i++){ if(a.x[i] !== b.x[i]) same = false; if(a.x[i] !== c.x[i]) diff = true; }
  for(let i=0;i<N;i++){ const d = Math.hypot(a.x[3*i]-tr.x[3*i], a.x[3*i+1]-tr.x[3*i+1], a.x[3*i+2]-tr.x[3*i+2]); ms += d*d; mxd = Math.max(mxd, d); }
  const rms = Math.sqrt(ms/N)/tr.L0, st = g.edgeStats(a.x);
  check(a.name, same && diff, 'noise must depend on the seed only');
  check(a.name, Math.abs(rms-0.3) < 0.04, 'rms displacement ' + rms.toFixed(3) + '·L0, want 0.3');
  check(a.name, mxd <= 3*0.3*tr.L0 + 1e-12, 'displacement above the 3-sigma cut');
  check(a.name, Math.abs(a.L0-st.L/N) < 1e-15 && a.sTarget === tr.sTarget && a.D === tr.D && a.N === N, 'L0/sTarget/D bookkeeping');
  check(a.name, g.knotDet(a.x) === 3 && g.knotDet(a.x, DIRS[1]) === 3, 'noise changed the knot type');
  check(a.name, tr.x !== a.x && g.edgeStats(tr.x).relSpread < 1e-9, 'source input was modified');
  xform.push({name:a.name, rmsOverL0:+rms.toFixed(3), maxOverL0:+(mxd/tr.L0).toFixed(3), edgeMin:+(st.min/tr.L0).toFixed(3), edgeMax:+(st.max/tr.L0).toFixed(3), L0:+a.L0.toFixed(5), tauOverS:+(g.genThickness(a.x).tau/a.sTarget).toFixed(2), det:g.knotDet(a.x)}); }
for(const src of [tr, g.circle(64), g.circle(65), g.lemniscateGap(256), g.figure8Knot(256)]){
  const a = g.sawtooth(src, 0.3), N = src.N; let okAmp = true, alt = 0;
  const d = i => [a.x[3*i]-src.x[3*i], a.x[3*i+1]-src.x[3*i+1], a.x[3*i+2]-src.x[3*i+2]];
  for(let i=0;i<N;i++){ const u = d(i), v = d((i+1)%N); if(Math.abs(Math.hypot(u[0],u[1],u[2])/(0.3*src.L0)-1) > 1e-9) okAmp = false; if(u[0]*v[0]+u[1]*v[1]+u[2]*v[2] < 0) alt++; }
  const st = g.edgeStats(a.x);
  check(a.name, okAmp, 'displacement magnitude != amp·L0');
  check(a.name, alt >= N-2, 'only ' + alt + ' of ' + N + ' neighbour pairs alternate');
  check(a.name, g.knotDet(a.x) === src.expect.det, 'sawtooth changed the knot type');
  check(a.name, Math.abs(a.L0-st.L/N) < 1e-15, 'L0 != perimeter/N');
  xform.push({name:a.name, alternating:alt + '/' + N, edgeMin:+(st.min/src.L0).toFixed(3), edgeMax:+(st.max/src.L0).toFixed(3), L0:+a.L0.toFixed(5), Ehat:+eHat(a.x).toFixed(1), tauOverS:+(g.genThickness(a.x).tau/a.sTarget).toFixed(2), det:g.knotDet(a.x)}); }
{ const a = g.scaled(tr, 7), st = g.edgeStats(a.x);
  check(a.name, st.relSpread < 1e-9 && Math.abs(st.L0/(7*tr.L0)-1) < 1e-12 && Math.abs(a.L0/(7*tr.L0)-1) < 1e-15 && Math.abs(a.sTarget/(7*tr.sTarget)-1) < 1e-15 && Math.abs(a.D/(7*tr.D)-1) < 1e-15, 'scale bookkeeping');
  check(a.name, g.knotDet(a.x) === 3, 'det'); xform.push({name:a.name, L0:+a.L0.toFixed(5), sTarget:+a.sTarget.toFixed(4), det:g.knotDet(a.x)}); }
{ const a = g.rotated(tr, 5), b = g.rotated(tr, 5, {shift:false}), R = a.meta.rot, st = g.edgeStats(a.x), N = tr.N;
  const detR = R[0]*(R[4]*R[8]-R[5]*R[7]) - R[1]*(R[3]*R[8]-R[5]*R[6]) + R[2]*(R[3]*R[7]-R[4]*R[6]);
  let orth = 0; for(let r=0;r<3;r++) for(let c=0;c<3;c++){ let s = 0; for(let k=0;k<3;k++) s += R[3*r+k]*R[3*c+k]; orth = Math.max(orth, Math.abs(s-(r === c ? 1 : 0))); }
  let cx=0, cy=0, cz=0, mxd = 0; for(let i=0;i<N;i++){ cx+=a.x[3*i]; cy+=a.x[3*i+1]; cz+=a.x[3*i+2];
    mxd = Math.max(mxd, Math.abs(Math.hypot(a.x[3*i]-a.meta.shift[0], a.x[3*i+1]-a.meta.shift[1], a.x[3*i+2]-a.meta.shift[2]) - Math.hypot(tr.x[3*i], tr.x[3*i+1], tr.x[3*i+2]))); }
  check(a.name, orth < 1e-12 && Math.abs(detR-1) < 1e-12, 'rotation matrix not orthonormal');
  check(a.name, st.relSpread < 1e-9 && mxd < 1e-12, 'not a rigid motion');
  check(a.name, Math.hypot(cx/N-a.meta.shift[0], cy/N-a.meta.shift[1], cz/N-a.meta.shift[2]) < 1e-9 && Math.hypot(...a.meta.shift) > 0.1, 'shift');
  check(b.name, Math.hypot(...b.meta.shift) === 0, 'shift:false');
  check(a.name, g.knotDet(a.x) === 3, 'det'); xform.push({name:a.name, shift:a.meta.shift.map(v => +v.toFixed(3)), spread:st.relSpread.toExponential(1), det:g.knotDet(a.x)}); }
{ const a = g.relabeled(tr, 37), b = g.reversed(tr), N = tr.N; let okA = true, okB = true;
  for(let i=0;i<N;i++) for(let k=0;k<3;k++){ if(a.x[3*i+k] !== tr.x[3*((i+37)%N)+k]) okA = false; if(b.x[3*i+k] !== tr.x[3*((N-i)%N)+k]) okB = false; }
  check(a.name, okA && g.edgeStats(a.x).relSpread < 1e-9 && g.knotDet(a.x) === 3, 'relabel'); check(b.name, okB && g.edgeStats(b.x).relSpread < 1e-9 && g.knotDet(b.x) === 3, 'reverse');
  xform.push({name:a.name, det:g.knotDet(a.x)}, {name:b.name, det:g.knotDet(b.x)}); }
// --- resampleClosed на грубой ломаной: 2N равных хорд, вершины лежат на исходной ломаной, первая — та же
{ const src = g.noisy(g.figure8Knot(200), 0.15, 3), N2 = 400, inf = {}, y = g.resampleClosed(src.x, N2, inf), st = g.edgeStats(y), N = src.N; let far = 0;
  check('resampleClosed(x2)', inf.method === 'march' && inf.maxMove === 0, 'expected the on-polyline path, got ' + inf.method);
  for(let k=0;k<N2;k++){ let best = Infinity;
    for(let i=0;i<N;i++){ const j=(i+1)%N, ax=src.x[3*i], ay=src.x[3*i+1], az=src.x[3*i+2], ex=src.x[3*j]-ax, ey=src.x[3*j+1]-ay, ez=src.x[3*j+2]-az;
      const t = Math.min(1, Math.max(0, ((y[3*k]-ax)*ex+(y[3*k+1]-ay)*ey+(y[3*k+2]-az)*ez)/(ex*ex+ey*ey+ez*ez)));
      best = Math.min(best, Math.hypot(y[3*k]-ax-t*ex, y[3*k+1]-ay-t*ey, y[3*k+2]-az-t*ez)); }
    far = Math.max(far, best); }
  check('resampleClosed(x2)', st.relSpread <= 1e-9, 'spread ' + st.relSpread);
  check('resampleClosed(x2)', far < 1e-12, 'vertices off the source polyline by ' + far);
  check('resampleClosed(x2)', y[0] === src.x[0] && y[1] === src.x[1] && y[2] === src.x[2], 'first vertex moved');
  check('resampleClosed(x2)', g.knotDet(y) === 5, 'knot type changed');
  const pts = []; for(let i=0;i<N;i++) pts.push([src.x[3*i], src.x[3*i+1], src.x[3*i+2]]);
  const y2 = g.resampleClosed(pts, N2), y3 = g.resampleClosed(pts.map(p => ({x:p[0], y:p[1], z:p[2]})), N2); let same = true; for(let i=0;i<3*N2;i++) if(y[i] !== y2[i] || y[i] !== y3[i]) same = false;
  check('resampleClosed(formats)', same, 'array / object inputs differ from Float64Array');
  xform.push({name:'resampleClosed(' + src.name + ', 400)', spread:st.relSpread.toExponential(1), offPolyline:far.toExponential(1), perimeterRatio:+(st.L/g.edgeStats(src.x).L).toFixed(4), det:g.knotDet(y)}); }
// --- то же на ломаной с изломами круче 90° (пила 0.8·L0): марш не замыкается, работает выравнивание рёбер
{ const src = g.sawtooth(g.figure8Knot(200), 0.8);
  for(const N2 of [200, 400, 600]){ const inf = {}, y = g.resampleClosed(src.x, N2, inf), st = g.edgeStats(y), nm = 'resampleClosed(' + src.name + ', ' + N2 + ')';
    check(nm, inf.method === 'project', 'expected the projection path, got ' + inf.method);
    check(nm, st.relSpread <= 1e-9, 'spread ' + st.relSpread);
    check(nm, inf.maxMove < 0.2*st.L0, 'vertices moved ' + (inf.maxMove/st.L0).toFixed(3) + ' chords');
    check(nm, g.knotDet(y) === 5 && g.knotDet(y, DIRS[1]) === 5, 'knot type changed');
    xform.push({name:nm, spread:st.relSpread.toExponential(1), method:inf.method, moveOverChord:+(inf.maxMove/st.L0).toFixed(3), perimeterRatio:+(st.L/g.edgeStats(src.x).L).toFixed(4), det:g.knotDet(y)}); } }
// --- loadDump: дамп лифта приложения (если dump_lifts.js уже запускался) в том же виде, что и генераторы
{ const f = require('path').join(__dirname, '..', 'out', 'rodlab', 'trefoil.json');
  if(require('fs').existsSync(f)){ const d = g.loadDump('trefoil'), st = g.edgeStats(d.x);
    check('loadDump(trefoil)', d.x instanceof Float64Array && d.x.length === 3*d.N && Math.abs(st.L0/d.L0-1) < 1e-9 && Math.abs(d.sTarget/(3*d.D)-1) < 1e-12 && d.expect.det === 3 && d.expect.unknot === false, 'record shape');
    const n = g.noisy(d, 0.3, 2); check(n.name, g.knotDet(n.x) === 3 && n.N === d.N, 'noisy(dump)');
    xform.push({name:'loadDump(trefoil)', L0:+d.L0.toFixed(5), sTarget:+d.sTarget.toFixed(4), det:g.knotDet(d.x)}); }
  else console.log('loadDump: no dumps yet (run: node harness.js rodlab/dump_lifts.js) — skipped'); }
{ const r1 = g.mulberry32(42), r2 = g.mulberry32(42); let ok = true, s = 0; for(let i=0;i<1000;i++){ const v = r1(); if(v !== r2() || v < 0 || v >= 1) ok = false; s += v; }
  check('mulberry32', ok && Math.abs(s/1000-0.5) < 0.05, 'rng'); }

console.table(rows); console.table(xform);
console.log(JSON.stringify({ok: fails.length === 0, checked: rows.length + xform.length, sec: +((Date.now()-t0)/1000).toFixed(1), fails}));
process.exit(fails.length ? 1 : 0);
