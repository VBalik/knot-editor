// stir3_modes.js — кнопки Stir на ядре ROD через страницу (стенд): Stir 1 (окно жёсткости под самоотталкиванием) и Stir 2 (груши):
//   cd test && node harness.js stir3_modes.js        (5.01-exp; основная матрица идёт в режиме «груши без фона, зона 2, обходов как у
//   Stir 1» — так тест был написан; умолчания страницы (фон включён, зона 0, 40 обходов груш) проверяют разделы cfg, bgdef и laps)
// 5.07-exp: Stir 3 (несколько волн жёсткости) убран по слову владельца — кнопок две, имя файла прежнее. Что стало с разделами, где был Stir 3:
//   матрица — наборы [1], [2], [1,2]; общая механика раунда, проверявшаяся на Stir 3, переписана на Stir 1 / Stir 2: clicks (нажатие при
//   покое — Stir 2), toggle (гашение и зажигание обоих методов на ходу; «ведущий» метод — Stir 1, зажжённый последним), release/cancel/
//   error/newknot/resample/loose/auto/grab/overp/first (наборы [1,2], [1] или [2] вместо наборов со Stir 3), count (смена числа груш
//   при горящем Stir 1 не трогает его окно; поле s2n вместо s3n), cfg (только поля s2*; ключи s3* люк не принимает; кнопок и полей Stir 3
//   нет), force (наборы без Stir 3, множители — только окна Stir 1, сила одного Stir 1 — тоже против полного перебора), laps (ведущий
//   метод набора [1,2] — тот, кому нужно больше шагов), shadow (выход по «тени» — Stir 1 при выключенном правиле энергии), order (порядок
//   нажатий Stir 1 / Stir 2; отпущенный Stir 2 — Stir 1 получает обход заново), nogain (трилистник — Stir 2), norest (две кнопки), probe
//   (без on3). Раздел exit3 (правило энергии у Stir 3 без силы) стал разделом exit — то же правило под силой Stir 1; удалены bg3 (фон у
//   волн Stir 3) и snap (центры волн Stir 3 на вершинах при целой скорости) — они имели смысл только для волн
// 5.07-exp: «груши по требованию» (JAM, поле s2j полосы отладки, умолчание страницы 1): при фоне амплитуда и зона груш умножаются на множитель
//   зажатости нити gJ. Все прежние разделы написаны про груши, которые действуют всегда, и сверяют силу груш с полным перебором при полной
//   амплитуде, поэтому в собственной конфигурации теста (глобальная настройка ниже, restore() и pageDef — умолчания страницы) стоит s2j = 0:
//   они по-прежнему проверяют саму силу груш. Настоящие умолчания страницы (s2j = 1) сверяет раздел cfg, само правило — раздел jam
// Sections (S3_ONLY=matrix,clicks,stopped,toggle,release,cancel,first,count,cfg,thick,error,newknot,resample,auto,loose,force,equiv,lost,bgdef,laps,exit,shadow,norest,grab,autocap,replan,pairs,thicknow,order,overp,status2,nogain,flip,probe,jam — choose;
//   S3_KNOTS=trefoil,figure8,rand30 and S3_SETS=1,2,12 narrow the matrix; S3_SAMPLE=<steps between reference samples>):
//   matrix   — every non-empty subset of {1,2} on the trefoil, the figure-eight and a random 30-crossing knot: Physics to rest →
//              a Stir round with that subset → P to rest. Knot type (reference invariant of lab.js + det of the page), reference
//              clearance against the engine's forbidden distance at samples during the round and against the nominal one at the
//              end, edge lengths, rest with a sane energy, no force / multipliers left, both buttons unlit
//   clicks   — the buttons: a click with nothing running starts a round with that method alone; a click on #stir1 is Stir 1 alone
//              (stand compatibility); the buttons are always in place: disabled without a thread and before the first Physics, enabled
//              during P, during a round and after it (5.03-exp; before that they were hidden and a click during P was ignored); 5.07-exp:
//              exactly two buttons, no Stir 3
//   stopped  — a round started from a P stopped by the user in the middle of the swelling (the buttons are visible there too): the thread
//              swells on under the drive, the round and the P after it end as usual
//   toggle   — methods switched on and off in the middle of a round: objects appear / vanish at once, force and multipliers follow
//              from the next step; a method lit on the way gets its own laps (5.03-exp: the round lasts until every lit method is done)
//   release  — the last lit method released: the effects are gone and Physics goes on to rest (note 'released'), no automatic round
//   cancel   — Stop during the round: 'S cancelled', nothing lit, no force, then an ordinary P
//   first    — the first frame after the click (deferred start, as in the browser): toggling, releasing and Stop before the round state exists
//   count    — a count parameter changed mid-round re-creates that method's objects (the other method's objects stay); other parameters act from the next step
//   cfg      — guards of the debug parameters (NaN, out of range) through the hook and through the input fields
//   thick    — Thick. changed during a round with pears
//   error    — an engine failure during a round with the window and pears: S is taken off whole, buttons unlit and visible
//   newknot  — a new knot and Clear during a round
//   resample — the vertices replaced behind the engine during a round (N doubles): no stale arrays, the round goes on
//   auto     — a det-1 tangle (descending diagram, as in test/unknot.js), P cut short by a step cap so that it stays tangled:
//              automatic rounds start with the same set of methods; no automatic round after a release or a cancel
//   loose    — the knot comes loose during the round (early exit): buttons unlit, no force
//   force    — the force the page gives the engine (pair list, per-vertex reach, rebuilds as the pears move) against a brute-force O(N²) sum of the
//              specification's formula over ALL pairs, at samples during rounds (several widths, speeds, zone growths, with and without Stir 1, Stir 1 alone);
//              the stiffness multipliers of the Stir 1 window against a direct evaluation of M^min(1, Σ bells)
//   lost     — the engine backs the external force off to zero (simulated: the step reports extScale 0): the page counts such steps, shows the
//              marker in the S status and says so in the P note (it does not cure it — see the report)
//   equiv    — Stir 1+2 with A = 0, Z = 0 gives exactly the standard self-repulsion of Stir 1; with Z = 0 the pear term adds linearly: F(bg=1, A) = F(std) + A·F(bg=0, A=1)
//   bgdef    — the page defaults: Stir 2 alone runs on the standard self-repulsion (field bg = 1): the force equals the brute-force sum with the
//              background, the round and the P after it end as usual; with bg = 0 only the pears push
//   laps     — length of a round: a possibly trivial knot gets SREP.laps laps of the Stir 1 window and s2l laps of the pears (the round lasts
//              until every lit method has made its laps); any other knot gets one lap
//   exit     — (5.07-exp, бывший exit3) правило энергии: раунд Stir 1 на запутанном тривиальном узле кончается раньше своих обходов, когда Ê под
//              силой ниже max(SREP.exitE, exitFrac·Ê покоя) — «loosened the knot» (правило «тени» выключено)
//   shadow, norest, grab, autocap, replan, pairs, thicknow, order, overp, status2, nogain, flip, probe — см. комментарии в разделах
//   jam      — (5.07-exp) груши по требованию при s2j = 1: плотность близких пар ρ против полного перебора, множитель gJ по порогам JAM, сила
//              следующего шага против полного перебора с амплитудой A·gJ (и зоной Z·gJ), «pears idle» в статусе, без фона правила нет,
//              переключение s2j и JAM.on на ходу, счётчики jamN / jamIdle сводки, тип узла и зазор в конце
(async ()=>{
  const H=global.__H; window.__noAutoSave=true; window.__noWorkers=true; const env=process.env;
  const out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old'), node:process.version}; const checks={};
  if(out.engine!=='rod') return Object.assign(out, {skipped:'rod engine only'});
  const path=global.__require('path'); const lab=global.__require(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js'));
  const only=(env.S3_ONLY||'matrix,clicks,stopped,toggle,release,cancel,first,count,cfg,thick,error,newknot,resample,auto,loose,force,equiv,lost,bgdef,laps,exit,shadow,norest,grab,autocap,replan,pairs,thicknow,order,overp,status2,nogain,flip,probe,jam').split(',');
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } };
  const flat=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const per=vs=>{ let t=0; for(let i=0;i<vs.length;i++) t+=vs[i].distanceTo(vs[(i+1)%vs.length]); return t; };
  const sNom=()=>3*thickCoef*(per(verts)/UNIT_DIV)*_thickFit;                       // запретное расстояние, заданное ползунком (независимо от страницы)
  const clearNow=()=>+lab.clearance(flat(verts), sNom()).clear.toFixed(6);
  const runEnd=(bud)=>{ let k=0; while(H.running() && k<bud){ H.step(20); k+=20; } return k; };
  const status=()=>H.dbg().status, D=()=>window.__stirDbg();
  const rknot=(n, seed)=>seeded(seed, ()=>{ let t=0; do{ randomKnot(n); }while(isUnknot && t++<30); });
  const fresh=(prep, ms, thick)=>{ H.el('clear').onclick(); if(H.running()) H.play(); H.setSlider('thick', thick); prep(); H.set({ms}); };
  const toRest=(prep, ms, thick, seed)=>{ fresh(prep, ms, thick); seeded(seed||7, ()=>H.play()); runEnd(400000); return !H.running(); };
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const lits=()=>D().buttons.map(b=>(b.on && b.pressed==='true')? 1 : (!b.on && b.pressed==='false')? 0 : 9).join('');   // 9 — класс и aria-pressed разошлись
  const hid=()=>D().buttons.map(b=>(b.hidden || b.disabled)? 1 : 0).join('');   // 5.03-exp: кнопки не прячутся — недоступная погашена (disabled); 1 — недоступна
  const pageDefRaw=window.__stirCfg();   // умолчания страницы (их сверяет раздел cfg)
  const pageDef=Object.assign({}, pageDefRaw, {s2j:0});   // 5.07-exp: «умолчания» разделов — с выключенными грушами по требованию (груши действуют всегда, как до 5.07-exp; правило — раздел jam)
  window.__stirCfg({s2b:0, s2z:2, s2l:SREP.laps, s2j:0});   // основная матрица: груши без фона (фон — только от Stir 1), зона 2, обходов у обоих методов как у Stir 1
  const cfg0=window.__stirCfg(), srep0=Object.assign({}, SREP), sw0=Object.assign({}, SWAVE);
  const restore=()=>{ window.__stirCfg(cfg0); Object.assign(SREP, srep0); Object.assign(SWAVE, sw0); window.__stirAutoPending=null; };
  const forceMax=()=>{ if(!_rodExt) return null; let m=0; for(let i=0;i<_rodExt.length;i++){ const a=Math.abs(_rodExt[i]); if(!(a<=m)) m=a; } return m; };   // NaN поднимается наверх
  const mulRange=()=>{ if(!_rodMul) return null; let lo=Infinity, hi=-Infinity; for(let i=0;i<_rodMul.length;i++){ const a=_rodMul[i]; if(!(a>=lo)) lo=a; if(!(a<=hi)) hi=a; } return [lo, hi]; };
  const unknot=(target)=>{   // нисходящая диаграмма на случайной волнистой кривой — заведомо тривиальный узел (как в test/unknot.js)
    let s=4711; const rnd=()=>{ s=(Math.imul(s,1103515245)+12345)&0x7fffffff; return s/0x7fffffff; };
    const wig=(K)=>{ const A=[], B=[]; for(let k=1;k<=K;k++){ const w=0.8/Math.pow(k,0.55); A.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); B.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); }
      const M=900, pts=[]; for(let i=0;i<M;i++){ const t=2*Math.PI*i/M; let x=Math.cos(t), y=Math.sin(t); for(let k=1;k<=K;k++){ x+=A[k-1][0]*Math.cos(k*t+A[k-1][1]); y+=B[k-1][0]*Math.cos(k*t+B[k-1][1]); } pts.push({x,y}); } return pts; };
    let best=null; for(let K=3;K<=12;K++){ s=4711; raw=fitToCanvas(wig(K), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, true); const nc=crossings.length; if(!best || Math.abs(nc-target)<Math.abs(best.nc-target)) best={K, nc}; }
    s=4711; raw=fitToCanvas(wig(best.K), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, false);
    for(const c of crossings){ c.over=(c.sA<c.sB)? 'A':'B'; c.pending=false; } updateCrossInfo(); updateKnotType(); return {K:best.K, nc:crossings.length, det:knotDet, isUnknot}; };

  // один раунд из покоя: набор назначается люком, шаги по одному, эталонные замеры каждые SAMP шагов; потом P до покоя
  function round(setArr, opt){ opt=opt||{};
    const has=k=>setArr.indexOf(k)>=0, C=window.__stirCfg(), SAMP=+(env.S3_SAMPLE||(N>400? 400 : 200));
    const x0=flat(verts), inv0=lab.knotInvariant(x0), len0=per(verts), r={set:setArr.join('+'), N, det:knotDet, E0:+normE().toFixed(4)};
    r.before={hid:hid(), lit:lits()};
    const t0=Date.now(); window.__stirSet(setArr); const armed=window.__stirSet(); const ret=window.__knotStir(1);
    const d1=D(); r.start={armed, lit:d1.lit, btn:lits(), hid:hid(), w1:d1.sw? d1.sw.w1.length : -1, pears:d1.sw? d1.sw.pears.length : -1, w3:d1.sw? d1.sw.w3 : null, ext:d1.ext, mul:d1.mul, vg:d1.sw? d1.sw.vg : null, maxSteps:d1.sw? d1.sw.maxSteps : null, status:status().slice(0,140)};
    const vgExp=Math.min(has(1)? SWAVE.speed : Infinity, has(2)? C.s2v : Infinity), lapsExp=(_stir && _stir.det===1)? SREP.laps : 1;
    let k=1, Emax=0, clearMin=Infinity, edgeMax=0, invBad=0, fBad=0, mBad=0, drvBad=0, fMax=0, mHi=0, samples=0, litBad=0;
    const sample=()=>{ const x=flat(verts); const c=lab.clearance(x, _rod.sEff).clear; if(c<clearMin) clearMin=c; const e=lab.edgeStats(x).maxRelErr; if(e>edgeMax) edgeMax=e;
      const inv=lab.knotInvariant(x); if(!inv.ok || !lab.sameKnotInvariant(inv0, inv)) invBad++; samples++; };
    while(_stir){ window.__knotStir(1); k++;
      if(_stir){ if(_ePrev>Emax) Emax=_ePrev;
        if(_rodInfo && !!_rodInfo.driven!==(has(1)||has(2))) drvBad++;              // ведомая фаза ядра — ровно когда есть сила (Stir 1 или Stir 2)
        const f=forceMax(); if(f!==null){ if(!(f>=0 && f<Infinity)) fBad++; else if(f>fMax) fMax=f; } if((f!==null)!==(has(1)||has(2))) fBad++;
        const mr=mulRange(); if(mr){ if(!(mr[0]>=1 && mr[1]<=1e6)) mBad++; if(mr[1]>mHi) mHi=mr[1]; } if((mr!==null)!==has(1)) mBad++;   // множители жёсткости — только у окна Stir 1
        if(k%50===0 && (lits()!==[1,2].map(q=>has(q)?1:0).join('') || hid()!=='00')) litBad++;
        if(k%SAMP===0) sample(); } }
    const sw=_dbgStir && _dbgStir.sw, dE=D();
    r.S={steps:sw&&sw.steps, laps:sw&&sw.laps, loose:sw&&sw.loose, stalled:sw&&sw.stalled, rej:sw&&sw.rej, extLow:sw&&sw.extLow, extZero:sw&&sw.extZero, extMin:sw&&sw.extMin, on:sw&&sw.on, methods:sw&&sw.methods, litEnd:sw&&sw.lit, pairs:sw&&sw.pairs, builds:sw&&sw.builds, ms:Date.now()-t0,
      Emax:+Emax.toFixed(2), ES:+normE().toFixed(4), clearMin:+clearMin.toFixed(6), edgeMax:+edgeMax.toExponential(2), samples, invBad, fBad, mBad, drvBad, litBad, fMax:+fMax.toExponential(2), mulMax:+mHi.toFixed(1)};
    r.afterS={running:H.running(), ext:dE.ext, mul:dE.mul, lit:dE.lit, last:dE.last, btn:lits(), hid:hid(), sw:dE.sw===null, rodExt:_rodExt===null, rodMul:_rodMul===null, stiffMul:window.__knotRod().stiffMul};
    H.step(1); r.afterS.driven=!!(_rodInfo && _rodInfo.driven); const t1=Date.now(); const pk=runEnd(400000);
    const x1=flat(verts), inv1=lab.knotInvariant(x1), es1=lab.edgeStats(x1), kr=window.__knotRod();
    r.P={steps:stepCounter, ms:Date.now()-t1, running:H.running(), E1:+normE().toFixed(4), reason:kr.endReason, det3d:_detRobust(3), invOk:!!inv1.ok && lab.sameKnotInvariant(inv0, inv1), clear:clearNow(), edge:+es1.maxRelErr.toExponential(2), lenRel:+Math.abs(per(verts)/len0-1).toExponential(2),
      btn:lits(), hid:hid(), ext:_rodExt===null && _rodMul===null && !kr.stiffMul && !(kr.info && kr.info.driven), status:status().slice(0,190)};
    const litStr=[1,2].map(q=>has(q)?1:0).join('');
    r.okStart=ret.started!==false && eq(armed, setArr) && eq(r.start.lit, setArr) && r.start.btn===litStr && r.start.hid==='00' && r.start.w1===(has(1)? 1 : 0) && r.start.pears===(has(2)? C.s2n : 0) && r.start.w3===undefined &&   // 5.07-exp: волн Stir 3 в раунде нет
      r.start.ext===(has(1)||has(2)) && r.start.mul===has(1) && Math.abs(r.start.vg-vgExp)<1e-12 && r.start.maxSteps===Math.round(lapsExp*r.N/vgExp)+1 && r.start.status.indexOf('S (Stir '+setArr.join('+')+': ')===0;
    r.okRound=!!sw && eq(sw.methods, setArr) && eq(sw.lit, setArr) && sw.steps>0 && sw.steps<=r.start.maxSteps && r.S.invBad===0 && r.S.fBad===0 && r.S.mBad===0 && r.S.drvBad===0 && r.S.litBad===0 && (r.S.samples===0 || (r.S.clearMin>=0.999 && edgeMax<1e-4));
    r.okAfter=r.afterS.running && !r.afterS.ext && !r.afterS.mul && r.afterS.rodExt && r.afterS.rodMul && !r.afterS.stiffMul && !r.afterS.driven && r.afterS.lit.length===0 && eq(r.afterS.last, setArr) && r.afterS.btn==='00' && r.afterS.hid==='00' && r.afterS.sw;
    r.okRest=!r.P.running && /^P done \(round \d+ after S\)/.test(r.P.status) && r.P.status.indexOf('(Stir '+setArr.join('+')+')')>0 && r.P.reason==='equilibrium' && r.P.det3d===r.det && r.P.invOk && r.P.clear>=0.999 && es1.maxRelErr<1e-4 && r.P.lenRel<1e-6 &&
      isFinite(r.P.E1) && r.P.E1>=(r.det===1? 0.999 : 4-1e-6) && r.P.E1<=2*r.E0+1 && r.P.btn==='00' && r.P.hid==='00' && r.P.ext;
    r.ok=r.okStart && r.okRound && r.okAfter && r.okRest; return r; }

  const KN={ trefoil:{prep:()=>H.clickPreset('trefoil'), thick:5}, figure8:{prep:()=>H.clickPreset('figure8'), thick:5}, rand30:{prep:()=>rknot(30, 4343), thick:3} };

  if(only.includes('matrix')){ out.matrix={}; const sets=(env.S3_SETS||'1,2,12').split(',').map(s=>s.split('').map(Number)); let all=true;
    for(const kn of (env.S3_KNOTS||'trefoil,figure8,rand30').split(',')){ const d=KN[kn]; if(!d) continue; out.matrix[kn]={};
      for(const set of sets){ const t0=Date.now(); const rested=toRest(d.prep, 1, d.thick, 100+set.reduce((a,b)=>a*4+b,0)); const r=seeded(1000+set.reduce((a,b)=>a*4+b,0), ()=>round(set)); r.rested=rested; r.msAll=Date.now()-t0; if(!rested) r.ok=false;
        out.matrix[kn][set.join('')]=r; if(!r.ok) all=false; console.error(kn, set.join('+'), r.ok? 'ok' : 'FAIL', JSON.stringify({N:r.N, E0:r.E0, S:r.S, P:r.P, okStart:r.okStart, okRound:r.okRound, okAfter:r.okAfter, okRest:r.okRest}).slice(0,900)); } }
    out.matrixForce={cases:0, extLowCases:0, extZeroCases:0, extMinAll:1, rejMax:0}; for(const kn in out.matrix) for(const k in out.matrix[kn]){ const S=out.matrix[kn][k].S, m=out.matrixForce; m.cases++; if(S.extLow>0) m.extLowCases++; if(S.extZero>0) m.extZeroCases++; if(S.extMin<m.extMinAll) m.extMinAll=S.extMin; if(S.rej>m.rejMax) m.rejMax=S.rej; }   // справочно: убавляло ли ядро силу в раундах матрицы
    checks.matrix=all; }

  if(only.includes('clicks')){ const c={}; fresh(KN.trefoil.prep, 1, 5); c.built={hid:hid(), lit:lits()};
    H.el('stir2').onclick(); c.noPhysicsYet={stir:!!_stir, running:H.running(), lit:lits(), status:status().slice(0,60)};   // узел построен, физика ещё не шла: кнопки скрыты, а нажатие (программное) запускает раунд от лифта — как и прежняя кнопка
    if(_stir){ H.play(); } if(H.running()) H.play();
    fresh(KN.trefoil.prep, 1, 5); seeded(3, ()=>H.play()); H.step(5); c.duringP={hid:hid(), lit:lits()}; runEnd(100000); c.afterP={hid:hid(), lit:lits(), status:status().slice(0,40)};   // нажатие во время P — раздел overp
    seeded(31, ()=>H.el('stir2').onclick()); c.click2={stir:!!_stir, mode:_stir&&_stir.mode, lit:D().lit, btn:lits(), hid:hid(), pears:D().sw? D().sw.pears.length : -1, w1:D().sw? D().sw.w1.length : -1, ext:D().ext, mul:D().mul, play:H.el('play').textContent, status:status().slice(0,80)};   // 5.07-exp: нажатие при покое — Stir 2 (прежде — Stir 3)
    while(_stir) window.__knotStir(50); c.round2={methods:_dbgStir.sw.methods, steps:_dbgStir.sw.steps, hid:hid(), lit:lits()}; runEnd(100000); c.end2={status:status().slice(0,160), hid:hid(), lit:lits(), det:_detRobust(3)};
    seeded(32, ()=>H.el('stir1').onclick()); c.click1={lit:D().lit, btn:lits(), w1:D().sw? D().sw.w1.length : -1, pears:D().sw? D().sw.pears.length : -1, w3:D().sw? D().sw.w3 : null, round:_spRound}; while(_stir) window.__knotStir(50); runEnd(100000);
    c.end1={status:status().slice(0,170), methods:_dbgStir.sw.methods, steps:_dbgStir.sw.steps, expect:Math.round(N/SWAVE.speed)+1};
    c.two={ids:STIR_IDS.slice(), dbg:D().buttons.map(b=>b.id), setOf3:(()=>{ window.__stirSet([3]); const a=window.__stirSet(), ra=_stirArm; window.__stirSet([1,3]); const b=window.__stirSet(), rb=_stirArm; window.__stirSet([]); return [a, b, ra, rb, stirMask([1,2,3,4,0])]; })(), list:stirList(7)};   // 5.07-exp: кнопок две, третьего бита у набора нет
    out.clicks=c;
    checks.clicks=c.built.hid==='11' && c.built.lit==='00' && c.duringP.hid==='00' && c.duringP.lit==='00' && c.afterP.hid==='00' && c.afterP.lit==='00' && /^P done/.test(c.afterP.status) &&
      c.click2.stir && eq(c.click2.lit,[2]) && c.click2.btn==='01' && c.click2.hid==='00' && c.click2.pears===cfg0.s2n && c.click2.w1===0 && c.click2.ext && !c.click2.mul && c.click2.play==='Stop' && /^S \(Stir 2: 4 pears\) · round 1/.test(c.click2.status) &&
      eq(c.round2.methods,[2]) && c.round2.hid==='00' && c.round2.lit==='00' && /^P done \(round 1 after S\).*S: pears ×4 \(Stir 2\) done \(\d+ steps\)/.test(c.end2.status) && c.end2.hid==='00' && c.end2.det===3 &&
      eq(c.click1.lit,[1]) && c.click1.btn==='10' && c.click1.w1===1 && c.click1.pears===0 && c.click1.w3===undefined && c.click1.round===2 && eq(c.end1.methods,[1]) && c.end1.steps<=c.end1.expect && /^P done \(round 2 after S\).*S: stiff waves ×1 \+ self-repulsion \(Stir 1\) done/.test(c.end1.status) &&
      eq(c.two.ids,['stir1','stir2']) && eq(c.two.dbg,['stir1','stir2']) && eq(c.two.setOf3[0],[]) && eq(c.two.setOf3[1],[1]) && c.two.setOf3[2]===0 && c.two.setOf3[3]===1 && c.two.setOf3[4]===3 && eq(c.two.list,[1,2]); }   // сам набор _stirArm, а не только его показ: скрытого третьего бита нет (разбор 5.07-exp: __stirSet([3]) запускал раунд без методов)

  if(only.includes('stopped')){ const s={}; fresh(()=>rknot(12, 4242), 1, 6); seeded(12, ()=>H.play()); H.step(3); s.mid={infl:+_inflate.toFixed(4), running:H.running(), hid:hid()}; H.play();   // Stop посреди набухания
    const inv0=lab.knotInvariant(flat(verts)); s.stoppedAt={running:H.running(), play:H.el('play').textContent, hid:hid(), lit:lits(), status:status().slice(0,60)};
    seeded(13, ()=>{ H.el('stir2').onclick(); s.start={stir:!!_stir, lit:D().lit, btn:lits(), hid:hid(), infl:+_inflate.toFixed(4), round:D().round}; H.el('stir1').onclick();
      let k=0, cmin=Infinity, inflMin=1, inflEnd=0; while(_stir){ window.__knotStir(1); k++; if(_stir){ if(_inflate<inflMin) inflMin=_inflate; inflEnd=_inflate; if(k%200===0){ const c=lab.clearance(flat(verts), _rod.sEff).clear; if(c<cmin) cmin=c; } } } s.S={steps:k, clearMin:+cmin.toFixed(6), inflMin:+inflMin.toFixed(4), inflEnd:+inflEnd.toFixed(4), methods:_dbgStir.sw.methods, rej:_dbgStir.sw.rej}; });
    runEnd(200000); const inv1=lab.knotInvariant(flat(verts)); s.end={status:status().slice(0,200), det:[knotDet, _detRobust(3)], invOk:inv1.ok && lab.sameKnotInvariant(inv0, inv1), clear:clearNow(), thickFit:+_thickFit.toFixed(4), reason:window.__knotRod().endReason, lit:lits(), hid:hid()};
    out.stopped=s;
    checks.stopped=s.mid.infl<1 && s.mid.running && s.mid.hid==='00' && !s.stoppedAt.running && s.stoppedAt.play==='Resume' && s.stoppedAt.hid==='00' && s.stoppedAt.lit==='00' && s.start.stir && eq(s.start.lit,[2]) && s.start.btn==='01' && s.start.hid==='00' && s.start.round===1 &&
      eq(s.S.methods,[1,2]) && s.S.clearMin>=0.999 && /^P done \(round 1 after S\)/.test(s.end.status) && /\(Stir 1\+2\) done/.test(s.end.status) && s.end.det[0]===s.end.det[1] && s.end.invOk && s.end.clear>=0.999 && s.end.lit==='00' && s.end.hid==='00'; }

  if(only.includes('toggle')){ const t={}; toRest(KN.trefoil.prep, 1, 5, 21); const inv0=lab.knotInvariant(flat(verts)); const E0=normE();   // 5.07-exp: оба метода гасятся и зажигаются на ходу (прежде — с участием Stir 3)
    seeded(41, ()=>{ H.el('stir1').onclick(); const ms0=D().sw.maxSteps, tr0=D().sw.travel; window.__knotStir(150);
      t.a={lit:D().lit, w1:D().sw.w1.length, pears:D().sw.pears.length, ext:D().ext, mul:D().mul, kind:D().kind, driven:!!_rodInfo.driven};
      H.el('stir2').onclick(); const p1=D().sw.pears.map(q=>q.c); t.b={lit:D().lit, btn:lits(), pears:p1.length, kind:D().kind, ext:D().ext, fMaxNow:forceMax(), status:status().slice(0,90)}; window.__knotStir(1); t.b.driven=!!_rodInfo.driven; t.b.pairs=D().pairs; window.__knotStir(150);
      H.el('stir1').onclick(); t.c={lit:D().lit, btn:lits(), w1:D().sw.w1.length, mul:D().mul, rodMul:_rodMul===null, stiff:window.__knotRod().stiffMul, kind:D().kind, ext:D().ext}; window.__knotStir(150);
      H.el('stir1').onclick(); const w1a=D().sw.w1.map(q=>q.c); t.d={lit:D().lit, btn:lits(), w1:w1a.length, mul:D().mul, mulRange:mulRange(), dirs:D().sw.w1.map(q=>q.dir), kind:D().kind, status:status().slice(0,90)}; window.__knotStir(150);   // окно Stir 1 зажжено снова: множители возвращаются сразу
      H.el('stir2').onclick(); t.e={lit:D().lit, btn:lits(), pears:D().sw.pears.length, ext:D().ext, rodExt:_rodExt===null, kind:D().kind}; window.__knotStir(1); t.e.driven=!!_rodInfo.driven; t.e.mul=D().mul; window.__knotStir(150);   // груши погашены: остаётся окно под стандартным самоотталкиванием
      H.el('stir2').onclick(); const p2=D().sw.pears.map(q=>q.c); t.f={lit:D().lit, pears:p2.length, freshStarts:!eq(p1,p2), ext:D().ext, kind:D().kind}; window.__knotStir(1); t.f.driven=!!_rodInfo.driven;
      H.el('stir1').onclick(); H.el('stir1').onclick(); const w1b=D().sw.w1.map(q=>q.c); t.g={lit:D().lit, w1:w1b.length, freshStarts:!eq(w1a,w1b)};
      t.count={N, maxSteps0:ms0, maxSteps:D().sw.maxSteps, travel0:tr0, travel:D().sw.travel, i:D().sw.i, gone:+D().sw.gone.toFixed(6), vg:D().sw.vg, lead:D().sw.lead, done:D().sw.done.slice(), set0:D().sw.set0, used:D().sw.used};
      let cmin=Infinity, k=0; while(_stir){ window.__knotStir(1); k++; if(_stir && k%200===0){ const c=lab.clearance(flat(verts), _rod.sEff).clear; if(c<cmin) cmin=c; } } t.clearMin=isFinite(cmin)? +cmin.toFixed(6) : null; });
    const sw=_dbgStir.sw; t.sum={steps:sw.steps, methods:sw.methods, lit:sw.lit, on:sw.on, rej:sw.rej, set0:sw.set0, lapsBy:sw.lapsBy, lead:sw.lead}; runEnd(100000); const inv1=lab.knotInvariant(flat(verts));
    t.end={status:status().slice(0,190), E:[+E0.toFixed(4), +normE().toFixed(4)], det:_detRobust(3), invOk:inv1.ok && lab.sameKnotInvariant(inv0, inv1), clear:clearNow(), btn:lits(), reason:window.__knotRod().endReason};
    out.toggle=t;
    checks.toggle=eq(t.a.lit,[1]) && t.a.w1===1 && t.a.pears===0 && t.a.ext && t.a.mul && t.a.kind===1 && t.a.driven &&
      eq(t.b.lit,[1,2]) && t.b.btn==='11' && t.b.pears===cfg0.s2n && t.b.kind===3 && t.b.ext && t.b.fMaxNow>0 && isFinite(t.b.fMaxNow) && t.b.driven && /^S \(Stir 1\+2: /.test(t.b.status) &&
      eq(t.c.lit,[2]) && t.c.btn==='01' && t.c.w1===0 && !t.c.mul && t.c.rodMul && !t.c.stiff && t.c.kind===2 && t.c.ext &&
      eq(t.d.lit,[1,2]) && t.d.btn==='11' && t.d.w1===1 && t.d.mul && t.d.mulRange[0]>=1 && t.d.mulRange[1]<=SWAVE.M*(1+1e-9) && t.d.mulRange[1]>0.5*SWAVE.M && t.d.dirs.every(q=>q===1||q===-1) && t.d.kind===3 && /^S \(Stir 1\+2: /.test(t.d.status) &&
      eq(t.e.lit,[1]) && t.e.btn==='10' && t.e.pears===0 && t.e.ext && !t.e.rodExt && t.e.kind===1 && t.e.driven && t.e.mul &&
      eq(t.f.lit,[1,2]) && t.f.pears===cfg0.s2n && t.f.freshStarts && t.f.ext && t.f.kind===3 && t.f.driven && eq(t.g.lit,[1,2]) && t.g.w1===1 && t.g.freshStarts &&
      t.count.lead===1 && t.count.vg===SWAVE.speed && Math.abs(t.count.travel-t.count.N)<1e-9 && t.count.done[0]===0 && t.count.done[1]>0 && t.count.done[1]<1 && t.count.gone===0 && t.count.maxSteps===t.count.i+Math.round(t.count.N/SWAVE.speed)+1 && eq(t.count.set0,[1]) && eq(t.count.used,[1,2]) &&   // 5.03-exp: горят Stir 2 (зажжён шаг назад) и Stir 1 (только что): ведёт Stir 1 — ему осталось дольше; путь зажжённого заново метода считается с нуля
      Math.abs(t.sum.steps-(t.count.i+Math.round(t.count.N/SWAVE.speed)))<=1 && t.sum.lapsBy[0]>=0.999 && t.sum.lapsBy[0]<1.01 && t.sum.lapsBy[1]>=0.999 && t.sum.lapsBy.length===2 && eq(t.sum.methods,[1,2]) && eq(t.sum.lit,[1,2]) && eq(t.sum.set0,[1]) &&
      t.sum.on.length===2 && t.sum.on[0]===t.sum.steps-150 && t.sum.on[1]===t.sum.steps-301 && (t.clearMin===null || t.clearMin>=0.999) &&   // раунд длится, пока свой обход не сделает каждый горящий метод; шаги под методом: Stir 1 погашен на 150 шагов, Stir 2 — на первые 150 и ещё 151
      /^P done \(round 1 after S\).*\(Stir 1\+2\) done/.test(t.end.status) && t.end.det===3 && t.end.invOk && t.end.clear>=0.999 && t.end.btn==='00' && t.end.reason==='equilibrium'; }

  if(only.includes('release')){ const r={}; toRest(KN.figure8.prep, 1, 5, 22); const E0=normE();
    seeded(42, ()=>{ H.el('stir2').onclick(); window.__knotStir(120); r.mid={lit:D().lit, ext:D().ext, running:H.running()}; H.el('stir2').onclick(); });   // отпущен последний зажжённый метод
    r.after={stir:!!_stir, sw:D().sw===null, running:H.running(), lit:lits(), hid:hid(), ext:D().ext, mul:D().mul, noAuto:D().noAuto, round:D().round, last:D().last, sum:_dbgStir && _dbgStir.sw? {steps:_dbgStir.sw.steps, methods:_dbgStir.sw.methods, lit:_dbgStir.sw.lit, released:_dbgStir.sw.released} : null, status:runStatus().slice(0,60)};
    H.step(1); r.after.driven=!!(_rodInfo && _rodInfo.driven); runEnd(100000);
    r.end={status:status().slice(0,170), E:[+E0.toFixed(4), +normE().toFixed(4)], det:_detRobust(3), clear:clearNow(), hid:hid(), lit:lits(), pending:!!window.__stirAutoPending};
    window.__stirSet([1,2]); window.__knotStir(60); const mid2={lit:D().lit}; window.__stirSet([]);   // то же люком: [] — отпустить все
    r.hook={mid:mid2.lit, stir:!!_stir, running:H.running(), noAuto:D().noAuto, methods:_dbgStir.sw.methods, steps:_dbgStir.sw.steps, ext:D().ext, mul:D().mul}; runEnd(100000); r.hook.status=status().slice(0,170); r.hook.det=_detRobust(3);
    out.release=r;
    checks.release=eq(r.mid.lit,[2]) && r.mid.ext && !r.after.stir && r.after.sw && r.after.running && r.after.lit==='00' && r.after.hid==='00' && !r.after.ext && !r.after.mul && r.after.noAuto && r.after.round===1 && r.after.last.length===0 && !r.after.driven &&
      r.after.sum && r.after.sum.steps===120 && eq(r.after.sum.methods,[2]) && r.after.sum.lit.length===0 && r.after.sum.released && /^P \(Physics\) · round 1 after S/.test(r.after.status) &&
      /^P done \(round 1 after S\).*S: pears ×4 \(Stir 2\) released \(120 steps\)/.test(r.end.status) && r.end.det===5 && r.end.clear>=0.999 && r.end.hid==='00' && r.end.lit==='00' && !r.end.pending &&
      eq(r.hook.mid,[1,2]) && !r.hook.stir && r.hook.running && r.hook.noAuto && eq(r.hook.methods,[1,2]) && r.hook.steps===60 && !r.hook.ext && !r.hook.mul && /^P done \(round 2 after S\).*\(Stir 1\+2\) released \(60 steps\)/.test(r.hook.status) && r.hook.det===5; }

  if(only.includes('cancel')){ const c={}; toRest(KN.trefoil.prep, 1, 5, 23); const E0=normE();
    seeded(43, ()=>{ window.__stirSet([1,2]); window.__knotStir(90); }); c.mid={lit:D().lit, btn:lits(), ext:D().ext, mul:D().mul, running:H.running(), round:D().round};
    H.play();   // Play/Stop во время раунда — отмена
    c.after={stir:!!_stir, sw:D().sw===null, running:H.running(), lit:lits(), hid:hid(), ext:D().ext, mul:D().mul, rodExt:_rodExt===null, rodMul:_rodMul===null, stiff:window.__knotRod().stiffMul, noAuto:D().noAuto, round:D().round, armed:D().armed, play:H.el('play').textContent, status:status()};
    H.play(); c.started=H.running(); H.step(1); c.driven=!!(_rodInfo && _rodInfo.driven); runEnd(100000); c.end={status:status().slice(0,90), E:[+E0.toFixed(4), +normE().toFixed(4)], det:_detRobust(3), clear:clearNow(), lit:lits(), hid:hid()};
    out.cancel=c;
    checks.cancel=eq(c.mid.lit,[1,2]) && c.mid.btn==='11' && c.mid.ext && c.mid.mul && c.mid.running && c.mid.round===1 && !c.after.stir && c.after.sw && !c.after.running && c.after.lit==='00' && c.after.hid==='00' && !c.after.ext && !c.after.mul && c.after.rodExt && c.after.rodMul && !c.after.stiff &&
      c.after.noAuto && c.after.round===0 && c.after.armed.length===0 && c.after.play==='Physics' && c.after.status==='S cancelled · Physics runs P from this shape' && c.started && !c.driven && /^P done/.test(c.end.status) && !/after S/.test(c.end.status) && c.end.det===3 && c.end.clear>=0.999 && c.end.lit==='00' && c.end.hid==='00'; }

  if(only.includes('first')){ const f={}; toRest(KN.trefoil.prep, 1, 5, 24);
    window.__noWorkers=false;   // как в браузере: старт раунда отложен на кадр (таймер 250 мс), состояния раунда ещё нет
    seeded(44, ()=>{ H.el('stir1').onclick(); f.a={mode:_stir&&_stir.mode, pending:!!_stirPending, sw:D().sw===null, lit:D().lit, btn:lits(), hid:hid(), status:status()};
      H.el('stir2').onclick(); f.b={lit:D().lit, btn:lits(), sw:D().sw===null, status:status()};
      H.el('stir1').onclick(); f.c={lit:D().lit, btn:lits(), mode:_stir&&_stir.mode, status:status()};
      window.__knotStir(1); f.d={mode:_stir&&_stir.mode, set0:D().sw.set0, w1:D().sw.w1.length, pears:D().sw.pears.length, vg:D().sw.vg, lit:D().lit, mul:D().mul, ext:D().ext}; });
    H.play(); f.cancelMid=status();   // отмена идущего раунда, дальше — первый кадр и Stop в нём
    seeded(45, ()=>H.el('stir2').onclick()); f.e={mode:_stir&&_stir.mode, lit:D().lit, round:D().round}; H.play(); f.stop={stir:!!_stir, pending:!!_stirPending, lit:lits(), hid:hid(), round:D().round, noAuto:D().noAuto, status:status()};
    const x46=flat(verts); seeded(46, ()=>{ H.el('stir1').onclick(); H.el('stir1').onclick(); });   // 5.03-exp: последний метод отпущен ещё до старта (двойной щелчок) — раунда не было: отмена, как кнопкой Stop (до 5.03 создавался пустой раунд в 0 шагов, считался раундом и запускал P)
    { const x=flat(verts); let dm=0; for(let i=0;i<x.length;i++) dm=Math.max(dm, Math.abs(x[i]-x46[i])); f.rel={stir:!!_stir, pending:!!_stirPending, running:H.running(), lit:lits(), hid:hid(), noAuto:D().noAuto, round:D().round, ext:D().ext, mul:D().mul, moved:dm, status:status().slice(0,170), det:_detRobust(3), pillRun:H.el('statusPill').classList.contains('run'), play:H.el('play').textContent}; }   // pillRun — плашка статуса не должна остаться в виде «идёт счёт» (разбор 5.03)
    window.__noWorkers=true; seeded(47, ()=>{ H.el('stir2').onclick(); const had=!!D().sw, i0=D().sw? D().sw.i : -1; H.el('stir2').onclick(); f.rel0={had, i0, stir:!!_stir, running:H.running(), round:D().round, noAuto:D().noAuto, lit:lits(), status:status().slice(0,60)}; }); window.__noWorkers=false;   // то же, когда раунд уже создан, но не сделал ни шага
    window.__noWorkers=true; out.first=f;
    checks.first=f.a.mode==='remap?' && f.a.pending && f.a.sw && eq(f.a.lit,[1]) && f.a.btn==='10' && f.a.hid==='00' && f.a.status==='S (Stir 1) · starting…' && eq(f.b.lit,[1,2]) && f.b.btn==='11' && f.b.sw && f.b.status==='S (Stir 1+2) · starting…' &&
      eq(f.c.lit,[2]) && f.c.btn==='01' && f.c.mode==='remap?' && f.c.status==='S (Stir 2) · starting…' && f.d.mode==='swave' && eq(f.d.set0,[2]) && f.d.w1===0 && f.d.pears===cfg0.s2n && f.d.vg===cfg0.s2v && eq(f.d.lit,[2]) && !f.d.mul && f.d.ext &&
      /^S cancelled/.test(f.cancelMid) && f.e.mode==='remap?' && eq(f.e.lit,[2]) && f.e.round===1 && !f.stop.stir && !f.stop.pending && f.stop.lit==='00' && f.stop.hid==='00' && f.stop.round===0 && f.stop.noAuto && /^S cancelled/.test(f.stop.status) &&
      !f.rel.stir && !f.rel.pending && !f.rel.running && f.rel.lit==='00' && f.rel.hid==='00' && f.rel.noAuto && f.rel.round===0 && !f.rel.ext && !f.rel.mul && f.rel.moved===0 && /^S cancelled/.test(f.rel.status) && f.rel.det===3 && f.rel.pillRun===false && f.rel.play==='Physics' &&
      f.rel0.had && f.rel0.i0===0 && !f.rel0.stir && !f.rel0.running && f.rel0.round===0 && f.rel0.noAuto && f.rel0.lit==='00' && /^S cancelled/.test(f.rel0.status); }

  if(only.includes('count')){ const c={}; toRest(KN.trefoil.prep, 1, 5, 25);   // 5.07-exp: число груш сменили при горящем Stir 1 — груши созданы заново, окно Stir 1 то же (прежде — волны Stir 3); поле s2n — то же, что люк
    seeded(47, ()=>{ window.__stirSet([1,2]); window.__knotStir(100); const p0=D().sw.pears.map(q=>q.c), w0=D().sw.w1.map(q=>q.c), mr0=mulRange();
      window.__stirCfg({s2n:7}); const p1=D().sw.pears.map(q=>q.c); c.pears={n0:p0.length, n1:p1.length, fresh:!eq(p0.slice(0,4), p1.slice(0,4)), w1same:eq(w0, D().sw.w1.map(q=>q.c)), mulSame:eq(mr0, mulRange()), status:status().slice(0,90)};
      window.__knotStir(40); const el=H.el('s2n'); el.value='5'; el.oninput();   // поле ввода: то же, что люк
      c.field={n1:D().sw.pears.length, cfg:window.__stirCfg().s2n, status:status().slice(0,70)}; window.__knotStir(40);
      window.__stirSet([2]); c.only2={lit:D().lit, w1:D().sw.w1.length, pears:D().sw.pears.length};   // дальше одни груши без фона: сила — только их
      const f0=forceMax(); window.__stirCfg({s2a:0, s2z:0}); const f1=forceMax(); window.__stirCfg({s2a:10}); const f10=forceMax(); window.__stirCfg({s2a:200}); const f2=forceMax(); window.__stirCfg({s2z:4}); c.force={a10z2:f0, a0z0:f1, a10z0:f10, a200z0:f2, a200z4:forceMax(), pairsZ4:D().pairs}; window.__stirCfg({s2z:0}); c.force.pairsZ0=D().pairs; window.__knotStir(1);   // без фона сила груш линейна по амплитуде: A = 200 против A = 10 — ровно в 20 раз
      const pp0=D().sw.pears[0].c, pd0=D().sw.pears[0].dir; window.__stirCfg({s2v:0.5}); window.__knotStir(1); c.pspeed={step:+((((D().sw.pears[0].c-pp0)*pd0)%N+N)%N).toFixed(6)};
      c.lapCount={vg:D().sw.vg, maxSteps:D().sw.maxSteps}; let k=0; while(_stir && k<60000){ window.__knotStir(50); k+=50; } });
    c.sum={steps:_dbgStir.sw.steps, cfg:_dbgStir.sw.cfg, rej:_dbgStir.sw.rej, methods:_dbgStir.sw.methods}; runEnd(100000); c.end={status:status().slice(0,170), det:_detRobust(3), clear:clearNow(), reason:window.__knotRod().endReason}; restore(); out.count=c;
    checks.count=c.pears.n0===4 && c.pears.n1===7 && c.pears.fresh && c.pears.w1same && c.pears.mulSame && /7 pears/.test(c.pears.status) && c.field.n1===5 && c.field.cfg===5 && /5 pears/.test(c.field.status) &&
      eq(c.only2.lit,[2]) && c.only2.w1===0 && c.only2.pears===5 && Math.abs(c.pspeed.step-0.5)<1e-9 &&
      c.force.a10z2>0 && c.force.a0z0===0 && c.force.a10z0>0 && Math.abs(c.force.a200z0/c.force.a10z0-20)<1e-9 && isFinite(c.force.a200z4) && c.force.a200z4>0 && c.force.pairsZ4>c.force.pairsZ0 && c.lapCount.vg===0.5 && c.sum.steps<=c.lapCount.maxSteps && c.sum.cfg.s2n===5 && c.sum.cfg.s3n===undefined && eq(c.sum.methods,[1,2]) &&
      /^P done \(round 1 after S\).*S: stiff waves ×1 \+ self-repulsion \+ pears ×5 \(Stir 1\+2\)/.test(c.end.status) && c.end.det===3 && c.end.clear>=0.999 && c.end.reason==='equilibrium'; }

  if(only.includes('cfg')){ const g={}; restore(); g.def=window.__stirCfg();   // 5.07-exp: полей Stir 3 нет — люк их не принимает (как любой чужой ключ)
    g.bad=window.__stirCfg({s2n:NaN, s2a:-5, s2z:99, s2w:'abc', s2v:0, s3n:5, s3a:100, s3w:0.2, s3v:1, s3l:3, s3b:1, bogus:5});
    g.frac=window.__stirCfg({s2n:5.6, s2l:'2'}); g.objs=[window.__stirCfg().bogus===undefined];
    const fld=(id, txt, ev)=>{ const el=H.el(id); el.value=txt; if(ev==='input') el.oninput(); else el.onchange(); return [window.__stirCfg()[id], el.value]; };
    restore(); g.fields={typed:fld('s2w','0.1','input'), typedEmpty:fld('s2w','','input'), changedBig:fld('s2w','7','change'), changedNeg:fld('s2a','-3','change'), changedTxt:fld('s2v','fast','change'), intRound:fld('s2n','2.4','change')};
    restore(); g.afterRestore=window.__stirCfg(); g.shown=['s2n','s2a','s2z','s2w','s2v','s2b','s2l','s2p','s2j'].map(id=>H.el(id).value); g.title=String(H.el('s2z').title||'').slice(0,40); g.minmax=[H.el('s2a').min, H.el('s2a').max, H.el('s2n').step, H.el('s2w').step];   // поля показывают действующие значения
    g.keys=Object.keys(STIRDBG); g.s3field=typeof H.el('s3n').oninput; { const src=__require('fs').readFileSync(__require('path').join(process.cwd(),'..',process.env.KNOT_PAGE||'index.html'),'utf8'); g.s3markup=(src.match(/id="(stir3|s3[a-z])"/g)||[]).length; }   // разметка: ни кнопки stir3, ни полей s3* (стенд создаёт элементы по требованию — читается сам файл страницы)   // у поля s3n страница не вешает обработчик — поля нет (стенд создаёт элементы по требованию, поэтому проверяется обработчик)
    out.cfg=g;
    g.page=pageDefRaw; g.guard=window.__stirCfg({s2b:7, s2l:0, s2p:3, s2j:3}); g.guardJ=[window.__stirCfg({s2j:-2}).s2j, window.__stirCfg({s2j:0.6}).s2j, window.__stirCfg({s2j:'x'}).s2j, window.__stirCfg({s2j:0.4}).s2j]; restore();   // s2j: пределы 0…1, целое; не число — прежнее значение
    { const src=__require('fs').readFileSync(__require('path').join(process.cwd(),'..',process.env.KNOT_PAGE||'index.html'),'utf8'); g.s2jMarkup=(src.match(/<label>J <input id="s2j" type="number"><\/label>/g)||[]).length; }   // 5.07-exp: поле J в полосе отладки
    g.titleJ=String(H.el('s2j').title||'').slice(0,40); g.minmaxJ=[H.el('s2j').min, H.el('s2j').max];
    checks.cfg=eq(g.page,{s2n:4,s2a:10,s2z:0,s2w:0.05,s2v:0.25,s2b:1,s2l:40,s2p:1,s2j:1}) && g.guard.s2b===1 && g.guard.s2l===1 && g.guard.s2p===1 && g.guard.s2j===1 && eq(g.guardJ,[0,1,1,0]) && eq(g.keys,['s2n','s2a','s2z','s2w','s2v','s2b','s2l','s2p','s2j']) && g.s3field!=='function' && g.s3markup===0 &&
      g.s2jMarkup===1 && /^Stir 2: pears on demand/.test(g.titleJ) && eq(g.minmaxJ,['0','1']) &&
      eq(g.def,{s2n:4,s2a:10,s2z:2,s2w:0.05,s2v:0.25,s2b:0,s2l:6,s2p:1,s2j:0}) && eq(g.bad,{s2n:4,s2a:0,s2z:8,s2w:0.05,s2v:0.01,s2b:0,s2l:6,s2p:1,s2j:0}) && g.frac.s2n===6 && g.frac.s2l===2 && g.objs[0] &&
      eq(g.fields.typed,[0.1,'0.1']) && eq(g.fields.typedEmpty,[0.1,'']) && eq(g.fields.changedBig,[0.5,'0.5']) && eq(g.fields.changedNeg,[0,'0']) && eq(g.fields.changedTxt,[0.25,'0.25']) && eq(g.fields.intRound,[2,'2']) &&
      eq(g.shown,['4','10','2','0.05','0.25','0','6','1','0']) && eq(g.afterRestore, g.def) && /^Stir 2: zone stretch Z/.test(g.title) && eq(g.minmax,['0','1000','1','0.01']); }   // 5.03-exp: шаг стрелок у дробных полей (0.01); подсказка Z говорит о растяжении мягкого ядра, а не о росте запретной зоны

  if(only.includes('thick')){ const t={}; toRest(KN.trefoil.prep, 1, 4, 26);
    seeded(48, ()=>{ window.__stirSet([1,2]); window.__knotStir(150); const s0=_rod.sTarget, b0=D().builds; H.setSlider('thick', 7); if(window.__physFlush) window.__physFlush();
      t.live={ratio:+(_rod.sTarget/s0).toFixed(4), stir:!!_stir, running:H.running(), rc:D().rc}; window.__knotStir(1); t.live.rebuilt=D().builds>b0; t.live.rcAfter=D().rc>0;
      let cmin=Infinity, k=0; while(_stir){ window.__knotStir(1); k++; if(_stir && k%200===0){ const c=lab.clearance(flat(verts), _rod.sEff).clear; if(c<cmin) cmin=c; } } t.clearMin=+cmin.toFixed(6); });
    runEnd(200000); t.end={status:status().slice(0,200), det:_detRobust(3), clear:clearNow(), thickFit:+_thickFit.toFixed(4), reason:window.__knotRod().endReason}; if(_physChgT) physChgCancel(); H.setSlider('thick', 5); out.thick=t;
    checks.thick=Math.abs(t.live.ratio-7/4)<1e-9 && t.live.stir && t.live.running && t.live.rc>0 && t.live.rebuilt && t.live.rcAfter && t.clearMin>=0.999 && /^P done \(round 1 after S\)/.test(t.end.status) && t.end.det===3 && t.end.clear>=0.999; }

  if(only.includes('error')){ const e={}; toRest(KN.trefoil.prep, 1, 5, 27);
    seeded(49, ()=>{ window.__stirSet([1,2]); window.__knotStir(40); }); e.mid={lit:D().lit, ext:D().ext, mul:D().mul}; _rod.step=function(){ throw new Error('boom'); };
    let threw=null; try{ window.__knotStir(1); }catch(x){ threw=String(x && x.message || x).slice(0,80); }
    e.after={threw, stir:!!_stir, sw:D().sw===null, running:H.running(), lit:lits(), hid:hid(), ext:D().ext, mul:D().mul, play:H.el('play').textContent, status:status()};
    H.play(); e.started=H.running(); runEnd(100000); e.end={status:status().slice(0,80), det:_detRobust(3), clear:clearNow()};
    // отказ ядра на плохой силе: нечисловое ядро самоотталкивания даёт нечисловую силу — setExt ядра бросает, S кончается честной пометкой
    seeded(50, ()=>{ window.__stirSet([2]); window.__knotStir(20); }); const core0=SREP.core; SREP.core=NaN; let threw2=null; try{ window.__knotStir(2); }catch(x){ threw2=String(x && x.message || x).slice(0,80); } SREP.core=core0;
    e.badForce={threw:threw2, stir:!!_stir, running:H.running(), lit:lits(), ext:D().ext, status:status().slice(0,110)}; if(!H.running()) H.play(); runEnd(100000); e.badForce.end=status().slice(0,60); e.badForce.det=_detRobust(3);
    out.error=e;
    checks.error=eq(e.mid.lit,[1,2]) && e.mid.ext && e.mid.mul && e.after.threw===null && !e.after.stir && e.after.sw && !e.after.running && e.after.lit==='00' && e.after.hid==='00' && !e.after.ext && !e.after.mul && e.after.play==='Physics' &&
      /^⚠ S stopped: physics engine error \(boom\)/.test(e.after.status) && e.started && /^P done/.test(e.end.status) && e.end.det===3 && e.end.clear>=0.999 &&
      e.badForce.threw===null && !e.badForce.stir && !e.badForce.running && e.badForce.lit==='00' && !e.badForce.ext && /^⚠ S stopped: physics engine error \(rod\.setExt/.test(e.badForce.status) && /^P done/.test(e.badForce.end) && e.badForce.det===3; }

  if(only.includes('newknot')){ const n={}; toRest(KN.trefoil.prep, 1, 5, 28);
    seeded(51, ()=>{ window.__stirSet([1,2]); window.__knotStir(60); }); n.mid={lit:D().lit}; H.clickPreset('figure8');   // новый узел во время раунда
    n.preset={stir:!!_stir, sw:D().sw===null, running:H.running(), lit:lits(), hid:hid(), ext:D().ext, mul:D().mul, armed:D().armed, last:D().last, round:D().round, status:status().slice(0,40)};
    seeded(52, ()=>H.play()); runEnd(100000); n.p2={status:status().slice(0,40), det:[knotDet,_detRobust(3)], hid:hid(), lit:lits()};
    seeded(53, ()=>{ window.__stirSet([2]); window.__knotStir(60); }); H.el('clear').onclick();   // Clear во время раунда
    n.clear={stir:!!_stir, sw:D().sw===null, running:H.running(), lit:lits(), hid:hid(), ext:D().ext, mul:D().mul, verts:verts.length, armed:D().armed};
    window.__stirSet([2]); n.armedNoKnot=window.__stirSet(); H.clickPreset('trefoil'); n.armedAfterKnot=window.__stirSet();   // назначенный набор на новый узел не переходит
    out.newknot=n;
    checks.newknot=eq(n.mid.lit,[1,2]) && !n.preset.stir && n.preset.sw && !n.preset.running && n.preset.lit==='00' && n.preset.hid==='11' && !n.preset.ext && !n.preset.mul && n.preset.armed.length===0 && n.preset.last.length===0 && n.preset.round===0 && /^knot built/.test(n.preset.status) &&
      /^P done/.test(n.p2.status) && n.p2.det[0]===5 && n.p2.det[1]===5 && n.p2.hid==='00' && !n.clear.stir && n.clear.sw && !n.clear.running && n.clear.lit==='00' && n.clear.hid==='11' && !n.clear.ext && !n.clear.mul && n.clear.verts===0 && eq(n.armedNoKnot,[2]) && n.armedAfterKnot.length===0; }

  if(only.includes('resample')){ const r={}; toRest(KN.trefoil.prep, 1, 5, 29); const inv0=lab.knotInvariant(flat(verts)), N0=N;
    seeded(54, ()=>{ window.__stirSet([1,2]); window.__knotStir(120); r.before=D().arrays;
      const two=[]; for(let i=0;i<N;i++){ const a=verts[i], b=verts[(i+1)%N]; two.push([a.x,a.y,a.z]); two.push([(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2]); }   // та же ломаная, вдвое больше вершин — подмена за спиной ядра посреди раунда
      _setVertsFrom(two.map(p=>new THREE.Vector3(p[0],p[1],p[2]))); r.swap={N, stir:!!_stir, running:H.running(), lit:D().lit}; let threw=null;
      try{ window.__knotStir(1); r.step1={arrays:D().arrays, ext:D().ext, mul:D().mul}; window.__knotStir(1); r.step2={arrays:D().arrays, ext:D().ext, mul:D().mul, fMax:forceMax(), mr:mulRange(), pairs:D().pairs, centresOk:D().sw.w1.concat(D().sw.pears).every(q=>q.c>=0 && q.c<N)};
        window.__knotStir(100); const keep=[]; for(let i=0;i<N;i++) if(i%4!==3) keep.push([verts[i].x, verts[i].y, verts[i].z]); const r3=window.__knotSetVerts(keep); window.__knotStir(2);   // второй раз — люком стенда: каждая четвёртая вершина убрана, остальные пересэмплированы сплайном по равным дугам
        r.step3={N, ret:r3, arrays:D().arrays, ext:D().ext, mul:D().mul, fMax:forceMax(), centresOk:D().sw.w1.concat(D().sw.pears).every(q=>q.c>=0 && q.c<N)};
        let k=0, cmin=Infinity, bad=0; while(_stir){ window.__knotStir(1); k++; if(_stir){ const a=D().arrays; if(a.rodN!==N || (a.mul!==null && a.mul!==N) || (a.ext!==null && a.ext!==3*N) || (a.p!==null && a.p!==N)) bad++; if(k%300===0){ const c=lab.clearance(flat(verts), _rod.sEff).clear; if(c<cmin) cmin=c; } } } r.rest={steps:k, bad, clearMin:isFinite(cmin)? +cmin.toFixed(6) : null}; }catch(x){ threw=String(x && x.stack || x).slice(0,300); } r.threw=threw; });
    runEnd(200000); const inv1=lab.knotInvariant(flat(verts)); r.end={N, status:status().slice(0,170), det:_detRobust(3), invOk:inv1.ok && lab.sameKnotInvariant(inv0, inv1), clear:clearNow(), edge:+lab.edgeStats(flat(verts)).maxRelErr.toExponential(2), reason:window.__knotRod().endReason, ext:D().ext, mul:D().mul};
    out.resample=r;
    checks.resample=r.before.N===N0 && r.before.mul===N0 && r.before.ext===3*N0 && r.before.p===N0 && !('k3' in r.before) && r.swap.N===2*N0 && r.swap.stir && r.swap.running && r.threw===null &&
      r.step2.arrays.N===2*N0 && r.step2.arrays.rodN===2*N0 && r.step2.arrays.mul===2*N0 && r.step2.arrays.ext===6*N0 && r.step2.arrays.p===2*N0 && r.step2.ext && r.step2.mul && isFinite(r.step2.fMax) && r.step2.mr[0]>=1 && r.step2.centresOk && r.step2.pairs>0 &&
      r.step3.N===Math.round(1.5*N0) && r.step3.arrays.rodN===r.step3.N && r.step3.arrays.mul===r.step3.N && r.step3.arrays.ext===3*r.step3.N && r.step3.arrays.p===r.step3.N && r.step3.ext && r.step3.mul && isFinite(r.step3.fMax) && r.step3.centresOk &&
      r.rest.bad===0 && (r.rest.clearMin===null || r.rest.clearMin>=0.999) && r.end.N===r.step3.N && /^P done \(round 1 after S\)/.test(r.end.status) && r.end.det===3 && r.end.invOk && r.end.clear>=0.999 && +r.end.edge<1e-4 && !r.end.ext && !r.end.mul; }

  if(only.includes('auto')){ const a={}; const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;
    fresh(()=>{ a.knot=unknot(+(env.S3_UNK||14)); }, 1, 2); const inv0=()=>lab.knotInvariant(flat(verts));
    Object.assign(SREP, {laps:1}); Object.assign(SWAVE, {speed:2}); window.__stirCfg({s2v:2, s2l:1});   // быстрые короткие раунды: обход за N/2 шагов
    ROD_CAP_MIN=+(env.S3_CAP||40); ROD_CAP_PER_N=0;                                                      // P обрывается пределом шагов — узел остаётся запутанным, условие автоповтора (det 1, Ê > 1.05) держится
    seeded(55, ()=>H.play()); runEnd(100000); const invA=inv0(); a.p0={status:status().slice(0,110), E:+normE().toFixed(3), runDet:_runDet, pending:!!window.__stirAutoPending, hid:hid()};
    a.rounds=[]; seeded(56, ()=>{ H.el('stir2').onclick(); H.el('stir1').onclick();   // раунд 1 — нажатиями: Stir 2, затем к нему Stir 1 (5.07-exp; прежде — Stir 3)
      for(let r=1; r<=5; r++){ const q={round:D().round, lit:D().lit, btn:lits(), hid:hid(), set0:D().sw? D().sw.set0 : null, pears:D().sw? D().sw.pears.length : -1, w1:D().sw? D().sw.w1.length : -1, laps:_sw? _sw.passes : null, status:status().slice(0,70)};
        let k=0; while(_stir && k<100000){ window.__knotStir(1); k++; } q.steps=_dbgStir.sw.steps; q.loose=_dbgStir.sw.loose; q.litEnd=_dbgStir.sw.lit; q.last=D().last; runEnd(100000); q.E=+normE().toFixed(3); q.pEnd=status().slice(0,60); q.pending=!!window.__stirAutoPending; a.rounds.push(q);
        const go=window.__stirAutoPending; window.__stirAutoPending=null; if(!go) break; go(); if(!_stir) break; } });
    const invB=inv0(); a.after={rounds:a.rounds.length, round:D().round, lit:lits(), hid:hid(), invOk:invB.ok && lab.sameKnotInvariant(invA, invB), det:_detRobust(3), clear:+lab.clearance(flat(verts), _rod? _rod.sEff : sNom()).clear.toFixed(6)};
    // после отпускания последнего метода и после Stop автоповтора нет, хотя узел по-прежнему det 1 и не окружность
    Object.assign(SREP, {rounds:20});   // запас раундов: автоповтор теперь может запретить только флаг «пользователь отпустил / отменил»
    Object.assign(SREP, {shadow:false, exitE:0, exitFrac:0});   // 5.07-exp: ранние выходы раунда выключены — иначе почти распутанный узел кончает раунд сам (по «тени» на 20-м шаге) раньше, чем его отпустят или остановят, и проверка теряет смысл
    let live1=false, live2=false;
    seeded(57, ()=>{ H.el('stir1').onclick(); window.__knotStir(30); live1=!!_stir; H.el('stir1').onclick(); }); runEnd(100000); a.relNoAuto={live:live1, E:+normE().toFixed(3), runDet:_runDet, noAuto:D().noAuto, pending:!!window.__stirAutoPending, status:status().slice(0,50)};
    seeded(58, ()=>{ H.el('stir2').onclick(); window.__knotStir(30); live2=!!_stir; }); H.play(); H.play(); runEnd(100000); a.cancelNoAuto={live:live2, E:+normE().toFixed(3), noAuto:D().noAuto, pending:!!window.__stirAutoPending, status:status().slice(0,50)};
    Object.assign(SREP, {shadow:srep0.shadow, exitE:srep0.exitE, exitFrac:srep0.exitFrac});
    // новый раунд кнопкой снова разрешает автоповтор — уже с набором этого раунда
    seeded(59, ()=>{ H.el('stir1').onclick(); let k=0; while(_stir && k<100000){ window.__knotStir(1); k++; } }); runEnd(100000); a.again={E:+normE().toFixed(3), last:D().last, pending:!!window.__stirAutoPending, round:D().round}; window.__stirAutoPending=null;
    ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; restore(); out.auto=a;
    const R=a.rounds, autoR=R.slice(1);
    checks.auto=a.knot.isUnknot && a.knot.det===1 && a.p0.runDet===1 && a.p0.E>1.05 && !a.p0.pending && /stopped at the step limit/.test(a.p0.status) && R.length>=2 && R.length<=srep0.rounds &&
      eq(R[0].lit,[1,2]) && eq(R[0].set0,[2]) && R.every((q,i)=>q.round===i+1 && eq(q.lit,[1,2]) && q.btn==='11' && q.hid==='00' && eq(q.litEnd,[1,2]) && eq(q.last,[1,2]) && q.pears===cfg0.s2n && q.w1===1 && q.laps===1) &&
      autoR.every(q=>eq(q.set0,[1,2]) && /^S \(Stir 1\+2: /.test(q.status)) && R.slice(0,-1).every(q=>q.pending && q.E>1.05) && (R.length<srep0.rounds? (R[R.length-1].E<=1.05) : !R[R.length-1].pending) &&
      a.after.lit==='00' && a.after.invOk && a.after.det===1 && a.after.clear>=0.999 && a.relNoAuto.live && a.cancelNoAuto.live && (a.relNoAuto.E<=1.05 || (a.relNoAuto.noAuto && !a.relNoAuto.pending && a.relNoAuto.runDet===1)) && (a.cancelNoAuto.E<=1.05 || (a.cancelNoAuto.noAuto && !a.cancelNoAuto.pending)) &&
      (a.again.E<=1.05 || (eq(a.again.last,[1]) && a.again.pending)); }

  if(only.includes('loose')){ const l={}; toRest(()=>{ l.knot=unknot(8); }, 1, 2, 60); l.rest={E:+normE().toFixed(4), status:status().slice(0,60), reason:window.__knotRod().endReason};
    seeded(61, ()=>{ window.__stirSet([1,2]); window.__knotStir(1); let k=0; while(_stir && k<200000){ window.__knotStir(1); k++; } }); const sw=_dbgStir.sw;
    l.S={steps:sw.steps, loose:sw.loose, methods:sw.methods, laps:sw.passes}; l.after={lit:lits(), ext:D().ext, mul:D().mul, running:H.running(), last:D().last}; runEnd(200000);
    l.end={status:status().slice(0,190), E:+normE().toFixed(4), det:_detRobust(3), pending:!!window.__stirAutoPending, lit:lits(), hid:hid()}; window.__stirAutoPending=null; out.loose=l;
    checks.loose=l.knot.isUnknot && (l.rest.E>1.05 || (sw.loose && sw.steps===20)) && sw.passes===srep0.laps && l.after.lit==='00' && !l.after.ext && !l.after.mul && l.after.running && eq(l.after.last,[1,2]) &&
      /^P done \(round 1 after S\)/.test(l.end.status) && (!sw.loose || /\(Stir 1\+2\) ((loosened|untangled) the knot \(\d+ steps\)|untangled by Physics \(\d+ steps[^)]*\))/.test(l.end.status)) && l.end.det===1 && l.end.lit==='00' && l.end.hid==='00' && (l.end.E>1.05 || !l.end.pending); }

  // сила по формуле задания полным перебором пар (без списка): огибающая груш — из их центров, радиус действия — тот, с которым страница считала силу
  const brute=(has1, gA)=>{ const gm=(gA===undefined)? 1 : gA, n=N, X=_rod.x, l0=_rod.L0, C=window.__stirCfg(), sw=D().sw, rc=D().rc, c=SREP.core*_rod.sTarget, c2=c*c, W=SREP.amp*l0*l0*l0*l0/n, a0=SREP.a0, bg=has1? 1 : 0, A=C.s2a*gm, Z=C.s2z*gm, F=new Float64Array(3*n), p=new Float64Array(n);   // gA — множитель груш по требованию (5.07-exp, раздел jam): амплитуда A·gA и зона Z·gA; без него — полная сила
    const h=Math.max(2, C.s2w*n/2), cut=Math.min(Math.ceil(2*h), (n-1)>>1);
    for(const q of sw.pears){ const c0=Math.round(q.c); for(let i=0;i<n;i++){ let d=((i-c0)%n+n)%n; if(d>n/2) d-=n; if(Math.abs(d)<=cut){ const u=(c0+d-q.c)/h; p[i]+=Math.exp(-2*u*u); } } }
    for(let i=0;i<n;i++) if(p[i]>1) p[i]=1; let pairs=0;
    for(let i=0;i<n;i++) for(let j=i+1;j<n;j++){ const arc=Math.min(j-i, n-(j-i)); if(arc<=a0) continue; const dx=X[3*i]-X[3*j], dy=X[3*i+1]-X[3*j+1], dz=X[3*i+2]-X[3*j+2], r2=dx*dx+dy*dy+dz*dz; let g;
      if(p[i]===0 && p[j]===0){ if(!bg || r2>rc*rc) continue; g=W/Math.pow(r2+c2, 2); } else { const l=1+Z*Math.max(p[i], p[j]), f=bg+A*(p[i]+p[j]); if(!(f>0) || r2>rc*rc*l*l) continue; g=W*f*l*l*l/Math.pow(r2+c2*l*l, 2); }
      pairs++; F[3*i]+=g*dx; F[3*i+1]+=g*dy; F[3*i+2]+=g*dz; F[3*j]-=g*dx; F[3*j+1]-=g*dy; F[3*j+2]-=g*dz; }
    return {F, pairs, pmax:Math.max(...p)}; };
  const relDiff=(a, b)=>{ let m=0, d=0; for(let i=0;i<a.length;i++){ const x=Math.abs(b[i]); if(x>m) m=x; const y=Math.abs(a[i]-b[i]); if(!(y<=d)) d=y; } return m>0? d/m : d; };
  // множители жёсткости прямым счётом: M^min(1, Σ колоколов) окна Stir 1 (5.07-exp: волн Stir 3 нет — других множителей тоже)
  const bruteMul=()=>{ const n=N, sw=D().sw, K=new Float64Array(n).fill(1);
    const bell=(list, sig, cut, M)=>{ const g=new Float64Array(n); for(const q of list){ const c0=Math.floor(q.c); for(let i=0;i<n;i++){ let d=((i-c0)%n+n)%n; if(d>n/2) d-=n; if(Math.abs(d)<=cut){ let x=i-q.c; x=((x%n)+n+n/2)%n-n/2; g[i]+=Math.exp(-x*x/(2*sig*sig)); } } } return g.map(v=>Math.pow(M, Math.min(1, v))); };
    const sig=_sw.sig, k1=bell(sw.w1, sig, Math.ceil(4*sig), SWAVE.M); for(let i=0;i<n;i++) K[i]=Math.max(K[i], k1[i]);
    return K; };

  if(only.includes('force')){ const f={cases:[]}; let all=true;   // 5.07-exp: наборы со Stir 3 заменены — [1,2] вместо [1,2,3], [2] вместо [2,3], один Stir 1 (сила стандартного самоотталкивания тоже против полного перебора) вместо [1,3], [1,2] с одной широкой грушей вместо [3]
    const cases=[ {set:[2], cfg:{}}, {set:[1,2], cfg:{}}, {set:[1,2], cfg:{s2z:4, s2a:3}}, {set:[2], cfg:{s2z:0, s2a:50}}, {set:[1,2], cfg:{s2z:0, s2a:0}}, {set:[2], cfg:{s2w:0.5, s2n:2}}, {set:[1,2], cfg:{s2w:0.01, s2n:16, s2v:2, s2z:8}}, {set:[2], cfg:{s2v:0.01, s2z:1, s2n:1}}, {set:[1], cfg:{}}, {set:[1,2], cfg:{s2n:1, s2w:0.3, s2a:37}} ];
    for(const [ci, cs] of cases.entries()){ restore(); toRest(ci%2? KN.figure8.prep : KN.trefoil.prep, 1, 5, 70+ci); window.__stirCfg(cs.cfg); const has=k=>cs.set.indexOf(k)>=0;
      const r={set:cs.set.join('+'), cfg:cs.cfg, N, samples:0, fRel:0, mRel:0, pairsPage:0, pairsBrute:0, builds:0};
      seeded(700+ci, ()=>{ window.__stirSet(cs.set); window.__knotStir(1); let k=1; while(_stir && k<700){ window.__knotStir(1); k++; if(!_stir) break;
          if(k%23===0){ r.samples++;
            { const b=brute(has(1)); const e=relDiff(_rodExt, b.F); if(e>r.fRel) r.fRel=e; r.pairsBrute=Math.max(r.pairsBrute, b.pairs); r.pmax=b.pmax; r.pairsPage=Math.max(r.pairsPage, D().pairs); }
            if(has(1)){ const e=relDiff(_rodMul, bruteMul()); if(e>r.mRel) r.mRel=e; } else if(_rodMul) r.mRel=Infinity; } }
        r.builds=D().builds; r.steps=k; if(_stir) H.play(); });   // отмена: дальше раунд не нужен
      r.ok=r.samples>=20 && r.fRel<1e-9 && r.mRel<1e-12 && r.pairsPage>=r.pairsBrute; if(!r.ok) all=false; f.cases.push(r); console.error('force', r.set, JSON.stringify(r)); }
    restore(); out.force=f; checks.force=all; }

  if(only.includes('lost')){ const l={}; restore(); toRest(KN.trefoil.prep, 1, 5, 95);
    seeded(96, ()=>{ window.__stirSet([1,2]); window.__knotStir(50); l.before={extLow:D().sw.extLow, extZero:D().sw.extZero, extMin:D().sw.extMin, mark:/force off/.test(runStatus())};
      const r=_rod, s0=r.step; r.step=function(){ const o=s0.call(r); o.extScale=0; return o; };   // как если бы ядро свело силу к нулю (после ~24 отказов шагов подряд оно делает это само; с 5.01-exp сила потом возвращается)
      window.__knotStir(7); l.during={extLow:D().sw.extLow, extZero:D().sw.extZero, extMin:D().sw.extMin, status:runStatus().slice(0,170), stir:!!_stir};
      r.step=s0; window.__knotStir(1); l.after={mark:/force off/.test(runStatus()), extZero:D().sw.extZero}; let k=0; while(_stir && k<60000){ window.__knotStir(50); k+=50; } });
    const sw=_dbgStir.sw; l.sum={extLow:sw.extLow, extZero:sw.extZero, extMin:sw.extMin, steps:sw.steps}; runEnd(100000); l.end={status:status().slice(0,200), det:_detRobust(3)}; out.lost=l;
    checks.lost=l.before.extZero===0 && !l.before.mark && l.during.extZero===7 && l.during.extLow>=7 && l.during.extMin===0 && /· ⚠ force off \(the engine backed it off after rejected steps\)$/.test(l.during.status) && l.during.stir && !l.after.mark && l.after.extZero===7 &&
      l.sum.extZero===7 && l.sum.extMin===0 && new RegExp('\\(Stir 1\\+2\\) done \\('+l.sum.steps+' steps, force off for 7 of them\\)').test(l.end.status) && l.end.det===3; }

  if(only.includes('equiv')){ const q={}; restore(); toRest(KN.figure8.prep, 1, 5, 90);
    seeded(91, ()=>{ window.__stirSet([1]); window.__knotStir(180);
      _rpAcc=Infinity; _rpRc=0; swApply(); const Fstd=Float64Array.from(_rodExt), rc1=D().rc, pairs1=D().pairs;                        // стандартное самоотталкивание Stir 1 (rodRepel) со свежим списком пар
      window.__stirCfg({s2a:0, s2z:0}); window.__stirSet([1,2]); const F0=Float64Array.from(_rodExt), rc2=D().rc, pairs2=D().pairs;          // + груши без амплитуды и без роста зоны: та же сила, бит в бит
      window.__stirCfg({s2a:7}); const F7=Float64Array.from(_rodExt);                                                                    // груши добавляются к стандартному
      window.__stirSet([2]); window.__stirCfg({s2a:1}); const Fu=Float64Array.from(_rodExt);                                              // одни груши с A = 1 (те же центры: набор менялся только у Stir 1)
      let exact=true; for(let i=0;i<Fstd.length;i++) if(Fstd[i]!==F0[i]) exact=false; const sum=new Float64Array(Fstd.length); for(let i=0;i<sum.length;i++) sum[i]=Fstd[i]+7*Fu[i];
      q.r={rcSame:rc1===rc2, pairs:[pairs1, pairs2], exactA0Z0:exact, addRel:relDiff(F7, sum), fStdMax:Math.max(...Fstd.map(Math.abs)), fUnitMax:Math.max(...Fu.map(Math.abs))}; H.play(); });
    restore(); out.equiv=q; checks.equiv=q.r.rcSame && q.r.pairs[0]===q.r.pairs[1] && q.r.exactA0Z0 && q.r.addRel<1e-12 && q.r.fStdMax>0 && q.r.fUnitMax>0; }

  if(only.includes('bgdef')){ const b={}; restore(); window.__stirCfg(pageDef); toRest(KN.trefoil.prep, 1, 5, 120); b.E0=+normE().toFixed(4);
    seeded(121, ()=>{ window.__stirSet([2]); window.__knotStir(1); b.start={lit:D().lit, kind:D().kind, ext:D().ext, mul:D().mul, driven:!!(_rodInfo && _rodInfo.driven), status:status().slice(0,90)};
      let k=1, fRel=0, samples=0, pairsMin=Infinity; while(_stir && k<400){ window.__knotStir(1); k++; if(!_stir) break; if(k%29===0){ const q=brute(true); const e=relDiff(_rodExt, q.F); if(e>fRel) fRel=e; samples++; if(D().pairs<pairsMin) pairsMin=D().pairs; } }
      b.bg1={fRel, samples, pairsMin};
      window.__stirCfg({s2b:0}); window.__knotStir(1); const q0=brute(false); b.bg0={kind:D().kind, fRel:relDiff(_rodExt, q0.F), pairs:D().pairs, status:status().slice(0,60)};   // фон выключили на ходу: остаются одни груши
      window.__stirCfg({s2b:1}); window.__knotStir(1); b.back={kind:D().kind, fRel:relDiff(_rodExt, brute(true).F)};
      let n=0; while(_stir && n<200000){ window.__knotStir(50); n+=50; } });
    const sw=_dbgStir.sw; b.S={steps:sw.steps, methods:sw.methods, rej:sw.rej, extZero:sw.extZero}; runEnd(100000); b.end={status:status().slice(0,150), E:+normE().toFixed(4), det:_detRobust(3), clear:clearNow(), reason:window.__knotRod().endReason, ext:D().ext, mul:D().mul, lit:lits()};
    restore(); out.bgdef=b;
    checks.bgdef=eq(b.start.lit,[2]) && b.start.kind===3 && b.start.ext && !b.start.mul && b.start.driven && /^S \(Stir 2: 4 pears on self-repulsion\)/.test(b.start.status) && b.bg1.samples>=10 && b.bg1.fRel<1e-9 && b.bg1.pairsMin>0 &&
      b.bg0.kind===2 && b.bg0.fRel<1e-9 && /^S \(Stir 2: 4 pears\)/.test(b.bg0.status) && b.back.kind===3 && b.back.fRel<1e-9 && eq(b.S.methods,[2]) && b.S.extZero===0 &&
      /^P done \(round 1 after S\).*S: pears ×4 on self-repulsion \(Stir 2\)/.test(b.end.status) && b.end.det===3 && b.end.clear>=0.999 && b.end.reason==='equilibrium' && !b.end.ext && !b.end.mul && b.end.lit==='00' && Math.abs(b.end.E/b.E0-1)<0.02; }

  if(only.includes('laps')){ const L={rows:[]}; restore(); window.__stirCfg(pageDef); const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;
    fresh(()=>{ L.knot=unknot(+(env.S3_UNK||14)); }, 1, 2); ROD_CAP_MIN=40; ROD_CAP_PER_N=0; seeded(130, ()=>H.play()); runEnd(100000); L.p0={E:+normE().toFixed(3), runDet:_runDet}; window.__stirAutoPending=null;   // det 1, P оборван пределом шагов — узел запутан
    const probe=(setArr, cfg)=>{ if(cfg) window.__stirCfg(cfg); let q=null; seeded(131, ()=>{ window.__stirSet(setArr); window.__knotStir(1); const w=D().sw; q={set:setArr.join('+'), cfg:cfg||null, det:_runDet, N, laps:w? +(w.travel/N).toFixed(9) : null, vg:w? w.vg : null, maxSteps:w? w.maxSteps : null, status:status().slice(0,170)}; if(_stir) H.play(); }); window.__stirAutoPending=null; window.__stirCfg(pageDef); return q; };
    L.rows.push(probe([1]), probe([2]), probe([1,2]), probe([2], {s2l:10, s2v:0.5}), probe([1,2], {s2l:1}), probe([1,2], {s2l:2, s2v:0.02}));   // 5.07-exp: ведущий метод набора [1,2] — тот, кому на свои обходы нужно больше шагов (прежде — наборы со Stir 3)
    ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; toRest(KN.trefoil.prep, 1, 5, 132); L.true1=probe([2]); L.true2=probe([1,2]);   // настоящий узел: один обход
    restore(); out.laps=L; const R=L.rows, near=(a,b)=>Math.abs(a-b)<1e-6;
    checks.laps=L.knot.isUnknot && L.p0.runDet===1 && L.p0.E>1.05 && R.every(q=>q.det===1 && q.maxSteps===Math.round(q.laps*q.N/q.vg)+1) &&
      near(R[0].laps,6) && R[0].vg===0.1 && /lap 1\/6/.test(R[0].status) && near(R[1].laps,40) && R[1].vg===0.25 && /lap 1\/40/.test(R[1].status) && near(R[2].laps,40) && R[2].vg===0.25 && /lap 1\/40/.test(R[2].status) && R[2].maxSteps===R[1].maxSteps &&   // 5.03-exp: длина раунда прежняя (160·N + 1 шаг), а обход в статусе — из поля laps груш (раньше «lap 1/16» — пересчёт в ход окна)
      near(R[3].laps,10) && R[3].vg===0.5 && near(R[4].laps,6) && R[4].vg===0.1 && /lap 1\/6/.test(R[4].status) && R[4].maxSteps===R[0].maxSteps && near(R[5].laps,2) && R[5].vg===0.02 && /lap 1\/2/.test(R[5].status) &&   // груши на 1 обход — ведёт окно Stir 1 (6·N/0.1 = 60·N шагов против 4·N); груши на 2 обхода со скоростью 0.02 (100·N шагов) — ведут они
      near(L.true1.laps,1) && L.true1.vg===0.25 && near(L.true2.laps,1) && L.true2.vg===0.1; }

  if(only.includes('exit')){ const X={}; restore(); window.__stirCfg(pageDef); SREP.shadow=false; const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;   /* правило «тени» выключено: здесь проверяется правило по энергии */   // 5.07-exp (бывший exit3 — там один Stir 3 без силы): раунд Stir 1 на запутанном тривиальном узле кончается раньше своих обходов, как только узел развязался под силой (Ê < max(SREP.exitE, exitFrac·Ê до раунда)); с 5.07-exp правило требует внешней силы
    fresh(()=>{ X.knot=unknot(+(env.S3_UNK||14)); }, 1, 2); ROD_CAP_MIN=40; ROD_CAP_PER_N=0; seeded(140, ()=>H.play()); runEnd(100000); X.p0={E:+normE().toFixed(3), runDet:_runDet}; window.__stirAutoPending=null;   // det 1, P оборван пределом шагов — узел запутан
    ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1;
    seeded(141, ()=>{ window.__stirSet([1]); window.__knotStir(1); const w=D().sw; X.start={lit:D().lit, ext:D().ext, mul:D().mul, kind:D().kind, maxSteps:w? w.maxSteps : null, thr:+Math.max(SREP.exitE, SREP.exitFrac*X.p0.E).toFixed(3), status:status().slice(0,80)}; let k=0; while(_stir && k<400000){ window.__knotStir(20); k+=20; } });
    const sw=_dbgStir.sw; X.S={steps:sw.steps, loose:sw.loose, why:sw.why, methods:sw.methods, passes:sw.passes, ES:+normE().toFixed(3)}; runEnd(200000);
    X.end={status:status().slice(0,170), E:+normE().toFixed(4), det:_detRobust(3), clear:clearNow(), lit:lits()}; window.__stirAutoPending=null; restore(); SREP.shadow=srep0.shadow; out.exit=X;
    checks.exit=X.knot.isUnknot && X.p0.runDet===1 && X.p0.E>1.05 && eq(X.start.lit,[1]) && X.start.ext && X.start.mul && X.start.kind===1 && /^S \(Stir 1: stiff window ×10000 under self-repulsion\) · round 1/.test(X.start.status) && X.S.loose===true && X.S.why==='energy' && eq(X.S.methods,[1]) && X.S.passes===srep0.laps && X.S.steps%20===0 && X.S.steps<0.2*X.start.maxSteps && X.S.ES<X.start.thr &&
      /S: stiff waves ×1 \+ self-repulsion \(Stir 1\) loosened the knot \(\d+ steps\)/.test(X.end.status) && X.end.det===1 && X.end.clear>=0.999 && X.end.lit==='00'; }

  if(only.includes('shadow')){ const S={}; restore(); window.__stirCfg(pageDef); const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;   // 5.02-exp (идея владельца): раунд кончается, когда «тень» нити на плоскость не имеет самопересечений, — независимо от порогов энергии; у настоящего узла такой проекции нет
    const cross3=()=>{ const n=N; let cx=0,cy=0,cz=0; for(const v of verts){ cx+=v.x; cy+=v.y; cz+=v.z; } cx/=n; cy/=n; cz/=n; let a=0,b=0,d=0,e=0,f=0,g=0; for(const v of verts){ const x=v.x-cx, y=v.y-cy, z=v.z-cz; a+=x*x; b+=x*y; d+=x*z; e+=y*y; f+=y*z; g+=z*z; }
      const ei=jacobiEig([[a/n,b/n,d/n],[b/n,e/n,f/n],[d/n,f/n,g/n]]), o=[0,1,2].sort((i,j)=>ei.vals[j]-ei.vals[i]), res=[];   // независимый счёт пересечений проекции на три главные плоскости (как crossPlane в pdknot.js)
      for(const pl of [[0,1],[0,2],[1,2]]){ const u=ei.vecs[o[pl[0]]], w=ei.vecs[o[pl[1]]], X=[], Y=[]; for(const v of verts){ X.push(v.x*u[0]+v.y*u[1]+v.z*u[2]); Y.push(v.x*w[0]+v.y*w[1]+v.z*w[2]); } let k=0;
        for(let i=0;i<n;i++){ const i2=(i+1)%n, ax=X[i], ay=Y[i], bx=X[i2]-ax, by=Y[i2]-ay; for(let j=i+2;j<n;j++){ if(i===0 && j===n-1) continue; const j2=(j+1)%n, px=X[j], py=Y[j], dx=X[j2]-px, dy=Y[j2]-py, den=bx*dy-by*dx; if(Math.abs(den)<1e-14) continue; const s=((px-ax)*dy-(py-ay)*dx)/den, t=((px-ax)*by-(py-ay)*bx)/den; if(s>0 && s<1 && t>0 && t<1) k++; } } res.push(k); }
      return res; };
    toRest(KN.trefoil.prep, 1, 5, 210); S.trefoil={free:shadowFree(), cross:cross3()};
    seeded(211, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=1; while(_stir && k<100000){ window.__knotStir(20); k+=20; } }); S.trefoil.S={steps:_dbgStir.sw.steps, loose:_dbgStir.sw.loose, why:_dbgStir.sw.why}; runEnd(100000); window.__stirAutoPending=null;
    fresh(()=>{ S.knot=unknot(+(env.S3_UNK||14)); }, 1, 2); ROD_CAP_MIN=40; ROD_CAP_PER_N=0; seeded(212, ()=>H.play()); runEnd(100000); S.p0={E:+normE().toFixed(3), runDet:_runDet, free:shadowFree(), cross:cross3()}; window.__stirAutoPending=null; ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1;
    SREP.exitE=0; SREP.exitFrac=0;   // правило по энергии выключено: раунд может кончиться раньше срока только по «тени» (5.07-exp: раунд Stir 1, прежде — Stir 3 без силы)
    seeded(213, ()=>{ window.__stirSet([1]); window.__knotStir(1); S.max=D().sw.maxSteps; let k=1; while(_stir && k<400000){ window.__knotStir(20); k+=20; } });
    { const sw=_dbgStir.sw; S.S={steps:sw.steps, loose:sw.loose, why:sw.why, free:shadowFree(), cross:cross3(), E:+normE().toFixed(3)}; } runEnd(200000); S.end={status:status().slice(0,170), E:+normE().toFixed(4), det:_detRobust(3), free:shadowFree()}; window.__stirAutoPending=null;
    restore(); out.shadow=S;
    checks.shadow=S.trefoil.free===false && Math.min(...S.trefoil.cross)>=3 && S.trefoil.S.loose===false && S.trefoil.S.why==='' &&
      S.knot.isUnknot && S.p0.runDet===1 && S.p0.free===false && Math.min(...S.p0.cross)>0 && S.S.loose===true && S.S.why==='shadow' && S.S.steps%20===0 && S.S.steps<0.5*S.max && S.S.free===true && Math.min(...S.S.cross)===0 &&
      /S: stiff waves ×1 \+ self-repulsion \(Stir 1\) untangled the knot \(\d+ steps\)/.test(S.end.status) && S.end.det===1 && S.end.free===true; }

  if(only.includes('norest')){ const R={}; restore(); window.__stirCfg(pageDef);   // 5.02-exp: раунд от формы, не дошедшей до покоя (Stop посреди набухания P), — порог «почти развязан» по доле Ê не действует (остаётся SREP.exitE): раунд идёт свой ход, а не кончается на первых шагах ложным «loosened the knot»; раунд из покоя берёт Ê формы, как раньше; Stop посреди второй попытки серии — Ê законченной попытки
    const one=(btn, seed)=>{ fresh(()=>rknot(12, seed), 1, 6); seeded(12, ()=>H.play()); H.step(3); H.play(); const q={infl:+_inflate.toFixed(3), E:+normE().toFixed(2), det:_runDet};
      seeded(seed+1, ()=>{ H.el(btn).onclick(); window.__knotStir(1); q.E0=_sw? _sw.E0 : null; q.maxSteps=_sw? _sw.maxSteps : null; let k=1; while(_stir && k<200000){ window.__knotStir(20); k+=20; } });
      const sw=_dbgStir.sw; q.S={steps:sw.steps, loose:sw.loose}; runEnd(200000); q.end={status:status().slice(0,150), det:_detRobust(3), E:+normE().toFixed(3)}; window.__stirAutoPending=null; return q; };
    R.s1=one('stir1', 4242); R.s2=one('stir2', 4444);   // 5.07-exp: кнопок две (прежде и R.s3 — Stir 3)
    toRest(KN.trefoil.prep, 1, 5, 160); { const e=normE(); seeded(161, ()=>{ window.__stirSet([1]); window.__knotStir(1); }); R.rest={E0:_sw? _sw.E0 : null, e, same:!!_sw && _sw.E0===e}; if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; }
    fresh(()=>rknot(12, 4242), 2, 6); seeded(162, ()=>H.play()); { let k=0; while(H.running() && _msRound<1 && k<200000){ H.step(5); k+=5; } H.step(3); const mid=H.running(); H.play(); const eRaw=normE(), w=_msWins.filter(q=>isFinite(q.E)); R.series={mid, wins:w.length, eRaw:+eRaw.toFixed(2), eWin:w.length? w[0].E : null};
      seeded(163, ()=>{ window.__stirSet([1]); window.__knotStir(1); }); R.series.E0=_sw? _sw.E0 : null; if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; }
    restore(); out.norest=R; const okOne=q=>q.det!==1 && q.E>20 && q.E0===0 && q.S.loose===false && q.S.steps>=q.maxSteps-1 && / done \(\d+ steps\)/.test(q.end.status) && q.end.det===q.det;
    checks.norest=okOne(R.s1) && okOne(R.s2) && R.rest.same && R.rest.E0>3.9 && R.series.mid && R.series.wins===1 && R.series.E0===R.series.eWin && R.series.eRaw>1.5*R.series.eWin; }

  // точка на верёвочке 2D вдали от колец пересечений — «взяли и отпустили, не сдвинув»
  const grabRope=()=>{ const scr=(q)=>({x:q.x*_v2.s+_v2.tx, y:q.y*_v2.s+_v2.ty}); let p=scr(smooth[0]); for(let i=0;i<smooth.length;i+=7){ const q=smooth[i]; if(crossAt(q)) continue; let far=true; for(const c of crossings) if(Math.hypot(c.x-q.x, c.y-q.y)<3*crossHitR(0)) far=false; if(far){ p=scr(q); break; } } H.pointer('pointerdown', p.x, p.y); H.pointer('pointerup', p.x, p.y); };
  // запутанный тривиальный узел с короткими раундами (P оборван пределом шагов cap) — для разделов об автоповторе
  const shortTangle=(seed, cap)=>{ fresh(()=>unknot(14), 1, 2); Object.assign(SREP, {laps:1}); Object.assign(SWAVE, {speed:2}); window.__stirCfg({s2v:2, s2l:1}); ROD_CAP_MIN=cap; ROD_CAP_PER_N=0; window.__stirAutoPending=null; seeded(seed, ()=>H.play()); runEnd(100000); return {E:+normE().toFixed(3), runDet:_runDet}; };

  if(only.includes('grab')){ const G={}; restore(); window.__stirCfg(pageDef); SREP.shadow=false; const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;   /* правило «тени» выключено: раздел об автомате раунда, раунды не должны кончаться раньше проверок */   // 5.02-exp: раунд, отменённый НЕ кнопкой Stop (взяли верёвочку в 2D и отпустили на месте; сбой ядра), не считается и сам не повторяется — как после Stop; в 5.01-exp после такой отмены автоповтор стартовал со Stir 1, которого никто не нажимал
    const snap=()=>({stir:!!_stir, running:H.running(), lit:lits(), noAuto:D().noAuto, round:D().round, ext:D().ext, mul:D().mul, play:H.el('play').textContent, status:status().slice(0,80)});
    const afterP=()=>{ H.play(); runEnd(100000); const r={status:status().slice(0,60), pending:!!window.__stirAutoPending, round:D().round}; window.__stirAutoPending=null; return r; };
    G.A={p0:shortTangle(55, 40)}; seeded(56, ()=>{ H.el('stir2').onclick(); window.__knotStir(30); }); G.A.mid=snap(); { const nc0=crossings.length; grabRope(); G.A.after=snap(); G.A.same=(crossings.length===nc0); } G.A.p=afterP();
    G.B={p0:shortTangle(57, 40)}; seeded(58, ()=>{ H.el('stir1').onclick(); window.__knotStir(30); }); G.B.mid=snap();   // 5.07-exp: сбой ядра посреди раунда Stir 1 (прежде — Stir 3)
    _rod.step=function(){ throw new Error('boom'); }; window.__knotStir(1); G.B.after=snap(); G.B.p=afterP();
    G.D={p0:shortTangle(61, 40)}; seeded(62, ()=>{ H.el('stir2').onclick(); let k=0; while(_stir && k<100000){ window.__knotStir(1); k++; } }); runEnd(100000); G.D.r1={pending:!!window.__stirAutoPending, round:D().round, last:D().last, E:+normE().toFixed(3)};
    { const go=window.__stirAutoPending; window.__stirAutoPending=null; if(go){ seeded(63, ()=>go()); seeded(64, ()=>window.__knotStir(20)); G.D.mid=snap(); grabRope(); G.D.after=snap(); G.D.p=afterP(); } }
    ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; if(_stir) H.play(); if(H.running()) H.play();
    // 5.03-exp (второй круг разбора): отмена верёвочкой — та же, что кнопкой Stop: лучшая попытка законченной серии остаётся в зачёте следующей Physics, плашка не остаётся в виде «идёт счёт»; отмена раунда, не сделавшего ни шага, не плодит попытку-двойник
    const ser=(sd)=>{ fresh(()=>rknot(14, 777), 3, 4); seeded(sd, ()=>{ H.play(); runEnd(400000); }); const e=_msEnergies.filter(x=>isFinite(x) && x>0); return {status:status().slice(0,70), best:+(_msBest? _msBest.E : NaN).toFixed(4), n:e.length}; };   // best — рекорд серии по правилам страницы («липкий»: при равных на экране числах остаётся прежний), он и переносится
    const fin=()=>{ seeded(99, ()=>{ H.play(); runEnd(400000); }); const r={status:status().slice(0,80), energies:_msEnergies.map(x=>+x.toFixed(4)), shownE:+normE().toFixed(4), pending:!!window.__stirAutoPending}; window.__stirAutoPending=null; return r; };
    G.E={ser:ser(65)}; seeded(66, ()=>{ H.el('stir2').onclick(); window.__knotStir(60); }); grabRope(); G.E.after=Object.assign(snap(), {pillRun:H.el('statusPill').classList.contains('run')}); G.E.end=fin();
    G.F={ser:ser(67)}; window.__noWorkers=false; seeded(68, ()=>H.el('stir2').onclick()); G.F.first={mode:_stir&&_stir.mode, pillRun:H.el('statusPill').classList.contains('run')}; grabRope(); window.__noWorkers=true; G.F.after=Object.assign(snap(), {pillRun:H.el('statusPill').classList.contains('run')}); G.F.end=fin();   // первый кадр раунда (волна ещё не создана): форма не сдвинута — одна попытка, без двойника
    G.G={ser:ser(69)}; seeded(70, ()=>H.el('stir2').onclick()); H.play(); G.G.after=snap(); G.G.end=fin();   // Stop сразу после нажатия (ни одного шага раунда) — то же
    restore(); out.grab=G;
    checks.grab=G.A.p0.runDet===1 && G.A.p0.E>1.05 && G.A.mid.stir && G.A.mid.lit==='01' && G.A.mid.round===1 && G.A.same && !G.A.after.stir && !G.A.after.running && G.A.after.lit==='00' && G.A.after.noAuto===true && G.A.after.round===0 && !G.A.after.ext && G.A.after.play==='Physics' && /^S cancelled/.test(G.A.after.status) && !G.A.p.pending && /^P done · /.test(G.A.p.status) &&
      G.B.mid.stir && G.B.mid.lit==='10' && !G.B.after.stir && G.B.after.lit==='00' && G.B.after.noAuto===true && G.B.after.round===0 && /S stopped: physics engine error \(boom\)/.test(G.B.after.status) && !G.B.p.pending &&
      G.D.r1.pending && G.D.r1.round===1 && eq(G.D.r1.last,[2]) && !!G.D.mid && G.D.mid.stir && G.D.mid.lit==='01' && G.D.mid.round===2 && G.D.after.noAuto===true && G.D.after.round===1 && !G.D.after.stir && !G.D.p.pending &&
      G.E.ser.n===3 && /^S cancelled/.test(G.E.after.status) && !G.E.after.stir && !G.E.after.running && G.E.after.pillRun===false && /^P done · Min: /.test(G.E.end.status) && G.E.end.energies.length===2 && G.E.end.energies[0]===G.E.ser.best && G.E.end.shownE<=G.E.ser.best*(1+1e-9) && !G.E.end.pending &&
      G.F.first.mode==='remap?' && G.F.first.pillRun===true && /^S cancelled/.test(G.F.after.status) && G.F.after.pillRun===false && G.F.after.play==='Physics' && G.F.end.energies.length<=1 && Math.abs(G.F.end.shownE/G.F.ser.best-1)<1e-6 && /^P done · Min: [^,(]+ \(1: [^,)]+\)/.test(G.F.end.status) && !G.F.end.pending &&
      /^S cancelled/.test(G.G.after.status) && G.G.end.energies.length<=1 && Math.abs(G.G.end.shownE/G.G.ser.best-1)<1e-6 && /^P done · Min: [^,(]+ \(1: [^,)]+\)/.test(G.G.end.status); }

  if(only.includes('autocap')){ const A={rounds:[]}; restore(); window.__stirCfg(pageDef); SREP.shadow=false; const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;   // 5.02-exp: предел автоповтора (SREP.rounds раундов подряд) считается от последнего НАЖАТИЯ: метод, нажатый после трёх раундов другого метода, получает свои три (в 5.01-exp — ни одного автоповтора)
    A.p0=shortTangle(71, 12);
    const toEnd=(how)=>{ const lit=D().lit; let k=0; while(_stir && k<100000){ window.__knotStir(1); k++; } runEnd(100000); A.rounds.push({how, lit, E:+normE().toFixed(2), round:D().round, pending:!!window.__stirAutoPending}); };
    const autoGo=()=>{ const go=window.__stirAutoPending; window.__stirAutoPending=null; if(!go) return false; go(); return !!_stir; };
    seeded(72, ()=>{ H.el('stir1').onclick(); toEnd('click 1'); while(autoGo() && A.rounds.length<8) toEnd('auto'); A.n1=A.rounds.length;
      H.el('stir2').onclick(); toEnd('click 2'); while(autoGo() && A.rounds.length<16) toEnd('auto'); });
    ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; if(_stir) H.play(); if(H.running()) H.play(); restore(); out.autocap=A; const r=A.rounds, n1=A.n1;
    checks.autocap=A.p0.runDet===1 && n1===srep0.rounds && r.slice(0,n1).every((q,i)=>eq(q.lit,[1]) && q.round===i+1 && q.E>1.05 && q.pending===(i<n1-1)) &&
      r.length>n1 && r.length<=2*srep0.rounds && r.slice(n1).every((q,i)=>eq(q.lit,[2]) && q.round===n1+i+1) && (r[n1].E<=1.05 || (r[n1].pending && r.length>=n1+2)); }

  if(only.includes('replan')){ window.__probeCfg({on:false});   // 5.06-exp: раздел сверяет длину раунда до шага — пробы Physics (узлу с det 1 первая положена на 500-м шаге) здесь выключены
    const P={}; restore(); window.__stirCfg(pageDef); const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N, e0=SREP.exitE, f0=SREP.exitFrac;   // 5.02-exp: обходы и скорость, сменённые посреди раунда, меняют его длину (в 5.01-exp длина оставалась прежней, а счёт обходов расходился с делом); 5.03-exp: уже пройденный методом ПУТЬ остаётся, остаток — по новым значениям (в 5.02-exp сохранялась пройденная доля хода)
    const tangle=(seed)=>{ fresh(()=>unknot(14), 1, 2); ROD_CAP_MIN=40; ROD_CAP_PER_N=0; window.__stirAutoPending=null; seeded(seed, ()=>H.play()); runEnd(100000); };
    SREP.exitE=0; SREP.exitFrac=0; SREP.shadow=false;   // ранний выход выключен (оба правила): меряется только счёт хода
    tangle(170); window.__stirCfg({s2l:4, s2v:0.5}); seeded(171, ()=>{ window.__stirSet([2]); window.__knotStir(200); });
    { const w=D().sw; P.laps={N, det:_runDet, max0:w.maxSteps, i:w.i, gone:w.gone, travel:w.travel}; window.__stirCfg({s2l:1}); const v=D().sw; P.laps.max1=v.maxSteps; P.laps.travel1=v.travel; P.laps.gone1=v.gone; P.laps.status=status().slice(0,80);
      let k=0; while(_stir && k<100000){ window.__knotStir(1); k++; } P.laps.steps=_dbgStir.sw.steps; } if(H.running()) H.play(); window.__stirAutoPending=null;
    tangle(172); window.__stirCfg({s2l:2, s2v:0.5}); seeded(173, ()=>{ window.__stirSet([2]); window.__knotStir(100); });
    { const w=D().sw; P.speed={N, max0:w.maxSteps, vg0:w.vg, i:w.i}; window.__stirCfg({s2v:2}); const v=D().sw; P.speed.max1=v.maxSteps; P.speed.vg1=v.vg;
      let k=0; while(_stir && k<100000){ window.__knotStir(1); k++; } P.speed.steps=_dbgStir.sw.steps; P.speed.lapsSum=_dbgStir.sw.laps; } if(H.running()) H.play();
    SREP.exitE=e0; SREP.exitFrac=f0; SREP.shadow=srep0.shadow; ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; window.__stirAutoPending=null; restore(); window.__probeCfg({on:true}); out.replan=P; const L=P.laps, S=P.speed;
    checks.replan=L.det===1 && L.max0===Math.round(4*L.N/0.5)+1 && L.i===200 && Math.abs(L.travel1-L.N)<1e-9 && Math.abs(L.gone1-L.gone)<1e-9 && L.gone>0 && L.max1===200+Math.round((L.travel1-L.gone1)/0.5)+1 && L.max1<L.max0/3 && (L.steps===L.max1 || L.steps===L.max1-1) && !/lap \d+\/4/.test(L.status) &&
      S.max0===Math.round(2*S.N/0.5)+1 && S.vg0===0.5 && S.i===100 && S.vg1===2 && S.max1===100+Math.round((2*S.N-50)/2)+1 && (S.steps===S.max1 || S.steps===S.max1-1) && Math.abs(S.lapsSum-2)<0.05; }

  if(only.includes('pairs')){ const Q={cases:[]}; restore();   // 5.02-exp: список пар груш полон НА КАЖДОМ шаге, и между сборками тоже — узкие груши (ширина 0.01), зона Z = 3, четверть вершины за шаг: сила страницы против полного перебора пар 240 шагов подряд (в 5.01-exp пары у края зоны выпадали из списка на шаг-другой: расхождение до 9 %)
    const one=(name, setArr, cfg, bg)=>{ toRest(KN.rand30.prep, 1, 3, 180); window.__stirCfg(pageDef); window.__stirCfg(cfg); const q={name, N, bad:0, relMax:0, steps:0};
      seeded(181, ()=>{ window.__stirSet(setArr); window.__knotStir(1); for(let k=0;k<240 && _stir;k++){ const e=relDiff(_rodExt, brute(bg).F); if(e>q.relMax) q.relMax=e; if(!(e<=1e-9)) q.bad++; q.steps++; window.__knotStir(1); } });
      if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; Q.cases.push(q); };
    one('bg 1, Z 3, w 0.01', [2], {s2z:3, s2w:0.01, s2v:0.25, s2n:4}, true); one('bg 0, Z 3, w 0.01', [2], {s2b:0, s2z:3, s2w:0.01, s2v:0.25, s2n:4}, false); one('Stir 1+2, Z 3, w 0.01', [1,2], {s2z:3, s2w:0.01, s2v:0.25, s2n:4}, true);
    restore(); out.pairs=Q; checks.pairs=Q.cases.length===3 && Q.cases.every(q=>q.N>500 && q.steps===240 && q.bad===0 && q.relMax<1e-9); }

  if(only.includes('thicknow')){ const T={}; restore(); window.__stirCfg(pageDef); toRest(KN.trefoil.prep, 1, 4, 200);   // 5.02-exp: смена Thick. посреди раунда — сила следующего шага сразу по новой толщине (в 5.01-exp один шаг шёл с мягким ядром и радиусом прежней: расхождение до 5 %)
    seeded(201, ()=>{ window.__stirSet([1,2]); window.__knotStir(40); }); T.before=relDiff(_rodExt, brute(true).F);
    H.setSlider('thick', 6); T.after=relDiff(_rodExt, brute(true).F); window.__knotStir(1); T.next=relDiff(_rodExt, brute(true).F);
    H.setSlider('thick', 3); T.after2=relDiff(_rodExt, brute(true).F);
    if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; restore(); out.thicknow=T;
    checks.thicknow=T.before<1e-9 && T.after<1e-9 && T.next<1e-9 && T.after2<1e-9; }

  if(only.includes('order')){ const O={}; restore(); window.__stirCfg(pageDef); const sh=SREP.shadow, e0=SREP.exitE, f0=SREP.exitFrac; SREP.shadow=false; SREP.exitE=0; SREP.exitFrac=0;   // 5.03-exp: длина раунда не зависит от порядка нажатий — раунд длится, пока свои обходы не сделает КАЖДЫЙ горящий метод, считая от своего включения (в 5.02-exp ход считался по набору первого нажатия: «Stir 2, затем Stir 3» на трилистнике кончался на 4·N шагах, волны проходили 0.39 обхода). Ранний выход выключен: меряется только счёт
    const GAP=40, run=(seq)=>{ toRest(KN.trefoil.prep, 1, 5, 181); const q={N, seq:seq.join('>')}; seeded(182, ()=>{
        if(seq.length===1 && Array.isArray(seq[0])){ window.__stirSet(seq[0]); window.__knotStir(1); }
        else { H.el('stir'+seq[0]).onclick(); for(let i=1;i<seq.length;i++){ window.__knotStir(GAP); H.el('stir'+seq[i]).onclick(); } }
        q.lit=D().lit; q.lead=D().sw.lead; let k=0; while(_stir && k<200000){ window.__knotStir(50); k+=50; } });
      const sw=_dbgStir.sw; q.steps=sw.steps; q.lapsBy=sw.lapsBy; q.released=sw.released; if(H.running()) runEnd(100000); q.end=status().slice(0,110); q.det=_detRobust(3); window.__stirAutoPending=null; return q; };
    O.at=run([[1,2]]); O.c=run([1,2]); O.d=run([2,1]);   // 5.07-exp: порядок нажатий Stir 1 / Stir 2 (прежде — и пары со Stir 3)
    { toRest(KN.trefoil.prep, 1, 5, 181); window.__stirCfg({s2v:0.02}); const e={N}; seeded(183, ()=>{ window.__stirSet([1,2]); window.__knotStir(3000); e.before={lit:D().lit, done1:+(D().sw.done[0]/N).toFixed(3), lead:D().sw.lead, i:D().sw.i};   // груши медленные (обход — N/0.02 шагов), окно Stir 1 свой обход уже прошло
        H.el('stir2').onclick(); e.after={stir:!!_stir, lit:D().lit, done1:D().sw? D().sw.done[0] : null, lead:D().sw? D().sw.lead : null, max:D().sw? D().sw.maxSteps : null}; let k=0; while(_stir && k<200000){ window.__knotStir(50); k+=50; } });
      const sw=_dbgStir.sw; e.steps=sw.steps; e.lapsBy=sw.lapsBy; e.released=sw.released; if(H.running()) runEnd(100000); e.end=status().slice(0,140); window.__stirCfg(pageDef); window.__stirAutoPending=null; O.e=e; }   // отпустили Stir 2 — Stir 1 не гаснет вместе с ним, а получает свой обход заново
    SREP.shadow=sh; SREP.exitE=e0; SREP.exitFrac=f0; restore(); out.order=O; const full=q=>Math.round(q.N/0.1);   // обход окна Stir 1: N / 0.1 шагов (груши идут быстрее: N / 0.25)
    checks.order=eq(O.at.lit,[1,2]) && O.at.lead===1 && Math.abs(O.at.steps-full(O.at))<=1 && O.at.lapsBy[0]>=0.999 && O.at.lapsBy[0]<1.01 && O.at.lapsBy[1]>=0.999 &&
      eq(O.c.lit,[1,2]) && O.c.lead===1 && Math.abs(O.c.steps-full(O.c))<=1 && O.c.lapsBy[0]>=0.999 && O.c.lapsBy[1]>=0.999 &&                                     // Stir 2 зажжён вторым: успевает свой обход внутри обхода окна
      eq(O.d.lit,[1,2]) && O.d.lead===1 && Math.abs(O.d.steps-(GAP+full(O.d)))<=1 && O.d.lapsBy[0]>=0.999 && O.d.lapsBy[0]<1.01 && O.d.lapsBy[1]>=0.999 &&          // Stir 1 зажжён вторым: свой обход он получает целиком
      [O.at,O.c,O.d].every(q=>q.det===3 && !q.released && q.lapsBy.length===2 && /^P done \(round 1 after S\)/.test(q.end)) &&
      eq(O.e.before.lit,[1,2]) && O.e.before.done1>1 && O.e.before.lead===2 && O.e.after.stir && eq(O.e.after.lit,[1]) && O.e.after.done1===0 && O.e.after.lead===1 && O.e.after.max===3000+full(O.e)+1 && Math.abs(O.e.steps-(3000+full(O.e)))<=1 && !O.e.released && /\(Stir 1\+2\) done \(\d+ steps\)/.test(O.e.end); }

  if(only.includes('overp')){ const V={}; restore(); window.__stirCfg(pageDef);   // 5.03-exp: кнопка Stir нажата, пока идёт P (слова владельца: «при любом Stir физика продолжает работать… эффекты Stir накладываются поверх основной физики»): раунд стартует с формы идущей попытки, Stop не нужен; отпустили — физика идёт дальше до покоя
    fresh(KN.figure8.prep, 3, 5); seeded(191, ()=>H.play()); H.step(8); const inv0=lab.knotInvariant(flat(verts)), x0=flat(verts), st0=stepCounter;
    V.during={running:H.running(), hid:hid(), lit:lits(), infl:+_inflate.toFixed(4), K:_msK, status:status().slice(0,40)};
    seeded(192, ()=>H.el('stir2').onclick());
    { const x1=flat(verts); let dm=0; for(let i=0;i<x0.length;i++) dm=Math.max(dm, Math.abs(x1[i]-x0[i])); V.click={stir:!!_stir, running:H.running(), lit:D().lit, btn:lits(), hid:hid(), round:D().round, movedL0:dm/L0, play:H.el('play').textContent, status:status().slice(0,60), E0:_sw? _sw.E0 : null, K:_msK}; }
    window.__knotStir(60); V.mid={stir:!!_stir, driven:!!(_rodInfo && _rodInfo.driven), ext:D().ext, i:D().sw? D().sw.i : -1, lit:D().lit};
    H.el('stir1').onclick(); window.__knotStir(40); V.both={lit:D().lit, mul:D().mul, i:D().sw? D().sw.i : -1};   // 5.07-exp: к грушам — окно Stir 1 (прежде — Stir 3)
    H.el('stir2').onclick(); H.el('stir1').onclick();   // отпущены обе: эффекты сняты
    V.rel={stir:!!_stir, running:H.running(), lit:lits(), hid:hid(), ext:D().ext, mul:D().mul, status:status().slice(0,60)}; H.step(1); V.rel.driven=!!(_rodInfo && _rodInfo.driven); runEnd(200000);
    const inv1=lab.knotInvariant(flat(verts)); V.end={status:status().slice(0,190), det:_detRobust(3), invOk:inv1.ok && lab.sameKnotInvariant(inv0, inv1), clear:clearNow(), reason:window.__knotRod().endReason, hid:hid(), lit:lits(), pending:!!window.__stirAutoPending};
    // раунд начат поверх идущей серии попыток и тут же отменён кнопкой Stop: лучшая из законченных попыток остаётся в зачёте следующей Physics (разбор 5.03: раньше она выпадала — «P done · Min» показывал одну новую попытку, главный вид — её же)
    { fresh(()=>rknot(14, 777), 5, 4); seeded(193, ()=>{ H.play(); let k=0; while(H.running() && !(_msRound===2 && stepCounter>=10) && k<400000){ H.step(5); k+=5; } });
      const done0=_msEnergies.filter(e=>isFinite(e) && e>0), best0=_msBest? _msBest.E : NaN;   /* рекорд серии по правилам страницы («липкий») */ V.ser={running:H.running(), round:_msRound, K:_msK, done:done0.map(e=>+e.toFixed(4)), best:+best0.toFixed(4)};
      seeded(194, ()=>H.el('stir2').onclick()); window.__knotStir(60); H.play();   // Stop посреди раунда — отмена
      V.canc={stir:!!_stir, running:H.running(), status:status().slice(0,60), play:H.el('play').textContent, round:D().round, noAuto:D().noAuto, pillRun:H.el('statusPill').classList.contains('run')};
      H.play(); runEnd(400000);
      V.after={status:status().slice(0,120), energies:_msEnergies.map(e=>+e.toFixed(4)), shownE:+normE().toFixed(4), pending:!!window.__stirAutoPending, det:[knotDet, _detRobust(3)], clear:clearNow()}; }
    restore(); out.overp=V;
    checks.overp=V.ser.running && V.ser.round===2 && V.ser.K===5 && V.ser.done.length===2 && V.ser.best>4 &&
      !V.canc.stir && !V.canc.running && /^S cancelled · Physics runs P from this shape/.test(V.canc.status) && V.canc.play==='Physics' && V.canc.round===0 && V.canc.noAuto && V.canc.pillRun===false &&
      /^P done · Min: /.test(V.after.status) && V.after.energies.length===2 && V.after.energies[0]===V.ser.best && V.after.shownE<=V.ser.best*(1+1e-9) && !V.after.pending && V.after.det[0]===V.after.det[1] && V.after.clear>=0.999 &&
      V.during.running && V.during.hid==='00' && V.during.lit==='00' && V.during.K===3 && /^P \(Physics\) · try 1\/3/.test(V.during.status) &&
      V.click.stir && V.click.running && eq(V.click.lit,[2]) && V.click.btn==='01' && V.click.hid==='00' && V.click.round===1 && V.click.movedL0<1e-9 && V.click.play==='Stop' && /^S \(Stir 2: /.test(V.click.status) && V.click.E0===0 &&   // раунд не из покоя и законченных попыток нет — правило «почти развязан» действует только абсолютным порогом
      V.mid.stir && V.mid.driven && V.mid.ext && V.mid.i===60 && eq(V.both.lit,[1,2]) && V.both.mul && V.both.i===100 &&
      !V.rel.stir && V.rel.running && V.rel.lit==='00' && V.rel.hid==='00' && !V.rel.ext && !V.rel.mul && !V.rel.driven && /^P \(Physics\) · round 1 after S/.test(V.rel.status) &&
      /^P done \(round 1 after S\).*\(Stir 1\+2\) released \(100 steps\)/.test(V.end.status) && V.end.det===5 && V.end.invOk && V.end.clear>=0.999 && V.end.reason==='equilibrium' && V.end.hid==='00' && V.end.lit==='00' && !V.end.pending; }

  if(only.includes('status2')){ const T={};   // 5.03-exp: строка статуса в две части — полный текст остаётся в #status (его читают стенд и телеметрия), на экране слова отдельно, числа отдельно, каждое в ячейке постоянной ширины; ячейка фазы — последней
    const sp=t=>{ setStatus(t); const v=window.__statusView(); return {text:v.text, cells:v.cells.map(c=>(c.l? c.l+' ' : '')+c.v+(c.u? ' '+c.u : '')), w:v.cells.map(c=>c.w), k:v.cells.map(c=>c.k).join(','), full:H.dbg().status===t, ch:+v.cells.reduce((a,c)=>a+(c.l? c.l.length+0.7 : 0)+c.w+(c.u? c.u.length+0.7 : 0), 0).toFixed(1)}; };   // ch — ширина строки чисел в знаках (подписи, промежуток 0.7 знака, ячейки значений; без промежутков между ячейками)
    T.p=sp('P (Physics) · try 2/5 · 37% · straightening, step 1234 · E 12.3 · min 11.9 · motion 0.012 edge/step');
    T.sw=sp('P (Physics) · round 1 after S · 4% · swelling 61% · E 1.23e+3 · min — · motion <0.001 edge/step · thread at 61% of the set thickness');
    T.par=sp('P (Physics) · tries 2/5 done, 3 running · 41% · straightening, step 300 · E 9.87 · min 9.80 · motion 0.004 edge/step');
    T.s=sp('S (Stir 1+2: stiff window ×10000 under self-repulsion + 4 pears) · round 2 · lap 3/40 · 12% · E 45.2 · ⚠ force off (the engine backed it off after rejected steps)');
    T.fin=sp('P done (round 1 after S) · Min: 1.00 (1: 1.00) · S: pears ×4 on self-repulsion (Stir 2) loosened the knot (69440 steps)');
    T.stop=sp('P (Physics) · round 1 after S · try 2/2 · 56% · straightening, step 277 · E 4.52 · min 4.52 · S: stiff waves ×1 + self-repulsion (Stir 1) done (2631 steps) · stopped');
    T.idle=sp('knot built — press ▶ Physics');
    T.big=sp('P (Physics) · 2% · swelling 12% · E 2.61e+5 · min 1.23e+6 · motion 0.300 edge/step');   // разбор 5.03: числа от ста тысяч (Ê лифта у узлов в 300 пересечений) пишутся в те же пять знаков — ячейка не растёт и соседей не сдвигает
    T.e5=sp('P (Physics) · 9% · straightening, step 7 · E 9.65e+4 · min 9.99e+4 · motion 0.300 edge/step');
    T.laps=sp('S (Stir 2: 4 pears on self-repulsion) · round 1 · lap 100/200 · 50% · E 45.2');   // ширина ячейки обхода — по числу запланированных обходов
    fresh(KN.trefoil.prep, 1, 5); seeded(201, ()=>H.play()); H.step(3); setStatus(runStatus()); { const v=window.__statusView(); T.live={text:v.text, k:v.cells.map(c=>c.k).join(','), full:H.dbg().status}; } H.play();
    out.status2=T;
    checks.status2=[T.p,T.sw,T.par,T.s,T.fin,T.stop,T.idle].every(q=>q.full) &&
      T.p.text==='P (Physics) · try 2/5' && eq(T.p.cells,['37%','E 12.3','min 11.9','motion 0.012','straightening, step 1234']) && T.p.k==='pct,E,min,mo,ph' &&
      T.sw.text==='P (Physics) · round 1 after S · thread at 61% of the set thickness' && eq(T.sw.cells,['4%','E 1230','min —','motion <0.001','swelling 61%']) &&
      T.par.text==='P (Physics)' && eq(T.par.cells,['tries 2/5','run 3','41%','E 9.87','min 9.80','motion 0.004','straightening, step 300']) &&
      T.s.text==='S (Stir 1+2: stiff window ×10000 under self-repulsion + 4 pears) · round 2 · ⚠ force off (the engine backed it off after rejected steps)' && eq(T.s.cells,['lap 3/40','12%','E 45.2']) &&
      T.fin.cells.length===0 && T.fin.text==='P done (round 1 after S) · Min: 1.00 (1: 1.00) · S: pears ×4 on self-repulsion (Stir 2) loosened the knot (69440 steps)' &&
      T.stop.text==='P (Physics) · round 1 after S · try 2/2 · stopped · S: stiff waves ×1 + self-repulsion (Stir 1) done (2631 steps)' && eq(T.stop.cells,['56%','E 4.52','min 4.52','straightening, step 277']) &&
      T.idle.cells.length===0 && T.idle.text==='knot built — press ▶ Physics' && [T.p,T.sw,T.par,T.s,T.stop].every(q=>q.w.every(w=>w>=2 && w<=7)) &&
      eq(T.big.cells,['2%','E 2.6e5','min 1.2e6','motion 0.300','swelling 12%']) && eq(T.e5.cells,['9%','E 96500','min 99900','motion 0.300','straightening, step 7']) && eq(T.big.w, T.e5.w) &&
      eq(T.laps.cells,['lap 100/200','50%','E 45.2']) && T.laps.w[0]===7 && T.s.w[0]===5 &&
      T.par.ch<=74 && T.p.ch<=58 &&   // строка чисел параллельной серии — не шире 74 знаков: с шестью промежутками по 12 px это ~580 px и помещается в одну строку при окне 1280 px (с подписями «tries done», «running» и единицей «edge/step» было 92 знака, 720 px, и плашка меняла высоту)
      /^P \(Physics\)/.test(T.live.text) && /^pct,E,min,mo,ph$/.test(T.live.k) && /^P \(Physics\) · \d+% · (swelling \d+%|straightening, step \d+) · E /.test(T.live.full); }

  if(only.includes('nogain')){ const G={}; restore(); window.__stirCfg(pageDef); const laps0=SREP.laps; SREP.laps=1;   // 5.03-exp: раунд, после которого узел вернулся к прежней энергии покоя, ничего не изменил — автоповтора нет, в статусе «Stir changed nothing». Узел — торический T(3,5): det 1 (страница считает его «возможно тривиальным»), но он НЕ тривиален; в 5.02-exp одно нажатие Stir давало три полных раунда (замер: 48–128 тысяч шагов) с возвратом к той же форме. Обходов здесь 1 — тест короче
    const torus=(p, q, M)=>{ const pts=[]; for(let i=0;i<M;i++){ const t=2*Math.PI*i/M, r=2+Math.cos(q*t); pts.push({x:r*Math.cos(p*t), y:r*Math.sin(p*t), z:Math.sin(q*t)}); } return pts; };
    const build3D=(pts)=>{ const M=pts.length, cum=[0]; for(let i=1;i<=M;i++){ const a=pts[i-1], b=pts[i%M]; cum.push(cum[i-1]+Math.hypot(b.x-a.x, b.y-a.y)); } const tot=cum[M];
      const at=(f)=>{ f=((f%1)+1)%1; const s=f*tot; let lo=0, hi=M; while(lo<hi){ const m=(lo+hi)>>1; if(cum[m+1]<=s) lo=m+1; else hi=m; } const i=Math.min(M-1, lo), a=pts[i], b=pts[(i+1)%M], seg=cum[i+1]-cum[i], u=seg>0? (s-cum[i])/seg : 0; return a.z+(b.z-a.z)*u; };
      raw=fitToCanvas(pts.map(q=>({x:q.x, y:q.y})), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, false);
      for(const c of crossings){ c.over=(at(c.sA/totalLen2D)>at(c.sB/totalLen2D))? 'A' : 'B'; c.pending=false; } updateCrossInfo(); updateKnotType(); return {nc:crossings.length, det:knotDet, isUnknot}; };
    fresh(()=>{ G.knot=build3D(torus(3, 5, 900)); }, 2, 5); seeded(211, ()=>H.play()); runEnd(200000); G.p0={E:+normE().toFixed(5), runDet:_runDet, status:status().slice(0,90)}; window.__stirAutoPending=null;
    const inv0=lab.knotInvariant(flat(verts));
    seeded(212, ()=>{ H.el('stir1').onclick(); G.start={lit:D().lit, max:D().sw? D().sw.maxSteps : null, status:status().slice(0,80)}; let k=0; while(_stir && k<200000){ window.__knotStir(50); k+=50; } });
    G.S={steps:_dbgStir.sw.steps, loose:_dbgStir.sw.loose, released:_dbgStir.sw.released}; runEnd(200000); const inv1=lab.knotInvariant(flat(verts));
    G.end={status:status().slice(0,220), E:+normE().toFixed(5), same:stirSame(), pending:!!window.__stirAutoPending, run:_stirRun, noAuto:D().noAuto, det:_detRobust(3), invOk:inv1.ok && lab.sameKnotInvariant(inv0, inv1), reason:window.__knotRod().endReason};
    { const na=_stirNoAuto; SREP.same=0; _stirNoAuto=false; G.off={same:stirSame(), next:stirAutoNext()}; SREP.same=srep0.same; _stirNoAuto=na; }   // порог 0 — правило выключено: автоповтор был бы назначен, как в 5.02-exp (запрет цепочки на время пробы снят)
    // цепочка, остановленная правилом, не возобновляется от обычной Physics (разбор 5.03: стоило сдвинуть Thick. — энергия покоя становилась другой, и раунд S стартовал сам, без нажатия)
    H.play(); runEnd(200000); G.phys1={status:status().slice(0,110), pending:!!window.__stirAutoPending, stir:!!_stir};
    H.setSlider('thick', 4); H.play(); runEnd(200000); G.phys2={status:status().slice(0,110), E:+normE().toFixed(4), pending:!!window.__stirAutoPending, stir:!!_stir, noAuto:D().noAuto, same:stirSame()}; window.__stirAutoPending=null; H.setSlider('thick', 5);
    // настоящий узел (det 3): автоповтора у него нет и так, а пометка та же
    toRest(KN.trefoil.prep, 1, 5, 213); seeded(214, ()=>{ H.el('stir2').onclick();   // 5.07-exp: Stir 2 (прежде — Stir 3)
      let k=0; while(_stir && k<100000){ window.__knotStir(50); k+=50; } }); runEnd(100000); G.tre={status:status().slice(0,200), same:stirSame(), pending:!!window.__stirAutoPending};
    SREP.laps=laps0; restore(); out.nogain=G;
    checks.nogain=G.knot.nc===10 && G.knot.det===1 && G.knot.isUnknot && G.p0.runDet===1 && G.p0.E>8 && /local minimum \(not a circle\)/.test(G.p0.status) && eq(G.start.lit,[1]) && G.S.steps>1000 && !G.S.loose && !G.S.released &&
      /^P done \(round 1 after S\).*\(Stir 1\) done \(\d+ steps\) · Stir changed nothing$/.test(G.end.status) && Math.abs(G.end.E/G.p0.E-1)<1e-3 && G.end.same && !G.end.pending && G.end.run===1 && G.end.noAuto && G.end.det===1 && G.end.invOk && G.end.reason==='equilibrium' &&
      !G.off.same && G.off.next===true && !G.phys1.pending && !G.phys1.stir && /^P done/.test(G.phys1.status) && !G.phys2.pending && !G.phys2.stir && G.phys2.noAuto && !G.phys2.same && Math.abs(G.phys2.E/G.end.E-1)>1e-3 && /^P done/.test(G.phys2.status) &&
      / · Stir changed nothing$/.test(G.tre.status) && G.tre.same && !G.tre.pending; }

  if(only.includes('flip')){ const F={}; restore(); window.__stirCfg(pageDef);   // 5.03-exp (разбор): узел с несколькими формами покоя почти равной энергии (14 пересечений, det 13: Ê 8.527…8.547). Раунд переводит нить из одной формы в другую — энергия та же до сотых долей процента и на экране те же цифры, а форма другая: это НЕ «Stir changed nothing» (до правки пометка ставилась по одной энергии)
    const sdiff=(a, b)=>{ let m=0; for(let i=0;i<a.length;i++) m=Math.max(m, Math.abs(a[i]-b[i])); return m/a.R; };
    seeded(2002, ()=>{ fresh(()=>rknot(14, 777), 1, 4); H.play(); runEnd(400000); F.p0={E:normE(), shown:fmtE(normE()), status:status().slice(0,60), det:[knotDet, _detRobust(3)]}; F.sig0=shapeSig();
      H.el('stir2').onclick(); F.fromRest=isFinite(_stirE0); let k=0; while(_stir && k<200000){ window.__knotStir(50); k+=50; } runEnd(400000); });
    const st=status(); F.end={Etry:_lastTryE, shown:fmtE(_lastTryE), dEpct:+(100*(_lastTryE/F.p0.E-1)).toFixed(4), shapeDiffR:+(100*sdiff(F.sig0, _lastTrySig)).toFixed(2), same:stirSame(), note:/changed nothing|untangled already/.test(st), status:st.slice(0,170), det:_detRobust(3)};
    F.pre=Math.abs(F.end.dEpct)<100*SREP.same && F.end.shown===F.p0.shown && F.end.shapeDiffR>2;   // случай действительно тот: энергия и показ те же, форма другая
    delete F.sig0; restore(); out.flip=F;
    checks.flip=F.fromRest && F.p0.det[0]===13 && F.end.det===13 && (F.pre || +process.version.slice(1).split('.')[0]!==22) &&   // на другой версии Node траектория может дать другой исход — тогда проверяется только общее правило
      (F.end.note? (F.end.same && F.end.shown===F.p0.shown && F.end.shapeDiffR<100*SREP.sameX) : !F.end.same) && (!F.pre || (!F.end.same && !F.end.note)); }

  if(only.includes('probe')){ const P={}; restore(); window.__stirCfg(pageDef); const pr0=Object.assign({}, window.__probeCfg()), c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;   // 5.06-exp: пробы Physics внутри раунда Stir 2 (слова владельца: «Stir 2 нужно применять вместе с основным алгоритмом Physics»)
    const stepRound=(max, each)=>{ let k=0; while(_stir && k<max){ window.__knotStir(1); k++; if(each) each(k); } return k; };
    // (A) тривиальный запутанный узел (P оборвана пределом шагов — не распутан): первая же проба доводит до кольца — раунд кончается «untangled by Physics», не дожидаясь, пока узел распутается под силой
    fresh(()=>{ P.knot=unknot(+(env.S3_UNK||14)); }, 1, 2); ROD_CAP_MIN=40; ROD_CAP_PER_N=0; seeded(712, ()=>H.play()); runEnd(100000); ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; window.__stirAutoPending=null;
    P.a0={E:+normE().toFixed(3), free:shadowFree(), X:shadowCount(), runDet:_runDet};
    SREP.exitE=0; SREP.exitFrac=0; window.__probeCfg({on:true, minGap:40, chk:10, off:30, goX:1e9, goFall:0, x0:'first', drop:0.8});
    { let inProbe=0, extInProbe=0, mulInProbe=0, pearMoved=0, doneMoved=0, iMoved=0, lit='', pc=null, dn=null, wi=-1, extBefore=0, maxSteps=0;
      seeded(713, ()=>{ window.__stirSet([2]); window.__knotStir(1); maxSteps=D().sw.maxSteps; stepRound(200000, ()=>{ const W=_sw; if(!W) return;
        if(W.pb){ inProbe++; if(_rodExt) extInProbe++; if(_rodMul) mulInProbe++; if(pc){ if(W.pears.some((q,i)=>q.c!==pc[i])) pearMoved++; if(W.done.some((d,i)=>d!==dn[i])) doneMoved++; if(W.i!==wi) iMoved++; } else { pc=W.pears.map(q=>q.c); dn=W.done.slice(); wi=W.i; } if(!lit) lit=status().slice(0,90); }
        else { if(_rodExt) extBefore++; pc=null; } }); });
      const sw=_dbgStir.sw; P.A={steps:sw.steps, max:maxSteps, loose:sw.loose, why:sw.why, probes:sw.probes, probeSteps:sw.probeSteps, probeGo:sw.probeGo, log:sw.probeLog, inProbe, extInProbe, mulInProbe, pearMoved, doneMoved, iMoved, extBefore, lit}; }
    runEnd(200000); P.A.end={status:status().slice(0,200), E:+normE().toFixed(4), det:_detRobust(3), free:shadowFree(), clear:clearNow()}; window.__stirAutoPending=null;
    checks.probeWins=P.knot.isUnknot && P.a0.runDet===1 && P.a0.free===false && P.a0.X>0 && P.A.loose===true && P.A.why==='physics' && P.A.probes===1 && P.A.probeGo===1 && P.A.probeSteps>=30 && P.A.inProbe>=P.A.probeSteps-1 && P.A.steps>=40 && P.A.steps<60 && P.A.steps<0.1*P.A.max
      && P.A.extInProbe===0 && P.A.mulInProbe===0 && P.A.pearMoved===0 && P.A.doneMoved===0 && P.A.iMoved===0 && P.A.extBefore>=30 && /Physics probe/.test(P.A.lit)
      && /untangled by Physics \(\d+ steps \+ \d+ of Physics in 1 probe\)/.test(P.A.end.status) && /· circle/.test(P.A.end.status) && P.A.end.E<1.02 && P.A.end.det===1 && P.A.end.clear>=0.999;
    // (B) настоящий узел: проба не помогла (ни «тень», ни спад Ê) — сила возвращается, груши идут дальше с того же места, раунд доходит до своего конца; новых проб нет (рекорду «тени» взяться неоткуда)
    restore(); window.__stirCfg(pageDef); window.__stirCfg({s2l:2}); toRest(KN.trefoil.prep, 1, 5, 720); const xB=flat(verts), invB=lab.knotInvariant(xB);
    window.__probeCfg({on:true, det1:false, minGap:60, chk:10, off:20, goX:-1, goFall:0, x0:'first', drop:0.8});
    { let extAfter=0, sawProbe=false, afterProbe=false, pcBefore=null, pcAfter=null, maxSteps=0, probeLen=0;
      seeded(721, ()=>{ window.__stirSet([2]); window.__knotStir(1); maxSteps=D().sw.maxSteps; stepRound(400000, ()=>{ const W=_sw; if(!W) return;
        if(W.pb){ if(!sawProbe){ sawProbe=true; pcBefore=W.pears.map(q=>q.c); } probeLen++; }
        else if(sawProbe && !afterProbe){ afterProbe=true; pcAfter=W.pears.map(q=>q.c); }
        else if(afterProbe && _rodExt) extAfter++; }); });
      const sw=_dbgStir.sw, v=window.__stirCfg().s2v, n=N; P.B={steps:sw.steps, max:maxSteps, loose:sw.loose, why:sw.why, probes:sw.probes, probeSteps:sw.probeSteps, probeGo:sw.probeGo, laps:sw.lapsBy, extAfter, probeLen,
        pearJump:(pcBefore && pcAfter)? Math.max(...pcBefore.map((c,i)=>{ let d=Math.abs(pcAfter[i]-c)%n; d=Math.min(d, n-d); return d; })) : null, v}; }
    runEnd(200000); { const inv=lab.knotInvariant(flat(verts)); P.B.end={status:status().slice(0,200), E:+normE().toFixed(4), det:_detRobust(3), invOk:!!inv.ok && lab.sameKnotInvariant(invB, inv), clear:clearNow()}; } window.__stirAutoPending=null;
    checks.probeResumes=P.B.probes===1 && P.B.probeGo===0 && P.B.probeSteps===20 && P.B.loose===false && P.B.extAfter>100 && P.B.pearJump!==null && P.B.pearJump<=2*P.B.v+1e-9 && Math.abs(P.B.laps[1]-1)<0.02 && P.B.steps>=P.B.max-2
      && /done \(\d+ steps \+ 20 of Physics in 1 probe\)/.test(P.B.end.status) && P.B.end.det===3 && P.B.end.invOk && P.B.end.clear>=0.999;
    // (C) проба «до покоя» на настоящем узле: покой, а не кольцо — раунд идёт дальше с новой формы; тип узла и запрет 3×D целы
    restore(); window.__stirCfg(pageDef); window.__stirCfg({s2l:2}); toRest(()=>rknot(30, 4343), 1, 3, 730); const invC=lab.knotInvariant(flat(verts)), EC=normE();
    window.__probeCfg({on:true, det1:false, minGap:60, chk:10, off:20, goX:1e9, goFall:0, x0:'first', drop:0.8});
    seeded(731, ()=>{ window.__stirSet([2]); window.__knotStir(1); let k=1; while(_stir && k<400000){ window.__knotStir(20); k+=20; } });
    { const sw=_dbgStir.sw; P.C={steps:sw.steps, loose:sw.loose, why:sw.why, probes:sw.probes, probeSteps:sw.probeSteps, probeGo:sw.probeGo, log:sw.probeLog.slice(0,4), laps:sw.lapsBy}; }
    runEnd(400000); { const inv=lab.knotInvariant(flat(verts)); P.C.end={status:status().slice(0,200), E0:+EC.toFixed(3), E:+normE().toFixed(4), det:_detRobust(3), invOk:!!inv.ok && lab.sameKnotInvariant(invC, inv), clear:clearNow()}; } window.__stirAutoPending=null;
    checks.probeToRest=P.C.probes>=1 && P.C.probeGo>=1 && P.C.log.length>=1 && P.C.log[0][4]===1 && P.C.log[0][5]===1 && P.C.probeSteps>20 && P.C.loose===false && Math.abs(P.C.laps[1]-1)<0.02 && P.C.end.invOk && P.C.end.det===knotDet && P.C.end.clear>=0.999 && P.C.end.E<1.5*P.C.end.E0;
    // (D) выключатель и «только Stir 2»: PROBE.on = false — проб нет; Stir 1 без Stir 2 — проб нет и при включённых (5.07-exp: случая on3 — один Stir 3 — больше нет)
    const quick=(set, on, extra)=>{ restore(); window.__stirCfg(pageDef); window.__stirCfg(Object.assign({s2l:1}, extra||{})); SREP.laps=1; toRest(KN.trefoil.prep, 1, 5, 740); window.__probeCfg(Object.assign({}, pr0, {on, det1:false, minGap:40, chk:10, off:10, x0:'first'}));   // пробы разрешены и настоящему узлу — проверяется, каким методам они положены
      seeded(741, ()=>{ window.__stirSet(set); window.__knotStir(1); let k=1; while(_stir && k<200000){ window.__knotStir(20); k+=20; } }); const sw=_dbgStir.sw, r={probes:sw.probes, probeSteps:sw.probeSteps, steps:sw.steps}; runEnd(100000); r.status=status().slice(0,170); r.det=_detRobust(3); window.__stirAutoPending=null; return r; };
    P.D={off2:quick([2], false), on2:quick([2], true), on1:quick([1], true), on12:quick([1,2], true)};
    P.D.fieldOff=quick([2], true, {s2p:0}); P.D.fieldOff.s2p=window.__stirCfg().s2p; window.__stirCfg({s2p:1});   // поле «P» полосы отладки: 0 — проб нет
    checks.probeScope=P.D.off2.probes===0 && !/Physics/.test(P.D.off2.status) && P.D.on2.probes>=1 && /of Physics in \d+ probe/.test(P.D.on2.status) && P.D.on1.probes===0 && P.D.on12.probes>=1 && P.D.fieldOff.probes===0 && P.D.fieldOff.s2p===0 && [P.D.off2, P.D.on2, P.D.on1, P.D.on12].every(r=>r.det===3);
    // (E) Stop посреди пробы — отмена раунда, как обычно; отпускание последней кнопки посреди пробы — раунд кончается, P идёт дальше
    restore(); window.__stirCfg(pageDef); toRest(()=>rknot(30, 4343), 1, 3, 750); window.__probeCfg({on:true, det1:false, minGap:40, chk:10, off:400, goX:-1, goFall:0, x0:'first', drop:0.8});
    seeded(751, ()=>{ window.__stirSet([2]); window.__knotStir(1); let k=1; while(_stir && !( _sw && _sw.pb && _sw.pb.n>=5) && k<5000){ window.__knotStir(1); k++; } });
    P.E={inProbe:!!(_sw && _sw.pb)}; H.play(); P.E.afterStop={stir:!!_stir, sw:!!_sw, ext:!!_rodExt, mul:!!_rodMul, running:H.running(), lits:lits(), status:status().slice(0,120)};
    toRest(()=>rknot(30, 4343), 1, 3, 752); seeded(753, ()=>{ window.__stirSet([2]); window.__knotStir(1); let k=1; while(_stir && !( _sw && _sw.pb && _sw.pb.n>=5) && k<5000){ window.__knotStir(1); k++; } });
    P.E.inProbe2=!!(_sw && _sw.pb); H.el('stir2').onclick(); P.E.afterRelease={stir:!!_stir, sw:!!_sw, ext:!!_rodExt, running:H.running(), released:!!(_dbgStir && _dbgStir.sw && _dbgStir.sw.released), probes:_dbgStir && _dbgStir.sw? _dbgStir.sw.probes : null}; runEnd(400000); P.E.end={status:status().slice(0,170), det:_detRobust(3), clear:clearNow()}; window.__stirAutoPending=null;
    checks.probeStop=P.E.inProbe && !P.E.afterStop.stir && !P.E.afterStop.sw && !P.E.afterStop.ext && !P.E.afterStop.mul && !P.E.afterStop.running && P.E.afterStop.lits==='00'
      && P.E.inProbe2 && !P.E.afterRelease.sw && !P.E.afterRelease.ext && P.E.afterRelease.released && P.E.afterRelease.probes===1 && /released/.test(P.E.end.status) && P.E.end.det===knotDet && P.E.end.clear>=0.999;
    // (G) сторож замирания внутри пробы «до покоя» (на стенде он выключен — включаем люком с коротким окном, как в calm.js): проба кончается раньше строгого покоя, раунд идёт дальше; вне пробы сторож в раунде по-прежнему молчит
    const calm0=Object.assign({}, window.__calmCfg()); delete calm0.cuts; delete calm0.d;
    const goRest=(calmOn)=>{ restore(); window.__stirCfg(pageDef); toRest(()=>rknot(30, 4343), 1, 3, 730); window.__calmCfg(calmOn? {on:true, win:30, every:5, x:0.05, kkt:1e9} : {on:false});
      window.__probeCfg({on:true, det1:false, minGap:60, chk:10, off:20, goX:1e9, goFall:0, x0:'first', drop:0.8}); const cuts0=window.__calmCfg().cuts;
      seeded(731, ()=>{ window.__stirSet([2]); window.__knotStir(1); let k=1; while(_stir && k<400000){ window.__knotStir(20); k+=20; } }); const sw=_dbgStir.sw, r={probes:sw.probes, probeSteps:sw.probeSteps, log:sw.probeLog.slice(0,2), steps:sw.steps, laps:sw.lapsBy, cutsInRound:window.__calmCfg().cuts-cuts0};
      window.__calmCfg({on:false}); runEnd(400000); r.det=_detRobust(3); r.clear=clearNow(); window.__stirAutoPending=null; return r; };
    P.G={strict:goRest(false), calm:goRest(true)}; window.__calmCfg(calm0);
    checks.probeCalm=P.G.strict.probes>=1 && P.G.strict.log[0][5]===1 && P.G.calm.probes>=1 && P.G.calm.log[0][4]===1 && P.G.calm.log[0][5]===0 && P.G.calm.log[0][1]<P.G.strict.log[0][1] && P.G.calm.log[0][1]>=20+30
      && P.G.calm.cutsInRound===0 && Math.abs(P.G.calm.laps[1]-1)<0.02 && P.G.calm.det===knotDet && P.G.calm.clear>=0.999;
    // (H) застой: проб не было stale шагов — проба без рекорда; интервал между пробами — stale (не меньше minGap); рыхлому узлу (goXd) — сразу до покоя, и покой кончает её тут же
    const base30=()=>{ restore(); window.__stirCfg(pageDef); toRest(()=>rknot(30, 4343), 1, 3, 730); };
    const roundRun=(set)=>{ seeded(731, ()=>{ window.__stirSet(set||[2]); window.__knotStir(1); let k=1; while(_stir && k<400000){ window.__knotStir(20); k+=20; } }); const sw=_dbgStir.sw; const r={probes:sw.probes, probeSteps:sw.probeSteps, probeGo:sw.probeGo, probeStale:sw.probeStale, log:sw.probeLog.slice(), steps:sw.steps}; runEnd(400000); r.det=_detRobust(3); r.clear=clearNow(); window.__stirAutoPending=null; return r; };
    base30(); window.__probeCfg({on:true, det1:false, drop:0, stale:300, staleLoose:false, minGap:50, chk:10, off:20, goX:-1, goFall:0, goXd:-1, x0:'first', capP:6000}); P.H=roundRun();
    base30(); window.__probeCfg({on:true, det1:false, drop:0, stale:300, staleLoose:true, minGap:50, chk:10, off:20, goX:-1, goFall:0, goXd:1e9, x0:'first', capP:6000}); P.H2=roundRun();
    base30(); window.__probeCfg({on:true, det1:false, drop:0, stale:300, staleLoose:true, minGap:50, chk:10, off:20, goX:-1, goFall:0, goXd:2, x0:'first', capP:6000}); P.H3=roundRun();   // staleLoose: узел не рыхлый («тень» под силой больше goXd) — проб по застою нет вовсе
    { const at=P.H.log.map(e=>e[0]), gaps=at.slice(1).map((a,i)=>a-at[i]);
      checks.probeStale=P.H.probes>=6 && P.H.probeStale===P.H.probes && P.H.probeGo===0 && P.H.log.every(e=>e[1]===20 && e[4]===0 && e[6]===1) && at[0]===300 && gaps.every(g=>g===300) && P.H.det===knotDet && P.H.clear>=0.999
        && P.H2.probes>=1 && P.H2.probeGo===P.H2.probes && P.H2.log[0][4]===1 && P.H2.log[0][5]===1 && P.H2.log[0][1]>20 && P.H2.log[0][1]<1500 && P.H2.det===knotDet && P.H2.clear>=0.999 && P.H3.probes===0 && P.H3.steps===P.H.steps; }
    // (I) Stir 1 + Stir 2: во время пробы нет и множителей жёсткости окна Stir 1; Stir 2 погасили посреди пробы — проба кончается сразу, окну Stir 1 возвращаются множители и сила
    base30(); window.__probeCfg({on:true, det1:false, drop:0, stale:60, staleLoose:false, minGap:40, chk:10, off:200, goX:-1, goFall:0, goXd:-1, x0:'first', capP:6000});
    { let mulBefore=0, mulIn=0, extIn=0, k=0; seeded(771, ()=>{ window.__stirSet([1,2]); window.__knotStir(1); while(_stir && k<5000 && !(_sw && _sw.pb && _sw.pb.n>=8)){ if(_sw && !_sw.pb && _rodMul) mulBefore++; window.__knotStir(1); k++; if(_sw && _sw.pb){ if(_rodMul) mulIn++; if(_rodExt) extIn++; } } });
      const inProbe=!!(_sw && _sw.pb), i0=_sw? _sw.i : -1; H.el('stir2').onclick(); const pbAfter=!!(_sw && _sw.pb), lit=lits(); window.__knotStir(2); const mulAfter=!!_rodMul, extAfter=!!_rodExt, iAfter=_sw? _sw.i : -1, st=status().slice(0,110);
      seeded(772, ()=>{ let j=0; while(_stir && j<400000){ window.__knotStir(20); j+=20; } }); const sw=_dbgStir.sw; runEnd(400000); window.__stirAutoPending=null;
      P.I={mulBefore, mulIn, extIn, inProbe, pbAfter, lit, mulAfter, extAfter, moved:iAfter-i0, st, probes:sw.probes, det:_detRobust(3), clear:clearNow()}; }
    checks.probeToggle=P.I.inProbe && P.I.mulBefore>20 && P.I.mulIn===0 && P.I.extIn===0 && P.I.pbAfter===false && P.I.lit==='10' && P.I.mulAfter && P.I.extAfter && P.I.moved===2 && !/Physics probe/.test(P.I.st) && P.I.probes===1 && P.I.det===knotDet && P.I.clear>=0.999;
    // (J) правила продолжения пробы: спад Ê за последнюю треть (goFall), порог «тени» (goX — у самого порога), предел шагов (capP), опора «форма покоя» (x0:'rest')
    const one=(cfg)=>{ base30(); window.__probeCfg(Object.assign({on:true, det1:false, drop:0.8, stale:0, minGap:60, chk:10, off:21, goX:-1, goFall:0, goXd:-1, x0:'first', capP:6000}, cfg)); return roundRun(); };
    { const X0=(()=>{ base30(); return shadowCount(); })();
      P.J={fallGo:one({goFall:0.02}), fallNo:one({goFall:0.95}), xAt:null, capped:one({goX:1e9, capP:10}), restRef:one({x0:'rest'}), firstRef:one({x0:'first'}), X0};
      const Xp=(()=>{ base30(); window.__probeCfg({on:true, det1:false, drop:0.8, stale:0, minGap:60, chk:10, off:21, goX:-1, goFall:0, goXd:-1, x0:'first', capP:6000}); let x=-1; seeded(731, ()=>{ window.__stirSet([2]); window.__knotStir(1); let k=1; while(_stir && k<5000 && !(_sw && _sw.pb && _sw.pb.n===20)){ window.__knotStir(1); k++; } window.__knotStir(1); x=shadowCount(); }); H.play(); return x; })();   // «тень» на 21-м шаге пробы — в этот момент решается, идти ли дальше
      P.J.xAt={X:Xp, eq:one({goX:Xp}), below:one({goX:Xp-1})}; }
    checks.probeGoRules=P.J.fallGo.probeGo>=1 && P.J.fallGo.log[0][4]===1 && P.J.fallNo.probeGo===0 && P.J.fallNo.log[0][1]===21 && P.J.xAt.X>0 && P.J.xAt.eq.log[0][4]===1 && P.J.xAt.below.log[0][4]===0
      && P.J.capped.log[0][4]===1 && P.J.capped.log[0][1]===31 && P.J.capped.log[0][5]===0 && P.J.restRef.probes===0 && P.J.firstRef.probes>=1 && P.J.X0>=3;
    // (F) умолчания страницы: пробы — только узлу с det 1; настоящему узлу они не достаются — раунд шаг в шаг тот же, что с выключенными пробами
    const same=(on)=>{ restore(); window.__stirCfg(pageDef); toRest(()=>rknot(30, 4343), 1, 3, 760); window.__probeCfg(Object.assign({}, pr0, {on}));
      seeded(761, ()=>{ window.__stirSet([2]); window.__knotStir(1); let k=1; while(_stir && k<400000){ window.__knotStir(20); k+=20; } }); const sw=_dbgStir.sw; let h=0; for(const v of verts){ for(const c of [v.x,v.y,v.z]){ h=(Math.imul(h,31)+Math.round(c*1e9))|0; } }
      const r={probes:sw.probes, steps:sw.steps, hash:h}; runEnd(400000); r.E=+normE().toFixed(6); window.__stirAutoPending=null; return r; };
    P.F={def:pr0.x0, on:same(true), off:same(false)};
    checks.probeDefaultsQuiet=pr0.det1===true && pr0.on===true && P.F.on.probes===0 && P.F.off.probes===0 && P.F.on.steps===P.F.off.steps && P.F.on.hash===P.F.off.hash && P.F.on.E===P.F.off.E;
    window.__probeCfg(pr0); restore(); out.probe=P; }

  if(only.includes('jam')){ const J={}; restore(); window.__stirCfg(pageDef); window.__stirCfg({s2j:1});   // 5.07-exp: груши по требованию (JAM, поле s2j = 1). В остальных разделах s2j = 0 — там груши действуют всегда
    const jam0=Object.assign({}, window.__jamCfg()), pr0=Object.assign({}, window.__probeCfg()); J.def=jam0;
    window.__jamCfg({wait:0});   // части (A)–(F) идут без ожидания: первый замер зажатости — на первом же пересчёте силы; само ожидание проверяет часть (H)
    const jm=()=>D().sw.jam, A0=window.__stirCfg().s2a;
    const startNoStep=(set)=>{ window.__stirSet(set); stirStart(); if(_stirPending){ const f=_stirPending; _stirPending=null; f(); } };   // как __knotStir, но без шага: сила первого шага раунда
    const nearCount=(d)=>{ const n=N, X=_rod.x, a0=Math.max(SREP.a0, Math.ceil(Math.PI*_rod.sTarget/_rod.L0)), R=d*_rod.sTarget, R2=R*R, mk=new Uint8Array(n); let m=0;   // полный перебор: вершины, рядом с которыми (ближе d·s) есть чужая прядь — вершина дальше max(a0, π·s/l0) рёбер по нити (радиус списка пар страницы не меньше rc > R)
      for(let i=0;i<n;i++) for(let j=i+1;j<n;j++){ if(Math.min(j-i, n-(j-i))<=a0) continue; const dx=X[3*i]-X[3*j], dy=X[3*i+1]-X[3*j+1], dz=X[3*i+2]-X[3*j+2]; if(dx*dx+dy*dy+dz*dz<R2){ mk[i]=1; mk[j]=1; } } for(let i=0;i<n;i++) m+=mk[i]; return {m, inList:R<D().rc, arc:a0}; };
    const fr=(gA)=>relDiff(_rodExt, brute(true, gA).F);   // сила страницы против полного перебора с фоном и амплитудой A·gA (зоной Z·gA)
    let bad=[]; const ok=(cond, label)=>{ if(!cond) bad.push(label); return !!cond; };
    // строка статуса: проверяется stirStatus() — текст, который страница выводит (на стенде строка обновляется не на каждом шаге); после смены поля страница выводит его сразу — это проверяется по самой строке
    // (A) трилистник в покое при умолчаниях JAM (толщина 5): пряди касаются (покой P — плотная форма), ρ ≫ r0 — груши в полную силу
    toRest(KN.trefoil.prep, 1, 5, 800); const invT=lab.knotInvariant(flat(verts));
    seeded(801, ()=>startNoStep([2]));
    { const q=jm(), c=nearCount(jam0.d); J.tre0={i:D().sw.i, n:q.n, idle:q.idle, rho:q.rho, g:q.g, cnt:c.m, inList:c.inList, fFull:fr()};
      ok(J.tre0.i===0 && J.tre0.n===1 && J.tre0.idle===0 && J.tre0.cnt>0 && c.inList && Math.abs(J.tre0.rho*N-J.tre0.cnt)<1e-9 && J.tre0.rho>=jam0.r0 && J.tre0.g===1 && J.tre0.fFull<1e-9, 'tre0'); }
    window.__knotStir(1); J.tre1={n:jm().n, g:jm().g, fFull:fr(), idleMark:/pears idle/.test(stirStatus())}; ok(J.tre1.n===2 && J.tre1.g===1 && J.tre1.fFull<1e-9 && !J.tre1.idleMark, 'tre1');
    // (C) счёт: ρ·N без сглаживания (tau 1) равен полному перебору близких пар — при разных d
    J.count=[]; for(const d of [1.5, 1.2, 2.0, 1.5]){ window.__jamCfg({tau:1, d}); window.__knotStir(1); const c=nearCount(d), q=jm(); const r={d, cnt:c.m, inList:c.inList, rhoN:q.rho*N}; J.count.push(r); ok(c.inList && c.m>0 && Math.abs(r.rhoN-c.m)<1e-9, 'count d='+d); }
    ok(J.count[1].cnt<J.count[0].cnt && J.count[2].cnt>J.count[0].cnt, 'count monotone');
    // сглаживание: ρ ← ρ + (ρ_шага − ρ)/tau
    window.__jamCfg({tau:200, d:jam0.d}); { const r0=jm().rho; window.__knotStir(1); const c=nearCount(jam0.d), exp=r0+(c.m/N-r0)/200; J.smooth={r0, cnt:c.m, got:jm().rho, exp}; ok(Math.abs(J.smooth.got-exp)<1e-12 && Math.abs(c.m/N-r0)>1e-6, 'smooth'); }
    // (B) формула множителя: пороги вокруг измеренной ρ (tau 1) — gJ = (ρ − r1)/(r0 − r1) строго между 0 и 1, и сила СЛЕДУЮЩЕГО шага — с амплитудой A·gJ
    window.__jamCfg({tau:1}); window.__knotStir(1); { const r=jm().rho; window.__jamCfg({r1:0.5*r, r0:2*r}); }
    window.__knotStir(1); { const q=jm(), g=q.g, exp=(q.rho-JAM.r1)/(JAM.r0-JAM.r1); J.formula={rho:q.rho, r1:JAM.r1, r0:JAM.r0, g, exp, fNow:fr()}; ok(g>0.05 && g<0.95 && Math.abs(g-exp)<1e-12, 'formula g'); }
    window.__knotStir(1); { const g=J.formula.g; J.formula.next={fG:fr(g), fFull:fr(), fZero:fr(0), gNew:jm().g}; ok(J.formula.next.fG<1e-9 && J.formula.next.fFull>1e-3 && J.formula.next.fZero>1e-3, 'formula force A·g'); }
    { const g2=jm().g; window.__stirCfg({s2z:2}); const g3=jm().g; J.zone={g2, fCfg:fr(g2), g3}; window.__knotStir(1); J.zone.fNext=fr(g3); J.zone.fFull=fr(); J.zone.g4=jm().g;   // зона Z > 0: растяжение зоны тоже умножено на gJ (смена поля пересчитала силу сразу — с прежним множителем)
      window.__knotStir(1); J.zone.fNext2=fr(J.zone.g4); ok(g2>0 && g2<1 && g3>0 && g3<1 && J.zone.fCfg<1e-9 && J.zone.fNext<1e-9 && J.zone.fNext2<1e-9 && J.zone.fFull>1e-3, 'zone Z·g'); }
    window.__stirCfg({s2z:0});
    { window.__jamCfg({r1:1e9, r0:2e9}); window.__knotStir(1); J.clamp0={g:jm().g, rho:jm().rho, r1:JAM.r1}; window.__knotStir(1); J.clamp0.f=fr(0); J.clamp0.idle=/ · pears idle/.test(stirStatus());   // ρ ≤ r1 — ровно 0, ρ ≥ r0 — ровно 1
      window.__jamCfg({r1:-2, r0:-1}); window.__knotStir(1); J.clamp1={g:jm().g}; window.__knotStir(1); J.clamp1.f=fr(); J.clamp1.idle=/pears idle/.test(stirStatus());
      ok(J.clamp0.g===0 && J.clamp0.f<1e-9 && J.clamp0.idle && J.clamp1.g===1 && J.clamp1.f<1e-9 && !J.clamp1.idle, 'clamp'); }
    if(_stir) H.play(); window.__jamCfg(jam0); window.__jamCfg({wait:0}); window.__stirAutoPending=null;
    { const inv=lab.knotInvariant(flat(verts)); J.treEnd={invOk:!!inv.ok && lab.sameKnotInvariant(invT, inv), clear:+lab.clearance(flat(verts), _rod.sEff).clear.toFixed(6), det:_detRobust(3)}; ok(J.treEnd.invOk && J.treEnd.clear>=0.999 && J.treEnd.det===3, 'trefoil intact'); }
    // (A, D, E, F) рыхлая форма: тривиальный узел в покое при умолчаниях JAM — ρ ≤ r1: груши первого шага в полную силу, дальше «pears idle» и сила одного стандартного самоотталкивания
    toRest(()=>{ J.knot=unknot(8); }, 1, 2, 810); const inv0=lab.knotInvariant(flat(verts)); J.rest={E:+normE().toFixed(4), det:_runDet};
    SREP.shadow=false; SREP.exitE=0; SREP.exitFrac=0; window.__probeCfg({on:false});   // ранние выходы раунда и пробы выключены: раунд идёт, пока его не отпустят
    let last={n:0, idle:0}, active=0, idleSteps=0, extra=0, steps=0, cmin=Infinity; const tick=(isStep, act, gBefore, label)=>{ const q=jm(), dn=q.n-last.n, di=q.idle-last.idle;   // счётчики сводки: jamN + 1 за каждый пересчёт силы при действующем правиле, jamIdle + 1 — если пересчёт шёл с gJ = 0
      ok(dn===(act? 1 : 0) && di===((act && gBefore===0)? 1 : 0), 'counter '+label+' dn='+dn+' di='+di); if(act){ if(isStep){ active++; if(gBefore===0) idleSteps++; } else extra++; } last={n:q.n, idle:q.idle}; };
    const step=(label)=>{ const gB=jm().g, act=!!((_stirSet&2) && JAM.on && window.__stirCfg().s2j && stirBg(_stirSet)); window.__knotStir(1); steps++; tick(true, !!act, gB, label); if(steps%15===0){ const c=lab.clearance(flat(verts), _rod.sEff).clear; if(c<cmin) cmin=c; } };
    seeded(811, ()=>startNoStep([2])); { const q=jm(), c=nearCount(jam0.d); J.l0={i:D().sw.i, n:q.n, rho:q.rho, g:q.g, cnt:c.m, fFull:fr(), fZero:fr(0)}; last={n:q.n, idle:q.idle}; extra++;
      ok(J.l0.i===0 && J.l0.n===1 && q.idle===0 && J.l0.rho*N===J.l0.cnt && J.l0.rho<=jam0.r1 && J.l0.g===0 && J.l0.fFull<1e-9 && J.l0.fZero>1e-3, 'loose start (first step at full strength)'); }
    step('loose 1'); J.l1={g:jm().g, fZero:fr(0), fFull:fr(), status:stirStatus().slice(0,120), lead:stirStatus().indexOf(sLabel()+' · pears idle')===0, run:/ · pears idle/.test(runStatus())};
    ok(J.l1.g===0 && J.l1.fZero<1e-9 && J.l1.fFull>1e-3 && J.l1.lead && J.l1.run, 'loose idle');
    { let fb=0; for(let k=0;k<30;k++){ step('loose run'); if(k%10===9){ const e=fr(0); if(!(e<1e-9) || jm().g!==0) fb++; } } J.lrun={fb, idle:jm().idle, n:jm().n}; ok(fb===0, 'loose run'); }
    // (D) без фона (bg = 0, один Stir 2) правила нет: груши в полную силу, rho/g — null, «pears idle» нет; Stir 1 зажжён — фон от него, правило снова действует
    window.__stirCfg({s2b:0}); tick(false, false, null, 'bg0 cfg'); J.bg0={g:jm().g, rho:jm().rho, kind:D().kind, f:relDiff(_rodExt, brute(false).F)};
    step('bg0'); J.bg0.fStep=relDiff(_rodExt, brute(false).F); J.bg0.idle=/pears idle/.test(stirStatus()); J.bg0.g2=jm().g;
    ok(J.bg0.g===null && J.bg0.rho===null && J.bg0.kind===2 && J.bg0.f<1e-9 && J.bg0.fStep<1e-9 && !J.bg0.idle && J.bg0.g2===null, 'bg0 inactive');
    window.__stirSet([1,2]); tick(false, true, null, 'stir1 on'); J.s1={g:jm().g, kind:D().kind, fFull:fr()}; step('stir1 1'); J.s1.fZero=fr(0); J.s1.g2=jm().g; J.s1.idle=stirStatus().indexOf(sLabel()+' · pears idle')===0; J.s1.mul=D().mul;
    ok(J.s1.kind===3 && J.s1.g===0 && J.s1.fFull<1e-9 && J.s1.fZero<1e-9 && J.s1.g2===0 && J.s1.idle && J.s1.mul, 'stir1 background');
    window.__stirSet([2]); tick(false, false, null, 'stir1 off'); J.s1.offG=jm().g; window.__stirCfg({s2b:1}); tick(false, true, null, 'bg1 back'); J.s1.backG=jm().g; step('bg1 1'); J.s1.backF=fr(0);
    ok(J.s1.offG===null && J.s1.backG===0 && J.s1.backF<1e-9, 'background back');
    // (E) s2j 1 → 0 и 0 → 1 на ходу, JAM.on = false
    window.__stirCfg({s2j:0}); tick(false, false, null, 's2j off'); J.sw={offG:jm().g, offF:fr()}; step('s2j0'); J.sw.offF2=fr(); J.sw.offIdle=/pears idle/.test(stirStatus());
    window.__stirCfg({s2j:1}); tick(false, true, null, 's2j on'); J.sw.onG=jm().g; J.sw.onF=fr(); J.sw.shown=status().indexOf(sLabel()+' · pears idle')===0; step('s2j1 1'); J.sw.onF2=fr(0); J.sw.onIdle=/ · pears idle/.test(stirStatus());
    window.__jamCfg({on:false}); step('JAM off'); J.sw.jOffG=jm().g; J.sw.jOffF=fr(); step('JAM off 2'); J.sw.jOffF2=fr(); J.sw.jOffIdle=/pears idle/.test(stirStatus());   // люк JAM не пересчитывает силу сам: правило выключается с первого пересчёта после шага
    window.__jamCfg({on:true}); step('JAM on 1'); J.sw.jOnF=fr(); J.sw.jOnG=jm().g; step('JAM on 2'); J.sw.jOnF2=fr(0); J.sw.jOnIdle=/ · pears idle/.test(stirStatus());   // первое измерение после включения — сила следующего шага ещё полная, дальше — по множителю
    ok(J.sw.offG===null && J.sw.offF<1e-9 && J.sw.offF2<1e-9 && !J.sw.offIdle && J.sw.onG===0 && J.sw.onF<1e-9 && J.sw.onF2<1e-9 && J.sw.onIdle && J.sw.shown && J.sw.jOffG===null && J.sw.jOffF<1e-9 && J.sw.jOffF2<1e-9 && !J.sw.jOffIdle && J.sw.jOnF<1e-9 && J.sw.jOnG===0 && J.sw.jOnF2<1e-9 && J.sw.jOnIdle, 'switches');
    // (H) ожидание: правило включено заново — первые wait шагов зажатость не меряется (множителя ещё нет: груши в полную силу), потом первый замер и множитель
    window.__jamCfg({wait:7}); window.__stirCfg({s2j:0}); tick(false, false, null, 'wait off'); window.__stirCfg({s2j:1}); tick(false, true, null, 'wait on');
    J.wait={g0:jm().g, rho0:jm().rho}; for(let k=0;k<6;k++) step('wait '+k); J.wait.g6=jm().g; J.wait.rho6=jm().rho; J.wait.f6=fr(); step('wait 6'); J.wait.g7=jm().g; J.wait.f7=fr(); step('wait 7'); J.wait.g8=jm().g; J.wait.f8=fr(0);
    ok(J.wait.g0===null && J.wait.rho0===null && J.wait.g6===null && J.wait.rho6===null && J.wait.f6<1e-9 && J.wait.g7===0 && J.wait.f7<1e-9 && J.wait.g8===0 && J.wait.f8<1e-9, 'wait'); window.__jamCfg({wait:0});
    for(let k=0;k<10;k++) step('tail');
    // (F) сводка раунда: jamN — пересчёты силы при действующем правиле (каждый шаг раунда, плюс пересчёт при старте и при смене полей), jamIdle — те из них, что шли с gJ = 0
    const lastSeen=Object.assign({}, jm()); window.__stirSet([]); const sw=_dbgStir.sw; J.sum={jamN:sw.jamN, jamIdle:sw.jamIdle, steps:sw.steps, released:sw.released, seen:lastSeen, active, idleSteps, extra, testSteps:steps};
    ok(sw.jamN===lastSeen.n && sw.jamIdle===lastSeen.idle && sw.steps===steps && sw.jamN===active+extra && sw.jamIdle===idleSteps && idleSteps>=40 && active<steps && sw.released, 'summary');
    runEnd(200000); { const inv=lab.knotInvariant(flat(verts)); J.end={status:status().slice(0,160), invOk:!!inv.ok && lab.sameKnotInvariant(inv0, inv), clear:clearNow(), clearMin:+cmin.toFixed(6), det:_detRobust(3)}; }
    ok(J.knot.isUnknot && J.end.invOk && J.end.clear>=0.999 && J.end.clearMin>=0.999 && J.end.det===1 && /^P done \(round 1 after S\).*\(Stir 1\+2\) released/.test(J.end.status), 'end intact');
    window.__stirAutoPending=null;
    // (G) всё на место: пороги JAM, пробы, конфигурация теста
    window.__jamCfg(jam0); window.__probeCfg(pr0); restore(); J.after={jam:Object.assign({}, window.__jamCfg()), s2j:window.__stirCfg().s2j, shadow:SREP.shadow, exitE:SREP.exitE};
    ok(eq(jam0, {on:true, d:1.5, r0:0.10, r1:0.03, tau:200, wait:100}) && eq(J.after.jam, jam0) && J.after.s2j===0 && J.after.shadow===srep0.shadow && J.after.exitE===srep0.exitE, 'restore');
    J.bad=bad; out.jam=J; checks.jam=bad.length===0; console.error('jam', bad.length? 'FAIL '+bad.join('; ') : 'ok'); }

  restore(); out.checks=checks; out.ok=Object.values(checks).length>0 && Object.values(checks).every(Boolean);
  return out;
})()
