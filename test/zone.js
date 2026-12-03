// zone.js — ШИРИНА ЗАПРЕТНОЙ ЗОНЫ, ползунок Zone (5.11-exp).   cd test && node harness.js zone.js
// Слова владельца: «Верни в версию на основном сайте настройку толщины запретной зоны. От текущего параметра до в 20 раз толще» —
// «ширина зоны отталкивания вокруг узла, при приближении к которой возникает самая сильная сила отталкивания».
// Запретное расстояние между осями прядей s = 3·D·Zone (Zone ×1…×20 шагом 0.5; ×1 — прежние три диаметра, счёт тот же бит в бит —
// это сверяет bench.js). Нарисованная толщина нити от Zone не зависит. Разделы (Z_ONLY=<через запятую>):
//   default — умолчание ×1, ключ попытки прежний («5»), s = 3·D; поле принимает 1…20 шагом 0.5, остальное приводит;
//   clear   — трилистник при Zone 1, 2, 5, 10: покой, полная зона, запрет s = 3·D·Zone по эталону O(N²) (rodlab/lab.js), тип узла и
//             длины рёбер целы, нить нарисована прежней толщины, Ê растёт с шириной зоны;
//   jam     — Zone ×20: зона не помещается — ядро сообщает 'jammed', достигнутая зона ≈ ×12 (предел «идеального» трилистника
//             L/s ≈ 16.4), статус «zone fits at NN% of the set width (×A of ×20) … reduce Zone for the full width», нить не тоньше заданной;
//   draw    — нарисованный радиус по правилу: D·min(1, max(12 %, Zone·посадка·набухание))/2 на сетке значений; при ×1 — прежняя формула точно;
//   live    — Zone сменили посреди попытки (вверх и вниз): ядру новая цель сразу, счёт не перезапускается, в покое запрет соблюдён;
//   keys    — попытки при другой Zone с нынешними не сравниваются: пометки «[Thick 5 Zone ×3]» / «[Thick 5]», «computed at another
//             Thick. or Zone (not compared)», лучшая — среди посчитанных при нынешней зоне;
//   stir    — раунд Stir при Zone ×3: идёт и кончается, тип узла цел, запрет соблюдён и под грушами, и в покое;
//   rest    — Zone сдвинули В ПОКОЕ: форма прежняя — нить рисуется прежней толщины (доля посадки помнит свою зону, _fitZone): после
//             ×20 → ×1 нить не худеет до 61 %, подпись окна — «61% zone · Thick 5 Zone ×20»; обратный случай (посадка 30 % при ×1,
//             затем ×4) — нить не толстеет поверх соседних прядей; следующая Physics считает при новой зоне;
//   stirkey — раунд Stir от формы покоя, посчитанной при другой зоне (×20 → ×1 в покое): не кончается ложным «loosened the knot»
//             (опорной Ê при нынешней зоне нет — выход по доле энергии не действует), идёт свои обходы;
//   text    — подписи доли посадки: «zone fits at 61% … (×12.2 of ×20)», «×2.9 of ×3» при 99 %, а когда не помещается и зона ×1 —
//             «thread fits at 60% of the set thickness even with zone ×1 · reduce Thick. and Zone…»; при ×1 тексты прежние;
//   stall   — набухание широкой зоны встало без слова ядра «jammed» (причина 'stalled', так бывает у больших узлов): статус говорит о зоне —
//             «zone stopped at NN% of the set width (×A of ×20) (no further progress) · reduce Zone for the full width»;
//   hatch   — люк стенда __knotSet({zone}) и пределы.
(async ()=>{
  const H=global.__H; window.__noAutoSave=true; window.__noWorkers=true; window.__noAutoThick=true;
  const env=process.env, out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')}, checks={};
  if(out.engine!=='rod') return Object.assign(out, {skipped:'rod engine only', ok:true});
  if(typeof zoneCoef==='undefined') return Object.assign(out, {error:'no zoneCoef in the page (build before 5.11)', ok:false});
  const path=global.__require('path'), lab=global.__require(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js'));
  const only=(env.Z_ONLY||'default,clear,jam,draw,rest,live,keys,stir,stirkey,text,stall,hatch').split(',');
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } };
  const flat=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const per=vs=>{ let t=0; for(let i=0;i<vs.length;i++) t+=vs[i].distanceTo(vs[(i+1)%vs.length]); return t; };
  const edgeDev=vs=>{ const l0=per(vs)/vs.length; let m=0; for(let i=0;i<vs.length;i++) m=Math.max(m, Math.abs(vs[i].distanceTo(vs[(i+1)%vs.length])/l0-1)); return m; };
  const status=()=>H.dbg().status, flush=()=>{ if(window.__physFlush) window.__physFlush(); };
  const runEnd=(bud)=>{ let k=0; while(H.running() && k<bud){ H.step(20); k+=20; } return k; };
  const setZone=z=>{ H.setSlider('zone', z); flush(); };
  const fresh=(prep, ms, thick, zone)=>{ H.el('clear').onclick(); if(H.running()) H.play(); H.setSlider('thick', thick); H.setSlider('zone', zone); flush(); prep(); H.set({ms}); if(typeof _fatOn!=='undefined') _fatOn=false; };
  const sSet=()=>3*zoneCoef*thickCoef*(per(verts)/UNIT_DIV);   // заданное запретное расстояние: три диаметра нити × Zone (независимо от sNominal страницы)
  const clearSet=()=>+lab.clearance(flat(verts), sSet()).clear.toFixed(6);   // наименьшее расстояние между прядями в долях ЗАДАННОГО (эталон, перебор O(N²))
  const drawnRel=()=>tubeRadius/(0.5*thickCoef*(per(verts)/UNIT_DIV));   // радиус трубки страницы в долях заданного Thick.
  const tre=()=>seeded(7, ()=>H.clickPreset('trefoil'));
  const rest=(ms, thick, zone, bud)=>{ fresh(tre, ms, thick, zone); seeded(11, ()=>H.play()); const k=runEnd(bud||60000); const R=window.__knotRod(), L=per(verts);
    return {zone, zoneCoef, key:constsKey(), N, steps:k, running:H.running(), reason:R.endReason, fit:+_thickFit.toFixed(5), sTarget_L:+(R.sTarget/L).toFixed(7), want_L:+(0.001*zone*thick).toFixed(7), clear:clearSet(), E:+normE().toFixed(4), det:_detRobust(3), edge:+edgeDev(verts).toExponential(2), drawn:+drawnRel().toFixed(6), status:status().slice(0,220)}; };

  if(only.includes('default')){ const D={};
    fresh(tre, 1, 5, 1); D.start={zoneCoef, key:constsKey(), s_over_u:sNominal()/unitLen(), hasInput:typeof H.el('zone').oninput==='function'};
    const el=H.el('zone'), val=H.el('zoneVal'), put=v=>{ el.value=String(v); el.oninput(); flush(); return {z:zoneCoef, shown:val.textContent, key:constsKey(), s_over_u:+(sNominal()/unitLen()).toFixed(9)}; };
    D.typed=[[3,3,'×3'],[7.5,7.5,'×7.5'],[7.3,7.5,'×7.5'],[20,20,'×20'],[99,20,'×20'],[0.2,1,'×1'],[-4,1,'×1'],['abc',1,'×1'],[1,1,'×1']].map(([v,want,txt])=>Object.assign(put(v), {typed:v, want, txt}));
    checks.default=D.start.zoneCoef===1 && D.start.key==='5' && D.start.s_over_u===15 && D.start.hasInput && D.typed.every(q=>q.z===q.want && q.shown===q.txt && Math.abs(q.s_over_u-15*q.want)<1e-9 && q.key===(q.want===1? '5' : '5 Zone ×'+q.want));
    out.default=D; }

  if(only.includes('clear')){ const rows=[1,2,5,10].map(z=>rest(1, 5, z)); out.clear=rows;
    checks.clearEquilibrium=rows.every(r=>!r.running && r.reason==='equilibrium' && r.fit===1 && Math.abs(r.sTarget_L-r.want_L)<1e-9 && r.det===3 && r.edge<1e-9 && /^P done · Min: [\d.]+ \(1: [\d.]+\)$/.test(r.status));
    checks.clearHeld=rows.every(r=>r.clear>=0.999999);                                   // запрет s = 3·D·Zone соблюдён относительно заданного расстояния
    checks.clearKeys=rows.map(r=>r.key).join('|')==='5|5 Zone ×2|5 Zone ×5|5 Zone ×10';
    checks.clearDrawnSame=rows.every(r=>Math.abs(r.drawn-1)<1e-12);                       // нить нарисована толщиной Thick. при любой зоне
    checks.clearEnergyGrows=rows.every((r,i)=>i===0 || r.E>rows[i-1].E+0.005) && Math.abs(rows[0].E-4.009)<0.01; }   // шире зона — круче изгибы: Ê растёт (×1 — прежние 4.01)

  if(only.includes('jam')){ const r=rest(1, 5, 20, 120000); const w=_msWins.length? _msWins[_msWins.length-1] : null; r.caption=w? msWinCaption(w, true) : null; r.Ls=+(1/(r.sTarget_L*r.clear)).toFixed(2); out.jam=r;
    checks.jamReported=!r.running && r.reason==='jammed' && r.fit>0.55 && r.fit<0.66 && Math.abs(r.clear-r.fit)<2e-3 && r.det===3 && r.edge<1e-9 && r.key==='5 Zone ×20';
    checks.jamIdealTrefoil=r.Ls>=15.5 && r.Ls<=18;                                       // достигнутая зона — у предела «идеального» трилистника (L/s ≈ 16.4)
    checks.jamStatus=/^P done · Min: [\d.]+@6\d% \(1: [\d.]+@6\d%\) · zone fits at 6\d% of the set width \(×1[123](\.\d)? of ×20\) · reduce Zone for the full width$/.test(r.status) && !/thread fits|reduce Thick/.test(r.status);
    checks.jamDrawnFull=Math.abs(r.drawn-1)<1e-12 && (r.caption===null || /6\d% zone/.test(r.caption)); }   // зона уже заданной, нить — нет (Zone·посадка > 1)

  if(only.includes('draw')){ const G={bad:[], n:0, exact1:true};
    fresh(tre, 1, 5, 1); const u=per(verts)/UNIT_DIV, fit0=_thickFit;
    for(const z of [1, 1.5, 3, 20]) for(const f of [1, 0.9, 0.61, 0.3, 0.05, 0.004]) for(const s of [1, 0.7, 0.2, 0.01]){
      window.__knotSet({zone:z}); _thickFit=f; updateGeomUnits(); const got=tubeRadius*swellShown(s, f), want=0.5*5*u*Math.min(1, Math.max(0.12, z*f*s)); G.n++;
      if(!(Math.abs(got/want-1)<1e-12)) G.bad.push({z, f, s, got, want});
      if(z===1){ const old=(f*s<1)? Math.max(0.12/f, s) : 1; if(swellShown(s, f)!==old || tubeRadius!==0.5*(5*unitLen()*f)) G.exact1=false; } }   // ×1 — прежние выражения точно (а не «почти»)
    _thickFit=fit0; window.__knotSet({zone:1}); updateGeomUnits(); out.draw=G;
    checks.drawRule=G.n===96 && G.bad.length===0; checks.drawExactAtOne=G.exact1; }

  if(only.includes('live')){ const Lv={};
    fresh(tre, 1, 5, 1); seeded(11, ()=>H.play()); H.step(30); const r0=window.__knotRod(), st0=stepCounter, s0=r0.sTarget;
    setZone(4); const r1=window.__knotRod(); Lv.up={ratio:+(r1.sTarget/s0).toFixed(6), running:H.running(), stepKept:stepCounter===st0, key:constsKey(), drawn:+drawnRel().toFixed(6)};
    H.step(40); const s1=window.__knotRod().sTarget, st1=stepCounter; setZone(1.5); const r2=window.__knotRod(); Lv.down={ratio:+(r2.sTarget/s1).toFixed(6), running:H.running(), stepKept:stepCounter===st1, sEffOk:r2.sEff<=r2.sTarget*(1+1e-12)};
    runEnd(60000); const R=window.__knotRod(); Lv.end={running:H.running(), reason:R.endReason, fit:_thickFit, sTarget_L:+(R.sTarget/per(verts)).toFixed(7), clear:clearSet(), det:_detRobust(3), key:constsKey(), status:status().slice(0,160)}; out.live=Lv;
    checks.liveUp=Math.abs(Lv.up.ratio-4)<1e-6 && Lv.up.running && Lv.up.stepKept && Lv.up.key==='5 Zone ×4' && Math.abs(Lv.up.drawn-1)<1e-9;
    checks.liveDown=Math.abs(Lv.down.ratio-0.375)<1e-6 && Lv.down.running && Lv.down.stepKept && Lv.down.sEffOk;
    checks.liveEnd=!Lv.end.running && Lv.end.reason==='equilibrium' && Lv.end.fit===1 && Math.abs(Lv.end.sTarget_L-0.0075)<1e-9 && Lv.end.clear>=0.999999 && Lv.end.det===3 && Lv.end.key==='5 Zone ×1.5'; }

  if(only.includes('keys')){ const K={};
    // (1) Zone ×1 → ×3 посреди попытки 2 серии из 3: попытка 1 посчитана при другой зоне — в списке с пометкой [Thick 5], в «Min» не идёт
    fresh(tre, 3, 5, 1); seeded(11, ()=>H.play()); { let g=0; while(H.running() && _msEnergies.length<1 && g++<100000) H.step(1); } H.step(20);
    setZone(3); runEnd(100000); const w1=_msWins.find(w=>w.k===1);
    K.up={status:status(), keys:_msWins.map(w=>w.key), E:_msEnergies.map(e=>+e.toFixed(4)), bestKey:_msBest? _msBest.key : null, bestWinK:_msBestWin? _msBestWin.k : null, cap1:w1? msWinCaption(w1, false) : null, clear:clearSet(), det:_detRobust(3)};
    checks.keysUp=!H.running() && /^P done · Min: [\d.]+ \(1: [\d.]+ \[Thick 5\], 2: [\d.]+, 3: [\d.]+\)/.test(K.up.status) && /1 of 3 tries computed at another Thick\. or Zone \(not compared\)/.test(K.up.status) &&
      K.up.keys.join('|')==='5|5 Zone ×3|5 Zone ×3' && K.up.bestKey==='5 Zone ×3' && K.up.bestWinK>=2 && / · Thick 5$/.test(K.up.cap1) && K.up.clear>=0.999999 && K.up.det===3 && K.up.E[0]<Math.min(K.up.E[1], K.up.E[2]);   // у узкой зоны Ê ниже — она не «выигрывает» у нынешней
    // (2) в покое Zone ×3 → ×1 и новая серия: прежние попытки — «[Thick 5 Zone ×3]»
    fresh(tre, 2, 5, 3); seeded(11, ()=>H.play()); runEnd(60000); const before={keys:_msWins.map(w=>w.key), status:status().slice(0,80)};
    setZone(1); const capOff=_msWins.length? msWinCaption(_msWins[0], false) : null, noteOff=keyNote(_msWins.map(w=>w.key));
    K.down={before, capOff, noteOff, keyNow:constsKey()};
    checks.keysDown=before.keys.join('|')==='5 Zone ×3|5 Zone ×3' && / · Thick 5 Zone ×3$/.test(capOff) && /2 of 2 tries computed at another Thick\. or Zone \(not compared\)/.test(noteOff) && K.down.keyNow==='5';
    // (3) без смены зоны (×1) пометки прежние: слова «Zone» нет нигде
    fresh(tre, 2, 5, 1); seeded(11, ()=>H.play()); runEnd(60000); K.same={status:status().slice(0,120), keys:_msWins.map(w=>w.key)};
    checks.keysSame=/^P done · Min: [\d.]+ \(1: [\d.]+, 2: [\d.]+\)$/.test(K.same.status) && K.same.keys.join('|')==='5|5' && !/Zone/.test(status());
    // (4) серия: попытка 1 при ×20 упёрлась (61 %), зону сменили на ×3 — попытки 2–3 дошли до полной: пометки «did not reach the full zone width» нет (попытка 1 — «computed at another…»)
    fresh(tre, 3, 5, 20); seeded(11, ()=>H.play()); { let g=0; while(H.running() && _msEnergies.length<1 && g++<100000) H.step(1); } H.step(5); setZone(3); runEnd(100000);
    K.mixed={status:status(), keys:_msWins.map(w=>w.key), thick:_msThick.map(t=>+t.toFixed(3))};
    checks.keysNoFalseThin=!H.running() && K.mixed.keys.join('|')==='5 Zone ×20|5 Zone ×3|5 Zone ×3' && K.mixed.thick[0]<0.66 && K.mixed.thick[1]===1 && K.mixed.thick[2]===1 && /\(1: [\d.]+@6\d% \[Thick 5 Zone ×20\], 2: [\d.]+, 3: [\d.]+\)/.test(K.mixed.status) && /1 of 3 tries computed at another Thick\. or Zone \(not compared\)/.test(K.mixed.status) && !/did not reach|reduce Zone/.test(K.mixed.status);
    out.keys=K; if(typeof _physChgT!=='undefined' && _physChgT) physChgCancel(); }

  if(only.includes('stir')){ const S={};
    fresh(tre, 1, 5, 3); seeded(11, ()=>H.play()); runEnd(60000); S.E0=+normE().toFixed(4); S.clear0=clearSet();
    window.__stirAutoPending=false; window.__stirSet([1]); window.__knotStir(1); S.start={stir:!!_stir, ext:!!_rodExt, status:status().slice(0,60)};
    let minClear=Infinity, g=0; while(_stir && g++<400){ window.__knotStir(25); if(_stir){ const c=+lab.clearance(flat(verts), window.__knotRod().sTarget).clear; if(c<minClear) minClear=c; } }
    runEnd(60000); let more=0; while((window.__stirAutoPending || _stir || H.running()) && more++<12){ if(window.__stirAutoPending){ window.__stirAutoPending=false; } while(_stir) window.__knotStir(200); runEnd(60000); }
    S.end={running:H.running(), stir:!!_stir, E:+normE().toFixed(4), clear:clearSet(), minClearUnderPears:+minClear.toFixed(6), det:_detRobust(3), key:constsKey(), status:status().slice(0,200)}; out.stir=S;
    checks.stirAtZone=S.clear0>=0.999999 && S.start.stir && S.start.ext && /^S \(Stir: 4 pears\)/.test(S.start.status) && !S.end.running && !S.end.stir && S.end.det===3 && S.end.clear>=0.999999 && S.end.minClearUnderPears>=0.9999 && S.end.key==='5 Zone ×3' && /^P done \(round \d after S\)/.test(S.end.status) && Math.abs(S.end.E-S.E0)<0.05*S.E0; }

  if(only.includes('rest')){ const R={};
    fresh(tre, 2, 5, 20); seeded(11, ()=>H.play()); runEnd(120000); const w=_msWins[_msWins.length-1], capOf=()=>msWinCaption(w, false), winF=()=>drawFit(w.thick, keyZone(w.key))*swellShown(1, w.thick, keyZone(w.key));
    R.jam={fit:+_thickFit.toFixed(4), fitZone:_fitZone, drawn:+drawnRel().toFixed(6), cap:capOf(), win:+winF().toFixed(6)};
    setZone(1); R.toOne={zoneCoef, fit:+_thickFit.toFixed(4), fitZone:_fitZone, drawn:+drawnRel().toFixed(6), cap:capOf(), win:+winF().toFixed(6), clearReal:+lab.clearance(flat(verts), 3*20*5*(per(verts)/UNIT_DIV)*_thickFit).clear.toFixed(5), status:status().slice(0,120)};
    setZone(20); R.back={drawn:+drawnRel().toFixed(6), cap:capOf()};
    checks.restKeepsThread=R.jam.fit>0.55 && R.jam.fit<0.66 && R.jam.fitZone===20 && R.jam.drawn===1 && /6\d% zone$/.test(R.jam.cap) && R.jam.win===1 &&
      R.toOne.zoneCoef===1 && R.toOne.fitZone===20 && R.toOne.drawn===1 && R.toOne.win===1 && /6\d% zone · Thick 5 Zone ×20$/.test(R.toOne.cap) && R.toOne.clearReal>=0.9999 && R.back.drawn===1 && /6\d% zone$/.test(R.back.cap);
    // обратный случай (синтетика): посадка 30 % при ×1 — нить нарисована на 30 %; зону подняли в покое — нить не толстеет (иначе трубки вошли бы друг в друга)
    fresh(tre, 1, 5, 1); const f0=_thickFit, z0=_fitZone; _thickFit=0.3; _fitZone=1; updateGeomUnits(); const d1=drawnRel(); setZone(4); const d4=drawnRel(), fz=_fitZone; _thickFit=f0; _fitZone=z0; setZone(1); updateGeomUnits();
    R.thin={d1:+d1.toFixed(6), d4:+d4.toFixed(6), fitZoneAfter:fz}; checks.restNoOverlap=Math.abs(d1-0.3)<1e-12 && Math.abs(d4-0.3)<1e-12 && fz===1;
    // после сдвига в покое следующая Physics считает при новой зоне и рисует полную нить
    fresh(tre, 1, 5, 20); seeded(11, ()=>H.play()); runEnd(120000); setZone(1); seeded(11, ()=>H.play()); runEnd(60000); R.again={reason:window.__knotRod().endReason, fit:_thickFit, fitZone:_fitZone, E:+normE().toFixed(3), drawn:+drawnRel().toFixed(6), clear:clearSet(), key:constsKey()};
    checks.restThenPhysics=R.again.reason==='equilibrium' && R.again.fit===1 && R.again.fitZone===1 && Math.abs(R.again.E-4.009)<0.01 && R.again.drawn===1 && R.again.clear>=0.999999 && R.again.key==='5';
    out.rest=R; }

  if(only.includes('stirkey')){ const S={};
    fresh(tre, 1, 5, 20); seeded(11, ()=>H.play()); runEnd(120000); S.jam={reason:window.__knotRod().endReason, E:+normE().toFixed(3)};
    setZone(1); window.__stirAutoPending=false; window.__stirSet([1]); window.__knotStir(1); S.refOk=_stirRefOk; let g=0; while(_stir && g++<400) window.__knotStir(25); S.afterS=status().slice(0,160); runEnd(60000);
    let more=0; while((window.__stirAutoPending || _stir || H.running()) && more++<12){ window.__stirAutoPending=false; while(_stir) window.__knotStir(200); runEnd(60000); }
    S.end={status:status().slice(0,220), E:+normE().toFixed(3), det:_detRobust(3), clear:clearSet(), key:constsKey()}; const m=/\(Stir\) (\w+)[^(]*\((\d+) steps/.exec(S.end.status); S.how=m? m[1] : null; S.steps=m? +m[2] : 0; out.stirkey=S;
    checks.stirOtherZone=S.jam.reason==='jammed' && S.refOk===false && !/loosened the knot/.test(S.end.status) && S.how==='done' && S.steps>300 && S.end.det===3 && S.end.clear>=0.999999 && S.end.key==='5' && Math.abs(S.end.E-4.009)<0.02;
    // контроль: раунд из покоя при нынешней зоне опорную Ê имеет
    fresh(tre, 1, 5, 2); seeded(11, ()=>H.play()); runEnd(60000); window.__stirAutoPending=false; window.__stirSet([1]); window.__knotStir(1); const ok2=_stirRefOk; while(_stir) window.__knotStir(200); runEnd(60000); window.__stirAutoPending=false;
    checks.stirSameZoneRef=ok2===true;
    // (б) раунд НЕ из покоя: покой был при ×20 (Ê 7.42), зону сузили до ×1, Physics и сразу Stop — опорная Ê «последнего покоя» посчитана при другой зоне: опоры нет
    const drive=()=>{ let g=0; while(_stir && g++<400) window.__knotStir(25); runEnd(60000); let more=0; while((window.__stirAutoPending || _stir || H.running()) && more++<12){ window.__stirAutoPending=false; while(_stir) window.__knotStir(200); runEnd(60000); } const m=/\(Stir\) ([\w ]+?) \((\d+) steps/.exec(status()); return {status:status().slice(0,200), how:m? m[1] : null, steps:m? +m[2] : 0, det:_detRobust(3), clear:clearSet(), E:+normE().toFixed(3)}; };
    fresh(tre, 1, 5, 20); seeded(11, ()=>H.play()); runEnd(120000); setZone(1); seeded(12, ()=>H.play()); H.step(5); if(H.running()) H.play();
    window.__stirAutoPending=false; window.__stirSet([1]); window.__knotStir(1); S.norest={refOk:_stirRefOk, refE:+_stirRefE.toFixed(3)}; Object.assign(S.norest, drive());
    checks.stirNotFromRest=S.norest.refOk===false && S.norest.refE>7 && S.norest.how!=='loosened the knot' && S.norest.steps>300 && S.norest.det===3 && S.norest.clear>=0.999999;
    // (в) зону сузили ПОСРЕДИ раунда (×20 → ×1): Ê падает сама — раунд не кончается ложным «loosened the knot», вердикта «ниже / не ниже» у него нет
    fresh(tre, 1, 5, 20); seeded(11, ()=>H.play()); runEnd(120000); window.__stirAutoPending=false; window.__stirSet([1]); window.__knotStir(1); const ok0=_stirRefOk; window.__knotStir(30); setZone(1); S.mid={refOkStart:ok0, refOkAfter:_stirRefOk, e0:_stirE0}; Object.assign(S.mid, drive());
    checks.stirZoneMidRound=ok0===true && S.mid.refOkAfter===false && !(S.mid.e0===S.mid.e0) && S.mid.how!=='loosened the knot' && S.mid.steps>300 && S.mid.det===3 && S.mid.clear>=0.999999 && !/lower minimum|no lower minimum|changed nothing/.test(S.mid.status); }

  if(only.includes('text')){ const T={}; fresh(tre, 1, 5, 1); const z=v=>window.__knotSet({zone:v});
    const keepE=_msEnergies, keepK=_msKey, keepT=_msThick; _msEnergies=[]; _msKey=[]; _msThick=[];   // список попыток прошлых разделов убран: finalStatus ниже — одиночная попытка
    z(1);  T.one=[fitAt(0.61), fitsAt(0.61), thinNote([0.61], 0.61, true), thinHint()];
    z(20); T.z20=[fitAt(0.4), fitsAt(0.6103), thinNote([0.61], 0.61, true), thinHint(), thinNote([0.61, 1], 1, false)]; T.z20stalled=thinNote([0.21], 0.21, false); { const f0=_thickFit; _thickFit=0.61; T.list20=finalStatus(); _thickFit=f0; }
    z(3);  T.z3=[fitsAt(0.99), fitsAt(0.34)];
    z(2);  T.z2=[fitAt(0.3), fitsAt(0.3), thinNote([0.3], 0.3, true)]; { const f0=_thickFit; _thickFit=0.3; T.list2=finalStatus(); _thickFit=f0; }
    z(1);  { const f0=_thickFit; _thickFit=0.3; T.list1=finalStatus(); T.one.push(thinNote([0.21], 0.21, false)); _thickFit=f0; }
    z(1); _msEnergies=keepE; _msKey=keepK; _msThick=keepT; out.text=T;
    checks.textOld=T.one.join('|')===' · thread at 61% of the set thickness| · thread fits at 61% of the set thickness| · reduce Thick. for the full thickness|reduce Thick.|' && /@30% \(1: [\d.e+]+@30%\)$/.test(T.list1);   // при ×1: совет только после слова ядра «jammed», доля в списке — посадка
    checks.textZone=T.z20.join('|')===' · zone at 40% of the set width| · zone fits at 61% of the set width (×12.2 of ×20)| · reduce Zone for the full width|reduce Zone or Thick.| · 1 of 2 tries did not reach the full zone width' &&
      T.z3.join('|')===' · zone fits at 99% of the set width (×2.9 of ×3)| · zone fits at 34% of the set width (×1 of ×3)';
    checks.textThreadShort=T.z2.join('|')===' · thread at 60% of the set thickness (zone ×1)| · thread fits at 60% of the set thickness even with zone ×1| · reduce Thick. and Zone for the full thickness' && /@60% \(1: [\d.e+]+@60%\)$/.test(T.list2);   // зона ужалась ниже ×1 — в списке попыток доля толщины нити (60 %), а не зоны (30 %)
    checks.textAdviceWithoutJam=T.z20stalled===' · reduce Zone for the full width' && /@61% \(1: [\d.e+]+@61%\)$/.test(T.list20); }

  if(only.includes('stall')){ const stubEnd=(reason)=>{ const r=_rod, s0=r.step; r.step=function(){ const o=s0.call(r); return Object.assign({}, o, {done:true, reason}); }; };   // ядро объявляет конец попытки с заданной причиной на следующем шаге (приём из rodlab/app_glue.js)
    fresh(tre, 1, 5, 20); seeded(11, ()=>H.play()); H.step(10); const i0=_inflate; stubEnd('stalled'); H.step(1); out.stall={inflBefore:+i0.toFixed(4), running:H.running(), fit:+_thickFit.toFixed(4), status:status(), drawn:+drawnRel().toFixed(6)};
    checks.stallSaysZone=i0<1 && !H.running() && out.stall.fit<1 && /@\d+%\) · zone stopped at \d+% of the set width \(×[\d.]+ of ×20\) \(no further progress\) · reduce Zone for the full width$/.test(out.stall.status) && !/swelling stopped|thread/.test(out.stall.status) && out.stall.drawn===1; }

  if(only.includes('hatch')){ fresh(tre, 1, 5, 1); const q=[]; for(const [v,want] of [[2.5,2.5],[2.34,2.5],[40,20],[0.3,1],[1,1]]){ window.__knotSet({zone:v}); q.push({v, want, z:zoneCoef, s_over_u:+(sNominal()/unitLen()).toFixed(9)}); } out.hatch=q;
    checks.hatch=q.every(r=>r.z===r.want && Math.abs(r.s_over_u-15*r.want)<1e-9); }

  H.setSlider('zone', 1); flush();
  out.checks=checks; out.ok=Object.keys(checks).length>0 && Object.values(checks).every(v=>v===true); out.failed=Object.keys(checks).filter(k=>checks[k]!==true);
  return out;
})()
