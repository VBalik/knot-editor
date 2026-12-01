// app_glue.js — поведение клея ядра ROD в приложении (стенд):
//   cd test && KNOT_PAGE=index.rod.html node harness.js rodlab/app_glue.js
// Разделы (AG_ONLY=cap,rest,live,stale,pause,stircancel,stirfull,animate,error,jam — выбрать; jam: AG_JAM_KNOT=trefoil|rN, AG_JAM_TC=<thickCoef, 80>):
//   cap        — страховочный предел шагов кончает попытку честной пометкой
//   rest       — Physics из покоя: почти пустой запуск, та же форма и длина нити
//   live       — ползунок Thick на ходу: толще → нить набухает дальше, тоньше → сразу допустимо; счёт не перезапускается
//   stale      — вершины подменили на ходу (правка 2D): ядро пересоздаётся, счёт продолжается
//   pause      — пауза при набухании и Resume
//   stircancel — отмена Stir посреди волны: множители жёсткости сняты, затем обычный P
//   stirfull   — Stir целиком: окно жёсткости ×10⁴ обходит узел один раз (множители уходят в ядро каждый шаг), затем один P; старая энергия не вызывается
//   animate    — кадр animate(): шагов столько, сколько помещается в бюджет кадра; статус обновляется
//   error      — сбой ядра (исключение, NaN): попытка кончается честной пометкой, вершины остаются от последнего верного шага
//   jam        — нить не помещается при заданной толщине (трилистник, L/s = 12.5): «thread fits at NN%», толщина попытки < 1, итог с меткой @NN%
(async ()=>{
  const H=global.__H; window.__noAutoSave=true; window.__noWorkers=true; const env=process.env;
  const out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')}; const checks={};
  if(out.engine!=='rod') return Object.assign(out, {skipped:'rod engine only'});
  let lab=null; try{ const path=global.__require('path'); lab=global.__require(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js')); }catch(e){}
  const only=(env.AG_ONLY||'cap,rest,live,stale,pause,stircancel,stirfull,animate,error,jam').split(',');
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } };
  const flat=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const per=vs=>{ let t=0; for(let i=0;i<vs.length;i++) t+=vs[i].distanceTo(vs[(i+1)%vs.length]); return t; };
  const clearNow=()=>lab? +lab.clearance(flat(verts), 3*thickCoef*(per(verts)/UNIT_DIV)*_thickFit).clear.toFixed(6) : null;
  const runEnd=(bud)=>{ let k=0; while(H.running() && k<bud){ H.step(20); k+=20; } return k; };
  const fresh=(prep, ms, thick)=>{ H.el('clear').onclick(); if(H.running()) H.play(); H.setSlider('thick', thick); prep(); H.set({ms}); };
  const status=()=>H.dbg().status;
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
    buildKnot3D();   // как правка рисунка на ходу: новые вершины, счёт не остановлен
    const swapped=verts!==vA, stillRunning=H.running(); H.step(1); const rodB=_rod; runEnd(20000);
    out.stale={swapped, stillRunning, newRod:rodB!==rodA, N:N, rodN:_rod.N, E:+normE().toFixed(4), det:_detRobust(3), status:status().slice(0,100)};
    checks.staleRebuilt=swapped && stillRunning && rodB!==rodA && _rod.N===N && !H.running() && out.stale.det===3 && Math.abs(out.stale.E-4.009)<0.01; }

  if(only.includes('pause')){ fresh(()=>seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }), 1, 3); seeded(77, ()=>H.play());
    const infl0=_inflate; let k=0; while(H.running() && _inflate<1 && k<3) { H.step(1); k++; }
    const inflP=_inflate, before=verts.map(v=>v.clone()); H.play();   // пауза
    const paused=!H.running(), btn=H.el('play').textContent; let mv=0; for(let i=0;i<N;i++) mv=Math.max(mv, verts[i].distanceTo(before[i]));
    H.play(); const resumed=H.running(), inflR=_inflate; H.step(5); const inflR5=_inflate; H.play();
    out.pause={infl0:+infl0.toExponential(3), inflAtPause:+inflP.toExponential(3), paused, btn, movedByPause:mv, resumed, inflAtResume:+inflR.toExponential(3), inflAfter5:+inflR5.toExponential(3), det:_detRobust(3), status:status().slice(0,120)};
    checks.pauseResume=paused && btn==='Resume' && mv===0 && resumed && inflR>=0.5*inflP && inflR5>=inflR-1e-12 && out.pause.det===knotDet; }

  if(only.includes('stircancel')){ fresh(()=>H.clickPreset('trefoil'), 2, 5); H.play(); runEnd(20000); const E1=normE();
    const rr=window.__knotStir(50); const mid={stir:!!_stir, sw:!!_sw, mul:!!_rodMul, running:H.running(), status:runStatus().slice(0,110)};
    H.play();   // кнопка во время S — отмена
    const after={stir:!!_stir, sw:!!_sw, mul:!!_rodMul, running:H.running(), status:status()};
    stirEnable(false); H.play(); const started=H.running(); runEnd(20000);
    out.stirCancel={mid, after, started, E1:+E1.toFixed(4), E2:+normE().toFixed(4), det:_detRobust(3), clear:clearNow(), end:status().slice(0,120)};
    checks.stirCancel=mid.stir && mid.sw && mid.mul && mid.running && !after.stir && !after.sw && !after.mul && !after.running && /S cancelled/.test(after.status) && started && !H.running() && out.stirCancel.det===3 && /^P done/.test(status()); }

  if(only.includes('stirfull')){ fresh(()=>H.clickPreset(env.AG_STIR_KNOT||'figure8'), 2, 5); H.play(); runEnd(20000); const E1=normE(), n1=_msEnergies.length, c0=window.__knotRod().oldEnergyCalls;
    if(window.__stirMode) window.__stirMode('hernia');   // в режиме rod любой режим S приводится к бегущему окну жёсткости
    let mulMax=0, mulHi=0, waveSteps=0, doneIgnored=0, minClear=Infinity; const rr=window.__knotStir(1);
    while(_stir){ window.__knotStir(1); waveSteps++; if(_rodMul){ let m=0, h=0; for(let i=0;i<_rodMul.length;i++){ if(_rodMul[i]>m) m=_rodMul[i]; if(_rodMul[i]>100) h++; } if(m>mulMax) mulMax=m; if(h>mulHi) mulHi=h; }
      if(_rodInfo && _rodInfo.done && _sw) doneIgnored++; if(lab && waveSteps%200===0){ const c=lab.clearance(flat(verts), _rod.sEff).clear; if(c<minClear) minClear=c; } }
    const dbg=_dbgStir, afterWave={running:H.running(), mul:!!_rodMul, mode:dbg&&dbg.mode, sw:dbg&&dbg.sw, det01:[dbg&&dbg.det0, dbg&&dbg.det1], msK:_msK, msOffset:_msOffset};
    runEnd(30000);
    out.stirFull={E1:+E1.toFixed(4), tries1:n1, waveSteps, expectSteps:Math.round(N/SWAVE.speed)+1, mulMax:+mulMax.toFixed(1), mulHiMax:mulHi, widthVerts:+(SWAVE.width*N).toFixed(1), doneIgnoredSteps:doneIgnored, minClearInWave:isFinite(minClear)? +minClear.toFixed(5) : null,
      afterWave, E2:_msEnergies.map(e=>+e.toFixed(4)), det:_detRobust(3), clear:clearNow(), oldEnergyCalls:window.__knotRod().oldEnergyCalls-c0, stirMode:STIR_MODE, status:status().slice(0,160)};
    checks.stirFull=afterWave.mode==='swave' && afterWave.det01[0]===afterWave.det01[1] && afterWave.running && !afterWave.mul && afterWave.msK===1 && afterWave.msOffset===1 && mulMax>0.9*SWAVE.M && mulMax<=SWAVE.M*(1+1e-9) &&
      !H.running() && out.stirFull.E2.length===2 && out.stirFull.det===knotDet && out.stirFull.oldEnergyCalls===0 && /^P done \(round 1 after S\)/.test(status()) && /S: stiff waves/.test(status()) && (out.stirFull.clear===null || out.stirFull.clear>=0.999); }

  if(only.includes('animate')){ fresh(()=>H.clickPreset('trefoil'), 1, 5); H.play(); const s0=stepCounter; let err=null, frames=0, per=[];
    try{ for(let f=0; f<4 && H.running(); f++){ const a=stepCounter; animate(); frames++; per.push(stepCounter-a); } }catch(e){ err=String(e && e.message || e).slice(0,200); }
    out.animate={frames, stepsPerFrame:per, err, statusLive:status().slice(0,120)}; runEnd(20000);
    checks.animateSteps=!err && frames>0 && per.every(x=>x>=1) && /phase [12]\/2/.test(out.animate.statusLive); }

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
      /thread fits at \d+% of the set thickness/.test(out.jam.status) && /@\d+%/.test(out.jam.status) && (kn!=='trefoil' || tc<80 || (out.jam.thickFit<0.9 && out.jam.L_over_s_fit>=16.37*0.995)); }   // тоньше идеального трилистника (L/s = 16.37) нить поместиться не может

  out.oldEnergyCalls=(window.__knotRod().oldEnergyCalls||0)-calls0; checks.noOldEnergy=out.oldEnergyCalls===0;
  out.checks=checks; out.ok=Object.values(checks).every(Boolean);
  return out;
})()
