// app_glue.js — поведение клея ядра ROD в приложении (стенд):
//   cd test && node harness.js rodlab/app_glue.js
// Разделы (AG_ONLY=cap,rest,live,stale,pause,stircancel,stirfull,animate,error,jam,notes,stirerr,keys,draw — выбрать; jam: AG_JAM_KNOT=trefoil|rN, AG_JAM_TC=<thickCoef, 80>):
//   cap        — страховочный предел шагов кончает попытку честной пометкой
//   rest       — Physics из покоя: почти пустой запуск, та же форма и длина нити
//   live       — ползунок Thick на ходу: толще → нить набухает дальше, тоньше → сразу допустимо; счёт не перезапускается
//   stale      — вершины подменили за спиной ядра: ядро пересоздаётся, метка свежего лифта потребляется; новый узел кнопкой во время счёта — прогон останавливается
//   pause      — пауза при набухании и Resume
//   stircancel — отмена Stir посреди раунда: сила груш снята (множителей жёсткости у Stir с 5.08-exp нет вовсе), затем обычный P
//   stirfull   — Stir целиком (5.08-exp: раунд груш с фоном — один обход у настоящего узла, N/s2v шагов; множителей жёсткости нет; до 5.08-exp здесь было окно жёсткости ×10⁴ Stir 1): прежде — окно жёсткости ×10⁴ обходило узел один раз (множители уходят в ядро каждый шаг), затем один P; старая энергия не вызывается
//   animate    — кадр animate(): шагов столько, сколько помещается в бюджет кадра; статус обновляется
//   error      — сбой ядра (исключение, NaN): попытка кончается честной пометкой, вершины остаются от последнего верного шага
//   jam        — нить толще возможного (трилистник, L/s = 12.5), конец по пределу шагов: «swelling stopped at NN%», толщина попытки < 1, итог с меткой @NN%
//   notes      — формулировки конца попытки: 'jammed' → «thread fits at NN%» + совет; 'stalled' при набухании < 100 % → «swelling stopped at NN% (no further progress)»;
//                серия: «N of M tries did not reach the full thickness»; попытка, оборванная сбоем ядра, не становится Min
//   stirerr    — сбой ядра во время раунда Stir: S снят целиком, кнопка Stir видна, следующий клик Physics сразу считает
//   keys       — Thick сменили между попытками / в покое перед Stir: попытка при другой толщине не становится Min и не переносится в зачёт
//   draw       — отрисовка: после паузы посреди набухания новый узел рисуется полной толщины; порог 12 % — только для отрисовки
(async ()=>{
  const H=global.__H; window.__noAutoSave=true; window.__noWorkers=true; const env=process.env;
  const out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')}; const checks={};
  if(out.engine!=='rod') return Object.assign(out, {skipped:'rod engine only'});
  let lab=null; try{ const path=global.__require('path'); lab=global.__require(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js')); }catch(e){}
  const only=(env.AG_ONLY||'cap,rest,live,stale,pause,stircancel,stirfull,animate,error,jam,notes,stirerr,keys,draw').split(',');
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } };
  const flat=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const per=vs=>{ let t=0; for(let i=0;i<vs.length;i++) t+=vs[i].distanceTo(vs[(i+1)%vs.length]); return t; };
  const clearNow=()=>lab? +lab.clearance(flat(verts), 3*thickCoef*(per(verts)/UNIT_DIV)*_thickFit).clear.toFixed(6) : null;
  const runEnd=(bud)=>{ let k=0; while(H.running() && k<bud){ H.step(20); k+=20; } return k; };
  const fresh=(prep, ms, thick)=>{ H.el('clear').onclick(); if(H.running()) H.play(); H.setSlider('thick', thick); prep(); H.set({ms}); if(typeof _fatOn!=='undefined') _fatOn=false; };   // 5.04-exp: сглаживание толщины показа ведут кадры (раздел animate их вызывает и оставляет доводку включённой) — на стенде кадров нет, каждый случай начинает с правила
  const status=()=>H.dbg().status;
  const spy={r:NaN}; { const tg0=globalThis.tubeGeometryFor; globalThis.tubeGeometryFor=function(vs, mode, r){ if(vs===verts) spy.r=r; return tg0.apply(this, arguments); }; }   // радиус, которым нарисована трубка главного вида
  const drawn=()=>{ rebuildTube(true); return spy.r/(0.5*thickCoef*(per(verts)/UNIT_DIV)); };   // нарисованный диаметр в долях заданного (независимо от tubeRadius страницы)
  const clearDrawn=()=>lab? +lab.clearance(flat(verts), 3*2*(rebuildTube(true), spy.r)).clear.toFixed(6) : null;   // запрет 3×D относительно НАРИСОВАННОЙ нити
  const rknot=(n, seed)=>seeded(seed, ()=>{ let t=0; do{ randomKnot(n); }while(isUnknot && t++<30); });
  const stubEnd=(reason, frozen)=>{ const r=_rod, s0=r.step; r.step=function(){ const o=frozen? r.info : s0.call(r); return Object.assign({}, o, {done:true, reason}); }; };   // frozen — без настоящего шага (быстрое ядро успевает набухнуть за один шаг)   // ядро объявляет конец попытки с заданной причиной на следующем шаге
  const calls0=window.__knotRod().oldEnergyCalls||0;

  if(only.includes('cap')){ const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N; fresh(()=>H.clickPreset('trefoil'), 1, 5); ROD_CAP_MIN=40; ROD_CAP_PER_N=0;
    H.play(); const k=runEnd(2000); ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1;
    out.cap={steps:stepCounter, running:H.running(), status:status(), reason:window.__knotRod().endReason, det:_detRobust(3)};
    checks.capStops=!H.running() && stepCounter===40 && /stopped at the step limit \(40 steps\): not at rest/.test(out.cap.status) && /^P done/.test(out.cap.status) && out.cap.det===3; }

  if(only.includes('rest')){ fresh(()=>H.clickPreset('trefoil'), 1, 5); H.play(); const k1=runEnd(20000), s1=stepCounter, E1=normE(), len1=per(verts), L1=L0, before=verts.map(v=>v.clone());
    stirEnable(false); H.play(); const started=H.running(); runEnd(20000); const s2=stepCounter, E2=normE(), len2=per(verts);
    let mv=0; for(let i=0;i<N;i++) mv=Math.max(mv, verts[i].distanceTo(before[i]));
    out.rest={steps1:s1, steps2:s2, E1:+E1.toFixed(6), E2:+E2.toFixed(6), lenRel:+Math.abs(len2/len1-1).toExponential(2), L0same:L0===L1, moved_L0:+(mv/L0).toExponential(2), clear:clearNow(), status:status()};
    checks.restCheap=started && s2<=Math.max(15, 0.15*s1) && Math.abs(E2/E1-1)<1e-4 && Math.abs(len2/len1-1)<1e-6 && mv<0.05*L0; }

  if(only.includes('live')){ fresh(()=>H.clickPreset('trefoil'), 1, 5); H.play(); H.step(30); const r0=window.__knotRod(), s0=r0.sTarget, st0=stepCounter;
    H.setSlider('thick', 8); const r1=window.__knotRod(); const up={sTargetRatio:+(r1.sTarget/s0).toFixed(4), inflate:+_inflate.toFixed(4), running:H.running(), stepKept:stepCounter===st0, status:runStatus().slice(0,110)};
    H.step(1); up.afterStep={inflate:+_inflate.toFixed(4), phase:pPhase()}; const kU=runEnd(30000); up.end={steps:stepCounter, E:+normE().toFixed(4), thickFit:+_thickFit.toFixed(4), clear:clearNow(), det:_detRobust(3), status:status().slice(0,140)};
    out.liveUp=up;
    checks.liveThicker=Math.abs(up.sTargetRatio-8/5)<1e-9 && up.running && up.stepKept && !H.running() && up.end.det===3 && (up.end.clear===null || up.end.clear>=0.999) && /^P done/.test(status());
    fresh(()=>H.clickPreset('trefoil'), 1, 8); H.play(); H.step(30); const q0=window.__knotRod().sTarget, i0=_inflate;
    H.setSlider('thick', 2); const q1=window.__knotRod(); const dn={sTargetRatio:+(q1.sTarget/q0).toFixed(4), inflateBefore:+i0.toFixed(4), inflateAfter:+_inflate.toFixed(4), sEffLeTarget:q1.sEff<=q1.sTarget*(1+1e-12)};
    runEnd(30000); dn.end={steps:stepCounter, E:+normE().toFixed(4), clear:clearNow(), det:_detRobust(3), status:status().slice(0,120)}; out.liveDown=dn;
    checks.liveThinner=Math.abs(dn.sTargetRatio-2/8)<1e-9 && dn.sEffLeTarget && dn.inflateAfter===1 && !H.running() && dn.end.det===3 && (dn.end.clear===null || dn.end.clear>=0.999);
    if(_physChgT) physChgCancel(); }

  if(only.includes('stale')){ fresh(()=>H.clickPreset('trefoil'), 1, 5); H.play(); H.step(20); const rodA=_rod, vA=verts;
    liftFromDiagram(null);   // вершины подменили за спиной ядра, счёт не остановлен: ядро пересоздаётся, метка свежего лифта потребляется здесь же (стартовое возмущение — новому лифту)
    const swapped=verts!==vA, markSet=(_liftFreshOf===verts), stillRunning=H.running(); H.step(1); const rodB=_rod, markUsed=(_liftFreshOf===null), amp=_rodAmp, rodNok=(_rod.N===N); runEnd(20000);
    const a={swapped, stillRunning, markSet, markUsed, amp_L0:+(amp/L0).toExponential(2), newRod:rodB!==rodA, N, rodNok, E:+normE().toFixed(4), det:_detRobust(3), running:H.running(), status:status().slice(0,100)};
    // новый узел кнопкой (buildKnot3D) во время идущей серии: прогон останавливается (как при S), следующая Physics — обычная серия на новом узле, окна не удваиваются
    fresh(()=>H.clickPreset('trefoil'), 2, 5); H.play(); H.step(20); const wasRunning=H.running(); H.clickPreset('figure8');
    const b={wasRunning, runningAfter:H.running(), btn:H.el('play').textContent, status:status().slice(0,60), wins:_msWins.length, inflate:_inflate, thickFit:_thickFit};
    H.play(); b.started=H.running(); runEnd(40000); b.end={running:H.running(), status:status().slice(0,100), det:_detRobust(3), knotDet, wins:_msWins.length};
    out.stale={direct:a, preset:b};
    checks.staleRebuilt=a.swapped && a.stillRunning && a.markSet && a.markUsed && amp>0 && a.newRod && a.rodNok && !a.running && a.det===3 && Math.abs(a.E-4.009)<0.01;
    checks.presetStopsRun=b.wasRunning && !b.runningAfter && b.btn==='Physics' && /^knot built/.test(b.status) && b.wins===0 && b.inflate===1 && b.thickFit===1 &&
      b.started && !b.end.running && b.end.det===b.end.knotDet && b.end.wins===2 && /^P done · Min: /.test(b.end.status) && !/knot type changed/.test(b.end.status); }

  if(only.includes('pause')){ fresh(()=>seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }), 1, 3); seeded(77, ()=>H.play());
    const infl0=_inflate; let k=0; while(H.running() && _inflate<1 && k<3) { H.step(1); k++; }
    const inflP=_inflate, before=verts.map(v=>v.clone()); H.play();   // пауза
    const paused=!H.running(), btn=H.el('play').textContent; let mv=0; for(let i=0;i<N;i++) mv=Math.max(mv, verts[i].distanceTo(before[i]));
    H.play(); const resumed=H.running(), inflR=_inflate; H.step(5); const inflR5=_inflate; H.play();
    out.pause={infl0:+infl0.toExponential(3), inflAtPause:+inflP.toExponential(3), paused, btn, movedByPause:mv, resumed, inflAtResume:+inflR.toExponential(3), inflAfter5:+inflR5.toExponential(3), det:_detRobust(3), status:status().slice(0,120)};
    checks.pauseResume=paused && btn==='Resume' && mv===0 && resumed && inflR>=0.5*inflP && inflR5>=inflR-1e-12 && out.pause.det===knotDet; }

  if(only.includes('stircancel')){ fresh(()=>H.clickPreset('trefoil'), 2, 5); H.play(); runEnd(20000); const E1=normE();
    const rr=window.__knotStir(50); const mid={stir:!!_stir, sw:!!_sw, ext:!!_rodExt, mul:!!_rodMul, running:H.running(), status:runStatus().slice(0,110)};
    H.play();   // кнопка во время S — отмена
    const after={stir:!!_stir, sw:!!_sw, ext:!!_rodExt, mul:!!_rodMul, running:H.running(), status:status()};
    stirEnable(false); H.play(); const started=H.running(); runEnd(20000);
    out.stirCancel={mid, after, started, E1:+E1.toFixed(4), E2:+normE().toFixed(4), det:_detRobust(3), clear:clearNow(), end:status().slice(0,120)};
    checks.stirCancel=mid.stir && mid.sw && mid.ext && !mid.mul && mid.running && !after.stir && !after.sw && !after.ext && !after.mul && !after.running && /S cancelled/.test(after.status) && started && !H.running() && out.stirCancel.det===3 && /^P done/.test(status()); }

  if(only.includes('stirfull')){ fresh(()=>H.clickPreset(env.AG_STIR_KNOT||'figure8'), 2, 5);   /* 5.09-exp: умолчание страницы — груши без фона (background 0): пометка «S: pears ×4 (Stir)» без «on self-repulsion» */ H.play(); runEnd(20000); const E1=normE(), n1=_msEnergies.length, c0=window.__knotRod().oldEnergyCalls;
    if(window.__stirMode) window.__stirMode('hernia');   // в режиме rod любой режим S приводится к раунду swave (5.08-exp: груши, окна жёсткости у Stir больше нет)
    let mulMax=0, mulHi=0, waveSteps=0, doneIgnored=0, minClear=Infinity, extSteps=0, extMax=0; const rr=window.__knotStir(1);
    while(_stir){ window.__knotStir(1); waveSteps++; if(_rodMul){ let m=0, h=0; for(let i=0;i<_rodMul.length;i++){ if(_rodMul[i]>m) m=_rodMul[i]; if(_rodMul[i]>100) h++; } if(m>mulMax) mulMax=m; if(h>mulHi) mulHi=h; }
      if(_rodExt && _sw){ extSteps++; let m=0; for(let i=0;i<_rodExt.length;i++){ const a=Math.abs(_rodExt[i]); if(a>m) m=a; } if(m>extMax) extMax=m; }   // 4.40-exp: самоотталкивание Stir — внешняя сила ядра на время волны
      if(_rodInfo && _rodInfo.done && _sw) doneIgnored++; if(lab && waveSteps%200===0){ const c=lab.clearance(flat(verts), _rod.sEff).clear; if(c<minClear) minClear=c; } }
    const dbg=_dbgStir, afterWave={running:H.running(), mul:!!_rodMul, ext:!!_rodExt, mode:dbg&&dbg.mode, sw:dbg&&dbg.sw, det01:[dbg&&dbg.det0, dbg&&dbg.det1], msK:_msK, msOffset:_msOffset};
    runEnd(30000);
    out.stirFull={E1:+E1.toFixed(4), tries1:n1, waveSteps, expectSteps:Math.round(swLaps(false)*N/STIRCFG.s2v)+1, ends:dbg&&dbg.sw? {why:dbg.sw.why||null, stalled:!!dbg.sw.stalled, loose:!!dbg.sw.loose, released:!!dbg.sw.released, methods:dbg.sw.methods, kind:_rpKind} : null, mulMax:+mulMax.toFixed(1), mulHiMax:mulHi, widthVerts:+(SWAVE.width*N).toFixed(1), extSteps, extMaxFinite:isFinite(extMax) && extMax>0, repelPairs:_rpN, doneIgnoredSteps:doneIgnored, minClearInWave:isFinite(minClear)? +minClear.toFixed(5) : null,
      afterWave, E2:_msEnergies.map(e=>+e.toFixed(4)), det:_detRobust(3), clear:clearNow(), oldEnergyCalls:window.__knotRod().oldEnergyCalls-c0, stirMode:STIR_MODE, status:status().slice(0,160)};
    checks.stirFull=afterWave.mode==='swave' && afterWave.det01[0]===afterWave.det01[1] && afterWave.running && !afterWave.mul && !afterWave.ext && extSteps>=waveSteps-2 && out.stirFull.extMaxFinite && !!(afterWave.sw && afterWave.sw.methods && afterWave.sw.methods.join()==='1') && waveSteps<=out.stirFull.expectSteps+1 && afterWave.msK===1 && afterWave.msOffset===1 && mulMax===0 &&
      !H.running() && out.stirFull.E2.length===2 && out.stirFull.det===knotDet && out.stirFull.oldEnergyCalls===0 && /^P done \(round 1 after S\)/.test(status()) && STIRCFG.s2b===0 && /S: pears ×4 \(Stir\)/.test(status()) && !/on self-repulsion/.test(status()) && !/Stir [12]|stiff wave/.test(status()) && (out.stirFull.clear===null || out.stirFull.clear>=0.999); }

  if(only.includes('animate')){ fresh(()=>H.clickPreset('trefoil'), 1, 5); H.play(); const s0=stepCounter; let err=null, frames=0, per=[];
    try{ for(let f=0; f<4 && H.running(); f++){ const a=stepCounter; animate(); frames++; per.push(stepCounter-a); } }catch(e){ err=String(e && e.message || e).slice(0,200); }
    out.animate={frames, stepsPerFrame:per, err, budgetMs:STEP_BUDGET_MS, statusLive:status().slice(0,120)}; runEnd(20000);
    checks.animateSteps=!err && frames>0 && per.every(x=>x>=1) && STEP_BUDGET_MS===8 && /(swelling \d+%|straightening, step \d+)/.test(out.animate.statusLive);
    checks.statusShort=/^P \(Physics\) · \d+% · (swelling \d+%|straightening, step \d+) · E [\d.e+]+ · min [\d.e+—]+ · motion [<\d.]+ edge\/step$/.test(out.animate.statusLive);   // без «phase 1/2:», без «N nnn»
    // серия из двух попыток кадрами: старт следующей попытки (startPhysics) и её первый шаг — в разных кадрах
    for(const k of ['setScissorTest','setScissor','setViewport','clear','clearDepth','setClearColor','getSize','getClearColor','getClearAlpha']) if(typeof renderer!=='undefined' && typeof renderer[k]!=='function') renderer[k]=()=>({});   // макет рендерера стенда: методов для окон попыток нет
    fresh(()=>H.clickPreset('trefoil'), 2, 5); H.play(); let err2=null, fr2=0, stepAtSwitch=-1, seriesStatus='';
    try{ while(H.running() && fr2<20000){ const r0=_msRound; animate(); fr2++; if(H.running() && _msRound!==r0){ stepAtSwitch=stepCounter; seriesStatus=status().slice(0,120); } } }catch(e){ err2=String(e && e.message || e).slice(0,200); }
    out.animate.series={frames:fr2, err:err2, stepAtSwitch, statusAtSwitch:seriesStatus, end:status().slice(0,80)};
    checks.nextTryNewFrame=!err2 && stepAtSwitch===0 && /^P \(Physics\) · try 2\/2 · /.test(seriesStatus) && /^P done · Min: /.test(status()); }

  if(only.includes('error')){ fresh(()=>H.clickPreset('trefoil'), 1, 5); H.play(); H.step(10); const st0=_rod.step; _rod.step=function(){ throw new Error('boom'); };
    const before=verts.map(v=>v.clone()); H.step(1); let mv=0; for(let i=0;i<N;i++) mv=Math.max(mv, verts[i].distanceTo(before[i]));
    const e1={running:H.running(), status:status(), reason:window.__knotRod().endReason, vertsKept:mv===0};
    stirEnable(false); H.play(); const again=H.running(); H.step(10); const r=_rod; const st1=r.step; r.step=function(){ const o=st1.call(r); r.x[4]=NaN; return o; };
    const before2=verts.map(v=>v.clone()); H.step(1); let fin=true, mv2=0; for(let i=0;i<N;i++){ if(!(isFinite(verts[i].x) && isFinite(verts[i].y) && isFinite(verts[i].z))) fin=false; mv2=Math.max(mv2, verts[i].distanceTo(before2[i])); }
    const e2={running:H.running(), status:status(), vertsFinite:fin, vertsKept:mv2===0};
    let e3=null;   // сбой при создании ядра: исключение внутри rodMake (подменён sNominal — аргумент makeRod)
    { const sN=sNominal; stirEnable(false); H.play(); const okStart=H.running(); _rod=null; sNominal=function(){ throw new Error('ctor boom'); };
      let threw=null; try{ H.step(1); }catch(e){ threw=String(e && e.message || e).slice(0,120); } sNominal=sN;
      e3={okStart, threw, running:H.running(), status:status().slice(0,140), reason:window.__knotRod().endReason}; }
    stirEnable(false); H.play(); runEnd(20000); out.error={throw:e1, again, nan:e2, ctor:e3, recovered:{running:H.running(), E:+normE().toFixed(4), det:_detRobust(3), status:status().slice(0,80)}};
    checks.engineErrorHandled=!e1.running && e1.vertsKept && /physics engine error \(boom\), not at rest/.test(e1.status) && again && !e2.running && e2.vertsFinite && e2.vertsKept && /physics engine error \(non-finite coordinates\)/.test(e2.status) &&
      e3.okStart && e3.threw===null && !e3.running && /physics engine error \(ctor boom\)/.test(e3.status) && !H.running() && out.error.recovered.det===3 && Math.abs(out.error.recovered.E-4.009)<0.01; }

  if(only.includes('jam')){   // трилистник с нитью толще, чем позволяет его длина. Ползунок даёт L/s ≥ 100, поэтому thickCoef ставится напрямую:
    // 80 → L/s = 12.5 < 16.37 (длина верёвки идеального трилистника в диаметрах трубки) — нить обязана остановиться около 12.5/16.37 = 76 % толщины.
    // Ядро у предела ползёт долго (решение о 'jammed' — его дело), поэтому конец попытки здесь даёт страховочный предел шагов:
    // проверяется само отображение «не набухла до конца → доля толщины, пометка, метка @NN% в итоге»
    const tc=+(env.AG_JAM_TC||80), kn=env.AG_JAM_KNOT||'trefoil', c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;
    fresh(()=>{ if(/^r\d+$/.test(kn)) seeded(4343, ()=>{ let t=0; do{ randomKnot(+kn.slice(1)); }while(isUnknot && t++<30); }); else H.clickPreset(kn); }, 1, 10); thickCoef=tc; updateGeomUnits();
    ROD_CAP_MIN=+(env.AG_JAM_CAP||150); ROD_CAP_PER_N=0; seeded(78, ()=>H.play());
    const t0=Date.now(); let k=0, inflLast=0, mono=true; while(H.running() && k<5000){ H.step(1); k++; if(H.running()){ if(_inflate<inflLast-1e-12) mono=false; inflLast=_inflate; } }
    ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1;
    const r=window.__knotRod(), LsSet=UNIT_DIV/(3*tc), tubeExpect=0.5*tc*(N*L0/UNIT_DIV)*_thickFit;
    out.jam={knot:kn, thickCoef:tc, L_over_s_set:+LsSet.toFixed(2), running:H.running(), steps:stepCounter, reason:r.endReason, note:r.endNote, swellLast:+inflLast.toFixed(5), swellMonotone:mono, thickFit:+_thickFit.toFixed(5), L_over_s_fit:+(LsSet/_thickFit).toFixed(3),
      inflate:_inflate, tubeOk:Math.abs(tubeRadius-tubeExpect)<1e-12, E:+normE().toFixed(3), clear:clearNow(), det:[knotDet,_detRobust(3)], ms:Date.now()-t0, status:status().slice(0,200)};
    thickCoef=5; H.setSlider('thick', 5);
    checks.jamMapped=!H.running() && mono && _inflate===1 && out.jam.tubeOk && out.jam.det[0]===out.jam.det[1] && (out.jam.clear===null || out.jam.clear>=0.999) && Math.abs(out.jam.thickFit-inflLast)<2e-3 &&
      (out.jam.reason==='jammed'? /thread fits at \d+% of the set thickness/.test(out.jam.status) : (/swelling stopped at \d+% · stopped at the step limit/.test(out.jam.status) && !/thread fits|reduce Thick/.test(out.jam.status))) && /@\d+%/.test(out.jam.status) && (kn!=='trefoil' || tc<80 || (out.jam.thickFit<0.9 && out.jam.L_over_s_fit>=16.37*0.995)); }   // тоньше идеального трилистника (L/s = 16.37) нить поместиться не может

  if(only.includes('notes')){ const N_={};
    // (1) ядро сообщило 'jammed' при набухании < 100 %: «thread fits at NN%», метка @NN%, совет уменьшить Thick — и в одиночном прогоне
    fresh(()=>H.clickPreset('trefoil'), 1, 10); thickCoef=80; updateGeomUnits(); seeded(78, ()=>H.play()); H.step(30); const i1=_inflate; stubEnd('jammed'); H.step(1);
    N_.jammed={inflBefore:+i1.toFixed(4), running:H.running(), reason:window.__knotRod().endReason, thickFit:+_thickFit.toFixed(4), status:status()};
    checks.noteJammed=i1<1 && !H.running() && /thread fits at \d+% of the set thickness/.test(N_.jammed.status) && /@\d+%/.test(N_.jammed.status) && /reduce Thick\. for the full thickness/.test(N_.jammed.status) && !/swelling stopped/.test(N_.jammed.status);
    // (2) 'stalled' при набухании < 100 %: «swelling stopped at NN% (no further progress)» — без «thread fits» и без совета
    fresh(()=>H.clickPreset('trefoil'), 1, 10); thickCoef=80; updateGeomUnits(); seeded(78, ()=>H.play()); H.step(30); const i2=_inflate; stubEnd('stalled'); H.step(1);
    N_.stalledThin={inflBefore:+i2.toFixed(4), running:H.running(), status:status()};
    checks.noteStalledThin=i2<1 && !H.running() && /swelling stopped at \d+% \(no further progress\)/.test(N_.stalledThin.status) && !/thread fits|reduce Thick|stopped: no further progress/.test(N_.stalledThin.status) && /@\d+%/.test(N_.stalledThin.status);
    // (3) 'stalled' при полной толщине — прежняя пометка
    thickCoef=5; H.setSlider('thick', 5); fresh(()=>H.clickPreset('trefoil'), 1, 5); H.play(); H.step(30); const i3=_inflate; stubEnd('stalled'); H.step(1);
    N_.stalledFull={infl:i3, status:status()};
    checks.noteStalledFull=i3===1 && /· stopped: no further progress/.test(N_.stalledFull.status) && !/swelling stopped|thread fits|@\d+%/.test(N_.stalledFull.status);
    // (4) серия: первая попытка остановлена при набухании < 100 %, вторая дошла до полной толщины — «1 of 2 tries did not reach the full thickness», Min — вторая
    fresh(()=>rknot(12, 4242), 2, 6); seeded(12, ()=>{ H.play(); H.step(1); const i4=_inflate; stubEnd('stalled', true); H.step(1); N_.seriesThin={infl1:+i4.toFixed(4), round:_msRound}; runEnd(60000); });
    N_.seriesThin.status=status(); N_.seriesThin.thick=_msThick.slice(); N_.seriesThin.bestRound=_msBest? _msBest.round : null; N_.seriesThin.clearDrawn=clearDrawn();
    checks.noteSeriesThin=N_.seriesThin.infl1<1 && N_.seriesThin.round===1 && !H.running() && /1 of 2 tries did not reach the full thickness/.test(N_.seriesThin.status) && !/thinner thread|reduce Thick/.test(N_.seriesThin.status) &&
      /^P done · Min: [\d.e+]+ \(1: [\d.e+]+@\d+%, 2: [\d.e+]+\)/.test(N_.seriesThin.status) && N_.seriesThin.bestRound===1 && (N_.seriesThin.clearDrawn===null || N_.seriesThin.clearDrawn>=0.999);
    // (5) сбой ядра в первой попытке серии: «—» в списке, Min — вторая попытка
    fresh(()=>H.clickPreset('trefoil'), 2, 5); H.play(); H.step(10); _rod.step=function(){ throw new Error('boom'); }; H.step(1); const r5=_msRound, run5=H.running(); runEnd(40000);
    N_.errFirst={roundAfterError:r5, runningAfterError:run5, status:status(), E:_msEnergies.map(e=>isFinite(e)? +e.toFixed(4) : null), bestRound:_msBest? _msBest.round : null, mainE:+normE().toFixed(4), winNotes:_msWins.map(w=>(w.note||'').slice(0,40)), det:_detRobust(3)};
    checks.errTryNotMin=r5===1 && run5 && !H.running() && /^P done · Min: 4\.01 \(1: —, 2: 4\.01\)/.test(N_.errFirst.status) && /1 of 2 tries failed \(engine error\)/.test(N_.errFirst.status) && N_.errFirst.bestRound===1 && Math.abs(N_.errFirst.mainE-4.009)<0.01 && N_.errFirst.det===3;
    // (6) сбой ядра в последней попытке: лучшей остаётся первая, она и возвращается в главный вид
    fresh(()=>H.clickPreset('trefoil'), 2, 5); H.play(); { let g=0; while(H.running() && _msRound<1 && g++<100000) H.step(1); } H.step(10); _rod.step=function(){ throw new Error('boom'); }; H.step(1);
    N_.errLast={running:H.running(), status:status(), E:_msEnergies.map(e=>isFinite(e)? +e.toFixed(4) : null), bestRound:_msBest? _msBest.round : null, mainE:+normE().toFixed(4), det:_detRobust(3)};
    checks.errLastKeepsBest=!H.running() && /^P done · Min: 4\.01 \(1: 4\.01, 2: —\)/.test(N_.errLast.status) && /1 of 2 tries failed \(engine error\)/.test(N_.errLast.status) && N_.errLast.bestRound===0 && Math.abs(N_.errLast.mainE-4.009)<0.01 && N_.errLast.det===3;
    out.notes=N_; }

  if(only.includes('stirerr')){ fresh(()=>H.clickPreset('trefoil'), 2, 5); H.play(); runEnd(20000); const E1=normE();
    window.__knotStir(30); const mid={stir:!!_stir, sw:!!_sw, ext:!!_rodExt, mul:!!_rodMul, running:H.running()}; _rod.step=function(){ throw new Error('boom'); };
    const before=verts.map(v=>v.clone()); let threw=null; try{ window.__knotStir(1); }catch(e){ threw=String(e && e.message || e).slice(0,120); } let mv=0; for(let i=0;i<N;i++) mv=Math.max(mv, verts[i].distanceTo(before[i]));
    const after={threw, stir:!!_stir, sw:!!_sw, ext:!!_rodExt, mul:!!_rodMul, running:H.running(), status:status(), play:H.el('play').textContent, playDisabled:!!H.el('play').disabled, stirHidden:!!H.el('stir').hidden, vertsKept:mv===0};
    H.play(); const started=H.running(), st1=runStatus().slice(0,60); runEnd(20000);
    out.stirErr={mid, after, started, statusAtStart:st1, end:status().slice(0,100), det:_detRobust(3), E:[+E1.toFixed(4), +normE().toFixed(4)], clear:clearNow()};
    checks.stirErrorCancelsS=mid.stir && mid.sw && mid.ext && !mid.mul && mid.running && after.threw===null && !after.stir && !after.sw && !after.ext && !after.mul && !after.running && after.vertsKept && /^⚠ S stopped: physics engine error \(boom\)/.test(after.status) &&
      after.play==='Physics' && !after.playDisabled && !after.stirHidden && started && /^P \(Physics\)/.test(st1) && !H.running() && /^P done/.test(status()) && out.stirErr.det===3 && (out.stirErr.clear===null || out.stirErr.clear>=0.999); }

  if(only.includes('keys')){ const K_={};
    // (1) Thick 5 → 8 посреди попытки 2 серии из 3: попытка 1 посчитана при другой толщине — в списке с пометкой, Min — среди попыток 2–3, главный вид помещается при НАРИСОВАННОЙ толщине
    fresh(()=>H.clickPreset('trefoil'), 3, 5); H.play(); { let g=0; while(H.running() && _msEnergies.length<1 && g++<100000) H.step(1); } H.step(20); const minBefore=minEAll();
    H.setSlider('thick', 8); if(window.__physFlush) window.__physFlush(); const minAfter=minEAll(); runEnd(100000);
    const w1=_msWins.find(w=>w.k===1), bw=_msBestWin;
    K_.series={status:status(), keys:_msWins.map(w=>w.key), E:_msEnergies.map(e=>+e.toFixed(4)), bestKey:_msBest? _msBest.key : null, bestWinK:bw? bw.k : null, cap1:msWinCaption(w1, false), minBeforeSlider:+minBefore.toFixed(4), minAfterSlider:(isFinite(minAfter)? +minAfter.toFixed(4) : null), drawn:+drawn().toFixed(6), clearDrawn:clearDrawn(), det:_detRobust(3)};
    checks.keysSeries=!H.running() && /^P done · Min: [\d.]+ \(1: [\d.]+ \[Thick 5\], 2: [\d.]+, 3: [\d.]+\)/.test(K_.series.status) && /1 of 3 tries computed at another Thick\. \(not compared\)/.test(K_.series.status) && /settings changed mid-run/.test(K_.series.status) &&
      K_.series.keys.join()==='5,8,8' && K_.series.bestKey==='8' && K_.series.bestWinK>=2 && / · Thick 5$/.test(K_.series.cap1) && Math.abs(K_.series.minBeforeSlider-K_.series.E[0])<1e-3 && K_.series.minAfterSlider!==K_.series.minBeforeSlider && Math.abs(K_.series.drawn-1)<1e-6 && (K_.series.clearDrawn===null || K_.series.clearDrawn>=0.999) && K_.series.det===3 &&
      fmtE(_msBest.E)===fmtE(Math.min(_msEnergies[1], _msEnergies[2]));
    // (2) в покое Thick 5 → 9, затем Stir: перенесённая попытка №1 — вне зачёта, Min — результат S→P при новой толщине
    fresh(()=>H.clickPreset('trefoil'), 2, 5); H.play(); runEnd(40000); H.setSlider('thick', 9); if(window.__physFlush) window.__physFlush();
    window.__knotStir(1); const carried={wins:_msWins.length, cap:_msWins.length? msWinCaption(_msWins[0], false) : null, bestWin:!!_msBestWin, carryKey:_msCarry? _msCarry.key : null}; while(_stir) window.__knotStir(200); runEnd(60000);
    K_.restStir={carried, status:status(), keys:_msWins.map(w=>w.key), E:_msEnergies.map(e=>+e.toFixed(4)), bestKey:_msBest? _msBest.key : null, bestWinK:_msBestWin? _msBestWin.k : null, drawn:+drawn().toFixed(6), clearDrawn:clearDrawn(), det:_detRobust(3)};
    checks.keysRestStir=!H.running() && carried.wins===1 && / · Thick 5$/.test(carried.cap) && !carried.bestWin && carried.carryKey==='5' && /^P done \(round 1 after S\) · Min: [\d.]+ \(1: [\d.]+ \[Thick 5\], 2: [\d.]+\)/.test(K_.restStir.status) && /1 of 2 tries computed at another Thick\./.test(K_.restStir.status) &&
      K_.restStir.bestKey==='9' && K_.restStir.bestWinK===2 && Math.abs(K_.restStir.drawn-1)<1e-6 && (K_.restStir.clearDrawn===null || K_.restStir.clearDrawn>=0.999) && K_.restStir.det===3;
    // (3) без смены толщины Stir переносит лучшую попытку в зачёт, как раньше
    fresh(()=>H.clickPreset('trefoil'), 2, 5); H.play(); runEnd(40000); window.__knotStir(1); const c3={cap:_msWins.length? msWinCaption(_msWins[0], true) : null, bestWin:!!_msBestWin}; while(_stir) window.__knotStir(200); runEnd(60000);
    K_.sameStir={carried:c3, status:status().slice(0,120)};
    checks.keysSameThick=c3.bestWin && !/Thick/.test(c3.cap) && /^P done \(round 1 after S\) · Min: [\d.]+ \(1: [\d.]+, 2: [\d.]+\)/.test(K_.sameStir.status) && !/another Thick/.test(status());
    out.keys=K_; if(_physChgT) physChgCancel(); H.setSlider('thick', 5); }

  if(only.includes('draw')){ const D_={};
    // пауза посреди набухания, затем другой узел: новая нить в покое рисуется полной толщины (раньше — во столько же раз тоньше)
    fresh(()=>rknot(12, 4242), 1, 6); seeded(12, ()=>H.play()); H.step(3); const infl=_inflate; H.play();
    D_.paused={infl:+infl.toFixed(4), running:H.running(), drawn:+drawn().toFixed(4)};
    H.clickPreset('trefoil'); D_.afterPreset={infl:_inflate, thickFit:_thickFit, drawn:+drawn().toFixed(6)};
    H.setSlider('thick', 8); D_.afterSlider={drawn:+drawn().toFixed(6)};
    H.el('clear').onclick(); H.clickPreset('figure8'); D_.afterClear={drawn:+drawn().toFixed(6)};
    checks.drawNewKnotFull=infl<1 && !D_.paused.running && Math.abs(D_.paused.drawn-Math.max(0.12, infl))<1e-3 && Math.abs(D_.afterPreset.drawn-1)<1e-9 && Math.abs(D_.afterSlider.drawn-1)<1e-9 && Math.abs(D_.afterClear.drawn-1)<1e-9;
    // порог 12 % заданной толщины — только для отрисовки: посадка ниже порога рисуется на пороге, учёт (tubeRadius, _thickFit) не меняется
    H.setSlider('thick', 5); fresh(()=>H.clickPreset('trefoil'), 1, 5); H.play(); runEnd(20000); const fit0=_thickFit; _thickFit=0.0335; updateGeomUnits();
    // 5.04-exp: поверх порога 12 % действует «наименьшая толщина показа» (не тоньше 0.35 % радиуса вида там, где есть место) — правило 12 % меряем с выключенной (VIEW.minR = 0),
    // а с включённой нить посадки 3.35 % рисуется ровно в 0.35 % радиуса вида (места хватает: узел расправлен при полной толщине) — и это снова только отрисовка
    const vm=window.__viewCfg().minR; window.__viewCfg({minR:0});
    D_.floor={drawnThin:+drawn().toFixed(6), tubeRadiusFrac:+(tubeRadius/(0.5*thickCoef*(per(verts)/UNIT_DIV))).toFixed(6), mul:[swellShown(0.5,1), swellShown(0.05,1), +(0.03*swellShown(1,0.03)).toFixed(6), swellShown(1,0.76), swellShown(1,1), swellShown(0.5)]};
    window.__viewCfg({minR:vm}); D_.floor.drawnThinShown=+drawn().toFixed(6); D_.floor.shownExpect=+(vm*viewRadius()/(0.5*thickCoef*(per(verts)/UNIT_DIV))).toFixed(6); D_.floor.tubeRadiusFracShown=+(tubeRadius/(0.5*thickCoef*(per(verts)/UNIT_DIV))).toFixed(6);
    _thickFit=fit0; updateGeomUnits(); D_.floor.drawnFull=+drawn().toFixed(6);
    checks.drawFloorOnlyDrawing=Math.abs(D_.floor.drawnThin-0.12)<1e-9 && Math.abs(D_.floor.tubeRadiusFrac-0.0335)<1e-9 && D_.floor.mul.join()==='0.5,0.12,0.12,1,1,0.5' && Math.abs(D_.floor.drawnFull-1)<1e-9
      && D_.floor.drawnThinShown>0.12 && D_.floor.drawnThinShown<1 && Math.abs(D_.floor.drawnThinShown-D_.floor.shownExpect)<1e-6 && Math.abs(D_.floor.tubeRadiusFracShown-0.0335)<1e-9;
    out.draw=D_; }

  out.oldEnergyCalls=(window.__knotRod().oldEnergyCalls||0)-calls0; checks.noOldEnergy=out.oldEnergyCalls===0;
  out.checks=checks; out.ok=Object.values(checks).every(Boolean);
  return out;
})()
