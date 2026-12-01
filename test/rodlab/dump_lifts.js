// rodlab/dump_lifts.js — лифты приложения для стенда новой физики (SPEC, сценарии S7/S8/S11).
// Запуск: cd test && node harness.js rodlab/dump_lifts.js   [RL_ONLY=trefoil,rand30 — часть списка]
// Приложение строит диаграмму и её базовый лифт (liftFromDiagram(null) через buildKnot3D); пишется
// test/out/rodlab/<name>.json = {name, N, L0, x:[3N], D, sTarget, crossings, det, unknot, info}.
// D = thickDNominal() при ползунке Thick=5; sTarget = 3·D (новое правило), а не прежний sExcl.
// Пресеты: приложение показывает параметрическую затравку init3d, но физика стартует с лифта диаграммы — пишем лифт.
// Для пресетов и rand30 пишется ещё <name>_x2: та же ломаная на 2N равных хордах (D и sTarget прежние).
// Список: trefoil figure8 cinquefoil septafoil (+_x2), rand12 rand30 (+_x2) rand60, unknot{50,100,200}_s{1,2,3},
// perf2600 (сверх списка, для замера скорости), monster, gordian. Повторный прогон даёт те же файлы байт в байт.
(async ()=>{ const fs=__require('fs'), path=__require('path'), H=global.__H;
  window.__noAutoSave=true; window.__noWorkers=true; window.__noAutoThick=true;
  const HERE=path.dirname(path.resolve(process.argv[2])), TEST=path.join(HERE,'..'), OUT=path.join(TEST,'out','rodlab'), HARD=path.join(TEST,'out','hard');
  const gen=__require(path.join(HERE,'gen.js')); fs.mkdirSync(OUT,{recursive:true});
  const ONLY=process.env.RL_ONLY? process.env.RL_ONLY.split(',') : null;
  const TILT_Z=[1.3e-3, 0.7e-3, 1];   // вид вдоль z общего положения (как _projCrossCount): пересечения диаграммы
  const rows=[], skipped=[], problems=[];

  // --- как в stir8.js / bench.js: Math.random с зерном на время построения случайной диаграммы
  function seeded(seed, fn){ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } }
  // --- как в unknot.js: плоская кривая из случайных гармоник с нисходящими проходами (тривиальный узел по построению)
  let _s=1; const rnd=()=>{ _s=(Math.imul(_s,1103515245)+12345)&0x7fffffff; return _s/0x7fffffff; };
  function wiggly(K, amp){
    const A=[], B=[];
    for(let k=1;k<=K;k++){ const w=amp/Math.pow(k,0.55); A.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); B.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); }
    const M=Math.max(900, Math.min(24000, 20*K*K)), pts=[];
    for(let i=0;i<M;i++){ const t=2*Math.PI*i/M; let x=Math.cos(t), y=Math.sin(t);
      for(let k=1;k<=K;k++){ x+=A[k-1][0]*Math.cos(k*t+A[k-1][1]); y+=B[k-1][0]*Math.cos(k*t+B[k-1][1]); }
      pts.push({x, y}); }
    return pts; }
  const AMP=0.8;
  function makeUnknot(target){
    const build=(K)=>{ raw=fitToCanvas(wiggly(K, AMP), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, true); return crossings.length; };
    const s0=_s, buildAt=(K)=>{ _s=s0; return build(K); };   // одна кривая (зерно s0) на всех K: пересечений ~K², ищем K пополам
    let lo=3, hi=130, bestK=3, bestNc=0;
    while(lo<=hi){ const K=(lo+hi)>>1, nc=buildAt(K);
      if(!bestNc || Math.abs(nc-target)<Math.abs(bestNc-target)){ bestNc=nc; bestK=K; }
      if(nc===target) break; if(nc<target) lo=K+1; else hi=K-1; }
    _smoothCap=3000; _s=s0; raw=fitToCanvas(wiggly(bestK, AMP), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, false);
    for(const c of crossings){ c.over=(c.sA<c.sB)? 'A':'B'; c.pending=false; }   // нисходяще ⇒ тривиальный узел
    updateCrossInfo(); updateKnotType();
    return {K:bestK}; }
  // --- как в pdknot.js: диаграмма из ортогональной укладки out/hard/<name>.json (pd2plink.py), проходы из PD-кода
  function importPD(J){
    const V=J.verts, A=J.arrows, n=A.length, pts=[], seg=[]; for(const [i,j] of A) seg.push([V[i], V[j]]);
    for(let k=0;k<n;k++){ const [a,b]=seg[k]; const L=Math.hypot(b[0]-a[0], b[1]-a[1]), m=Math.max(2, Math.round(L/4));
      for(let t=0;t<m;t++) pts.push({x:a[0]+(b[0]-a[0])*t/m, y:a[1]+(b[1]-a[1])*t/m}); }
    _smoothCap=3000;
    const fitted=fitToCanvas(pts, 0.9, true); raw=fitted; closedCurve=false; drawing=false; finishCurve(true, false);
    const mn=[Math.min(...pts.map(p=>p.x)), Math.min(...pts.map(p=>p.y))], mx=[Math.max(...pts.map(p=>p.x)), Math.max(...pts.map(p=>p.y))];
    const fmn=[Math.min(...fitted.map(p=>p.x)), Math.min(...fitted.map(p=>p.y))], fmx=[Math.max(...fitted.map(p=>p.x)), Math.max(...fitted.map(p=>p.y))];
    const sx=(fmx[0]-fmn[0])/Math.max(1e-9,mx[0]-mn[0]), sy=(fmx[1]-fmn[1])/Math.max(1e-9,mx[1]-mn[1]);
    const map=(p)=>({x:fmn[0]+(p[0]-mn[0])*sx, y:fmn[1]+(p[1]-mn[1])*sy});
    const cum=[0]; for(let k=0;k<n;k++){ const [a,b]=seg[k]; const ma=map(a), mb=map(b); cum.push(cum[k]+Math.hypot(mb.x-ma.x, mb.y-ma.y)); }
    const total=cum[n];
    const inter=(p1,p2,p3,p4)=>{ const d1x=p2.x-p1.x,d1y=p2.y-p1.y,d2x=p4.x-p3.x,d2y=p4.y-p3.y, den=d1x*d2y-d1y*d2x; if(Math.abs(den)<1e-9) return null;
      const t=((p3.x-p1.x)*d2y-(p3.y-p1.y)*d2x)/den, u=((p3.x-p1.x)*d1y-(p3.y-p1.y)*d1x)/den; return {x:p1.x+t*d1x, y:p1.y+t*d1y, t, u}; };
    const cyc=(a,b)=>{ const d=Math.abs(a-b)%total; return Math.min(d,total-d); };
    let matched=0; const unmatched=[], used=new Set();
    for(const [ua, oa] of J.cross){ const [a1,a2]=seg[ua].map(map), [b1,b2]=seg[oa].map(map); const X=inter(a1,a2,b1,b2); if(!X){ unmatched.push([ua,oa,'parallel']); continue; }
      let best=null, bd=Infinity; for(const c of crossings){ if(used.has(c)) continue; const d=Math.hypot(c.x-X.x, c.y-X.y); if(d<bd){ bd=d; best=c; } }
      if(!best || bd>12){ unmatched.push([ua,oa,+bd.toFixed(1)]); continue; }
      used.add(best); matched++;
      const sOver=cum[oa]+X.u*(cum[oa+1]-cum[oa]);           // дуговая позиция точки на стрелке «над»
      const sA=best.sA/totalLen2D*total, sB=best.sB/totalLen2D*total;
      best.over=(cyc(sA,sOver)<=cyc(sB,sOver))? 'A':'B'; best.pending=false; }
    updateCrossInfo(); updateKnotType();
    return {matched, unmatched, importOk: crossings.length===J.crossings && matched===J.crossings && pendingCount()===0}; }

  function maxTurn(x){ const n=x.length/3; let m=0;   // наибольший угол излома, градусы
    for(let i=0;i<n;i++){ const a=(i-1+n)%n, b=(i+1)%n, ux=x[3*i]-x[3*a], uy=x[3*i+1]-x[3*a+1], uz=x[3*i+2]-x[3*a+2], vx=x[3*b]-x[3*i], vy=x[3*b+1]-x[3*i+1], vz=x[3*b+2]-x[3*i+2];
      const t=Math.atan2(Math.hypot(uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx), ux*vx+uy*vy+uz*vz); if(t>m) m=t; }
    return +(m*180/Math.PI).toFixed(1); }
  function write(rec){ fs.writeFileSync(path.join(OUT, rec.name+'.json'), JSON.stringify(rec)); }
  function row(rec){ const r={name:rec.name, N:rec.N, L0:+rec.L0.toPrecision(6), D:+rec.D.toPrecision(6), sTarget:+rec.sTarget.toPrecision(6), sOverL0:+(rec.sTarget/rec.L0).toFixed(3),
      crossings:rec.crossings, det:rec.det, unknot:rec.unknot, edgeMin:rec.info.edgeMin, edgeMax:rec.info.edgeMax, maxTurnDeg:rec.info.maxTurnDeg, tauOverS:rec.info.tauOverS, ok:rec.info.ok};
    rows.push(r); console.error(JSON.stringify(r)); }
  // общий шаг: сброс, ползунки, диаграмма (mk), базовый лифт, проверки, запись
  function one(name, mk, want){
    if(ONLY && !ONLY.includes(name)) return null;
    H.el('clear').onclick(); if(H.running()) H.play();
    H.setSlider('thick',5); H.setSlider('repCoef',2); H.setSlider('bendCoef',9);
    const extra=mk()||{};
    if(extra.skip){ skipped.push({name, why:extra.skip}); console.error('SKIP', name, extra.skip); return null; }
    if(!buildKnot3D()){ skipped.push({name, why:'buildKnot3D failed'}); return null; }   // базовый лифт диаграммы с окончательными проходами
    const n=N, x=new Array(3*n); for(let i=0;i<n;i++){ const v=verts[i]; x[3*i]=v.x; x[3*i+1]=v.y; x[3*i+2]=v.z; }
    const D=thickDNominal(), sTarget=3*D, fx=Float64Array.from(x), st=gen.edgeStats(fx), th=gen.genThickness(fx);
    const det3dApp=_detRobust(3), det3dGen=gen.knotDet(fx, TILT_Z), bad=[];
    if(verts.length!==n || !x.every(isFinite)) bad.push('bad vertices');
    if(Math.abs(L0/st.L0-1)>1e-9) bad.push('L0 != perimeter/N');
    if(Math.abs(sTarget*200/(n*L0)-1)>1e-9) bad.push('sTarget != L/200 (thick slider / _thickFit?)');
    if(!_liftCheck || !_liftCheck.ok) bad.push('liftCheck failed');
    if(det3dApp!==knotDet) bad.push('app det of the lift '+det3dApp+' != diagram det '+knotDet);
    if(det3dGen!==knotDet) bad.push('gen.knotDet of the lift '+det3dGen+' != diagram det '+knotDet);
    if(pendingCount()!==0) bad.push('pending crossings');
    if(want && want.unknot!==undefined && isUnknot!==want.unknot) bad.push('unknot flag '+isUnknot+', want '+want.unknot);
    if(want && want.det!==undefined && knotDet!==want.det) bad.push('det '+knotDet+', want '+want.det);
    if(extra.bad) bad.push(extra.bad);
    const rec={name, N:n, L0, x, D, sTarget, crossings:crossings.length, det:knotDet, unknot:isUnknot,
      info:Object.assign({src:'liftFromDiagram(null)', appVer:(typeof APP_VER!=='undefined')? APP_VER : undefined, thickSlider:5, ratio:+(n*L0/sTarget).toFixed(6),
        edgeMin:+(st.min/L0).toFixed(3), edgeMax:+(st.max/L0).toFixed(3), maxTurnDeg:maxTurn(fx), tauOverS:+(th.tau/sTarget).toPrecision(4), strandOverS:+(th.strand/sTarget).toPrecision(4),
        liftCheck:_liftCheck, det3dApp, det3dGen, ok:bad.length===0}, extra.info||{})};
    if(bad.length) problems.push({name, bad});
    write(rec); row(rec); return rec; }
  // вариант с удвоенным числом вершин: 2N равных хорд на той же ломаной
  function x2(rec){
    if(!rec) return;
    const inf={}; let y; try{ y=gen.resampleClosed(rec.x, 2*rec.N, inf); }catch(e){ problems.push({name:rec.name+'_x2', bad:[String(e.message||e)]}); console.error('x2 FAILED', rec.name, String(e.message||e)); return; }
    const st=gen.edgeStats(y), th=gen.genThickness(y), d1=gen.knotDet(y, TILT_Z), d2=gen.knotDet(y), bad=[];
    if(d1!==rec.det || d2!==rec.det) bad.push('det of x2 '+d1+'/'+d2+' != '+rec.det);
    if(!(st.relSpread<=1e-9)) bad.push('edges not equal');
    const r2={name:rec.name+'_x2', N:2*rec.N, L0:st.L0, x:Array.from(y), D:rec.D, sTarget:rec.sTarget, crossings:rec.crossings, det:rec.det, unknot:rec.unknot,
      info:{src:'gen.resampleClosed('+rec.name+', 2N)', method:inf.method, maxMoveOverL0:+(inf.maxMove/st.L0).toFixed(3), ratio:+(st.L/rec.sTarget).toFixed(6), edgeMin:+(st.min/st.L0).toFixed(3), edgeMax:+(st.max/st.L0).toFixed(3),
        maxTurnDeg:maxTurn(y), tauOverS:+(th.tau/rec.sTarget).toPrecision(4), strandOverS:+(th.strand/rec.sTarget).toPrecision(4), perimeterRatio:+(st.L/(rec.N*rec.L0)).toFixed(6), det3dGen:d1, ok:bad.length===0}};
    if(bad.length) problems.push({name:r2.name, bad});
    write(r2); row(r2); }

  // --- пресеты
  for(const [k, det] of [['trefoil',3], ['figure8',5], ['cinquefoil',5], ['septafoil',7]]) x2(one(k, ()=>{ H.clickPreset(k); }, {det, unknot:false}));
  // --- случайные узлы (зёрна stir8.js / bench.js), нетривиальные
  for(const [k, C, seed] of [['rand12',12,4242], ['rand30',30,4343], ['rand60',60,4444]]){
    const r=one(k, ()=>{ seeded(seed, ()=>{ let t=0; do{ randomKnot(C); }while(isUnknot && t++<30); }); return {info:{seed, target:C}}; }, {unknot:false});
    if(k==='rand30') x2(r); }
  // --- тривиальные узлы с нисходящими проходами
  for(const C of [50, 100, 200]) for(const seed of [1, 2, 3])
    one('unknot'+C+'_s'+seed, ()=>{ _s=seed; const d=makeUnknot(C); return {info:{seed, target:C, K:d.K}}; }, {unknot:true, det:1});
  // --- сверх списка: тривиальный узел на ~390 пересечений → N≈2600 для замера скорости (SPEC S11); имя не «unknot*», чтобы не попасть в S8
  one('perf2600', ()=>{ _s=1; const d=makeUnknot(392); return {info:{seed:1, target:392, K:d.K, extra:'S11 performance input'}}; }, {unknot:true, det:1});
  // --- трудные тривиальные узлы Regina (укладки пересоздаются pd2plink.py, если их нет)
  { const names=['monster','gordian'].filter(n=>!ONLY || ONLY.includes(n)), miss=names.filter(n=>!fs.existsSync(path.join(HARD, n+'.json')));
    if(miss.length){ try{ __require('child_process').execFileSync('python3', ['pd2plink.py', ...miss], {cwd:TEST, stdio:'pipe', timeout:300000}); }catch(e){ console.error('pd2plink.py failed:', String(e.message||e).slice(0,200)); } }
    for(const name of names){ const f=path.join(HARD, name+'.json');
      one(name, ()=>{ if(!fs.existsSync(f)) return {skip:'no layout '+f+' (python3 pd2plink.py '+name+')'};
        const J=JSON.parse(fs.readFileSync(f,'utf8')), im=importPD(J);
        return {bad: im.importOk? null : 'PD import: matched '+im.matched+'/'+J.crossings+', crossings '+crossings.length, info:{pdCrossings:J.crossings, matched:im.matched}}; }, {unknot:true, det:1}); } }

  console.error('\nname                 N      L0        D         sTarget   s/L0   cross  det      edge/L0      turn°  tau/s');
  for(const r of rows) console.error(r.name.padEnd(20), String(r.N).padEnd(6), r.L0.toFixed(6).padEnd(9), r.D.toFixed(6).padEnd(9), r.sTarget.toFixed(6).padEnd(9), r.sOverL0.toFixed(3).padEnd(6), String(r.crossings).padEnd(6), String(r.det).padEnd(8),
    (r.edgeMin+'..'+r.edgeMax).padEnd(12), String(r.maxTurnDeg).padEnd(6), r.tauOverS);
  return {ok: problems.length===0 && skipped.length===0, out:OUT, files:rows.length, problems, skipped, rows}; })()
