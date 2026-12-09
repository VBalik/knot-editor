// stir3_modes.js — кнопка Stir на ядре ROD через страницу (стенд): груши (до 5.08-exp — Stir 2; имя файла прежнее):
//   cd test && node harness.js stir3_modes.js        (основная матрица идёт в режиме «груши без фона, зона 2, 6 обходов» — так тест был
//   написан; умолчания страницы (5.09-exp: фона нет, зона 0, 6 обходов, energy exit 0.6, груши по требованию 1 — действуют только при фоне)
//   проверяют разделы cfg, bgdef, laps, eexit и jam)
// 5.09-exp: умолчания страницы сменились (background 0 — было 1, laps 6 — было 40, новое поле energy exit s2e = 0.6, SREP.rounds 8 — было 3);
//   разделы, сверяющие силу с фоном, пробы Physics, «по требованию», выход по 0.12 и правило «тени» с пометкой «on self-repulsion», ставят
//   background = 1 явно (pageDefBg); cfg и markup — десять полей в новом порядке (pears, strength, zone, width, speed, laps, energy exit,
//   background, Physics probes, on demand); bgdef — умолчание «без фона» (kind 2), фон на ходу; laps — 6 обходов по умолчанию; layout —
//   раскладка груш сдвинута по номеру раунда на узле: груша k в ((k + sh)·N/K) mod N, sh = frac(0.6180339887·(r − 1)), первый раунд — k·N/K,
//   цепочка из трёх настоящих раундов при разных Math.random бит в бит одна; nogain — «Stir changed nothing» теперь неудача, а не запрет
//   (узел с det 1 — следующий раунд сам); новые разделы — eexit (выход раунда без фона по доле s2e, смена поля на ходу, с фоном — 0.12),
//   probebg (пробы только при фоне; background → 0 посреди пробы кончает её), auto2 (повторы: любой узел — до двух неудач подряд, узел с det 1 —
//   и пока не кольцо; предел 8; пометки «lower minimum: Ê A → B» / «no lower minimum found»), badshape (раунд на форме,
//   которую ядро не принимает: «Stir cannot start from this shape…», раунд не засчитан, следующая Physics строит новый лифт), restwin
//   (A6b: форма покоя, с которой раунд стартовал, — попытка №1 серии и при Tries 1; раунд, кончившийся выше, возвращает главный вид к ней;
//   отменённый раунд двойника не плодит)
// 5.09-exp (разбор): restwin — окно №1 из формы старта снимается вместе с переносом, если раунд отменён до первого шага (B); Thick.,
//   сдвинутая в покое перед Stir, — окно №1 помечено толщиной, при которой форма пришла в покой, вне зачёта, главный вид в конце — попытка
//   при новой толщине, исход раунда не сравнивается с Ê другой толщины (D); auto2 — вердикт на самом правиле: выигрыш, невидимый в трёх
//   цифрах, «ниже» не считается (D)
// 5.08-exp: Stir 1 (окно жёсткости ×10⁴ под самоотталкиванием) убран по слову владельца, Stir 2 стал просто Stir — кнопка одна (#stir),
//   набор методов — флаг 0/1 (_stirSet/_stirArm/_stirLast; __stirSet принимает прежние наборы: любое конечное число ≥ 1 — груши), груши без
//   случайности: чётное число 4…8 равномерно по нити (груша k — в точке k·N/K), чётные идут вперёд, нечётные назад, скорость общая; поля полосы
//   тестовых параметров подписаны словами, любое действует сразу. Что стало с разделами 5.07-exp:
//   переписаны на один метод — matrix (вместо наборов [1], [2], [1,2] — три назначения [1], [2], [] на трёх узлах: всё это груши; множителей
//   жёсткости нет ни на одном шаге), clicks (одна кнопка: старт, второй раунд, контракт stirMask/stirList/__stirSet, __knotStir без назначенного
//   набора), stopped, release (сюда же — повторное назначение горящего набора на ходу ничего не трогает), cancel, first, count (число груш:
//   раскладка заново сразу, 5 → 6, тот же счёт — без раскладки), cfg (чётное число груш), thick, error, newknot, resample, auto, loose, force
//   (сила груш с фоном и без против полного перебора; множителей жёсткости нет), equiv (теперь — линейность силы груш по амплитуде: F(фон, A)
//   = F(фон, A = 0) + A·F(без фона, A = 1) при Z = 0; прежняя половина «Stir 1+2 с A = 0 = сила Stir 1» удалена вместе со Stir 1), lost,
//   bgdef, laps, exit (правило энергии под силой груш, пробы выключены), shadow, norest, grab, autocap (новое нажатие после исчерпанной цепочки
//   автоповторов получает свою цепочку), replan, pairs, thicknow, overp, status2, nogain, flip, probe, jam;
//   удалены (предмета больше нет) — toggle (гашение и зажигание двух методов на ходу; отпускание единственного метода кончает раунд — это
//   раздел release), order (порядок нажатий двух кнопок, «ведущий» метод), часть probe (I) «Stir 1 + Stir 2, Stir 2 погашен посреди пробы»
//   (вместо неё — поле Physics probes = 0 посреди пробы), часть probe (D) «Stir 1 без Stir 2 — проб нет», часть jam «фон от Stir 1»,
//   окно жёсткости Stir 1 и его множители (bruteMul, mulRange, проверки mul/w1 во всех разделах);
//   новые — layout (раскладка K = 4, 6, 8 груш, ход с общей скоростью, нет случайности: два раунда с одной формы покоя при разных генераторах
//   Math.random дают те же груши и те же координаты бит в бит через 50 шагов), live (каждое поле посреди раунда действует сразу: сила
//   следующего шага = полный перебор с новыми strength, zone, width, background, on demand и числом груш; speed — груши следующего шага идут
//   с новой скоростью и предел шагов перепланирован; laps — перепланирован; Physics probes = 0 посреди пробы кончает её тут же), markup
//   (одна кнопка #stir, ни #stir1/#stir2, девять полей с подписями словами, ни слова «Stir 1»/«Stir 2» в разметке и подсказках)
// 5.07-exp: «груши по требованию» (JAM, поле s2j «on demand», умолчание страницы 1): при фоне амплитуда и зона груш умножаются на множитель
//   зажатости нити gJ. Прежние разделы сверяют силу груш с полным перебором при полной амплитуде, поэтому в собственной конфигурации теста
//   (глобальная настройка ниже, restore() и pageDef) стоит s2j = 0. Настоящие умолчания страницы (s2j = 1) сверяет раздел cfg, само правило — jam
// Sections (S3_ONLY=matrix,clicks,stopped,release,cancel,first,count,cfg,markup,layout,live,thick,error,newknot,resample,auto,loose,force,equiv,lost,bgdef,laps,exit,shadow,norest,grab,autocap,replan,pairs,thicknow,overp,status2,nogain,flip,probe,jam,eexit,probebg,auto2,badshape,restwin — choose;
//   S3_KNOTS=trefoil,figure8,rand30 narrows the matrix; S3_SAMPLE=<steps between reference samples>):
//   matrix   — a Stir round on the trefoil (armed [1]), the figure-eight (armed [2] — an old set, also the pears) and a random 30-crossing knot (nothing
//              armed — __knotStir starts the pears all the same): Physics to rest → round → P to rest. Pear layout at the start, knot type (reference
//              invariant of lab.js + det of the page), reference clearance during the round and at the end, edge lengths, rest with a sane energy,
//              no force and no stiffness multipliers left, the button unlit
//   clicks   — the button: disabled without a thread and before the first Physics, enabled during P, during a round and after it; a click with
//              nothing running starts a round, a second click later starts round 2; stirMask / stirList / __stirSet contract; one button only
//   stopped  — a round started from a P stopped by the user in the middle of the swelling
//   release  — a click during the round releases the pears: the effects are gone and Physics goes on to rest (note 'released'), no automatic round;
//              the same with __stirSet([]); __stirSet([1]) while lit changes nothing
//   cancel   — Stop during the round: 'S cancelled', nothing lit, no force, then an ordinary P
//   first    — the first frame after the click (deferred start, as in the browser): a second click and Stop before the round state exists
//   count    — the pear count changed mid-round re-lays all pears at once (k·N/K, alternating directions), an odd count is taken to the next even
//              one, the same count does not re-lay; strength / zone act on the force at once; speed moves the pears by the new value
//   cfg      — guards of the test parameters (NaN, out of range, even pear count, energy exit 0.05…1) through the hook and through the input fields; page defaults
//   markup   — the page file: one button #stir, ten fields with worded labels (5.09-exp order), caption, no 'Stir 1' / 'Stir 2' left
//   layout   — K = 4, 6, 8 pears at k·N/K, +1 for even k and −1 for odd k, one speed; no randomness (two rounds, different Math.random); 5.09-exp: round r on the
//              knot lays pear k at ((k + sh)·N/K) mod N, sh = frac(0.618·(r − 1)); a chain of three real rounds is bit-identical under different Math.random
//   eexit    — 5.09-exp: a round without the background ends at the first check (every 20 steps) where E < max(exitE, s2e·E0); s2e changed mid-round; with background 0.12
//   probebg  — 5.09-exp: Physics probes only with background = 1; background → 0 mid-probe ends it, no probes without it, they come back with it
//   auto2    — 5.09-exp: repeats — any knot goes on until two rounds in a row find no lower rest (a det 1 knot also stops at a ring); cap 8; the end-of-P notes
//   badshape — 5.09-exp: a round on a shape the engine rejects: 'Stir cannot start from this shape…', the round is not counted, Physics builds a new lift
//   restwin  — 5.09-exp: the rest shape a round started from is try 1 of the S → P series also with Tries 1; a round that ended higher brings the view back to it
//   live     — every field changed mid-round acts at once (force of the next step against the brute-force sum, speed, laps, Physics probes)
//   thick, error, newknot, resample, auto, loose, force, equiv, lost, bgdef, laps, exit, shadow, norest, grab, autocap, replan, pairs, thicknow,
//   overp, status2, nogain, flip, probe, jam — см. комментарии в разделах
(async ()=>{
  const H=global.__H; window.__noAutoSave=true; window.__noWorkers=true; const env=process.env;
  const out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old'), node:process.version}; const checks={};
  if(out.engine!=='rod') return Object.assign(out, {skipped:'rod engine only'});
  const path=global.__require('path'); const lab=global.__require(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js'));
  const only=(env.S3_ONLY||'matrix,clicks,stopped,release,cancel,first,count,cfg,markup,layout,live,thick,error,newknot,resample,auto,loose,force,equiv,lost,bgdef,laps,exit,shadow,norest,grab,autocap,replan,pairs,thicknow,overp,status2,nogain,flip,probe,jam,eexit,probebg,auto2,badshape,restwin').split(',');
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } };
  const flat=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const per=vs=>{ let t=0; for(let i=0;i<vs.length;i++) t+=vs[i].distanceTo(vs[(i+1)%vs.length]); return t; };
  const sNom=()=>3*thickCoef*(per(verts)/UNIT_DIV)*_thickFit;                       // запретное расстояние, заданное ползунком (независимо от страницы)
  const clearNow=()=>+lab.clearance(flat(verts), sNom()).clear.toFixed(6);
  const runEnd=(bud)=>{ let k=0; while(H.running() && k<bud){ H.step(20); k+=20; } return k; };
  const status=()=>H.dbg().status, D=()=>window.__stirDbg();
  const rknot=(n, seed)=>seeded(seed, ()=>{ let t=0; do{ randomKnot(n); }while(isUnknot && t++<30); });
  const fresh=(prep, ms, thick)=>{ H.el('clear').onclick(); if(H.running()) H.play(); window.__stirAutoPending=null; H.setSlider('thick', thick); prep(); H.set({ms}); };   // 5.09-exp: автоповтор, назначенный прошлому узлу (с 5.09-exp он бывает и у настоящего узла), снят — иначе раздел читал бы чужой «pending»
  const toRest=(prep, ms, thick, seed)=>{ fresh(prep, ms, thick); seeded(seed||7, ()=>H.play()); runEnd(400000); return !H.running(); };
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const lits=()=>D().buttons.map(b=>(b.on && b.pressed==='true')? 1 : (!b.on && b.pressed==='false')? 0 : 9).join('');   // 9 — класс и aria-pressed разошлись
  const hid=()=>D().buttons.map(b=>(b.hidden || b.disabled)? 1 : 0).join('');   // 5.03-exp: кнопка не прячется — недоступная погашена (disabled); 1 — недоступна
  const noMul=()=>_rodMul===null && !window.__knotRod().stiffMul;   // 5.08-exp: множителей жёсткости у Stir нет (окно Stir 1 убрано)
  const bitSame=(a, b)=>{ if(!a || !b || a.length!==b.length) return false; for(let i=0;i<a.length;i++) if(!Object.is(a[i], b[i])) return false; return true; };
  const lay1=(P, K, v)=>!!P && P.length===K && P.every((q,k)=>q.dir===((k%2)? -1 : 1) && q.c===((k*N/K+q.dir*v)%N+N)%N);   // раскладка после одного шага со скоростью v (та же арифметика, что у swTick)
  const layOk=(P, K)=>!!P && P.length===K && P.every((q,k)=>q.c===k*N/K && q.dir===((k%2)? -1 : 1));   // 5.08-exp: груша k — в точке k·N/K (та же арифметика, что у swMake), чётные вперёд, нечётные назад
  const shOf=r=>{ const x=0.6180339887*(Math.max(1, r)-1); return x-Math.floor(x); };   // 5.09-exp (A5): сдвиг раскладки раунда r на узле — дробная часть 0.618·(r − 1); записан здесь независимо по заданию
  const layAt=(P, K, r)=>{ const sh=shOf(r); return !!P && P.length===K && P.every((q,k)=>q.dir===((k%2)? -1 : 1) && q.c===(sh? ((k+sh)*N/K)%N : k*N/K)); };   // груша k раунда r — в ((k + sh)·N/K) mod N (первый раунд — k·N/K, как layOk)
  const startNoStep=(set)=>{ if(set!==undefined) window.__stirSet(set); stirStart(); if(_stirPending){ const f=_stirPending; _stirPending=null; f(); } };   // как __knotStir, но без шага: сила первого шага раунда
  const pageDefRaw=window.__stirCfg();   // умолчания страницы (их сверяет раздел cfg)
  const pageDef=Object.assign({}, pageDefRaw, {s2j:0});   // 5.07-exp: «умолчания» разделов — с выключенными грушами по требованию (груши действуют всегда; правило — раздел jam)
  const pageDefBg=Object.assign({}, pageDef, {s2b:1});   // 5.09-exp: то же с фоном (background = 1, умолчание 5.08-exp) — для разделов о силе с фоном, пробах Physics, «по требованию», выходе по 0.12 и пометке «on self-repulsion»
  window.__stirCfg({s2b:0, s2z:2, s2l:6, s2j:0});   // основная матрица: груши без фона, зона 2, 6 обходов узлу с det 1 (так тест был написан)
  const cfg0=window.__stirCfg(), srep0=Object.assign({}, SREP), sw0=Object.assign({}, SWAVE);
  const restore=()=>{ window.__stirCfg(cfg0); Object.assign(SREP, srep0); Object.assign(SWAVE, sw0); window.__stirAutoPending=null; };
  const forceMax=()=>{ if(!_rodExt) return null; let m=0; for(let i=0;i<_rodExt.length;i++){ const a=Math.abs(_rodExt[i]); if(!(a<=m)) m=a; } return m; };   // NaN поднимается наверх
  const unknot=(target)=>{   // нисходящая диаграмма на случайной волнистой кривой — заведомо тривиальный узел (как в test/unknot.js)
    let s=4711; const rnd=()=>{ s=(Math.imul(s,1103515245)+12345)&0x7fffffff; return s/0x7fffffff; };
    const wig=(K)=>{ const A=[], B=[]; for(let k=1;k<=K;k++){ const w=0.8/Math.pow(k,0.55); A.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); B.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); }
      const M=900, pts=[]; for(let i=0;i<M;i++){ const t=2*Math.PI*i/M; let x=Math.cos(t), y=Math.sin(t); for(let k=1;k<=K;k++){ x+=A[k-1][0]*Math.cos(k*t+A[k-1][1]); y+=B[k-1][0]*Math.cos(k*t+B[k-1][1]); } pts.push({x,y}); } return pts; };
    let best=null; for(let K=3;K<=12;K++){ s=4711; raw=fitToCanvas(wig(K), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, true); const nc=crossings.length; if(!best || Math.abs(nc-target)<Math.abs(best.nc-target)) best={K, nc}; }
    s=4711; raw=fitToCanvas(wig(best.K), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, false);
    for(const c of crossings){ c.over=(c.sA<c.sB)? 'A':'B'; c.pending=false; } updateCrossInfo(); updateKnotType(); return {K:best.K, nc:crossings.length, det:knotDet, isUnknot}; };
  const pearLabel=(C)=>'Stir: '+C.s2n+' pears'+(C.s2b? ' on self-repulsion' : '');                   // 5.08-exp: подпись раунда
  const pearNote=(C)=>'S: pears ×'+C.s2n+(C.s2b? ' on self-repulsion' : '')+' (Stir) ';            // 5.08-exp: пометка в статусе P
  const rx=s=>s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // один раунд из покоя: набор назначается люком, шаги по одному, эталонные замеры каждые SAMP шагов; потом P до покоя
  function round(armArr, opt){ const C=window.__stirCfg(), SAMP=+(env.S3_SAMPLE||(N>400? 400 : 200));
    const x0=flat(verts), inv0=lab.knotInvariant(x0), len0=per(verts), r={arm:JSON.stringify(armArr), N, det:knotDet, E0:+normE().toFixed(4)};
    r.before={hid:hid(), lit:lits()};
    const t0=Date.now(); window.__stirSet(armArr); const armed=window.__stirSet(); const v=C.s2v; let pears0=null, keys=[], dkeys=[];
    { startNoStep(); const d0=D(); pears0=d0.sw? d0.sw.pears.map(q=>({c:q.c, dir:q.dir})) : null; keys=d0.sw? Object.keys(d0.sw) : []; dkeys=Object.keys(d0); }
    const ret=window.__knotStir(1);
    const d1=D(); r.start={armed, lit:d1.lit, btn:lits(), hid:hid(), lay:layOk(pears0, C.s2n), step1:!!d1.sw && d1.sw.pears.every((q,k)=>q.c===((pears0[k].c+pears0[k].dir*v)%N+N)%N), noWaves:!keys.includes('w1') && !keys.includes('w3') && !keys.includes('waves') && !dkeys.includes('mul'),
      ext:d1.ext, mul:!noMul(), vg:d1.sw? d1.sw.vg : null, maxSteps:d1.sw? d1.sw.maxSteps : null, lead:d1.sw? d1.sw.lead : null, set0:d1.sw? d1.sw.set0 : null, status:status().slice(0,140)};
    const lapsExp=((_stir && _stir.det===1)? C.s2l : SREP.lapsKnot)*SWAVE.passes;   // 5.09-exp: настоящему узлу — пол-обхода (SREP.lapsKnot)
    let k=1, Emax=0, clearMin=Infinity, edgeMax=0, invBad=0, fBad=0, mBad=0, drvBad=0, fMax=0, samples=0, litBad=0;
    const sample=()=>{ const x=flat(verts); const c=lab.clearance(x, _rod.sEff).clear; if(c<clearMin) clearMin=c; const e=lab.edgeStats(x).maxRelErr; if(e>edgeMax) edgeMax=e;
      const inv=lab.knotInvariant(x); if(!inv.ok || !lab.sameKnotInvariant(inv0, inv)) invBad++; samples++; };
    while(_stir){ window.__knotStir(1); k++;
      if(_stir){ if(_ePrev>Emax) Emax=_ePrev;
        const inPb=!!(_sw && _sw.pb); if(_rodInfo && !inPb && !_rodInfo.driven) drvBad++;   // ведомая фаза ядра — весь раунд (груши горят), кроме проб Physics
        const f=forceMax(); if(f!==null){ if(!(f>=0 && f<Infinity)) fBad++; else if(f>fMax) fMax=f; } if((f!==null)!==!inPb) fBad++;
        if(!noMul()) mBad++;                                                            // множителей жёсткости нет ни на одном шаге
        if(k%50===0 && (lits()!=='1' || hid()!=='0')) litBad++;
        if(k%SAMP===0) sample(); } }
    const sw=_dbgStir && _dbgStir.sw, dE=D();
    r.S={steps:sw&&sw.steps, laps:sw&&sw.laps, loose:sw&&sw.loose, stalled:sw&&sw.stalled, rej:sw&&sw.rej, extLow:sw&&sw.extLow, extZero:sw&&sw.extZero, extMin:sw&&sw.extMin, on:sw&&sw.on, methods:sw&&sw.methods, litEnd:sw&&sw.lit, set0:sw&&sw.set0, lead:sw&&sw.lead, lapsBy:sw&&sw.lapsBy, vg:sw&&sw.vg, probes:sw&&sw.probes, probeSteps:sw&&sw.probeSteps, pairs:sw&&sw.pairs, builds:sw&&sw.builds, ms:Date.now()-t0,
      Emax:+Emax.toFixed(2), ES:+normE().toFixed(4), clearMin:+clearMin.toFixed(6), edgeMax:+edgeMax.toExponential(2), samples, invBad, fBad, mBad, drvBad, litBad, fMax:+fMax.toExponential(2)};
    r.afterS={running:H.running(), ext:dE.ext, lit:dE.lit, last:dE.last, btn:lits(), hid:hid(), sw:dE.sw===null, rodExt:_rodExt===null, noMul:noMul()};
    H.step(1); r.afterS.driven=!!(_rodInfo && _rodInfo.driven); const t1=Date.now(); runEnd(400000);
    const x1=flat(verts), inv1=lab.knotInvariant(x1), es1=lab.edgeStats(x1), kr=window.__knotRod();
    r.P={steps:stepCounter, ms:Date.now()-t1, running:H.running(), E1:+normE().toFixed(4), reason:kr.endReason, det3d:_detRobust(3), invOk:!!inv1.ok && lab.sameKnotInvariant(inv0, inv1), clear:clearNow(), edge:+es1.maxRelErr.toExponential(2), lenRel:+Math.abs(per(verts)/len0-1).toExponential(2),
      btn:lits(), hid:hid(), ext:_rodExt===null && noMul() && !(kr.info && kr.info.driven), status:status().slice(0,190)};
    r.okStart=ret.started!==false && eq(armed, opt.armExp) && eq(r.start.lit,[1]) && r.start.btn==='1' && r.start.hid==='0' && r.start.lay && r.start.step1 && r.start.noWaves &&
      r.start.ext && !r.start.mul && r.start.vg===v && r.start.lead===1 && eq(r.start.set0,[1]) && r.start.maxSteps===Math.round(lapsExp*r.N/v)+1 && r.start.status.indexOf('S ('+pearLabel(C)+') · round ')===0;
    r.okRound=!!sw && eq(sw.methods,[1]) && eq(sw.lit,[1]) && eq(sw.set0,[1]) && sw.lead===1 && sw.vg===v && sw.on.length===1 && sw.on[0]===sw.steps && sw.lapsBy.length===1 && sw.steps>0 && sw.steps<=r.start.maxSteps &&
      r.S.invBad===0 && r.S.fBad===0 && r.S.mBad===0 && r.S.drvBad===0 && r.S.litBad===0 && (r.S.samples===0 || (r.S.clearMin>=0.999 && edgeMax<1e-4));
    r.okAfter=r.afterS.running && !r.afterS.ext && r.afterS.rodExt && r.afterS.noMul && !r.afterS.driven && r.afterS.lit.length===0 && eq(r.afterS.last,[1]) && r.afterS.btn==='0' && r.afterS.hid==='0' && r.afterS.sw;
    r.okRest=!r.P.running && /^P done \(round \d+ after S\)/.test(r.P.status) && r.P.status.indexOf(pearNote(C))>0 && r.P.reason==='equilibrium' && r.P.det3d===r.det && r.P.invOk && r.P.clear>=0.999 && es1.maxRelErr<1e-4 && r.P.lenRel<1e-6 &&
      isFinite(r.P.E1) && r.P.E1>=(r.det===1? 0.999 : 4-1e-6) && r.P.E1<=2*r.E0+1 && r.P.btn==='0' && r.P.hid==='0' && r.P.ext;
    r.ok=r.okStart && r.okRound && r.okAfter && r.okRest; return r; }

  const KN={ trefoil:{prep:()=>H.clickPreset('trefoil'), thick:5, arm:[1], armExp:[1]}, figure8:{prep:()=>H.clickPreset('figure8'), thick:5, arm:[2], armExp:[1]}, rand30:{prep:()=>rknot(30, 4343), thick:3, arm:[], armExp:[]} };

  if(only.includes('matrix')){ out.matrix={}; let all=true;   // 5.08-exp: метод один — у каждого узла своё назначение набора: [1], [2] (прежний набор Stir 2) и пустой (__knotStir запускает груши сам)
    for(const kn of (env.S3_KNOTS||'trefoil,figure8,rand30').split(',')){ const d=KN[kn]; if(!d) continue; const t0=Date.now(); const rested=toRest(d.prep, 1, d.thick, 105);
      const r=seeded(1005, ()=>round(d.arm, d)); r.rested=rested; r.msAll=Date.now()-t0; if(!rested) r.ok=false;
      out.matrix[kn]=r; if(!r.ok) all=false; console.error(kn, r.arm, r.ok? 'ok' : 'FAIL', JSON.stringify({N:r.N, E0:r.E0, start:r.start, S:r.S, P:r.P, okStart:r.okStart, okRound:r.okRound, okAfter:r.okAfter, okRest:r.okRest}).slice(0,1200)); }
    out.matrixForce={cases:0, extLowCases:0, extZeroCases:0, extMinAll:1, rejMax:0}; for(const kn in out.matrix){ const S=out.matrix[kn].S, m=out.matrixForce; m.cases++; if(S.extLow>0) m.extLowCases++; if(S.extZero>0) m.extZeroCases++; if(S.extMin<m.extMinAll) m.extMinAll=S.extMin; if(S.rej>m.rejMax) m.rejMax=S.rej; }   // справочно: убавляло ли ядро силу в раундах матрицы
    checks.matrix=all && Object.keys(out.matrix).length>0; }

  if(only.includes('clicks')){ const c={}; fresh(KN.trefoil.prep, 1, 5); c.built={hid:hid(), lit:lits()};
    H.el('stir').onclick(); c.noPhysicsYet={stir:!!_stir, running:H.running(), lit:lits(), status:status().slice(0,60)};   // узел построен, физика ещё не шла: кнопка погашена (нажатие программное)
    if(_stir){ H.play(); } if(H.running()) H.play();
    fresh(KN.trefoil.prep, 1, 5); seeded(3, ()=>H.play()); H.step(5); c.duringP={hid:hid(), lit:lits()}; runEnd(100000); c.afterP={hid:hid(), lit:lits(), status:status().slice(0,40)};   // нажатие во время P — раздел overp
    seeded(31, ()=>H.el('stir').onclick()); c.click1={stir:!!_stir, mode:_stir&&_stir.mode, lit:D().lit, btn:lits(), hid:hid(), lay:layOk(D().sw && D().sw.pears, cfg0.s2n), ext:D().ext, noMul:noMul(), play:H.el('play').textContent, status:status().slice(0,80)};
    while(_stir) window.__knotStir(50); c.round1={methods:_dbgStir.sw.methods, steps:_dbgStir.sw.steps, hid:hid(), lit:lits()}; runEnd(100000); c.end1={status:status().slice(0,160), hid:hid(), lit:lits(), det:_detRobust(3)};
    seeded(32, ()=>H.el('stir').onclick()); c.click2={lit:D().lit, btn:lits(), pears:D().sw? D().sw.pears.length : -1, round:_spRound}; while(_stir) window.__knotStir(50); runEnd(100000);
    c.end2={status:status().slice(0,170), methods:_dbgStir.sw.methods, steps:_dbgStir.sw.steps, expect:Math.round(N/cfg0.s2v)+1};
    // контракт люков: stirMask — 1, если в наборе есть конечное число ≥ 1; __stirSet до раунда назначает набор и возвращает [1] или []
    const masks=[[1],[2],[1,2],['3'],[],0.5,[NaN],[true],null,undefined,'',[null,''],[0,1],[Infinity],[-1],[0.999],1,2,'2',[false,2]].map(a=>stirMask(a));
    const arm=(a)=>{ const ret=window.__stirSet(a); return [ret, _stirArm, window.__stirSet()]; };
    c.hook={masks, set3:arm([3]), set12:arm([1,2]), setHalf:arm([0.5]), setEmpty:arm([]), setStr:arm(['2']), setNull:(()=>{ window.__stirSet([1]); const r=window.__stirSet(null); return [r, _stirArm]; })(), list:[stirList(7), stirList(0), stirList(2), stirList(1)]};
    window.__stirSet([]); { const ret=window.__knotStir(1); c.noArm={started:ret.started!==false, stir:!!_stir, lit:D().lit, pears:D().sw? D().sw.pears.length : -1, status:status().slice(0,60)}; if(_stir) H.play(); if(H.running()) H.play(); }   // __knotStir без назначенного набора — раунд с грушами (метод один)
    c.one={ids:STIR_IDS.slice(), dbg:D().buttons.map(b=>b.id)}; window.__stirAutoPending=null;
    out.clicks=c;
    checks.clicks=c.built.hid==='1' && c.built.lit==='0' && c.duringP.hid==='0' && c.duringP.lit==='0' && c.afterP.hid==='0' && c.afterP.lit==='0' && /^P done/.test(c.afterP.status) &&
      c.click1.stir && eq(c.click1.lit,[1]) && c.click1.btn==='1' && c.click1.hid==='0' && c.click1.lay && c.click1.ext && c.click1.noMul && c.click1.play==='Stop' && /^S \(Stir: 4 pears\) · round 1/.test(c.click1.status) &&
      eq(c.round1.methods,[1]) && c.round1.hid==='0' && c.round1.lit==='0' && /^P done \(round 1 after S\).*S: pears ×4 \(Stir\) done \(\d+ steps\)/.test(c.end1.status) && c.end1.hid==='0' && c.end1.det===3 &&
      eq(c.click2.lit,[1]) && c.click2.btn==='1' && c.click2.pears===cfg0.s2n && c.click2.round===2 && eq(c.end2.methods,[1]) && c.end2.steps<=c.end2.expect && /^P done \(round 2 after S\).*S: pears ×4 \(Stir\) done/.test(c.end2.status) &&
      eq(c.hook.masks,[1,1,1,1,0,0,0,0,0,0,0,0,1,0,0,0,1,1,1,1]) && eq(c.hook.set3,[[1],1,[1]]) && eq(c.hook.set12,[[1],1,[1]]) && eq(c.hook.setHalf,[[],0,[]]) && eq(c.hook.setEmpty,[[],0,[]]) && eq(c.hook.setStr,[[1],1,[1]]) && eq(c.hook.setNull,[[1],1]) &&
      eq(c.hook.list,[[1],[],[],[1]]) && c.noArm.started && c.noArm.stir && eq(c.noArm.lit,[1]) && c.noArm.pears===cfg0.s2n && /^S \(Stir: 4 pears\)/.test(c.noArm.status) &&
      eq(c.one.ids,['stir']) && eq(c.one.dbg,['stir']); }

  if(only.includes('stopped')){ const s={}; fresh(()=>rknot(12, 4242), 1, 6); seeded(12, ()=>H.play()); H.step(3); s.mid={infl:+_inflate.toFixed(4), running:H.running(), hid:hid()}; H.play();   // Stop посреди набухания
    const inv0=lab.knotInvariant(flat(verts)); s.stoppedAt={running:H.running(), play:H.el('play').textContent, hid:hid(), lit:lits(), status:status().slice(0,60)};
    seeded(13, ()=>{ H.el('stir').onclick(); s.start={stir:!!_stir, lit:D().lit, btn:lits(), hid:hid(), infl:+_inflate.toFixed(4), round:D().round};
      let k=0, cmin=Infinity, inflMin=1, inflEnd=0; while(_stir){ window.__knotStir(1); k++; if(_stir){ if(_inflate<inflMin) inflMin=_inflate; inflEnd=_inflate; if(k%200===0){ const c=lab.clearance(flat(verts), _rod.sEff).clear; if(c<cmin) cmin=c; } } } s.S={steps:k, clearMin:+cmin.toFixed(6), inflMin:+inflMin.toFixed(4), inflEnd:+inflEnd.toFixed(4), methods:_dbgStir.sw.methods, rej:_dbgStir.sw.rej}; });
    runEnd(200000); const inv1=lab.knotInvariant(flat(verts)); s.end={status:status().slice(0,200), det:[knotDet, _detRobust(3)], invOk:inv1.ok && lab.sameKnotInvariant(inv0, inv1), clear:clearNow(), thickFit:+_thickFit.toFixed(4), reason:window.__knotRod().endReason, lit:lits(), hid:hid()};
    out.stopped=s;
    checks.stopped=s.mid.infl<1 && s.mid.running && s.mid.hid==='0' && !s.stoppedAt.running && s.stoppedAt.play==='Resume' && s.stoppedAt.hid==='0' && s.stoppedAt.lit==='0' && s.start.stir && eq(s.start.lit,[1]) && s.start.btn==='1' && s.start.hid==='0' && s.start.round===1 &&
      eq(s.S.methods,[1]) && s.S.clearMin>=0.999 && /^P done \(round 1 after S\)/.test(s.end.status) && /S: pears ×4 \(Stir\) done/.test(s.end.status) && s.end.det[0]===s.end.det[1] && s.end.invOk && s.end.clear>=0.999 && s.end.lit==='0' && s.end.hid==='0'; }

  if(only.includes('release')){ const r={}; toRest(KN.figure8.prep, 1, 5, 22); const E0=normE();
    seeded(42, ()=>{ H.el('stir').onclick(); window.__knotStir(100); const p0=D().sw.pears.map(q=>q.c), ms0=D().sw.maxSteps, b0=D().builds;
      r.same={ret:window.__stirSet([1]), ret2:window.__stirSet([2])}; r.same.pearsSame=eq(p0, D().sw.pears.map(q=>q.c)); r.same.maxSame=D().sw.maxSteps===ms0; r.same.builds=D().builds===b0;   // назначение горящего набора на ходу ничего не трогает (5.08-exp: раскладки заново нет)
      window.__knotStir(20); r.mid={lit:D().lit, ext:D().ext, running:H.running(), btn:lits()}; H.el('stir').onclick(); });   // нажатие во время раунда — отпустить груши
    r.after={stir:!!_stir, sw:D().sw===null, running:H.running(), lit:lits(), hid:hid(), ext:D().ext, noMul:noMul(), noAuto:D().noAuto, round:D().round, last:D().last, sum:_dbgStir && _dbgStir.sw? {steps:_dbgStir.sw.steps, methods:_dbgStir.sw.methods, lit:_dbgStir.sw.lit, released:_dbgStir.sw.released} : null, status:runStatus().slice(0,60)};
    H.step(1); r.after.driven=!!(_rodInfo && _rodInfo.driven); runEnd(100000);
    r.end={status:status().slice(0,170), E:[+E0.toFixed(4), +normE().toFixed(4)], det:_detRobust(3), clear:clearNow(), hid:hid(), lit:lits(), pending:!!window.__stirAutoPending};
    window.__stirSet([1]); window.__knotStir(60); const mid2={lit:D().lit}; const ret=window.__stirSet([]);   // то же люком: [] — отпустить
    r.hook={mid:mid2.lit, ret, stir:!!_stir, running:H.running(), noAuto:D().noAuto, methods:_dbgStir.sw.methods, steps:_dbgStir.sw.steps, ext:D().ext}; runEnd(100000); r.hook.status=status().slice(0,170); r.hook.det=_detRobust(3);
    out.release=r;
    checks.release=eq(r.same.ret,[1]) && eq(r.same.ret2,[1]) && r.same.pearsSame && r.same.maxSame && r.same.builds && eq(r.mid.lit,[1]) && r.mid.btn==='1' && r.mid.ext && !r.after.stir && r.after.sw && r.after.running && r.after.lit==='0' && r.after.hid==='0' && !r.after.ext && r.after.noMul && r.after.noAuto && r.after.round===1 && r.after.last.length===0 && !r.after.driven &&
      r.after.sum && r.after.sum.steps===120 && eq(r.after.sum.methods,[1]) && r.after.sum.lit.length===0 && r.after.sum.released && /^P \(Physics\) · round 1 after S/.test(r.after.status) &&
      /^P done \(round 1 after S\).*S: pears ×4 \(Stir\) released \(120 steps\)/.test(r.end.status) && r.end.det===5 && r.end.clear>=0.999 && r.end.hid==='0' && r.end.lit==='0' && !r.end.pending &&
      eq(r.hook.mid,[1]) && eq(r.hook.ret,[]) && !r.hook.stir && r.hook.running && r.hook.noAuto && eq(r.hook.methods,[1]) && r.hook.steps===60 && !r.hook.ext && /^P done \(round 2 after S\).*\(Stir\) released \(60 steps\)/.test(r.hook.status) && r.hook.det===5; }

  if(only.includes('cancel')){ const c={}; toRest(KN.trefoil.prep, 1, 5, 23); const E0=normE();
    seeded(43, ()=>{ window.__stirSet([1]); window.__knotStir(90); }); c.mid={lit:D().lit, btn:lits(), ext:D().ext, running:H.running(), round:D().round};
    H.play();   // Play/Stop во время раунда — отмена
    c.after={stir:!!_stir, sw:D().sw===null, running:H.running(), lit:lits(), hid:hid(), ext:D().ext, rodExt:_rodExt===null, noMul:noMul(), noAuto:D().noAuto, round:D().round, armed:D().armed, play:H.el('play').textContent, status:status()};
    H.play(); c.started=H.running(); H.step(1); c.driven=!!(_rodInfo && _rodInfo.driven); runEnd(100000); c.end={status:status().slice(0,90), E:[+E0.toFixed(4), +normE().toFixed(4)], det:_detRobust(3), clear:clearNow(), lit:lits(), hid:hid()};
    out.cancel=c;
    checks.cancel=eq(c.mid.lit,[1]) && c.mid.btn==='1' && c.mid.ext && c.mid.running && c.mid.round===1 && !c.after.stir && c.after.sw && !c.after.running && c.after.lit==='0' && c.after.hid==='0' && !c.after.ext && c.after.rodExt && c.after.noMul &&
      c.after.noAuto && c.after.round===0 && c.after.armed.length===0 && c.after.play==='Physics' && c.after.status==='S cancelled · Physics runs P from this shape' && c.started && !c.driven && /^P done/.test(c.end.status) && !/after S/.test(c.end.status) && c.end.det===3 && c.end.clear>=0.999 && c.end.lit==='0' && c.end.hid==='0'; }

  if(only.includes('first')){ const f={}; toRest(KN.trefoil.prep, 1, 5, 24);
    window.__noWorkers=false;   // как в браузере: старт раунда отложен на кадр (таймер 250 мс), состояния раунда ещё нет
    seeded(44, ()=>{ H.el('stir').onclick(); f.a={mode:_stir&&_stir.mode, pending:!!_stirPending, sw:D().sw===null, lit:D().lit, btn:lits(), hid:hid(), status:status()};
      window.__stirSet([1]); f.b={lit:D().lit, btn:lits(), sw:D().sw===null, mode:_stir&&_stir.mode, pending:!!_stirPending, status:status()};   // то же назначение в первом кадре — ничего не меняет
      window.__knotStir(1); f.d={mode:_stir&&_stir.mode, set0:D().sw.set0, lay:lay1(D().sw.pears, cfg0.s2n, cfg0.s2v), pears:D().sw.pears.length, vg:D().sw.vg, lit:D().lit, noMul:noMul(), ext:D().ext}; });
    H.play(); f.cancelMid=status();   // отмена идущего раунда, дальше — первый кадр и Stop в нём
    seeded(45, ()=>H.el('stir').onclick()); f.e={mode:_stir&&_stir.mode, lit:D().lit, round:D().round}; H.play(); f.stop={stir:!!_stir, pending:!!_stirPending, lit:lits(), hid:hid(), round:D().round, noAuto:D().noAuto, status:status()};
    const x46=flat(verts); seeded(46, ()=>{ H.el('stir').onclick(); H.el('stir').onclick(); });   // 5.03-exp: груши отпущены ещё до старта (двойной щелчок) — раунда не было: отмена, как кнопкой Stop
    { const x=flat(verts); let dm=0; for(let i=0;i<x.length;i++) dm=Math.max(dm, Math.abs(x[i]-x46[i])); f.rel={stir:!!_stir, pending:!!_stirPending, running:H.running(), lit:lits(), hid:hid(), noAuto:D().noAuto, round:D().round, ext:D().ext, noMul:noMul(), moved:dm, status:status().slice(0,170), det:_detRobust(3), pillRun:H.el('statusPill').classList.contains('run'), play:H.el('play').textContent}; }   // pillRun — плашка статуса не должна остаться в виде «идёт счёт» (разбор 5.03)
    window.__noWorkers=true; seeded(47, ()=>{ H.el('stir').onclick(); const had=!!D().sw, i0=D().sw? D().sw.i : -1; H.el('stir').onclick(); f.rel0={had, i0, stir:!!_stir, running:H.running(), round:D().round, noAuto:D().noAuto, lit:lits(), status:status().slice(0,60)}; }); window.__noWorkers=false;   // то же, когда раунд уже создан, но не сделал ни шага
    window.__noWorkers=true; out.first=f;
    checks.first=f.a.mode==='remap?' && f.a.pending && f.a.sw && eq(f.a.lit,[1]) && f.a.btn==='1' && f.a.hid==='0' && f.a.status==='S (Stir) · starting…' && eq(f.b.lit,[1]) && f.b.btn==='1' && f.b.sw && f.b.mode==='remap?' && f.b.pending && f.b.status==='S (Stir) · starting…' &&
      f.d.mode==='swave' && eq(f.d.set0,[1]) && f.d.lay && f.d.pears===cfg0.s2n && f.d.vg===cfg0.s2v && eq(f.d.lit,[1]) && f.d.noMul && f.d.ext &&
      /^S cancelled/.test(f.cancelMid) && f.e.mode==='remap?' && eq(f.e.lit,[1]) && f.e.round===1 && !f.stop.stir && !f.stop.pending && f.stop.lit==='0' && f.stop.hid==='0' && f.stop.round===0 && f.stop.noAuto && /^S cancelled/.test(f.stop.status) &&
      !f.rel.stir && !f.rel.pending && !f.rel.running && f.rel.lit==='0' && f.rel.hid==='0' && f.rel.noAuto && f.rel.round===0 && !f.rel.ext && f.rel.noMul && f.rel.moved===0 && /^S cancelled/.test(f.rel.status) && f.rel.det===3 && f.rel.pillRun===false && f.rel.play==='Physics' &&
      f.rel0.had && f.rel0.i0===0 && !f.rel0.stir && !f.rel0.running && f.rel0.round===0 && f.rel0.noAuto && f.rel0.lit==='0' && /^S cancelled/.test(f.rel0.status); }

  // сила по формуле задания полным перебором пар (без списка): огибающая груш — из их центров, радиус действия — тот, с которым страница считала силу
  const brute=(bgOn, gA)=>{ const gm=(gA===undefined)? 1 : gA, n=N, X=_rod.x, l0=_rod.L0, C=window.__stirCfg(), sw=D().sw, rc=D().rc, c=SREP.core*_rod.sTarget, c2=c*c, W=SREP.amp*l0*l0*l0*l0/n, a0=SREP.a0, bg=bgOn? 1 : 0, A=C.s2a*gm, Z=C.s2z*gm, F=new Float64Array(3*n), p=new Float64Array(n);   // bgOn — фон (поле background); gA — множитель груш по требованию (раздел jam): амплитуда A·gA и зона Z·gA; без него — полная сила
    const h=Math.max(2, C.s2w*n/2), cut=Math.min(Math.ceil(2*h), (n-1)>>1);
    for(const q of sw.pears){ const c0=Math.round(q.c); for(let i=0;i<n;i++){ let d=((i-c0)%n+n)%n; if(d>n/2) d-=n; if(Math.abs(d)<=cut){ const u=(c0+d-q.c)/h; p[i]+=Math.exp(-2*u*u); } } }
    for(let i=0;i<n;i++) if(p[i]>1) p[i]=1; let pairs=0;
    for(let i=0;i<n;i++) for(let j=i+1;j<n;j++){ const arc=Math.min(j-i, n-(j-i)); if(arc<=a0) continue; const dx=X[3*i]-X[3*j], dy=X[3*i+1]-X[3*j+1], dz=X[3*i+2]-X[3*j+2], r2=dx*dx+dy*dy+dz*dz; let g;
      if(p[i]===0 && p[j]===0){ if(!bg || r2>rc*rc) continue; g=W/Math.pow(r2+c2, 2); } else { const l=1+Z*Math.max(p[i], p[j]), f=bg+A*(p[i]+p[j]); if(!(f>0) || r2>rc*rc*l*l) continue; g=W*f*l*l*l/Math.pow(r2+c2*l*l, 2); }
      pairs++; F[3*i]+=g*dx; F[3*i+1]+=g*dy; F[3*i+2]+=g*dz; F[3*j]-=g*dx; F[3*j+1]-=g*dy; F[3*j+2]-=g*dz; }
    return {F, pairs, pmax:Math.max(...p)}; };
  const relDiff=(a, b)=>{ if(!a || !b || a.length!==b.length) return Infinity; let m=0, d=0; for(let i=0;i<a.length;i++){ const x=Math.abs(b[i]); if(x>m) m=x; const y=Math.abs(a[i]-b[i]); if(!(y<=d)) d=y; } return m>0? d/m : d; };

  if(only.includes('count')){ const c={}; toRest(KN.trefoil.prep, 1, 5, 25);   // 5.08-exp: число груш сменили посреди раунда — все груши разложены заново по правилу k·N/K (не продолжают ход), нечётное число — до чётного, тот же счёт — без раскладки
    seeded(47, ()=>{ window.__stirSet([1]); window.__knotStir(100); const p0=D().sw.pears.map(q=>q.c), b0=D().builds;
      window.__stirCfg({s2n:6}); const P1=D().sw.pears; c.six={n0:p0.length, lay:layOk(P1, 6), moved:p0.some(x=>x%(N/4)!==0), rebuilt:D().builds>b0, fNow:relDiff(_rodExt, brute(false).F), status:status().slice(0,90)};
      window.__knotStir(40); const el=H.el('s2n'); el.value='7'; el.oninput();   // поле ввода: то же, что люк; 7 → 8
      c.field={lay:layOk(D().sw.pears, 8), cfg:window.__stirCfg().s2n, status:status().slice(0,70), fNow:relDiff(_rodExt, brute(false).F)}; window.__knotStir(30);
      { const pp=D().sw.pears.map(q=>q.c), bb=D().builds; window.__stirCfg({s2n:8}); window.__stirCfg({s2n:7.5}); c.same={kept:eq(pp, D().sw.pears.map(q=>q.c)), builds:D().builds===bb, cfg:window.__stirCfg().s2n}; }   // тот же счёт (8, и 7.5 → 8) — груши идут дальше, не раскладываются
      const f0=forceMax(); window.__stirCfg({s2a:0, s2z:0}); const f1=forceMax(); window.__stirCfg({s2a:10}); const f10=forceMax(); window.__stirCfg({s2a:200}); const f2=forceMax(); window.__stirCfg({s2z:4}); c.force={a10z2:f0, a0z0:f1, a10z0:f10, a200z0:f2, a200z4:forceMax(), pairsZ4:D().pairs}; window.__stirCfg({s2z:0}); c.force.pairsZ0=D().pairs; window.__knotStir(1);   // без фона сила груш линейна по амплитуде: A = 200 против A = 10 — ровно в 20 раз
      const pc=D().sw.pears.map(q=>[q.c, q.dir]); window.__stirCfg({s2v:0.5}); window.__knotStir(1); c.pspeed={exact:D().sw.pears.every((q,k)=>q.c===((pc[k][0]+pc[k][1]*0.5)%N+N)%N), step:D().sw.pears.map((q,k)=>+((((q.c-pc[k][0])*pc[k][1])%N+N)%N).toFixed(9))};
      c.lapCount={vg:D().sw.vg, maxSteps:D().sw.maxSteps}; let k=0; while(_stir && k<60000){ window.__knotStir(50); k+=50; } });
    c.sum={steps:_dbgStir.sw.steps, cfg:_dbgStir.sw.cfg, rej:_dbgStir.sw.rej, methods:_dbgStir.sw.methods}; runEnd(100000); c.end={status:status().slice(0,170), det:_detRobust(3), clear:clearNow(), reason:window.__knotRod().endReason}; restore(); out.count=c;
    checks.count=c.six.n0===4 && c.six.lay && c.six.moved && c.six.rebuilt && c.six.fNow<1e-9 && /^S \(Stir: 6 pears\) · round 1/.test(c.six.status) && c.field.lay && c.field.cfg===8 && /^S \(Stir: 8 pears\)/.test(c.field.status) && c.field.fNow<1e-9 &&
      c.same.kept && c.same.builds && c.same.cfg===8 && c.pspeed.exact && c.pspeed.step.every(s=>Math.abs(s-0.5)<1e-9) &&
      c.force.a10z2>0 && c.force.a0z0===0 && c.force.a10z0>0 && Math.abs(c.force.a200z0/c.force.a10z0-20)<1e-9 && isFinite(c.force.a200z4) && c.force.a200z4>0 && c.force.pairsZ4>c.force.pairsZ0 && c.lapCount.vg===0.5 && c.sum.steps<=c.lapCount.maxSteps && c.sum.cfg.s2n===8 && c.sum.cfg.s3n===undefined && eq(c.sum.methods,[1]) &&
      /^P done \(round 1 after S\).*S: pears ×8 \(Stir\) done/.test(c.end.status) && c.end.det===3 && c.end.clear>=0.999 && c.end.reason==='equilibrium'; }

  if(only.includes('cfg')){ const g={}; restore(); g.def=window.__stirCfg();   // полей Stir 3 нет — люк их не принимает (как любой чужой ключ)
    g.bad=window.__stirCfg({s2n:NaN, s2a:-5, s2z:99, s2w:'abc', s2v:0, s3n:5, s3a:100, s3w:0.2, s3v:1, s3l:3, s3b:1, bogus:5});
    g.frac=window.__stirCfg({s2n:5.6, s2l:'2'}); g.objs=[window.__stirCfg().bogus===undefined];
    // 5.08-exp: число груш — только 4, 6, 8: целая часть, нечётное — вверх до чётного, затем пределы 4…8; не число — прежнее значение
    const ev=(prev, v)=>{ window.__stirCfg({s2n:prev}); return window.__stirCfg({s2n:v}).s2n; };
    g.even=[[4,4],[4,6],[4,8],[4,5],[4,7],[4,6.9],[4,7.99],[4,5.0001],[4,2],[4,3],[4,9],[4,11],[4,-3],[4,'6'],[4,'5'],[6,NaN],[8,'x'],[6,''],[8,null],[6,true],[6,0],[6,1e9],[6,-Infinity],[4,Infinity]].map(([p,v])=>ev(p, v));
    restore();
    const fld=(id, txt, ev)=>{ const el=H.el(id); el.value=txt; if(ev==='input') el.oninput(); else el.onchange(); return [window.__stirCfg()[id], el.value]; };
    restore(); g.fields={typed:fld('s2w','0.1','input'), typedEmpty:fld('s2w','','input'), changedBig:fld('s2w','7','change'), changedNeg:fld('s2a','-3','change'), changedTxt:fld('s2v','fast','change'), intRound:fld('s2n','2.4','change'), odd:fld('s2n','7','change'), oddDown:fld('s2n','6.9','change'), big:fld('s2n','12','change')};
    restore(); g.afterRestore=window.__stirCfg(); g.shown=['s2n','s2a','s2z','s2w','s2v','s2l','s2e','s2b','s2p','s2j'].map(id=>H.el(id).value); g.title=String(H.el('s2z').title||'').slice(0,40); g.minmax=[H.el('s2a').min, H.el('s2a').max, H.el('s2a').step, H.el('s2w').step];   // поля показывают действующие значения
    g.nAttr=[H.el('s2n').min, H.el('s2n').max, H.el('s2n').step]; g.titleN=String(H.el('s2n').title||''); g.even2=[STIRDBG.s2n.even, STIRDBG.s2n.int, STIRDBG.s2n.min, STIRDBG.s2n.max, STIRDBG.s2n.step, STIRDBG.s2n.d];
    g.keys=Object.keys(STIRDBG); g.s3field=typeof H.el('s3n').oninput;
    out.cfg=g;
    g.page=pageDefRaw; g.guard=window.__stirCfg({s2b:7, s2l:0, s2p:3, s2j:3}); g.guardJ=[window.__stirCfg({s2j:-2}).s2j, window.__stirCfg({s2j:0.6}).s2j, window.__stirCfg({s2j:'x'}).s2j, window.__stirCfg({s2j:0.4}).s2j]; restore();   // s2j: пределы 0…1, целое; не число — прежнее значение
    g.titleJ=String(H.el('s2j').title||'').slice(0,40); g.minmaxJ=[H.el('s2j').min, H.el('s2j').max];
    // 5.09-exp: поле energy exit (s2e) — дробное, 0.05…1, шаг 0.05; не число — прежнее значение; поле ввода — тот же путь; подсказки фона, проб и «по требованию»
    g.guardE=[[0.6,0.01],[0.6,2],[0.35,'x'],[0.6,0.35],[0.6,0.05],[0.6,1],[0.6,-1],[0.6,NaN],[0.4,''],[0.6,'0.45'],[0.6,0.33]].map(([p,v])=>{ window.__stirCfg({s2e:p}); return window.__stirCfg({s2e:v}).s2e; }); restore();
    g.fieldE=[fld('s2e','0.01','change'), fld('s2e','3','change'), fld('s2e','abc','change'), fld('s2e','0.7','input')]; restore();
    g.attrE=[H.el('s2e').min, H.el('s2e').max, H.el('s2e').step]; g.titleE=String(H.el('s2e').title||''); g.titleB=String(H.el('s2b').title||''); g.titleP=String(H.el('s2p').title||''); g.titleJfull=String(H.el('s2j').title||''); g.e2=[STIRDBG.s2e.d, STIRDBG.s2e.min, STIRDBG.s2e.max, STIRDBG.s2e.step, !!STIRDBG.s2e.int, !!STIRDBG.s2e.even];
    g.srep={rounds:SREP.rounds, rounds1:SREP.rounds1, dry:SREP.dry, dry1:SREP.dry1, exitFrac:SREP.exitFrac, exitE:SREP.exitE, same:SREP.same};
    checks.cfg=eq(g.page,{s2n:4,s2a:10,s2z:0,s2w:0.02,s2v:0.25,s2l:2,s2e:0.6,s2b:0,s2p:1,s2j:1}) && g.guard.s2b===1 && g.guard.s2l===1 && g.guard.s2p===1 && g.guard.s2j===1 && eq(g.guardJ,[0,1,1,0]) && eq(g.keys,['s2n','s2a','s2z','s2w','s2v','s2l','s2e','s2b','s2p','s2j']) && g.s3field!=='function' &&
      /^Stir: pears on demand/.test(g.titleJ) && eq(g.minmaxJ,['0','1']) &&
      eq(g.guardE,[0.05,1,0.35,0.35,0.05,1,0.05,0.6,0.4,0.45,0.33]) && eq(g.fieldE,[[0.05,'0.05'],[1,'1'],[1,'1'],[0.7,'0.7']]) && eq(g.attrE,['0.05','1','0.05']) && eq(g.e2,[0.6,0.05,1,0.05,false,false]) &&
      /^Stir: energy exit/.test(g.titleE) && /0\.12/.test(g.titleE) && /every 20 steps/.test(g.titleE) && /^Stir: background — 0: only the pears push/.test(g.titleB) && /\(only with background = 1\)/.test(g.titleP) && /\(only with background = 1\)/.test(g.titleJfull) && /background set to 0/.test(g.titleP) &&
      eq(g.srep,{rounds:8, rounds1:24, dry:3, dry1:3, exitFrac:0.12, exitE:2.5, same:1e-3}) &&
      eq(g.def,{s2n:4,s2a:10,s2z:2,s2w:0.02,s2v:0.25,s2l:6,s2e:0.6,s2b:0,s2p:1,s2j:0}) && eq(g.bad,{s2n:4,s2a:0,s2z:8,s2w:0.02,s2v:0.01,s2l:6,s2e:0.6,s2b:0,s2p:1,s2j:0}) && g.frac.s2n===6 && g.frac.s2l===2 && g.objs[0] &&
      eq(g.even,[4,6,8,6,8,6,8,6,4,4,8,8,4,6,6,6,8,6,8,6,4,8,6,4]) &&
      eq(g.fields.typed,[0.1,'0.1']) && eq(g.fields.typedEmpty,[0.1,'']) && eq(g.fields.changedBig,[0.5,'0.5']) && eq(g.fields.changedNeg,[0,'0']) && eq(g.fields.changedTxt,[0.25,'0.25']) && eq(g.fields.intRound,[4,'4']) && eq(g.fields.odd,[8,'8']) && eq(g.fields.oddDown,[6,'6']) && eq(g.fields.big,[8,'8']) &&
      eq(g.shown,['4','10','2','0.02','0.25','6','0.6','0','1','0']) && eq(g.afterRestore, g.def) && /^Stir: zone/.test(g.title) && eq(g.minmax,['0','1000','1','0.01']) &&
      eq(g.nAttr,['4','8','2']) && eq(g.even2,[true,true,4,8,2,4]) && /even/.test(g.titleN) && /4, 6 or 8/.test(g.titleN) && /opposite directions/.test(g.titleN); }   // Infinity — «не число» для поля (v − v не 0): прежнее значение

  if(only.includes('markup')){ const M={}; const src=__require('fs').readFileSync(__require('path').join(process.cwd(),'..',process.env.KNOT_PAGE||'index.html'),'utf8');   // разметка страницы — из самого файла (стенд создаёт элементы по требованию)
    const cnt=re=>(src.match(re)||[]).length;
    M.btn=cnt(/<button id="stir" class="go stir" disabled aria-pressed="false" title="[^"]*">Stir<\/button>/g); M.oldBtn=cnt(/id="(stir1|stir2|stir3|s3[a-z])"/g);
    const labels=[['pears','s2n'],['strength','s2a'],['zone','s2z'],['width','s2w'],['speed','s2v'],['laps','s2l'],['energy exit','s2e'],['background','s2b'],['Physics probes','s2p'],['on demand','s2j']];   // 5.09-exp: десять полей, новый порядок (energy exit — новое)
    M.labels=labels.map(([w,id])=>src.split('<label>'+w+' <input id="'+id+'" type="number"></label>').length-1); M.labelRow=src.indexOf(labels.map(([w,id])=>'<label>'+w+' <input id="'+id+'" type="number"></label>').join(''))>0;
    M.oldLabels=cnt(/<label>(n|A|Z|w|v|bg|laps|P|J) <input id="s2[a-z]"/g)-1;   // «laps» осталась словом — она одна среди прежних
    M.title=cnt(/<span class="dbgTitle">Stir test parameters<\/span><span class="dbgTag">temporary<\/span>/g); M.stripTitle=cnt(/<div class="stirdbg" id="stirDbg" hidden title="Test parameters of Stir \(temporary/g);   /* 5.10-exp: полоса в разметке скрыта (hidden) — её открывает только экспериментальная сборка (STIR_TEST_UI); правило CSS обязательно: у .stirdbg свой display:flex, он перебивает атрибут */
    M.hiddenCss=src.indexOf('.stirdbg[hidden]{display:none}')>0 && cnt(/if\(STIR_TEST_UI\) s\.hidden=false;/g)===1 && cnt(/const STIR_TEST_UI=\(APP_VER_TAG!==''\);/g)===1;
    M.nowrap=src.indexOf('#stirDbg .chip label{gap:3px;white-space:nowrap}')>0;
    const b0=src.indexOf('<body'), s0=src.indexOf('<script', b0), body=(b0>0 && s0>b0)? src.slice(b0, s0) : ''; M.bodyLen=body.length; M.bodyOld=(body.match(/Stir [123]\b/g)||[]).length;   // разметка до первого скрипта
    const bt=(src.match(/<button id="stir" [^>]*title="([^"]*)"/)||[])[1]||''; M.btnTitle={len:bt.length, pears:/pears/.test(bt), even:/4, 6 or 8/.test(bt), opp:/opposite directions/.test(bt), probes:/Physics probes/.test(bt), demand:/on demand/.test(bt), old:/Stir [123]/.test(bt), exit:/energy exit \(0\.6\)/.test(bt), bg:/background 0/.test(bt), laps6:/\(2 by default\)/.test(bt), lower:/lowest minimum/.test(bt), r8:/after 24 cycles; 8 for a true knot/.test(bt), two:/when 3 cycles in a row have found no lower one/.test(bt), win:/Stir opens as many windows as Tries says/.test(bt)};   /* 5.26-exp: окна Stir; три неудачи подряд у любого узла (dry = dry1 = 3), предел 24 цикла (8 у настоящего узла) */   /* 5.09-exp: подсказка кнопки — о новых умолчаниях и правиле повторов; пробы и «по требованию» (только при фоне) в ней больше не названы */
    M.tipsOld=Object.keys(STIRDBG).filter(id=>/Stir [123]/.test(STIRDBG[id].tip)); M.tipsStir=Object.keys(STIRDBG).filter(id=>/^Stir: /.test(STIRDBG[id].tip)).length; M.tipsNow=Object.keys(STIRDBG).filter(id=>/at once|from the next step|from the next check/.test(STIRDBG[id].tip)).length;   /* 5.09-exp: energy exit действует со следующей проверки выхода (раз в 20 шагов) */
    M.dbgButtons=D().buttons.map(b=>b&&b.id); M.ids=STIR_IDS.slice(); M.nFields=cnt(/<input id="s2[a-z]" type="number">/g);
    out.markup=M;
    checks.markup=M.btn===1 && M.oldBtn===0 && M.labels.every(x=>x===1) && M.labelRow && M.oldLabels===0 && M.title===1 && M.stripTitle===1 && M.hiddenCss && M.nowrap && M.bodyLen>1000 && M.bodyOld===0 &&
      M.btnTitle.len>100 && M.btnTitle.pears && M.btnTitle.even && M.btnTitle.opp && M.btnTitle.exit && M.btnTitle.bg && M.btnTitle.laps6 && M.btnTitle.lower && M.btnTitle.r8 && M.btnTitle.two && M.btnTitle.win && !M.btnTitle.old && M.tipsOld.length===0 && M.tipsStir===10 && M.tipsNow===10 && M.nFields===10 && eq(M.dbgButtons,['stir']) && eq(M.ids,['stir']); }

  if(only.includes('layout')){ const Y={K:[]}; restore();   // 5.08-exp: груши без случайности — K = 4, 6, 8 равномерно (k·N/K), чётные вперёд, нечётные назад, скорость общая
    toRest(KN.trefoil.prep, 1, 5, 300);
    for(const [K, v] of [[4,0.25],[6,0.7],[8,1.3]]){ window.__stirCfg({s2n:K, s2v:v}); seeded(301+K, ()=>startNoStep([1])); const P0=D().sw.pears.map(q=>({c:q.c, dir:q.dir})); const r={K, v, N, lay:layOk(P0, K), round:D().round, sh:D().sw.sh, shift:D().shift};   // первый раунд на узле — сдвига нет (5.09-exp)
      window.__knotStir(1); const P1=D().sw.pears; r.step1=P1.length===K && P1.every((q,k)=>q.dir===P0[k].dir && q.c===((P0[k].c+P0[k].dir*v)%N+N)%N);
      window.__knotStir(9); const P10=D().sw.pears; r.moved=P10.map((q,k)=>{ let d=((q.c-P0[k].c)*P0[k].dir)%N; d=(d+N)%N; return +d.toFixed(9); }); r.equal=r.moved.every(d=>Math.abs(d-10*v)<1e-9);
      r.dirs=P10.map(q=>q.dir).join(','); Y.K.push(r); if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; }
    restore(); window.__stirCfg(pageDef);
    // два раунда с одной формы покоя при РАЗНЫХ генераторах Math.random: те же груши и те же координаты бит в бит через 50 шагов
    const gens={lcg:()=>{ let s=12345; return ()=>{ s=(Math.imul(s,1103515245)+12345)&0x7fffffff; return s/0x7fffffff; }; }, xs:()=>{ let s=0x9e3779b9|0; return ()=>{ s^=s<<13; s^=s>>>17; s^=s<<5; return ((s>>>0)%1000003)/1000003; }; }, low:()=>()=>0.001};
    const run=(gname)=>{ toRest(KN.trefoil.prep, 1, 5, 310); const x0=flat(verts), orig=Math.random; Math.random=gens[gname](); let r=null;
      try{ startNoStep([1]); const p0=D().sw.pears.map(q=>[q.c, q.dir]); window.__knotStir(50); r={x0, p0, p50:D().sw.pears.map(q=>[q.c, q.dir]), x50:flat(verts), i:D().sw.i}; } finally{ Math.random=orig; }
      if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; return r; };
    const A=run('lcg'), B=run('xs'), C=run('low');
    Y.det={restSame:bitSame(A.x0, B.x0) && bitSame(A.x0, C.x0), p0:eq(A.p0, B.p0) && eq(A.p0, C.p0), p50:eq(A.p50, B.p50) && eq(A.p50, C.p50), x50:bitSame(A.x50, B.x50) && bitSame(A.x50, C.x50), i:[A.i, B.i, C.i], moved:!bitSame(A.x0, A.x50), lay:layOk(A.p0.map(([c,dir])=>({c, dir})), pageDef.s2n)};
    // 5.09-exp (A5): раскладка сдвигается с каждым раундом на узле — груша k в ((k + sh)·N/K) mod N, sh = frac(0.6180339887·(r − 1)), r — номер раунда (_spRound);
    // та же арифметика, что у swMake/swShift, записана здесь независимо по заданию. Цепочка из трёх НАСТОЯЩИХ раундов «S → P» с одной формы покоя при разных
    // генераторах Math.random: номера раундов 1, 2, 3, сдвиги 0, 0.618…, 0.236…, раскладка до шага и после первого шага точная, итог каждого раунда бит в бит один
    const frc=x=>x-Math.floor(x), shOf=r=>frc(0.6180339887*(r-1)), cAt=(k, K, n, r)=>{ const sh=shOf(r); return sh? ((k+sh)*n/K)%n : k*n/K; };
    const layR=(P, K, r, n)=>!!P && P.length===K && P.every((q,k)=>q.dir===((k%2)? -1 : 1) && q.c===cAt(k, K, n, r));
    const lay1R=(P, K, r, n, v)=>!!P && P.length===K && P.every((q,k)=>q.dir===((k%2)? -1 : 1) && q.c===((cAt(k, K, n, r)+q.dir*v)%n+n)%n);
    const chain=(gname)=>{ toRest(KN.trefoil.prep, 1, 5, 330); const rs=[], orig=Math.random; Math.random=gens[gname]();
      try{ for(let r=1;r<=3;r++){ window.__stirAutoPending=null; startNoStep([1]); const d=D(), C=window.__stirCfg(); const q={round:d.round, sh:d.sw? d.sw.sh : null, shift:d.shift, lay:!!d.sw && layR(d.sw.pears, C.s2n, r, N), p0:d.sw? d.sw.pears.map(x=>[x.c, x.dir]) : null};
          window.__knotStir(1); q.lay1=!!D().sw && lay1R(D().sw.pears, C.s2n, r, N, C.s2v); let k=1; while(_stir && k<100000){ window.__knotStir(1); k++; }
          q.steps=_dbgStir.sw.steps; runEnd(400000); q.x=flat(verts); q.E=normE(); q.status=status().slice(0,200); rs.push(q); } } finally{ Math.random=orig; }
      window.__stirAutoPending=null; return rs; };
    const CA=chain('lcg'), CB=chain('xs'), CC=chain('low');
    Y.chain={rounds:CA.map(q=>q.round), sh:CA.map(q=>q.sh), shift:CA.map(q=>q.shift), exp:[1,2,3].map(shOf), lay:CA.map(q=>q.lay && q.lay1), steps:[CA, CB, CC].map(c=>c.map(q=>q.steps)), E:CA.map(q=>+q.E.toFixed(6)),
      bit:[0,1,2].map(i=>bitSame(CA[i].x, CB[i].x) && bitSame(CA[i].x, CC[i].x) && eq(CA[i].p0, CB[i].p0) && eq(CA[i].p0, CC[i].p0)), layAll:[CB, CC].every(c=>c.every(q=>q.lay && q.lay1)), p0differ:!eq(CA[0].p0, CA[1].p0) && !eq(CA[1].p0, CA[2].p0), status:CA.map(q=>q.status.slice(0,90))};
    // тот же номер раунда — та же траектория; ДРУГОЙ номер с той же формы покоя — другая (смысл сдвига: раунд, начатый с прежней лучшей формы, идёт иначе)
    { toRest(KN.trefoil.prep, 1, 5, 310); const x0=flat(verts); _spRound=1; startNoStep([1]); const d=D(); window.__knotStir(50); Y.round2={restSame:bitSame(x0, A.x0), round:d.round, sh:d.sw.sh, lay:layR(d.sw.pears, pageDef.s2n, 2, N), differs:!bitSame(flat(verts), A.x50)}; if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; }
    restore(); out.layout=Y;
    checks.layout=Y.K.length===3 && Y.K.every(r=>r.lay && r.step1 && r.equal && r.round===1 && r.sh===0 && r.shift===0 && r.dirs===Array.from({length:r.K}, (_, k)=>(k%2)? -1 : 1).join(',')) &&
      Y.det.restSame && Y.det.p0 && Y.det.p50 && Y.det.x50 && eq(Y.det.i,[50,50,50]) && Y.det.moved && Y.det.lay &&
      eq(Y.chain.rounds,[1,2,3]) && eq(Y.chain.sh, Y.chain.exp) && eq(Y.chain.shift, Y.chain.exp) && Y.chain.exp[0]===0 && Math.abs(Y.chain.exp[1]-0.6180339887)<1e-12 && Math.abs(Y.chain.exp[2]-0.2360679774)<1e-9 && Y.chain.lay.every(Boolean) && Y.chain.layAll &&
      Y.chain.bit.every(Boolean) && eq(Y.chain.steps[0], Y.chain.steps[1]) && eq(Y.chain.steps[0], Y.chain.steps[2]) && Y.chain.p0differ && Y.chain.status.every(t=>/^P done \(round \d after S\)/.test(t)) &&
      Y.round2.restSame && Y.round2.round===2 && Y.round2.sh===shOf(2) && Y.round2.lay && Y.round2.differs; }

  if(only.includes('live')){ const V={}; restore(); window.__stirCfg(pageDef); window.__stirCfg({s2b:0, s2z:0}); const prL=Object.assign({}, window.__probeCfg()); window.__probeCfg({on:false});   // 5.08-exp: любое поле посреди раунда действует сразу — сила СЛЕДУЮЩЕГО шага (то, что страница отдала ядру) равна полному перебору с новыми значениями
    toRest(KN.figure8.prep, 1, 5, 320); seeded(321, ()=>{ window.__stirSet([1]); window.__knotStir(30); });
    const bgNow=()=>!!window.__stirCfg().s2b;
    const chg=(o, label)=>{ const f0=Float64Array.from(_rodExt), w0=D().sw; window.__stirCfg(o); const r={label, now:relDiff(_rodExt, brute(bgNow()).F), changed:relDiff(_rodExt, f0)>1e-6, i:D().sw.i===w0.i}; window.__knotStir(1); r.next=relDiff(_rodExt, brute(bgNow()).F); return r; };
    V.rows=[chg({s2a:40}, 'strength'), chg({s2z:3}, 'zone'), chg({s2w:0.15}, 'width'), chg({s2b:1}, 'background on'), chg({s2a:5}, 'strength on bg'), chg({s2z:0}, 'zone 0'), chg({s2w:0.03}, 'width on bg'), chg({s2n:8}, 'pears 8'), chg({s2b:0}, 'background off'), chg({s2n:4}, 'pears 4')];
    window.__stirCfg({s2n:6}); V.lay=layOk(D().sw.pears, 6);
    // speed: груши следующего шага идут с новой скоростью, предел шагов — заново (пройденный путь остаётся)
    { const w=D().sw, pc=w.pears.map(q=>[q.c, q.dir]); window.__stirCfg({s2v:0.6}); const v=D().sw; V.speed={i:w.i, done:v.done[0], max:v.maxSteps, vg:v.vg, exp:w.i+Math.round((SREP.lapsKnot*N-v.done[0])/0.6)+1};   /* 5.09-exp: настоящему узлу — пол-обхода (SREP.lapsKnot) */
      window.__knotStir(1); V.speed.exact=D().sw.pears.every((q,k)=>q.c===((pc[k][0]+pc[k][1]*0.6)%N+N)%N); V.speed.done1=D().sw.done[0]-V.speed.done; }
    // on demand: фон включён, пороги так, что зажатость всегда ниже r1 (gJ = 0) — груши молчат; поле on demand = 0 — полная сила сразу
    { const jam0=Object.assign({}, window.__jamCfg()); window.__jamCfg({wait:0, r1:1e9, r0:2e9}); window.__stirCfg({s2b:1, s2j:1}); window.__knotStir(2); const g0=D().sw.jam.g, f0=relDiff(_rodExt, brute(true, 0).F), fFull0=relDiff(_rodExt, brute(true).F);
      window.__stirCfg({s2j:0}); V.demand={g0, f0, fFull0, offNow:relDiff(_rodExt, brute(true).F), offG:D().sw.jam.g}; window.__knotStir(1); V.demand.offNext=relDiff(_rodExt, brute(true).F);
      window.__stirCfg({s2j:1}); window.__knotStir(1); V.demand.onG=D().sw.jam.g; V.demand.onNext=relDiff(_rodExt, brute(true, 0).F); window.__jamCfg(jam0); window.__stirCfg({s2j:0}); }
    if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null;
    // laps: возможно тривиальный узел (det 1) — обходы из поля; смена посреди раунда перепланирует предел шагов сразу
    { const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N; restore(); window.__stirCfg(pageDef); fresh(()=>unknot(14), 1, 2); ROD_CAP_MIN=40; ROD_CAP_PER_N=0; seeded(322, ()=>H.play()); runEnd(100000); ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; window.__stirAutoPending=null;
      SREP.shadow=false; SREP.exitE=0; SREP.exitFrac=0; window.__probeCfg({on:false}); window.__stirCfg({s2l:5, s2v:0.5, s2e:0.05});   // пробы выключены и в предыдущей части; 5.09-exp: без фона выход по энергии — доля s2e (самая малая 0.05: раунд не кончается раньше смены обходов)
      seeded(323, ()=>{ window.__stirSet([1]); window.__knotStir(100); }); const w=D().sw; V.laps={N, det:_runDet, max0:w.maxSteps, passes0:_sw.passes}; window.__stirCfg({s2l:2}); const v=D().sw; V.laps.max1=v.maxSteps; V.laps.passes1=_sw.passes; V.laps.exp=v.i+Math.round((2*N-v.done[0])/0.5)+1; V.laps.status=status().slice(0,90);
      window.__stirCfg({s2l:9}); V.laps.max2=D().sw.maxSteps; V.laps.exp2=D().sw.i+Math.round((9*N-D().sw.done[0])/0.5)+1;
      if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; Object.assign(SREP, srep0); }
    // Physics probes = 0 посреди пробы — проба кончается тут же: сила груш возвращается, в журнале запись, новых проб нет
    { restore(); window.__stirCfg(pageDefBg); window.__stirCfg({s2l:1}); toRest(()=>rknot(30, 4343), 1, 3, 750); window.__probeCfg({on:true, det1:false, minGap:40, chk:10, off:400, goX:-1, goFall:0, x0:'first', drop:0.8, stale:0});   // 5.09-exp: пробы — только при фоне
      seeded(751, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=1; while(_stir && !(_sw && _sw.pb && _sw.pb.n>=5) && k<5000){ window.__knotStir(1); k++; } });
      V.probe={inProbe:!!(_sw && _sw.pb), ext0:!!_rodExt, log0:_sw? _sw.pbLog.length : -1, n0:_sw? _sw.pbN : -1, st0:/Physics probe/.test(status())};
      window.__stirCfg({s2p:0}); V.probe.after={pb:_sw? _sw.pb : 'gone', ext:!!_rodExt, fNow:relDiff(_rodExt, brute(true).F), log:_sw? _sw.pbLog.length : -1, last:_sw && _sw.pbLog.length? _sw.pbLog[_sw.pbLog.length-1].slice(0,2) : null, st:status().slice(0,90), stir:!!_stir};
      window.__knotStir(1); V.probe.driven=!!(_rodInfo && _rodInfo.driven); let k=0; while(_stir && k<400000){ window.__knotStir(20); k+=20; } V.probe.sum={probes:_dbgStir.sw.probes, released:_dbgStir.sw.released, steps:_dbgStir.sw.steps}; runEnd(400000); V.probe.end={status:status().slice(0,200), det:_detRobust(3), kdet:knotDet, clear:clearNow()};
      window.__stirAutoPending=null; }
    window.__probeCfg(prL); restore(); out.live=V;
    const want=['strength','zone','width','background on','strength on bg','zone 0','width on bg','pears 8','background off','pears 4'];
    checks.live=eq(V.rows.map(r=>r.label), want) && V.rows.every(r=>r.now<1e-9 && r.next<1e-9 && r.changed && r.i) && V.lay &&
      V.speed.vg===0.6 && V.speed.max===V.speed.exp && V.speed.exact && Math.abs(V.speed.done1-0.6)<1e-12 &&
      V.demand.g0===0 && V.demand.f0<1e-9 && V.demand.fFull0>1e-3 && V.demand.offNow<1e-9 && V.demand.offG===null && V.demand.offNext<1e-9 && V.demand.onG===0 && V.demand.onNext<1e-9 &&
      V.laps.det===1 && V.laps.passes0===5 && V.laps.max0===Math.round(5*V.laps.N/0.5)+1 && V.laps.passes1===2 && V.laps.max1===V.laps.exp && V.laps.max1<V.laps.max0 && /lap \d\/2/.test(V.laps.status) && V.laps.max2===V.laps.exp2 &&
      V.probe.inProbe && !V.probe.ext0 && V.probe.st0 && V.probe.n0===1 && V.probe.after.stir && V.probe.after.pb===null && V.probe.after.ext && V.probe.after.fNow<1e-9 && V.probe.after.log===V.probe.log0+1 && !/Physics probe/.test(V.probe.after.st) && V.probe.driven &&
      V.probe.sum.probes===1 && !V.probe.sum.released && / done \(\d+ steps \+ \d+ of Physics in 1 probe\)/.test(V.probe.end.status) && V.probe.end.det===V.probe.end.kdet && V.probe.end.clear>=0.999; }

  if(only.includes('thick')){ const t={}; toRest(KN.trefoil.prep, 1, 4, 26);
    seeded(48, ()=>{ window.__stirSet([1]); window.__knotStir(150); const s0=_rod.sTarget, b0=D().builds; H.setSlider('thick', 7); if(window.__physFlush) window.__physFlush();
      t.live={ratio:+(_rod.sTarget/s0).toFixed(4), stir:!!_stir, running:H.running(), rc:D().rc}; window.__knotStir(1); t.live.rebuilt=D().builds>b0; t.live.rcAfter=D().rc>0;
      let cmin=Infinity, k=0; while(_stir){ window.__knotStir(1); k++; if(_stir && k%200===0){ const c=lab.clearance(flat(verts), _rod.sEff).clear; if(c<cmin) cmin=c; } } t.clearMin=+cmin.toFixed(6); });
    runEnd(200000); t.end={status:status().slice(0,200), det:_detRobust(3), clear:clearNow(), thickFit:+_thickFit.toFixed(4), reason:window.__knotRod().endReason}; if(_physChgT) physChgCancel(); H.setSlider('thick', 5); out.thick=t;
    checks.thick=Math.abs(t.live.ratio-7/4)<1e-9 && t.live.stir && t.live.running && t.live.rc>0 && t.live.rebuilt && t.live.rcAfter && t.clearMin>=0.999 && /^P done \(round 1 after S\)/.test(t.end.status) && t.end.det===3 && t.end.clear>=0.999; }

  if(only.includes('error')){ const e={}; toRest(KN.trefoil.prep, 1, 5, 27);
    seeded(49, ()=>{ window.__stirSet([1]); window.__knotStir(40); }); e.mid={lit:D().lit, ext:D().ext}; _rod.step=function(){ throw new Error('boom'); };
    let threw=null; try{ window.__knotStir(1); }catch(x){ threw=String(x && x.message || x).slice(0,80); }
    e.after={threw, stir:!!_stir, sw:D().sw===null, running:H.running(), lit:lits(), hid:hid(), ext:D().ext, noMul:noMul(), play:H.el('play').textContent, status:status()};
    H.play(); e.started=H.running(); runEnd(100000); e.end={status:status().slice(0,80), det:_detRobust(3), clear:clearNow()};
    // отказ ядра на плохой силе: нечисловое ядро самоотталкивания даёт нечисловую силу — setExt ядра бросает, S кончается честной пометкой
    seeded(50, ()=>{ window.__stirSet([1]); window.__knotStir(20); }); const core0=SREP.core; SREP.core=NaN; let threw2=null; try{ window.__knotStir(2); }catch(x){ threw2=String(x && x.message || x).slice(0,80); } SREP.core=core0;
    e.badForce={threw:threw2, stir:!!_stir, running:H.running(), lit:lits(), ext:D().ext, status:status().slice(0,110)}; if(!H.running()) H.play(); runEnd(100000); e.badForce.end=status().slice(0,60); e.badForce.det=_detRobust(3);
    out.error=e;
    checks.error=eq(e.mid.lit,[1]) && e.mid.ext && e.after.threw===null && !e.after.stir && e.after.sw && !e.after.running && e.after.lit==='0' && e.after.hid==='0' && !e.after.ext && e.after.noMul && e.after.play==='Physics' &&
      /^⚠ S stopped: physics engine error \(boom\)/.test(e.after.status) && e.started && /^P done/.test(e.end.status) && e.end.det===3 && e.end.clear>=0.999 &&
      e.badForce.threw===null && !e.badForce.stir && !e.badForce.running && e.badForce.lit==='0' && !e.badForce.ext && /^⚠ S stopped: physics engine error \(rod\.setExt/.test(e.badForce.status) && /^P done/.test(e.badForce.end) && e.badForce.det===3; }

  if(only.includes('newknot')){ const n={}; toRest(KN.trefoil.prep, 1, 5, 28);
    seeded(51, ()=>{ window.__stirSet([1]); window.__knotStir(60); }); n.mid={lit:D().lit}; H.clickPreset('figure8');   // новый узел во время раунда
    n.preset={stir:!!_stir, sw:D().sw===null, running:H.running(), lit:lits(), hid:hid(), ext:D().ext, noMul:noMul(), armed:D().armed, last:D().last, round:D().round, status:status().slice(0,40)};
    seeded(52, ()=>H.play()); runEnd(100000); n.p2={status:status().slice(0,40), det:[knotDet,_detRobust(3)], hid:hid(), lit:lits()};
    seeded(53, ()=>{ window.__stirSet([1]); window.__knotStir(60); }); H.el('clear').onclick();   // Clear во время раунда
    n.clear={stir:!!_stir, sw:D().sw===null, running:H.running(), lit:lits(), hid:hid(), ext:D().ext, noMul:noMul(), verts:verts.length, armed:D().armed};
    window.__stirSet([2]); n.armedNoKnot=window.__stirSet(); H.clickPreset('trefoil'); n.armedAfterKnot=window.__stirSet();   // назначенный набор на новый узел не переходит
    out.newknot=n;
    checks.newknot=eq(n.mid.lit,[1]) && !n.preset.stir && n.preset.sw && !n.preset.running && n.preset.lit==='0' && n.preset.hid==='1' && !n.preset.ext && n.preset.noMul && n.preset.armed.length===0 && n.preset.last.length===0 && n.preset.round===0 && /^knot built/.test(n.preset.status) &&
      /^P done/.test(n.p2.status) && n.p2.det[0]===5 && n.p2.det[1]===5 && n.p2.hid==='0' && !n.clear.stir && n.clear.sw && !n.clear.running && n.clear.lit==='0' && n.clear.hid==='1' && !n.clear.ext && n.clear.noMul && n.clear.verts===0 && eq(n.armedNoKnot,[1]) && n.armedAfterKnot.length===0; }

  if(only.includes('resample')){ const r={}; toRest(KN.trefoil.prep, 1, 5, 29); const inv0=lab.knotInvariant(flat(verts)), N0=N;
    seeded(54, ()=>{ window.__stirSet([1]); window.__knotStir(120); r.before=D().arrays;
      const two=[]; for(let i=0;i<N;i++){ const a=verts[i], b=verts[(i+1)%N]; two.push([a.x,a.y,a.z]); two.push([(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2]); }   // та же ломаная, вдвое больше вершин — подмена за спиной ядра посреди раунда
      _setVertsFrom(two.map(p=>new THREE.Vector3(p[0],p[1],p[2]))); r.swap={N, stir:!!_stir, running:H.running(), lit:D().lit}; let threw=null;
      try{ window.__knotStir(1); r.step1={arrays:D().arrays, ext:D().ext}; window.__knotStir(1); r.step2={arrays:D().arrays, ext:D().ext, noMul:noMul(), fMax:forceMax(), pairs:D().pairs, centresOk:D().sw.pears.every(q=>q.c>=0 && q.c<N)};
        window.__knotStir(100); const keep=[]; for(let i=0;i<N;i++) if(i%4!==3) keep.push([verts[i].x, verts[i].y, verts[i].z]); const r3=window.__knotSetVerts(keep); window.__knotStir(2);   // второй раз — люком стенда: каждая четвёртая вершина убрана, остальные пересэмплированы сплайном по равным дугам
        r.step3={N, ret:r3, arrays:D().arrays, ext:D().ext, noMul:noMul(), fMax:forceMax(), centresOk:D().sw.pears.every(q=>q.c>=0 && q.c<N)};
        let k=0, cmin=Infinity, bad=0; while(_stir){ window.__knotStir(1); k++; if(_stir){ const a=D().arrays; if(a.rodN!==N || (a.ext!==null && a.ext!==3*N) || (a.p!==null && a.p!==N) || !noMul()) bad++; if(k%300===0){ const c=lab.clearance(flat(verts), _rod.sEff).clear; if(c<cmin) cmin=c; } } } r.rest={steps:k, bad, clearMin:isFinite(cmin)? +cmin.toFixed(6) : null}; }catch(x){ threw=String(x && x.stack || x).slice(0,300); } r.threw=threw; });
    runEnd(200000); const inv1=lab.knotInvariant(flat(verts)); r.wins=_msWins.map(w=>({N:w.verts? w.verts.length : -1, E:w.E, rest:!!w.restWin})); r.bestN=(_msBest && _msBest.verts)? _msBest.verts.length : -1; r.end={N, status:status().slice(0,170), det:_detRobust(3), invOk:inv1.ok && lab.sameKnotInvariant(inv0, inv1), clear:clearNow(), edge:+lab.edgeStats(flat(verts)).maxRelErr.toExponential(2), reason:window.__knotRod().endReason, ext:D().ext, noMul:noMul()};
    out.resample=r;
    checks.resample=r.before.N===N0 && r.before.ext===3*N0 && r.before.p===N0 && !('mul' in r.before) && !('k3' in r.before) && r.swap.N===2*N0 && r.swap.stir && r.swap.running && r.threw===null &&
      r.step2.arrays.N===2*N0 && r.step2.arrays.rodN===2*N0 && r.step2.arrays.ext===6*N0 && r.step2.arrays.p===2*N0 && r.step2.ext && r.step2.noMul && isFinite(r.step2.fMax) && r.step2.centresOk && r.step2.pairs>0 &&
      r.step3.N===Math.round(1.5*N0) && r.step3.arrays.rodN===r.step3.N && r.step3.arrays.ext===3*r.step3.N && r.step3.arrays.p===r.step3.N && r.step3.ext && r.step3.noMul && isFinite(r.step3.fMax) && r.step3.centresOk &&
      r.rest.bad===0 && (r.rest.clearMin===null || r.rest.clearMin>=0.999) && r.wins.length===2 && r.wins[0].rest && r.wins[0].N===N0 && r.wins[1].N===r.step3.N && r.end.N===r.bestN && (r.end.N===N0 || r.end.N===r.step3.N) && /^P done \(round 1 after S\)/.test(r.end.status) && r.end.det===3 && r.end.invOk && r.end.clear>=0.999 && +r.end.edge<1e-4 && !r.end.ext && r.end.noMul; }

  if(only.includes('auto')){ const a={}; const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;
    fresh(()=>{ a.knot=unknot(+(env.S3_UNK||14)); }, 1, 2); const inv0=()=>lab.knotInvariant(flat(verts));
    window.__stirCfg({s2v:2, s2l:1});   // быстрые короткие раунды: обход за N/2 шагов
    ROD_CAP_MIN=+(env.S3_CAP||40); ROD_CAP_PER_N=0;                                                      // P обрывается пределом шагов — узел остаётся запутанным, условие автоповтора (det 1, Ê > 1.05) держится
    seeded(55, ()=>H.play()); runEnd(100000); const invA=inv0(); a.p0={status:status().slice(0,110), E:+normE().toFixed(3), runDet:_runDet, pending:!!window.__stirAutoPending, hid:hid()};
    a.rounds=[]; seeded(56, ()=>{ H.el('stir').onclick();   // раунд 1 — нажатием
      for(let r=1; r<=srep0.rounds1+1; r++){ const q={round:D().round, lit:D().lit, btn:lits(), hid:hid(), set0:D().sw? D().sw.set0 : null, lay:!!D().sw && D().sw.i===0 && layAt(D().sw.pears, cfg0.s2n, D().round), sh:D().sw? D().sw.sh : null,   /* 5.09-exp: раскладка раунда r сдвинута (A5); цепочка — до SREP.rounds = 8 раундов */ pears:D().sw? D().sw.pears.length : -1, laps:_sw? _sw.passes : null, status:status().slice(0,70)};
        let k=0; while(_stir && k<100000){ window.__knotStir(1); k++; } q.steps=_dbgStir.sw.steps; q.loose=_dbgStir.sw.loose; q.litEnd=_dbgStir.sw.lit; q.last=D().last; runEnd(100000); q.E=+normE().toFixed(3); q.pEnd=status().slice(0,60); q.pending=!!window.__stirAutoPending; a.rounds.push(q);
        const go=window.__stirAutoPending; window.__stirAutoPending=null; if(!go) break; go(); if(!_stir) break; } });
    const invB=inv0(); a.after={rounds:a.rounds.length, round:D().round, lit:lits(), hid:hid(), invOk:invB.ok && lab.sameKnotInvariant(invA, invB), det:_detRobust(3), clear:+lab.clearance(flat(verts), _rod? _rod.sEff : sNom()).clear.toFixed(6)};
    // после отпускания и после Stop автоповтора нет, хотя узел по-прежнему det 1 и не окружность
    Object.assign(SREP, {rounds:20});   // запас раундов: автоповтор теперь может запретить только флаг «пользователь отпустил / отменил»
    Object.assign(SREP, {shadow:false, exitE:0, exitFrac:0});   // ранние выходы раунда выключены — иначе почти распутанный узел кончает раунд сам раньше, чем его отпустят или остановят
    let live1=false, live2=false;
    seeded(57, ()=>{ H.el('stir').onclick(); window.__knotStir(30); live1=!!_stir; H.el('stir').onclick(); }); runEnd(100000); a.relNoAuto={live:live1, E:+normE().toFixed(3), runDet:_runDet, noAuto:D().noAuto, pending:!!window.__stirAutoPending, status:status().slice(0,50)};
    seeded(58, ()=>{ H.el('stir').onclick(); window.__knotStir(30); live2=!!_stir; }); H.play(); H.play(); runEnd(100000); a.cancelNoAuto={live:live2, E:+normE().toFixed(3), noAuto:D().noAuto, pending:!!window.__stirAutoPending, status:status().slice(0,50)};
    Object.assign(SREP, {shadow:srep0.shadow, exitE:srep0.exitE, exitFrac:srep0.exitFrac});
    // новый раунд кнопкой снова разрешает автоповтор
    seeded(59, ()=>{ H.el('stir').onclick(); let k=0; while(_stir && k<100000){ window.__knotStir(1); k++; } }); runEnd(100000); a.again={E:+normE().toFixed(3), last:D().last, pending:!!window.__stirAutoPending, round:D().round}; window.__stirAutoPending=null;
    ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; restore(); out.auto=a;
    const R=a.rounds, autoR=R.slice(1);
    checks.auto=a.knot.isUnknot && a.knot.det===1 && a.p0.runDet===1 && a.p0.E>1.05 && !a.p0.pending && /stopped at the step limit/.test(a.p0.status) && R.length>=2 && R.length<=srep0.rounds1 &&
      R.every((q,i)=>q.round===i+1 && q.lay && q.sh===shOf(i+1) && eq(q.lit,[1]) && q.btn==='1' && q.hid==='0' && eq(q.set0,[1]) && eq(q.litEnd,[1]) && eq(q.last,[1]) && q.pears===cfg0.s2n && q.laps===1) &&
      autoR.every(q=>/^S \(Stir: 4 pears\)/.test(q.status)) && R.slice(0,-1).every(q=>q.pending && q.E>1.05) && (R.length<srep0.rounds1? (R[R.length-1].E<=1.05) : !R[R.length-1].pending) &&
      a.after.lit==='0' && a.after.invOk && a.after.det===1 && a.after.clear>=0.999 && a.relNoAuto.live && a.cancelNoAuto.live && (a.relNoAuto.E<=1.05 || (a.relNoAuto.noAuto && !a.relNoAuto.pending && a.relNoAuto.runDet===1)) && (a.cancelNoAuto.E<=1.05 || (a.cancelNoAuto.noAuto && !a.cancelNoAuto.pending)) &&
      (a.again.E<=1.05 || (eq(a.again.last,[1]) && a.again.pending)); }

  if(only.includes('loose')){ const l={}; toRest(()=>{ l.knot=unknot(8); }, 1, 2, 60); l.rest={E:+normE().toFixed(4), status:status().slice(0,60), reason:window.__knotRod().endReason};
    seeded(61, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=0; while(_stir && k<200000){ window.__knotStir(1); k++; } }); const sw=_dbgStir.sw;
    l.S={steps:sw.steps, loose:sw.loose, methods:sw.methods, laps:sw.passes}; l.after={lit:lits(), ext:D().ext, noMul:noMul(), running:H.running(), last:D().last}; runEnd(200000);
    l.end={status:status().slice(0,190), E:+normE().toFixed(4), det:_detRobust(3), pending:!!window.__stirAutoPending, lit:lits(), hid:hid()}; window.__stirAutoPending=null; out.loose=l;
    checks.loose=l.knot.isUnknot && (l.rest.E>1.05 || (sw.loose && sw.steps===20)) && sw.passes===cfg0.s2l*SWAVE.passes && l.after.lit==='0' && !l.after.ext && l.after.noMul && l.after.running && eq(l.after.last,[1]) &&
      /^P done \(round 1 after S\)/.test(l.end.status) && (!sw.loose || /\(Stir\) ((loosened|untangled) the knot \(\d+ steps\)|untangled by Physics \(\d+ steps[^)]*\))/.test(l.end.status)) && l.end.det===1 && l.end.lit==='0' && l.end.hid==='0' && (l.end.E>1.05 || !l.end.pending); }

  if(only.includes('force')){ const f={cases:[]}; let all=true;   // 5.08-exp: груши с фоном и без, разные ширины, скорости, рост зоны и число груш (только 4, 6, 8); множителей жёсткости нет ни на одном шаге
    const cases=[ {cfg:{}}, {cfg:{s2b:1}}, {cfg:{s2b:1, s2z:4, s2a:3}}, {cfg:{s2z:0, s2a:50}}, {cfg:{s2b:1, s2z:0, s2a:0}}, {cfg:{s2w:0.5, s2n:4}}, {cfg:{s2b:1, s2w:0.01, s2n:8, s2v:2, s2z:8}}, {cfg:{s2v:0.01, s2z:1, s2n:6}}, {cfg:{s2b:1, s2n:6, s2w:0.3, s2a:37}}, {cfg:{s2n:8, s2w:0.2, s2z:3, s2v:0.75}} ];
    for(const [ci, cs] of cases.entries()){ restore(); toRest(ci%2? KN.figure8.prep : KN.trefoil.prep, 1, 5, 70+ci); window.__stirCfg(cs.cfg); const bg=!!window.__stirCfg().s2b;
      const r={cfg:cs.cfg, N, samples:0, fRel:0, mulSeen:0, pairsPage:0, pairsBrute:0, builds:0};
      seeded(700+ci, ()=>{ startNoStep([1]); r.lay=layOk(D().sw.pears, window.__stirCfg().s2n); const every=Math.max(1, Math.min(23, Math.floor(D().sw.maxSteps/25))); let k=0; while(_stir && k<700){ window.__knotStir(1); k++; if(!_stir) break;
          if(!noMul()) r.mulSeen++;
          if(k%every===0){ r.samples++; const b=brute(bg); const e=relDiff(_rodExt, b.F); if(e>r.fRel) r.fRel=e; r.pairsBrute=Math.max(r.pairsBrute, b.pairs); r.pmax=b.pmax; r.pairsPage=Math.max(r.pairsPage, D().pairs); } }
        r.builds=D().builds; r.steps=k; if(_stir) H.play(); });   // отмена: дальше раунд не нужен
      r.ok=r.samples>=20 && r.fRel<1e-9 && r.mulSeen===0 && r.lay && r.pairsPage>=r.pairsBrute; if(!r.ok) all=false; f.cases.push(r); console.error('force', JSON.stringify(r)); }
    restore(); out.force=f; checks.force=all; }

  if(only.includes('lost')){ const l={}; restore(); toRest(KN.trefoil.prep, 1, 5, 95);
    seeded(96, ()=>{ window.__stirSet([1]); window.__knotStir(50); l.before={extLow:D().sw.extLow, extZero:D().sw.extZero, extMin:D().sw.extMin, mark:/force off/.test(runStatus())};
      const r=_rod, s0=r.step; r.step=function(){ const o=s0.call(r); o.extScale=0; return o; };   // как если бы ядро свело силу к нулю (после ~24 отказов шагов подряд оно делает это само; с 5.01-exp сила потом возвращается)
      window.__knotStir(7); l.during={extLow:D().sw.extLow, extZero:D().sw.extZero, extMin:D().sw.extMin, status:runStatus().slice(0,170), stir:!!_stir};
      r.step=s0; window.__knotStir(1); l.after={mark:/force off/.test(runStatus()), extZero:D().sw.extZero}; let k=0; while(_stir && k<60000){ window.__knotStir(50); k+=50; } });
    const sw=_dbgStir.sw; l.sum={extLow:sw.extLow, extZero:sw.extZero, extMin:sw.extMin, steps:sw.steps}; runEnd(100000); l.end={status:status().slice(0,200), det:_detRobust(3)}; out.lost=l;
    checks.lost=l.before.extZero===0 && !l.before.mark && l.during.extZero===7 && l.during.extLow>=7 && l.during.extMin===0 && /· ⚠ force off \(the engine backed it off after rejected steps\)$/.test(l.during.status) && l.during.stir && !l.after.mark && l.after.extZero===7 &&
      l.sum.extZero===7 && l.sum.extMin===0 && new RegExp('S: pears ×4 \\(Stir\\) done \\('+l.sum.steps+' steps, force off for 7 of them\\)').test(l.end.status) && l.end.det===3; }

  if(only.includes('equiv')){ const q={}; restore(); toRest(KN.figure8.prep, 1, 5, 90);   // 5.08-exp: линейность силы груш по амплитуде при Z = 0: F(фон, A) = F(фон, A = 0) + A·F(без фона, A = 1) (те же центры груш, тот же радиус действия)
    seeded(91, ()=>{ window.__stirCfg({s2b:1, s2a:0, s2z:0}); window.__stirSet([1]); window.__knotStir(180);
      _rpAcc=Infinity; _rpRc=0; swApply(); const F0=Float64Array.from(_rodExt), rc1=D().rc, pairs1=D().pairs, p0=D().sw.pears.map(x=>x.c);   // фон с грушами без амплитуды и без роста зоны: одно стандартное самоотталкивание (против полного перебора)
      const fStd=relDiff(F0, brute(true).F);
      window.__stirCfg({s2a:7}); const F7=Float64Array.from(_rodExt), rc2=D().rc;                                                                  // + груши с A = 7
      window.__stirCfg({s2b:0, s2a:1}); const Fu=Float64Array.from(_rodExt), rc3=D().rc, p1=D().sw.pears.map(x=>x.c);                              // одни груши с A = 1 (центры те же: шага не было)
      const sum=new Float64Array(F0.length); for(let i=0;i<sum.length;i++) sum[i]=F0[i]+7*Fu[i];
      q.r={rcSame:rc1===rc2 && rc2===rc3, samePears:eq(p0, p1), pairs1, fStd, addRel:relDiff(F7, sum), fStdMax:Math.max(...F0.map(Math.abs)), fUnitMax:Math.max(...Fu.map(Math.abs)), f7Max:Math.max(...F7.map(Math.abs))}; H.play(); });
    restore(); out.equiv=q; checks.equiv=q.r.rcSame && q.r.samePears && q.r.pairs1>0 && q.r.fStd<1e-9 && q.r.addRel<1e-12 && q.r.fStdMax>0 && q.r.fUnitMax>0 && q.r.f7Max>q.r.fStdMax; }

  if(only.includes('bgdef')){ const b={}; restore(); window.__stirCfg(pageDef); toRest(KN.trefoil.prep, 1, 5, 120); const e0=normE(); b.E0=+e0.toFixed(4);   // 5.09-exp: умолчание страницы — БЕЗ фона: толкают только груши (список пар груш, kind 2), доля выхода — поле energy exit; фон, набранный на ходу, включается сразу и снимается сразу
    b.page={s2b:pageDefRaw.s2b, s2e:pageDefRaw.s2e};
    seeded(121, ()=>{ window.__stirSet([1]); window.__knotStir(1); b.start={lit:D().lit, kind:D().kind, ext:D().ext, noMul:noMul(), driven:!!(_rodInfo && _rodInfo.driven), fr:D().sw.exitFrac, E0same:D().sw.E0===e0, status:status().slice(0,90)};
      let k=1, fRel=0, samples=0, pairsMin=Infinity, kindBad=0; while(_stir && k<400){ window.__knotStir(1); k++; if(!_stir) break; if(D().kind!==2) kindBad++; if(k%29===0){ const q=brute(false); const e=relDiff(_rodExt, q.F); if(e>fRel) fRel=e; samples++; if(D().pairs<pairsMin) pairsMin=D().pairs; } }
      b.bg0={fRel, samples, pairsMin, kindBad, fBg:relDiff(_rodExt, brute(true).F)};   // сила без фона — не сила с фоном
      window.__stirCfg({s2b:1}); b.on={kind:D().kind, fNow:relDiff(_rodExt, brute(true).F), fr:D().sw.exitFrac, status:status().slice(0,60)}; window.__knotStir(1); b.on.fNext=relDiff(_rodExt, brute(true).F);   // фон включили на ходу: сила этого же шага — с фоном
      window.__stirCfg({s2b:0}); b.back={kind:D().kind, fNow:relDiff(_rodExt, brute(false).F), fr:D().sw.exitFrac, status:status().slice(0,60)}; window.__knotStir(1); b.back.fNext=relDiff(_rodExt, brute(false).F);
      let n=0; while(_stir && n<200000){ window.__knotStir(50); n+=50; } });
    const sw=_dbgStir.sw; b.S={steps:sw.steps, methods:sw.methods, rej:sw.rej, extZero:sw.extZero, why:sw.why, cfgB:sw.cfg.s2b}; runEnd(100000); b.end={status:status().slice(0,150), E:+normE().toFixed(4), det:_detRobust(3), clear:clearNow(), reason:window.__knotRod().endReason, ext:D().ext, noMul:noMul(), lit:lits()};
    restore(); out.bgdef=b;
    checks.bgdef=b.page.s2b===0 && b.page.s2e===0.6 && eq(b.start.lit,[1]) && b.start.kind===2 && b.start.ext && b.start.noMul && b.start.driven && b.start.fr===0.6 && b.start.E0same && /^S \(Stir: 4 pears\) · round 1/.test(b.start.status) &&
      b.bg0.samples>=10 && b.bg0.fRel<1e-9 && b.bg0.pairsMin>0 && b.bg0.kindBad===0 && b.bg0.fBg>1e-3 &&
      b.on.kind===3 && b.on.fNow<1e-9 && b.on.fNext<1e-9 && b.on.fr===0.12 && /^S \(Stir: 4 pears on self-repulsion\)/.test(b.on.status) && b.back.kind===2 && b.back.fNow<1e-9 && b.back.fNext<1e-9 && b.back.fr===0.6 && /^S \(Stir: 4 pears\) · /.test(b.back.status) &&
      eq(b.S.methods,[1]) && b.S.extZero===0 && b.S.cfgB===0 && /^P done \(round 1 after S\).*S: pears ×4 \(Stir\)/.test(b.end.status) && !/on self-repulsion/.test(b.end.status) && b.end.det===3 && b.end.clear>=0.999 && b.end.reason==='equilibrium' && !b.end.ext && b.end.noMul && b.end.lit==='0' && Math.abs(b.end.E/b.E0-1)<0.02; }

  if(only.includes('laps')){ const L={rows:[]}; restore(); window.__stirCfg(pageDef); const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;
    fresh(()=>{ L.knot=unknot(+(env.S3_UNK||14)); }, 1, 2); ROD_CAP_MIN=40; ROD_CAP_PER_N=0; seeded(130, ()=>H.play()); runEnd(100000); L.p0={E:+normE().toFixed(3), runDet:_runDet}; window.__stirAutoPending=null;   // det 1, P оборван пределом шагов — узел запутан
    const probe=(cfg)=>{ if(cfg) window.__stirCfg(cfg); let q=null; seeded(131, ()=>{ window.__stirSet([1]); window.__knotStir(1); const w=D().sw; q={cfg:cfg||null, det:_runDet, N, laps:w? +(w.travel/N).toFixed(9) : null, vg:w? w.vg : null, maxSteps:w? w.maxSteps : null, status:status().slice(0,170)}; if(_stir) H.play(); }); window.__stirAutoPending=null; window.__stirCfg(pageDef); return q; };
    L.rows.push(probe(), probe({s2l:10, s2v:0.5}), probe({s2l:1}), probe({s2l:2, s2v:0.02}));
    ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; toRest(KN.trefoil.prep, 1, 5, 132); L.true1=probe(); L.true2=probe({s2l:7, s2v:0.5});   // настоящий узел: пол-обхода (SREP.lapsKnot, 5.09-exp; было — один), поле laps на него не действует
    restore(); out.laps=L; const R=L.rows, near=(a,b)=>Math.abs(a-b)<1e-6;
    checks.laps=L.knot.isUnknot && L.p0.runDet===1 && L.p0.E>1.05 && R.every(q=>q.det===1 && q.maxSteps===Math.round(q.laps*q.N/q.vg)+1) &&
      near(R[0].laps,STIRDBG.s2l.d) && STIRDBG.s2l.d===2 && R[0].vg===0.25 && new RegExp('lap 1/'+STIRDBG.s2l.d).test(R[0].status) && near(R[1].laps,10) && R[1].vg===0.5 && /lap 1\/10/.test(R[1].status) && near(R[2].laps,1) && R[2].vg===0.25 && !/ · lap /.test(R[2].status) && near(R[3].laps,2) && R[3].vg===0.02 && /lap 1\/2/.test(R[3].status) &&
      SREP.lapsKnot===0.5 && near(L.true1.laps,SREP.lapsKnot) && L.true1.vg===0.25 && L.true1.maxSteps===Math.round(SREP.lapsKnot*L.true1.N/0.25)+1 && near(L.true2.laps,SREP.lapsKnot) && L.true2.vg===0.5 && L.true2.maxSteps===Math.round(SREP.lapsKnot*L.true2.N/0.5)+1; }

  if(only.includes('exit')){ const X={}; restore(); window.__stirCfg(pageDefBg); SREP.shadow=false;   /* 5.09-exp: доля 0.12 — правило раунда с фоном (без фона — s2e, раздел eexit) */ const pr0=Object.assign({}, window.__probeCfg()); window.__probeCfg({on:false}); const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;   /* правило «тени» и пробы выключены: здесь проверяется правило по энергии */   // раунд груш на запутанном тривиальном узле кончается раньше своих обходов, как только узел развязался под силой (Ê < max(SREP.exitE, exitFrac·Ê до раунда)); правило требует внешней силы
    fresh(()=>{ X.knot=unknot(+(env.S3_UNK||14)); }, 1, 2); ROD_CAP_MIN=40; ROD_CAP_PER_N=0; seeded(140, ()=>H.play()); runEnd(100000); X.p0={E:+normE().toFixed(3), runDet:_runDet}; window.__stirAutoPending=null;   // det 1, P оборван пределом шагов — узел запутан
    ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1;
    seeded(141, ()=>{ window.__stirSet([1]); window.__knotStir(1); const w=D().sw; X.start={lit:D().lit, ext:D().ext, noMul:noMul(), kind:D().kind, maxSteps:w? w.maxSteps : null, thr:+Math.max(SREP.exitE, SREP.exitFrac*X.p0.E).toFixed(3), fr:w? w.exitFrac : null, status:status().slice(0,80)}; let k=0; while(_stir && k<400000){ window.__knotStir(20); k+=20; } });
    const sw=_dbgStir.sw; X.S={steps:sw.steps, loose:sw.loose, why:sw.why, methods:sw.methods, passes:sw.passes, probes:sw.probes, ES:+normE().toFixed(3)}; runEnd(200000);
    X.end={status:status().slice(0,170), E:+normE().toFixed(4), det:_detRobust(3), clear:clearNow(), lit:lits()}; window.__stirAutoPending=null; window.__probeCfg(pr0); restore(); SREP.shadow=srep0.shadow; out.exit=X;
    checks.exit=X.knot.isUnknot && X.p0.runDet===1 && X.p0.E>1.05 && eq(X.start.lit,[1]) && X.start.fr===0.12 && X.start.ext && X.start.noMul && X.start.kind===3 && /^S \(Stir: 4 pears on self-repulsion\) · round 1/.test(X.start.status) && X.S.loose===true && X.S.why==='energy' && eq(X.S.methods,[1]) && X.S.passes===pageDef.s2l && X.S.probes===0 && X.S.steps%20===0 && X.S.steps<0.2*X.start.maxSteps && X.S.ES<X.start.thr &&
      /S: pears ×4 on self-repulsion \(Stir\) loosened the knot \(\d+ steps\)/.test(X.end.status) && X.end.det===1 && X.end.clear>=0.999 && X.end.lit==='0'; }

  if(only.includes('shadow')){ const S={}; restore(); window.__stirCfg(pageDefBg);   /* 5.09-exp: с фоном (пометка «on self-repulsion», доля выхода по энергии — встроенная, её раздел обнуляет) */ const pr0=Object.assign({}, window.__probeCfg()); window.__probeCfg({on:false}); const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;   // 5.02-exp (идея владельца): раунд кончается, когда «тень» нити на плоскость не имеет самопересечений; у настоящего узла такой проекции нет (пробы выключены — проверяется правило «тени» под силой)
    const cross3=()=>{ const n=N; let cx=0,cy=0,cz=0; for(const v of verts){ cx+=v.x; cy+=v.y; cz+=v.z; } cx/=n; cy/=n; cz/=n; let a=0,b=0,d=0,e=0,f=0,g=0; for(const v of verts){ const x=v.x-cx, y=v.y-cy, z=v.z-cz; a+=x*x; b+=x*y; d+=x*z; e+=y*y; f+=y*z; g+=z*z; }
      const ei=jacobiEig([[a/n,b/n,d/n],[b/n,e/n,f/n],[d/n,f/n,g/n]]), o=[0,1,2].sort((i,j)=>ei.vals[j]-ei.vals[i]), res=[];   // независимый счёт пересечений проекции на три главные плоскости (как crossPlane в pdknot.js)
      for(const pl of [[0,1],[0,2],[1,2]]){ const u=ei.vecs[o[pl[0]]], w=ei.vecs[o[pl[1]]], X=[], Y=[]; for(const v of verts){ X.push(v.x*u[0]+v.y*u[1]+v.z*u[2]); Y.push(v.x*w[0]+v.y*w[1]+v.z*w[2]); } let k=0;
        for(let i=0;i<n;i++){ const i2=(i+1)%n, ax=X[i], ay=Y[i], bx=X[i2]-ax, by=Y[i2]-ay; for(let j=i+2;j<n;j++){ if(i===0 && j===n-1) continue; const j2=(j+1)%n, px=X[j], py=Y[j], dx=X[j2]-px, dy=Y[j2]-py, den=bx*dy-by*dx; if(Math.abs(den)<1e-14) continue; const s=((px-ax)*dy-(py-ay)*dx)/den, t=((px-ax)*by-(py-ay)*bx)/den; if(s>0 && s<1 && t>0 && t<1) k++; } } res.push(k); }
      return res; };
    toRest(KN.trefoil.prep, 1, 5, 210); S.trefoil={free:shadowFree(), cross:cross3()};
    seeded(211, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=1; while(_stir && k<100000){ window.__knotStir(20); k+=20; } }); S.trefoil.S={steps:_dbgStir.sw.steps, loose:_dbgStir.sw.loose, why:_dbgStir.sw.why}; runEnd(100000); window.__stirAutoPending=null;
    fresh(()=>{ S.knot=unknot(+(env.S3_UNK||14)); }, 1, 2); ROD_CAP_MIN=40; ROD_CAP_PER_N=0; seeded(212, ()=>H.play()); runEnd(100000); S.p0={E:+normE().toFixed(3), runDet:_runDet, free:shadowFree(), cross:cross3()}; window.__stirAutoPending=null; ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1;
    SREP.exitE=0; SREP.exitFrac=0;   // правило по энергии выключено: раунд может кончиться раньше срока только по «тени»
    seeded(213, ()=>{ window.__stirSet([1]); window.__knotStir(1); S.max=D().sw.maxSteps; let k=1; while(_stir && k<400000){ window.__knotStir(20); k+=20; } });
    { const sw=_dbgStir.sw; S.S={steps:sw.steps, loose:sw.loose, why:sw.why, free:shadowFree(), cross:cross3(), E:+normE().toFixed(3)}; } runEnd(200000); S.end={status:status().slice(0,170), E:+normE().toFixed(4), det:_detRobust(3), free:shadowFree()}; window.__stirAutoPending=null;
    window.__probeCfg(pr0); restore(); out.shadow=S;
    checks.shadow=S.trefoil.free===false && Math.min(...S.trefoil.cross)>=3 && S.trefoil.S.loose===false && S.trefoil.S.why==='' &&
      S.knot.isUnknot && S.p0.runDet===1 && S.p0.free===false && Math.min(...S.p0.cross)>0 && S.S.loose===true && S.S.why==='shadow' && S.S.steps%20===0 && S.S.steps<0.5*S.max && S.S.free===true && Math.min(...S.S.cross)===0 &&
      /S: pears ×4 on self-repulsion \(Stir\) untangled the knot \(\d+ steps\)/.test(S.end.status) && S.end.det===1 && S.end.free===true; }

  if(only.includes('norest')){ const R={}; restore(); window.__stirCfg(pageDef);   // 5.02-exp: раунд от формы, не дошедшей до покоя (Stop посреди набухания P), — порог «почти развязан» по доле Ê не действует (остаётся SREP.exitE): раунд идёт свой ход; раунд из покоя берёт Ê формы; Stop посреди второй попытки серии — Ê законченной попытки
    const one=(seed)=>{ fresh(()=>rknot(12, seed), 1, 6); seeded(12, ()=>H.play()); H.step(3); H.play(); const q={infl:+_inflate.toFixed(3), E:+normE().toFixed(2), det:_runDet};
      seeded(seed+1, ()=>{ H.el('stir').onclick(); window.__knotStir(1); q.E0=_sw? _sw.E0 : null; q.maxSteps=_sw? _sw.maxSteps : null; let k=1; while(_stir && k<200000){ window.__knotStir(20); k+=20; } });
      const sw=_dbgStir.sw; q.S={steps:sw.steps, loose:sw.loose}; runEnd(200000); q.end={status:status().slice(0,150), det:_detRobust(3), E:+normE().toFixed(3)}; window.__stirAutoPending=null; return q; };
    R.a=one(4242); R.b=one(4444);   // два узла (до 5.08-exp — по кнопке Stir 1 и Stir 2)
    toRest(KN.trefoil.prep, 1, 5, 160); { const e=normE(); seeded(161, ()=>{ window.__stirSet([1]); window.__knotStir(1); }); R.rest={E0:_sw? _sw.E0 : null, e, same:!!_sw && _sw.E0===e}; if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; }
    fresh(()=>rknot(12, 4242), 2, 6); seeded(162, ()=>H.play()); { let k=0; while(H.running() && _msRound<1 && k<200000){ H.step(5); k+=5; } H.step(3); const mid=H.running(); H.play(); const eRaw=normE(), w=_msWins.filter(q=>isFinite(q.E)); R.series={mid, wins:w.length, eRaw:+eRaw.toFixed(2), eWin:w.length? w[0].E : null};
      seeded(163, ()=>{ window.__stirSet([1]); window.__knotStir(1); }); R.series.E0=_sw? _sw.E0 : null; if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; }
    restore(); out.norest=R; const okOne=q=>q.det!==1 && q.E>20 && q.E0===0 && q.S.loose===false && q.S.steps>=q.maxSteps-1 && / done \(\d+ steps\)/.test(q.end.status) && q.end.det===q.det;
    checks.norest=okOne(R.a) && okOne(R.b) && R.rest.same && R.rest.E0>3.9 && R.series.mid && R.series.wins===1 && R.series.E0===R.series.eWin && R.series.eRaw>1.5*R.series.eWin; }

  // точка на верёвочке 2D вдали от колец пересечений — «взяли и отпустили, не сдвинув»
  const grabRope=()=>{ const scr=(q)=>({x:q.x*_v2.s+_v2.tx, y:q.y*_v2.s+_v2.ty}); let p=scr(smooth[0]); for(let i=0;i<smooth.length;i+=7){ const q=smooth[i]; if(crossAt(q)) continue; let far=true; for(const c of crossings) if(Math.hypot(c.x-q.x, c.y-q.y)<3*crossHitR(0)) far=false; if(far){ p=scr(q); break; } } H.pointer('pointerdown', p.x, p.y); H.pointer('pointerup', p.x, p.y); };
  // запутанный тривиальный узел с короткими раундами (P оборван пределом шагов cap) — для разделов об автоповторе
  const shortTangle=(seed, cap, unk)=>{ fresh(()=>unknot(unk||14), 1, 2); window.__stirCfg({s2v:2, s2l:1}); ROD_CAP_MIN=cap; ROD_CAP_PER_N=0; window.__stirAutoPending=null; seeded(seed, ()=>H.play()); runEnd(100000); return {E:+normE().toFixed(3), runDet:_runDet}; };

  if(only.includes('grab')){ const G={}; restore(); window.__stirCfg(pageDef); SREP.shadow=false; const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;   /* правило «тени» выключено: раздел об автомате раунда, раунды не должны кончаться раньше проверок */   // 5.02-exp: раунд, отменённый НЕ кнопкой Stop (взяли верёвочку в 2D и отпустили на месте; сбой ядра), не считается и сам не повторяется — как после Stop
    const snap=()=>({stir:!!_stir, running:H.running(), lit:lits(), noAuto:D().noAuto, round:D().round, ext:D().ext, noMul:noMul(), play:H.el('play').textContent, status:status().slice(0,80)});
    const afterP=()=>{ H.play(); runEnd(100000); const r={status:status().slice(0,60), pending:!!window.__stirAutoPending, round:D().round}; window.__stirAutoPending=null; return r; };
    G.A={p0:shortTangle(55, 40)}; seeded(56, ()=>{ H.el('stir').onclick(); window.__knotStir(30); }); G.A.mid=snap(); { const nc0=crossings.length; grabRope(); G.A.after=snap(); G.A.same=(crossings.length===nc0); } G.A.p=afterP();
    G.B={p0:shortTangle(57, 40)}; seeded(58, ()=>{ H.el('stir').onclick(); window.__knotStir(30); }); G.B.mid=snap();   // сбой ядра посреди раунда
    _rod.step=function(){ throw new Error('boom'); }; window.__knotStir(1); G.B.after=snap(); G.B.p=afterP();
    G.D={p0:shortTangle(61, 40)}; seeded(62, ()=>{ H.el('stir').onclick(); let k=0; while(_stir && k<100000){ window.__knotStir(1); k++; } }); runEnd(100000); G.D.r1={pending:!!window.__stirAutoPending, round:D().round, last:D().last, E:+normE().toFixed(3)};
    { const go=window.__stirAutoPending; window.__stirAutoPending=null; if(go){ seeded(63, ()=>go()); seeded(64, ()=>window.__knotStir(20)); G.D.mid=snap(); grabRope(); G.D.after=snap(); G.D.p=afterP(); } }
    ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; if(_stir) H.play(); if(H.running()) H.play();
    // 5.03-exp (второй круг разбора): отмена верёвочкой — та же, что кнопкой Stop: лучшая попытка законченной серии остаётся в зачёте следующей Physics, плашка не остаётся в виде «идёт счёт»; отмена раунда, не сделавшего ни шага, не плодит попытку-двойник
    const ser=(sd)=>{ fresh(()=>rknot(14, 777), 3, 4); seeded(sd, ()=>{ H.play(); runEnd(400000); }); const e=_msEnergies.filter(x=>isFinite(x) && x>0); return {status:status().slice(0,70), best:+(_msBest? _msBest.E : NaN).toFixed(4), n:e.length}; };   // best — рекорд серии по правилам страницы («липкий»), он и переносится
    const fin=()=>{ seeded(99, ()=>{ H.play(); runEnd(400000); }); const r={status:status().slice(0,80), energies:_msEnergies.map(x=>+x.toFixed(4)), shownE:+normE().toFixed(4), pending:!!window.__stirAutoPending}; window.__stirAutoPending=null; return r; };
    G.E={ser:ser(65)}; seeded(66, ()=>{ H.el('stir').onclick(); window.__knotStir(60); }); grabRope(); G.E.after=Object.assign(snap(), {pillRun:H.el('statusPill').classList.contains('run')}); G.E.end=fin();
    G.F={ser:ser(67)}; window.__noWorkers=false; seeded(68, ()=>H.el('stir').onclick()); G.F.first={mode:_stir&&_stir.mode, pillRun:H.el('statusPill').classList.contains('run')}; grabRope(); window.__noWorkers=true; G.F.after=Object.assign(snap(), {pillRun:H.el('statusPill').classList.contains('run')}); G.F.end=fin();   // первый кадр раунда (груш ещё нет): форма не сдвинута — одна попытка, без двойника
    G.G={ser:ser(69)}; seeded(70, ()=>H.el('stir').onclick()); H.play(); G.G.after=snap(); G.G.end=fin();   // Stop сразу после нажатия (ни одного шага раунда) — то же
    restore(); out.grab=G;
    checks.grab=G.A.p0.runDet===1 && G.A.p0.E>1.05 && G.A.mid.stir && G.A.mid.lit==='1' && G.A.mid.round===1 && G.A.same && !G.A.after.stir && !G.A.after.running && G.A.after.lit==='0' && G.A.after.noAuto===true && G.A.after.round===0 && !G.A.after.ext && G.A.after.noMul && G.A.after.play==='Physics' && /^S cancelled/.test(G.A.after.status) && !G.A.p.pending && /^P done · /.test(G.A.p.status) &&
      G.B.mid.stir && G.B.mid.lit==='1' && !G.B.after.stir && G.B.after.lit==='0' && G.B.after.noAuto===true && G.B.after.round===0 && /S stopped: physics engine error \(boom\)/.test(G.B.after.status) && !G.B.p.pending &&
      G.D.r1.pending && G.D.r1.round===1 && eq(G.D.r1.last,[1]) && !!G.D.mid && G.D.mid.stir && G.D.mid.lit==='1' && G.D.mid.round===2 && G.D.after.noAuto===true && G.D.after.round===1 && !G.D.after.stir && !G.D.p.pending &&
      G.E.ser.n===3 && /^S cancelled/.test(G.E.after.status) && !G.E.after.stir && !G.E.after.running && G.E.after.pillRun===false && /^P done · Min: /.test(G.E.end.status) && G.E.end.energies.length===2 && G.E.end.energies[0]===G.E.ser.best && G.E.end.shownE<=G.E.ser.best*(1+1e-9) && !G.E.end.pending &&
      G.F.first.mode==='remap?' && G.F.first.pillRun===true && /^S cancelled/.test(G.F.after.status) && G.F.after.pillRun===false && G.F.after.play==='Physics' && G.F.end.energies.length<=1 && Math.abs(G.F.end.shownE/G.F.ser.best-1)<1e-6 && /^P done · Min: [^,(]+ \(1: [^,)]+\)/.test(G.F.end.status) && !G.F.end.pending &&
      /^S cancelled/.test(G.G.after.status) && G.G.end.energies.length<=1 && Math.abs(G.G.end.shownE/G.G.ser.best-1)<1e-6 && /^P done · Min: [^,(]+ \(1: [^,)]+\)/.test(G.G.end.status); }

  if(only.includes('autocap')){ const A={rounds:[]}; restore(); window.__stirCfg(pageDef); SREP.shadow=false; const cap1=8; SREP.rounds1=cap1;   /* 5.25-exp: предел det 1 — 24 раунда, а этот узел кольцом кончает раньше (17-й раунд): механизм предела проверяется на сниженном SREP.rounds1 = 8 (возвращается в конце раздела); сам предел страницы — раздел cfg (rounds1 = 24) и правило в auto2 */ const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;   // 5.02-exp: предел автоповтора (SREP.rounds раундов подряд) считается от последнего НАЖАТИЯ: новое нажатие после исчерпанной цепочки получает свои раунды
    A.p0=shortTangle(71, 12); window.__stirCfg({s2e:1});   // 5.09-exp: раундов в цепочке 8 (было 3) — раунды короче (energy exit 1: раунд кончается на первой же проверке, где Ê ниже Ê старта), чтобы узел не распутался раньше предела: раздел о счёте раундов, а не о распутывании (с раундами в обход узел распутывался ровно на 8-м)
    const toEnd=(how)=>{ const lit=D().lit; let k=0; while(_stir && k<100000){ window.__knotStir(1); k++; } runEnd(100000); A.rounds.push({how, lit, E:+normE().toFixed(2), round:D().round, pending:!!window.__stirAutoPending}); };
    const autoGo=()=>{ const go=window.__stirAutoPending; window.__stirAutoPending=null; if(!go) return false; go(); return !!_stir; };
    seeded(72, ()=>{ H.el('stir').onclick(); toEnd('click 1'); while(autoGo() && A.rounds.length<cap1) toEnd('auto'); A.n1=A.rounds.length;
      H.el('stir').onclick(); toEnd('click 2'); while(autoGo() && A.rounds.length<2*cap1) toEnd('auto'); });
    SREP.rounds1=srep0.rounds1; ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; if(_stir) H.play(); if(H.running()) H.play(); restore(); out.autocap=A; const r=A.rounds, n1=A.n1;
    checks.autocap=A.p0.runDet===1 && n1===cap1 && r.slice(0,n1).every((q,i)=>eq(q.lit,[1]) && q.round===i+1 && q.E>1.05 && q.pending===(i<n1-1)) &&
      r.length>n1 && r.length<=2*cap1 && r.slice(n1).every((q,i)=>eq(q.lit,[1]) && q.round===n1+i+1) && (r[n1].E<=1.05 || (r[n1].pending && r.length>=n1+2)); }

  if(only.includes('replan')){ window.__probeCfg({on:false});   // 5.06-exp: раздел сверяет длину раунда до шага — пробы Physics здесь выключены
    const P={}; restore(); window.__stirCfg(pageDef); const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N, e0=SREP.exitE, f0=SREP.exitFrac;   // 5.02-exp: обходы и скорость, сменённые посреди раунда, меняют его длину; 5.03-exp: уже пройденный ПУТЬ остаётся, остаток — по новым значениям
    const tangle=(seed)=>{ fresh(()=>unknot(14), 1, 2); ROD_CAP_MIN=40; ROD_CAP_PER_N=0; window.__stirAutoPending=null; seeded(seed, ()=>H.play()); runEnd(100000); };
    SREP.exitE=0; SREP.exitFrac=0; SREP.shadow=false;   // ранний выход выключен (оба правила): меряется только счёт хода; 5.09-exp: раунды здесь — с фоном (как в 5.08-exp): без фона долю выхода задаёт поле energy exit, а его не выключить (наименьшее 0.05 — до этой доли запутанный узел доходит за 300 шагов)
    tangle(170); window.__stirCfg({s2l:4, s2v:0.5, s2b:1}); seeded(171, ()=>{ window.__stirSet([1]); window.__knotStir(200); });
    { const w=D().sw; P.laps={N, det:_runDet, max0:w.maxSteps, i:w.i, gone:w.gone, travel:w.travel}; window.__stirCfg({s2l:1}); const v=D().sw; P.laps.max1=v.maxSteps; P.laps.travel1=v.travel; P.laps.gone1=v.gone; P.laps.status=status().slice(0,80);
      let k=0; while(_stir && k<100000){ window.__knotStir(1); k++; } P.laps.steps=_dbgStir.sw.steps; } if(H.running()) H.play(); window.__stirAutoPending=null;
    tangle(172); window.__stirCfg({s2l:2, s2v:0.5, s2b:1}); seeded(173, ()=>{ window.__stirSet([1]); window.__knotStir(100); });
    { const w=D().sw; P.speed={N, max0:w.maxSteps, vg0:w.vg, i:w.i}; window.__stirCfg({s2v:2}); const v=D().sw; P.speed.max1=v.maxSteps; P.speed.vg1=v.vg;
      let k=0; while(_stir && k<100000){ window.__knotStir(1); k++; } P.speed.steps=_dbgStir.sw.steps; P.speed.lapsSum=_dbgStir.sw.laps; } if(H.running()) H.play();
    SREP.exitE=e0; SREP.exitFrac=f0; SREP.shadow=srep0.shadow; ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; window.__stirAutoPending=null; restore(); window.__probeCfg({on:true}); out.replan=P; const L=P.laps, S=P.speed;
    checks.replan=L.det===1 && L.max0===Math.round(4*L.N/0.5)+1 && L.i===200 && Math.abs(L.travel1-L.N)<1e-9 && Math.abs(L.gone1-L.gone)<1e-9 && L.gone>0 && L.max1===200+Math.round((L.travel1-L.gone1)/0.5)+1 && L.max1<L.max0/3 && (L.steps===L.max1 || L.steps===L.max1-1) && !/lap \d+\/4/.test(L.status) &&
      S.max0===Math.round(2*S.N/0.5)+1 && S.vg0===0.5 && S.i===100 && S.vg1===2 && S.max1===100+Math.round((2*S.N-50)/2)+1 && (S.steps===S.max1 || S.steps===S.max1-1) && Math.abs(S.lapsSum-2)<0.05; }

  if(only.includes('pairs')){ const Q={cases:[]}; restore();   // 5.02-exp: список пар груш полон НА КАЖДОМ шаге, и между сборками тоже — узкие груши (ширина 0.01), зона Z = 3: сила страницы против полного перебора пар 240 шагов подряд
    const one=(name, cfg, bg)=>{ toRest(KN.rand30.prep, 1, 3, 180); window.__stirCfg(pageDef); window.__stirCfg(cfg); const q={name, N, bad:0, relMax:0, steps:0};
      seeded(181, ()=>{ window.__stirSet([1]); window.__knotStir(1); for(let k=0;k<240 && _stir;k++){ const e=relDiff(_rodExt, brute(bg).F); if(e>q.relMax) q.relMax=e; if(!(e<=1e-9)) q.bad++; q.steps++; window.__knotStir(1); } });
      if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; Q.cases.push(q); };
    one('bg 1, Z 3, w 0.01', {s2b:1, s2z:3, s2w:0.01, s2v:0.25, s2n:4}, true); one('bg 0, Z 3, w 0.01', {s2b:0, s2z:3, s2w:0.01, s2v:0.25, s2n:4}, false); one('bg 1, Z 3, w 0.01, 8 pears, v 0.5', {s2b:1, s2z:3, s2w:0.01, s2v:0.5, s2n:8}, true);   // 5.09-exp: фон — явно (умолчание страницы — без фона)
    restore(); out.pairs=Q; checks.pairs=Q.cases.length===3 && Q.cases.every(q=>q.N>500 && q.steps===240 && q.bad===0 && q.relMax<1e-9); }

  if(only.includes('thicknow')){ const T={}; restore(); window.__stirCfg(pageDefBg); toRest(KN.trefoil.prep, 1, 4, 200);   /* 5.09-exp: сила с фоном (brute(true)) — фон явно */   // 5.02-exp: смена Thick. посреди раунда — сила следующего шага сразу по новой толщине
    seeded(201, ()=>{ window.__stirSet([1]); window.__knotStir(40); }); T.before=relDiff(_rodExt, brute(true).F);
    H.setSlider('thick', 6); T.after=relDiff(_rodExt, brute(true).F); window.__knotStir(1); T.next=relDiff(_rodExt, brute(true).F);
    H.setSlider('thick', 3); T.after2=relDiff(_rodExt, brute(true).F);
    window.__stirCfg({s2b:0}); T.nobg=relDiff(_rodExt, brute(false).F); H.setSlider('thick', 5); T.nobgThick=relDiff(_rodExt, brute(false).F); window.__knotStir(1); T.nobgNext=relDiff(_rodExt, brute(false).F);   // 5.09-exp: то же без фона (умолчание)
    if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; restore(); out.thicknow=T;
    checks.thicknow=T.before<1e-9 && T.after<1e-9 && T.next<1e-9 && T.after2<1e-9 && T.nobg<1e-9 && T.nobgThick<1e-9 && T.nobgNext<1e-9; }

  if(only.includes('overp')){ const V={}; restore(); window.__stirCfg(pageDef);   // 5.03-exp: кнопка Stir нажата, пока идёт P (слова владельца: «эффекты Stir накладываются поверх основной физики»): раунд стартует с формы идущей попытки; отпустили — физика идёт дальше до покоя
    fresh(KN.figure8.prep, 3, 5); seeded(191, ()=>H.play()); H.step(8); const inv0=lab.knotInvariant(flat(verts)), x0=flat(verts);
    V.during={running:H.running(), hid:hid(), lit:lits(), infl:+_inflate.toFixed(4), K:_msK, status:status().slice(0,40)};
    seeded(192, ()=>H.el('stir').onclick());
    { const x1=flat(verts); let dm=0; for(let i=0;i<x0.length;i++) dm=Math.max(dm, Math.abs(x1[i]-x0[i])); V.click={stir:!!_stir, running:H.running(), lit:D().lit, btn:lits(), hid:hid(), round:D().round, movedL0:dm/L0, play:H.el('play').textContent, status:status().slice(0,60), E0:_sw? _sw.E0 : null, K:_msK}; }
    window.__knotStir(60); V.mid={stir:!!_stir, driven:!!(_rodInfo && _rodInfo.driven), ext:D().ext, i:D().sw? D().sw.i : -1, lit:D().lit, noMul:noMul()};
    H.el('stir').onclick();   // отпущена: эффекты сняты
    V.rel={stir:!!_stir, running:H.running(), lit:lits(), hid:hid(), ext:D().ext, noMul:noMul(), status:status().slice(0,60)}; H.step(1); V.rel.driven=!!(_rodInfo && _rodInfo.driven); runEnd(200000);
    const inv1=lab.knotInvariant(flat(verts)); V.end={status:status().slice(0,190), det:_detRobust(3), invOk:inv1.ok && lab.sameKnotInvariant(inv0, inv1), clear:clearNow(), reason:window.__knotRod().endReason, hid:hid(), lit:lits(), pending:!!window.__stirAutoPending};
    // раунд начат поверх идущей серии попыток и тут же отменён кнопкой Stop: лучшая из законченных попыток остаётся в зачёте следующей Physics (разбор 5.03)
    { fresh(()=>rknot(14, 777), 5, 4); seeded(193, ()=>{ H.play(); let k=0; while(H.running() && !(_msRound===2 && stepCounter>=10) && k<400000){ H.step(5); k+=5; } });
      const done0=_msEnergies.filter(e=>isFinite(e) && e>0), best0=_msBest? _msBest.E : NaN;   /* рекорд серии по правилам страницы («липкий») */ V.ser={running:H.running(), round:_msRound, K:_msK, done:done0.map(e=>+e.toFixed(4)), best:+best0.toFixed(4)};
      seeded(194, ()=>H.el('stir').onclick()); window.__knotStir(60); H.play();   // Stop посреди раунда — отмена
      V.canc={stir:!!_stir, running:H.running(), status:status().slice(0,60), play:H.el('play').textContent, round:D().round, noAuto:D().noAuto, pillRun:H.el('statusPill').classList.contains('run')};
      H.play(); runEnd(400000);
      V.after={status:status().slice(0,120), energies:_msEnergies.map(e=>+e.toFixed(4)), shownE:+normE().toFixed(4), pending:!!window.__stirAutoPending, det:[knotDet, _detRobust(3)], clear:clearNow()}; }
    restore(); out.overp=V;
    checks.overp=V.ser.running && V.ser.round===2 && V.ser.K===5 && V.ser.done.length===2 && V.ser.best>4 &&
      !V.canc.stir && !V.canc.running && /^S cancelled · Physics runs P from this shape/.test(V.canc.status) && V.canc.play==='Physics' && V.canc.round===0 && V.canc.noAuto && V.canc.pillRun===false &&
      /^P done · Min: /.test(V.after.status) && V.after.energies.length===2 && V.after.energies[0]===V.ser.best && V.after.shownE<=V.ser.best*(1+1e-9) && !V.after.pending && V.after.det[0]===V.after.det[1] && V.after.clear>=0.999 &&
      V.during.running && V.during.hid==='0' && V.during.lit==='0' && V.during.K===3 && /^P \(Physics\) · try 1\/3/.test(V.during.status) &&
      V.click.stir && V.click.running && eq(V.click.lit,[1]) && V.click.btn==='1' && V.click.hid==='0' && V.click.round===1 && V.click.movedL0<1e-9 && V.click.play==='Stop' && /^S \(Stir: /.test(V.click.status) && V.click.E0===0 &&   // раунд не из покоя и законченных попыток нет — правило «почти развязан» действует только абсолютным порогом
      V.mid.stir && V.mid.driven && V.mid.ext && V.mid.i===60 && eq(V.mid.lit,[1]) && V.mid.noMul &&
      !V.rel.stir && V.rel.running && V.rel.lit==='0' && V.rel.hid==='0' && !V.rel.ext && V.rel.noMul && !V.rel.driven && /^P \(Physics\) · round 1 after S/.test(V.rel.status) &&
      /^P done \(round 1 after S\).*S: pears ×4 \(Stir\) released \(60 steps\)/.test(V.end.status) && V.end.det===5 && V.end.invOk && V.end.clear>=0.999 && V.end.reason==='equilibrium' && V.end.hid==='0' && V.end.lit==='0' && !V.end.pending; }

  if(only.includes('status2')){ const T={};   // 5.03-exp: строка статуса в две части — полный текст остаётся в #status, на экране слова отдельно, числа отдельно, каждое в ячейке постоянной ширины; ячейка фазы — последней
    const sp=t=>{ setStatus(t); const v=window.__statusView(); return {text:v.text, cells:v.cells.map(c=>(c.l? c.l+' ' : '')+c.v+(c.u? ' '+c.u : '')), w:v.cells.map(c=>c.w), k:v.cells.map(c=>c.k).join(','), full:H.dbg().status===t, ch:+v.cells.reduce((a,c)=>a+(c.l? c.l.length+0.7 : 0)+c.w+(c.u? c.u.length+0.7 : 0), 0).toFixed(1)}; };   // ch — ширина строки чисел в знаках
    T.p=sp('P (Physics) · try 2/5 · 37% · straightening, step 1234 · E 12.3 · min 11.9 · motion 0.012 edge/step');
    T.sw=sp('P (Physics) · round 1 after S · 4% · swelling 61% · E 1.23e+3 · min — · motion <0.001 edge/step · thread at 61% of the set thickness');
    T.par=sp('P (Physics) · tries 2/5 done, 3 running · 41% · straightening, step 300 · E 9.87 · min 9.80 · motion 0.004 edge/step');
    T.s=sp('S (Stir: 4 pears on self-repulsion) · round 2 · lap 3/40 · 12% · E 45.2 · ⚠ force off (the engine backed it off after rejected steps)');
    T.fin=sp('P done (round 1 after S) · Min: 1.00 (1: 1.00) · S: pears ×4 on self-repulsion (Stir) loosened the knot (69440 steps)');
    T.stop=sp('P (Physics) · round 1 after S · try 2/2 · 56% · straightening, step 277 · E 4.52 · min 4.52 · S: pears ×6 (Stir) done (2631 steps) · stopped');
    T.idle=sp('knot built — press ▶ Physics');
    T.big=sp('P (Physics) · 2% · swelling 12% · E 2.61e+5 · min 1.23e+6 · motion 0.300 edge/step');   // разбор 5.03: числа от ста тысяч пишутся в те же пять знаков
    T.e5=sp('P (Physics) · 9% · straightening, step 7 · E 9.65e+4 · min 9.99e+4 · motion 0.300 edge/step');
    T.laps=sp('S (Stir: 8 pears on self-repulsion) · round 1 · lap 100/200 · 50% · E 45.2');   // ширина ячейки обхода — по числу запланированных обходов
    T.idleS=sp('S (Stir: 4 pears on self-repulsion) · round 1 · pears idle · lap 2/40 · 3% · E 9.10');
    T.probeS=sp('S (Stir: 4 pears on self-repulsion) · round 1 · Physics probe · lap 2/40 · 3% · E 9.10');
    fresh(KN.trefoil.prep, 1, 5); seeded(201, ()=>H.play()); H.step(3); setStatus(runStatus()); { const v=window.__statusView(); T.live={text:v.text, k:v.cells.map(c=>c.k).join(','), full:H.dbg().status}; } H.play();
    out.status2=T;
    checks.status2=[T.p,T.sw,T.par,T.s,T.fin,T.stop,T.idle,T.idleS,T.probeS].every(q=>q.full) &&
      T.p.text==='P (Physics) · try 2/5' && eq(T.p.cells,['37%','E 12.3','min 11.9','motion 0.012','straightening, step 1234']) && T.p.k==='pct,E,min,mo,ph' &&
      T.sw.text==='P (Physics) · round 1 after S · thread at 61% of the set thickness' && eq(T.sw.cells,['4%','E 1230','min —','motion <0.001','swelling 61%']) &&
      T.par.text==='P (Physics)' && eq(T.par.cells,['tries 2/5','run 3','41%','E 9.87','min 9.80','motion 0.004','straightening, step 300']) &&
      T.s.text==='S (Stir: 4 pears on self-repulsion) · round 2 · ⚠ force off (the engine backed it off after rejected steps)' && eq(T.s.cells,['lap 3/40','12%','E 45.2']) &&
      T.fin.cells.length===0 && T.fin.text==='P done (round 1 after S) · Min: 1.00 (1: 1.00) · S: pears ×4 on self-repulsion (Stir) loosened the knot (69440 steps)' &&
      T.stop.text==='P (Physics) · round 1 after S · try 2/2 · stopped · S: pears ×6 (Stir) done (2631 steps)' && eq(T.stop.cells,['56%','E 4.52','min 4.52','straightening, step 277']) &&
      T.idle.cells.length===0 && T.idle.text==='knot built — press ▶ Physics' && [T.p,T.sw,T.par,T.s,T.stop].every(q=>q.w.every(w=>w>=2 && w<=7)) &&
      eq(T.big.cells,['2%','E 2.6e5','min 1.2e6','motion 0.300','swelling 12%']) && eq(T.e5.cells,['9%','E 96500','min 99900','motion 0.300','straightening, step 7']) && eq(T.big.w, T.e5.w) &&
      eq(T.laps.cells,['lap 100/200','50%','E 45.2']) && T.laps.w[0]===7 && T.s.w[0]===5 && T.laps.text==='S (Stir: 8 pears on self-repulsion) · round 1' &&
      T.idleS.text==='S (Stir: 4 pears on self-repulsion) · round 1 · pears idle' && eq(T.idleS.cells,['lap 2/40','3%','E 9.10']) && T.probeS.text==='S (Stir: 4 pears on self-repulsion) · round 1 · Physics probe' && eq(T.probeS.cells,['lap 2/40','3%','E 9.10']) &&
      T.par.ch<=74 && T.p.ch<=58 &&   // строка чисел параллельной серии — не шире 74 знаков (одна строка при окне 1280 px)
      /^P \(Physics\)/.test(T.live.text) && /^pct,E,min,mo,ph$/.test(T.live.k) && /^P \(Physics\) · \d+% · (swelling \d+%|straightening, step \d+) · E /.test(T.live.full); }

  const torus=(p, q, M)=>{ const pts=[]; for(let i=0;i<M;i++){ const t=2*Math.PI*i/M, r=2+Math.cos(q*t); pts.push({x:r*Math.cos(p*t), y:r*Math.sin(p*t), z:Math.sin(q*t)}); } return pts; };
  const build3D=(pts)=>{ const M=pts.length, cum=[0]; for(let i=1;i<=M;i++){ const a=pts[i-1], b=pts[i%M]; cum.push(cum[i-1]+Math.hypot(b.x-a.x, b.y-a.y)); } const tot=cum[M];
      const at=(f)=>{ f=((f%1)+1)%1; const s=f*tot; let lo=0, hi=M; while(lo<hi){ const m=(lo+hi)>>1; if(cum[m+1]<=s) lo=m+1; else hi=m; } const i=Math.min(M-1, lo), a=pts[i], b=pts[(i+1)%M], seg=cum[i+1]-cum[i], u=seg>0? (s-cum[i])/seg : 0; return a.z+(b.z-a.z)*u; };
      raw=fitToCanvas(pts.map(q=>({x:q.x, y:q.y})), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, false);
      for(const c of crossings){ c.over=(at(c.sA/totalLen2D)>at(c.sB/totalLen2D))? 'A' : 'B'; c.pending=false; } updateCrossInfo(); updateKnotType(); return {nc:crossings.length, det:knotDet, isUnknot}; };   // торический T(p, q) по высоте z (нужен разделам nogain и auto2)
  if(only.includes('nogain')){ const G={}; restore(); window.__stirCfg(pageDef); window.__stirCfg({s2l:1});   // 5.03-exp: раунд, после которого узел вернулся к прежней энергии покоя, ничего не изменил — автоповтора нет, в статусе «Stir changed nothing». Узел — торический T(3,5): det 1 (страница считает его «возможно тривиальным»), но он НЕ тривиален. Обходов здесь 1 — тест короче
    fresh(()=>{ G.knot=build3D(torus(3, 5, 900)); }, 2, 5); seeded(211, ()=>H.play()); runEnd(200000); G.p0={E:+normE().toFixed(5), runDet:_runDet, status:status().slice(0,90)}; window.__stirAutoPending=null;
    const inv0=lab.knotInvariant(flat(verts));
    seeded(212, ()=>{ H.el('stir').onclick(); G.start={lit:D().lit, max:D().sw? D().sw.maxSteps : null, status:status().slice(0,80)}; let k=0; while(_stir && k<200000){ window.__knotStir(50); k+=50; } });
    G.S={steps:_dbgStir.sw.steps, loose:_dbgStir.sw.loose, released:_dbgStir.sw.released}; runEnd(200000); const inv1=lab.knotInvariant(flat(verts));
    G.end={status:status().slice(0,220), E:+normE().toFixed(5), same:stirSame(), pending:!!window.__stirAutoPending, run:_stirRun, noAuto:D().noAuto, fails:D().fails, lower:D().lower, det:_detRobust(3), invOk:inv1.ok && lab.sameKnotInvariant(inv0, inv1), reason:window.__knotRod().endReason};   // 5.09-exp: «ничего не изменил» — неудача (fails 1), а не запрет: узлу с det 1 следующий раунд сам (до двух неудач подряд — раздел auto2)
    { const na=_stirNoAuto; SREP.same=0; _stirNoAuto=false; G.off={same:stirSame(), next:stirAutoNext()}; SREP.same=srep0.same; _stirNoAuto=na; }   // порог 0 — правило выключено: автоповтор был бы назначен
    // 5.09-exp: автоповторы идут, пока неудач подряд меньше двух (раунд, нашедший покой ниже, обнуляет счёт); цепочка кончается правилом — и обычная Physics её не возобновляет (разбор 5.03)
    G.chain=[]; seeded(215, ()=>{ let go=window.__stirAutoPending; window.__stirAutoPending=null; while(go && G.chain.length<8){ go(); const lit=D().lit, round=D().round; let k=0; while(_stir && k<200000){ window.__knotStir(50); k+=50; } runEnd(200000);
      G.chain.push({lit, round, run:D().run, fails:D().fails, lower:D().lower, E:+normE().toFixed(5), pending:!!window.__stirAutoPending, note:status().replace(/^.* · S: /, 'S: ').slice(0,140)}); go=window.__stirAutoPending; window.__stirAutoPending=null; } });
    G.chainEnd={noAuto:D().noAuto, fails:D().fails, run:D().run};
    H.play(); runEnd(200000); G.phys1={status:status().slice(0,110), pending:!!window.__stirAutoPending, stir:!!_stir};
    H.setSlider('thick', 4); H.play(); runEnd(200000); G.phys2={status:status().slice(0,110), E:+normE().toFixed(4), pending:!!window.__stirAutoPending, stir:!!_stir, noAuto:D().noAuto, same:stirSame()}; window.__stirAutoPending=null; H.setSlider('thick', 5);
    // настоящий узел (det 3): автоповтора у него нет и так, а пометка та же
    toRest(KN.trefoil.prep, 1, 5, 213); seeded(214, ()=>{ H.el('stir').onclick();
      let k=0; while(_stir && k<100000){ window.__knotStir(50); k+=50; } }); runEnd(100000); G.tre={status:status().slice(0,200), same:stirSame(), pending:!!window.__stirAutoPending, fails:D().fails, lower:D().lower};
    restore(); out.nogain=G;
    checks.nogain=G.knot.nc===10 && G.knot.det===1 && G.knot.isUnknot && G.p0.runDet===1 && G.p0.E>8 && /local minimum \(not a circle\)/.test(G.p0.status) && eq(G.start.lit,[1]) && G.S.steps>1000 && !G.S.loose && !G.S.released &&
      /^P done \(round 1 after S\).*\(Stir\) done \(\d+ steps( \+ \d+ of Physics in \d+ probes?)?\) · Stir changed nothing$/.test(G.end.status) && Math.abs(G.end.E/G.p0.E-1)<1e-3 && G.end.same && G.end.pending && G.end.fails===1 && G.end.lower===false && G.end.run===1 && !G.end.noAuto && G.end.det===1 && G.end.invOk && G.end.reason==='equilibrium' &&
      G.chain.length>=1 && G.chain.every((q,i)=>eq(q.lit,[1]) && q.round===i+2 && q.run===i+2 && q.pending===(i<G.chain.length-1) && (q.lower? (q.fails===0 && / · lower minimum: Ê /.test(q.note)) : (q.fails===(i? (G.chain[i-1].lower? 1 : G.chain[i-1].fails+1) : 2) && / · (Stir changed nothing|no lower minimum found)$/.test(q.note)))) &&
      (G.chainEnd.fails===srep0.dry1 || G.chainEnd.run===srep0.rounds1 || G.chain[G.chain.length-1].E<=1.05) && G.chainEnd.noAuto &&
      !G.off.same && G.off.next===true && !G.phys1.pending && !G.phys1.stir && /^P done/.test(G.phys1.status) && !G.phys2.pending && !G.phys2.stir && G.phys2.noAuto && !G.phys2.same && Math.abs(G.phys2.E/G.end.E-1)>1e-3 && /^P done/.test(G.phys2.status) &&
      / · Stir changed nothing$/.test(G.tre.status) && G.tre.same && G.tre.pending && G.tre.fails===1 && G.tre.lower===false; }   // 5.09-exp: и у настоящего узла первая неудача — ещё не конец цепочки (следующий раунд идёт с другой раскладкой груш); конец — две подряд

  if(only.includes('flip')){ const F={}; restore(); window.__stirCfg(pageDef);   // 5.03-exp (разбор): узел с несколькими формами покоя почти равной энергии (14 пересечений, det 13). Раунд переводит нить из одной формы в другую — энергия та же до сотых долей процента и на экране те же цифры, а форма другая: это НЕ «Stir changed nothing»
    const sdiff=(a, b)=>{ let m=0; for(let i=0;i<a.length;i++) m=Math.max(m, Math.abs(a[i]-b[i])); return m/a.R; };
    seeded(2002, ()=>{ fresh(()=>rknot(14, 777), 1, 4); H.play(); runEnd(400000); F.p0={E:normE(), shown:fmtE(normE()), status:status().slice(0,60), det:[knotDet, _detRobust(3)]}; F.sig0=shapeSig();
      H.el('stir').onclick(); F.fromRest=isFinite(_stirE0); let k=0; while(_stir && k<200000){ window.__knotStir(50); k+=50; } runEnd(400000); });
    const st=status(); F.end={Etry:_lastTryE, shown:fmtE(_lastTryE), dEpct:+(100*(_lastTryE/F.p0.E-1)).toFixed(4), shapeDiffR:+(100*sdiff(F.sig0, _lastTrySig)).toFixed(2), same:stirSame(), note:/changed nothing|untangled already/.test(st), status:st.slice(0,170), det:_detRobust(3)};
    F.pre=Math.abs(F.end.dEpct)<100*SREP.same && F.end.shown===F.p0.shown && F.end.shapeDiffR>2;   // случай действительно тот: энергия и показ те же, форма другая
    delete F.sig0; restore(); out.flip=F;
    checks.flip=F.fromRest && F.p0.det[0]===13 && F.end.det===13 && (F.pre || +process.version.slice(1).split('.')[0]!==22) &&   // на другой версии Node траектория может дать другой исход — тогда проверяется только общее правило
      (F.end.note? (F.end.same && F.end.shown===F.p0.shown && F.end.shapeDiffR<100*SREP.sameX) : !F.end.same) && (!F.pre || (!F.end.same && !F.end.note)); }

  if(only.includes('probe')){ const P={}; const lk0=srep0.lapsKnot; srep0.lapsKnot=1;   /* 5.09-exp: настоящему узлу раунд теперь пол-обхода (SREP.lapsKnot = 0.5), а части B, C, G, H этого раздела мерят пробы на раунде настоящего узла в ОДИН обход (число проб, шаги, длина раунда — как до 5.09); правило длины раунда сверяет раздел laps. restore() берёт значение из srep0 — на время раздела там 1, в конце раздела возвращается */ restore(); window.__stirCfg(pageDefBg);   /* 5.09-exp: пробы Physics — только при фоне (background = 1): все части раздела ставят фон явно (pageDefBg); без фона — раздел probebg */ const pr0=Object.assign({}, window.__probeCfg()), c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N;   // 5.06-exp: пробы Physics внутри раунда груш (слова владельца: «Stir 2 нужно применять вместе с основным алгоритмом Physics»)
    const stepRound=(max, each)=>{ let k=0; while(_stir && k<max){ window.__knotStir(1); k++; if(each) each(k); } return k; };
    // (A) тривиальный запутанный узел (P оборвана пределом шагов — не распутан): первая же проба доводит до кольца — раунд кончается «untangled by Physics»
    fresh(()=>{ P.knot=unknot(+(env.S3_UNK||14)); }, 1, 2); ROD_CAP_MIN=40; ROD_CAP_PER_N=0; seeded(712, ()=>H.play()); runEnd(100000); ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; window.__stirAutoPending=null;
    P.a0={E:+normE().toFixed(3), free:shadowFree(), X:shadowCount(), runDet:_runDet};
    SREP.exitE=0; SREP.exitFrac=0; window.__probeCfg({on:true, minGap:40, chk:10, off:30, goX:1e9, goFall:0, x0:'first', drop:0.8});
    { let inProbe=0, extInProbe=0, mulInProbe=0, pearMoved=0, doneMoved=0, iMoved=0, lit='', pc=null, dn=null, wi=-1, extBefore=0, maxSteps=0;
      seeded(713, ()=>{ window.__stirSet([1]); window.__knotStir(1); maxSteps=D().sw.maxSteps; stepRound(200000, ()=>{ const W=_sw; if(!W) return;
        if(W.pb){ inProbe++; if(_rodExt) extInProbe++; if(!noMul()) mulInProbe++; if(pc){ if(W.pears.some((q,i)=>q.c!==pc[i])) pearMoved++; if(W.done.some((d,i)=>d!==dn[i])) doneMoved++; if(W.i!==wi) iMoved++; } else { pc=W.pears.map(q=>q.c); dn=W.done.slice(); wi=W.i; } if(!lit) lit=status().slice(0,90); }
        else { if(_rodExt) extBefore++; pc=null; } }); });
      const sw=_dbgStir.sw; P.A={steps:sw.steps, max:maxSteps, loose:sw.loose, why:sw.why, probes:sw.probes, probeSteps:sw.probeSteps, probeGo:sw.probeGo, log:sw.probeLog, inProbe, extInProbe, mulInProbe, pearMoved, doneMoved, iMoved, extBefore, lit}; }
    runEnd(200000); P.A.end={status:status().slice(0,200), E:+normE().toFixed(4), det:_detRobust(3), free:shadowFree(), clear:clearNow()}; window.__stirAutoPending=null;
    checks.probeWins=P.knot.isUnknot && P.a0.runDet===1 && P.a0.free===false && P.a0.X>0 && P.A.loose===true && P.A.why==='physics' && P.A.probes===1 && P.A.probeGo===1 && P.A.probeSteps>=30 && P.A.inProbe>=P.A.probeSteps-1 && P.A.steps>=40 && P.A.steps<60 && P.A.steps<0.1*P.A.max
      && P.A.extInProbe===0 && P.A.mulInProbe===0 && P.A.pearMoved===0 && P.A.doneMoved===0 && P.A.iMoved===0 && P.A.extBefore>=30 && /Physics probe/.test(P.A.lit)
      && /\(Stir\) untangled by Physics \(\d+ steps \+ \d+ of Physics in 1 probe\)/.test(P.A.end.status) && /· circle/.test(P.A.end.status) && P.A.end.E<1.02 && P.A.end.det===1 && P.A.end.clear>=0.999;
    // (B) настоящий узел: проба не помогла (ни «тень», ни спад Ê) — сила возвращается, груши идут дальше с того же места, раунд доходит до своего конца; новых проб нет
    restore(); window.__stirCfg(pageDefBg); window.__stirCfg({s2l:2}); toRest(KN.trefoil.prep, 1, 5, 720); const xB=flat(verts), invB=lab.knotInvariant(xB);
    window.__probeCfg({on:true, det1:false, minGap:60, chk:10, off:20, goX:-1, goFall:0, x0:'first', drop:0.8});
    { let extAfter=0, sawProbe=false, afterProbe=false, pcBefore=null, pcAfter=null, maxSteps=0, probeLen=0;
      seeded(721, ()=>{ window.__stirSet([1]); window.__knotStir(1); maxSteps=D().sw.maxSteps; stepRound(400000, ()=>{ const W=_sw; if(!W) return;
        if(W.pb){ if(!sawProbe){ sawProbe=true; pcBefore=W.pears.map(q=>q.c); } probeLen++; }
        else if(sawProbe && !afterProbe){ afterProbe=true; pcAfter=W.pears.map(q=>q.c); }
        else if(afterProbe && _rodExt) extAfter++; }); });
      const sw=_dbgStir.sw, v=window.__stirCfg().s2v, n=N; P.B={steps:sw.steps, max:maxSteps, loose:sw.loose, why:sw.why, probes:sw.probes, probeSteps:sw.probeSteps, probeGo:sw.probeGo, laps:sw.lapsBy, extAfter, probeLen,
        pearJump:(pcBefore && pcAfter)? Math.max(...pcBefore.map((c,i)=>{ let d=Math.abs(pcAfter[i]-c)%n; d=Math.min(d, n-d); return d; })) : null, v}; }
    runEnd(200000); { const inv=lab.knotInvariant(flat(verts)); P.B.end={status:status().slice(0,200), E:+normE().toFixed(4), det:_detRobust(3), invOk:!!inv.ok && lab.sameKnotInvariant(invB, inv), clear:clearNow()}; } window.__stirAutoPending=null;
    checks.probeResumes=P.B.probes===1 && P.B.probeGo===0 && P.B.probeSteps===20 && P.B.loose===false && P.B.extAfter>100 && P.B.pearJump!==null && P.B.pearJump<=2*P.B.v+1e-9 && P.B.laps.length===1 && Math.abs(P.B.laps[0]-1)<0.02 && P.B.steps>=P.B.max-2
      && /\(Stir\) done \(\d+ steps \+ 20 of Physics in 1 probe\)/.test(P.B.end.status) && P.B.end.det===3 && P.B.end.invOk && P.B.end.clear>=0.999;
    // (C) проба «до покоя» на настоящем узле: покой, а не кольцо — раунд идёт дальше с новой формы; тип узла и запрет 3×D целы
    restore(); window.__stirCfg(pageDefBg); window.__stirCfg({s2l:2}); toRest(()=>rknot(30, 4343), 1, 3, 730); const invC=lab.knotInvariant(flat(verts)), EC=normE();
    window.__probeCfg({on:true, det1:false, minGap:60, chk:10, off:20, goX:1e9, goFall:0, x0:'first', drop:0.8});
    seeded(731, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=1; while(_stir && k<400000){ window.__knotStir(20); k+=20; } });
    { const sw=_dbgStir.sw; P.C={steps:sw.steps, loose:sw.loose, why:sw.why, probes:sw.probes, probeSteps:sw.probeSteps, probeGo:sw.probeGo, log:sw.probeLog.slice(0,4), laps:sw.lapsBy}; }
    runEnd(400000); { const inv=lab.knotInvariant(flat(verts)); P.C.end={status:status().slice(0,200), E0:+EC.toFixed(3), E:+normE().toFixed(4), det:_detRobust(3), invOk:!!inv.ok && lab.sameKnotInvariant(invC, inv), clear:clearNow()}; } window.__stirAutoPending=null;
    checks.probeToRest=P.C.probes>=1 && P.C.probeGo>=1 && P.C.log.length>=1 && P.C.log[0][4]===1 && P.C.log[0][5]===1 && P.C.probeSteps>20 && P.C.loose===false && Math.abs(P.C.laps[0]-1)<0.02 && P.C.end.invOk && P.C.end.det===knotDet && P.C.end.clear>=0.999 && P.C.end.E<1.5*P.C.end.E0;
    // (D) выключатели: PROBE.on = false — проб нет; поле Physics probes = 0 — проб нет (5.08-exp: случай «Stir 1 без Stir 2» удалён вместе со Stir 1)
    const quick=(on, extra)=>{ restore(); window.__stirCfg(pageDefBg); window.__stirCfg(Object.assign({s2l:1}, extra||{})); toRest(KN.trefoil.prep, 1, 5, 740); window.__probeCfg(Object.assign({}, pr0, {on, det1:false, minGap:40, chk:10, off:10, x0:'first'}));   // пробы разрешены и настоящему узлу
      seeded(741, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=1; while(_stir && k<200000){ window.__knotStir(20); k+=20; } }); const sw=_dbgStir.sw, r={probes:sw.probes, probeSteps:sw.probeSteps, steps:sw.steps}; runEnd(100000); r.status=status().slice(0,170); r.det=_detRobust(3); window.__stirAutoPending=null; return r; };
    P.D={off2:quick(false), on2:quick(true)};
    P.D.fieldOff=quick(true, {s2p:0}); P.D.fieldOff.s2p=window.__stirCfg().s2p; window.__stirCfg({s2p:1});
    checks.probeScope=P.D.off2.probes===0 && !/Physics/.test(P.D.off2.status) && P.D.on2.probes>=1 && /of Physics in \d+ probe/.test(P.D.on2.status) && P.D.fieldOff.probes===0 && P.D.fieldOff.s2p===0 && !/Physics/.test(P.D.fieldOff.status) && [P.D.off2, P.D.on2, P.D.fieldOff].every(r=>r.det===3);
    // (E) Stop посреди пробы — отмена раунда, как обычно; нажатие кнопки посреди пробы (отпустить груши) — раунд кончается, P идёт дальше
    restore(); window.__stirCfg(pageDefBg); toRest(()=>rknot(30, 4343), 1, 3, 750); window.__probeCfg({on:true, det1:false, minGap:40, chk:10, off:400, goX:-1, goFall:0, x0:'first', drop:0.8});
    seeded(751, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=1; while(_stir && !( _sw && _sw.pb && _sw.pb.n>=5) && k<5000){ window.__knotStir(1); k++; } });
    P.E={inProbe:!!(_sw && _sw.pb)}; H.play(); P.E.afterStop={stir:!!_stir, sw:!!_sw, ext:!!_rodExt, noMul:noMul(), running:H.running(), lits:lits(), status:status().slice(0,120)};
    toRest(()=>rknot(30, 4343), 1, 3, 752); seeded(753, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=1; while(_stir && !( _sw && _sw.pb && _sw.pb.n>=5) && k<5000){ window.__knotStir(1); k++; } });
    P.E.inProbe2=!!(_sw && _sw.pb); H.el('stir').onclick(); P.E.afterRelease={stir:!!_stir, sw:!!_sw, ext:!!_rodExt, running:H.running(), released:!!(_dbgStir && _dbgStir.sw && _dbgStir.sw.released), probes:_dbgStir && _dbgStir.sw? _dbgStir.sw.probes : null}; runEnd(400000); P.E.end={status:status().slice(0,170), det:_detRobust(3), clear:clearNow()}; window.__stirAutoPending=null;
    checks.probeStop=P.E.inProbe && !P.E.afterStop.stir && !P.E.afterStop.sw && !P.E.afterStop.ext && P.E.afterStop.noMul && !P.E.afterStop.running && P.E.afterStop.lits==='0'
      && P.E.inProbe2 && !P.E.afterRelease.sw && !P.E.afterRelease.ext && P.E.afterRelease.released && P.E.afterRelease.probes===1 && /released/.test(P.E.end.status) && P.E.end.det===knotDet && P.E.end.clear>=0.999;
    // (G) сторож замирания внутри пробы «до покоя» (на стенде он выключен — включаем люком с коротким окном, как в calm.js): проба кончается раньше строгого покоя, раунд идёт дальше; вне пробы сторож в раунде по-прежнему молчит
    const calm0=Object.assign({}, window.__calmCfg()); delete calm0.cuts; delete calm0.d;
    const goRest=(calmOn)=>{ restore(); window.__stirCfg(pageDefBg); toRest(()=>rknot(30, 4343), 1, 3, 730); window.__calmCfg(calmOn? {on:true, win:30, every:5, x:0.05, kkt:1e9} : {on:false});
      window.__probeCfg({on:true, det1:false, minGap:60, chk:10, off:20, goX:1e9, goFall:0, x0:'first', drop:0.8}); const cuts0=window.__calmCfg().cuts;
      seeded(731, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=1; while(_stir && k<400000){ window.__knotStir(20); k+=20; } }); const sw=_dbgStir.sw, r={probes:sw.probes, probeSteps:sw.probeSteps, log:sw.probeLog.slice(0,2), steps:sw.steps, laps:sw.lapsBy, cutsInRound:window.__calmCfg().cuts-cuts0};
      window.__calmCfg({on:false}); runEnd(400000); r.det=_detRobust(3); r.clear=clearNow(); window.__stirAutoPending=null; return r; };
    P.G={strict:goRest(false), calm:goRest(true)}; window.__calmCfg(calm0);
    checks.probeCalm=P.G.strict.probes>=1 && P.G.strict.log[0][5]===1 && P.G.calm.probes>=1 && P.G.calm.log[0][4]===1 && P.G.calm.log[0][5]===0 && P.G.calm.log[0][1]<P.G.strict.log[0][1] && P.G.calm.log[0][1]>=20+30
      && P.G.calm.cutsInRound===0 && Math.abs(P.G.calm.laps[0]-1)<0.02 && P.G.calm.det===knotDet && P.G.calm.clear>=0.999;
    // (H) застой: проб не было stale шагов — проба без рекорда; интервал между пробами — stale (не меньше minGap); рыхлому узлу (goXd) — сразу до покоя, и покой кончает её тут же
    const base30=()=>{ restore(); window.__stirCfg(pageDefBg); toRest(()=>rknot(30, 4343), 1, 3, 730); };
    const roundRun=()=>{ seeded(731, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=1; while(_stir && k<400000){ window.__knotStir(20); k+=20; } }); const sw=_dbgStir.sw; const r={probes:sw.probes, probeSteps:sw.probeSteps, probeGo:sw.probeGo, probeStale:sw.probeStale, log:sw.probeLog.slice(), steps:sw.steps}; runEnd(400000); r.det=_detRobust(3); r.clear=clearNow(); window.__stirAutoPending=null; return r; };
    base30(); window.__probeCfg({on:true, det1:false, drop:0, stale:300, staleLoose:false, minGap:50, chk:10, off:20, goX:-1, goFall:0, goXd:-1, x0:'first', capP:6000}); P.H=roundRun();
    base30(); window.__probeCfg({on:true, det1:false, drop:0, stale:300, staleLoose:true, minGap:50, chk:10, off:20, goX:-1, goFall:0, goXd:1e9, x0:'first', capP:6000}); P.H2=roundRun();
    base30(); window.__probeCfg({on:true, det1:false, drop:0, stale:300, staleLoose:true, minGap:50, chk:10, off:20, goX:-1, goFall:0, goXd:2, x0:'first', capP:6000}); P.H3=roundRun();   // staleLoose: узел не рыхлый («тень» под силой больше goXd) — проб по застою нет вовсе
    { const at=P.H.log.map(e=>e[0]), gaps=at.slice(1).map((a,i)=>a-at[i]);
      checks.probeStale=P.H.probes>=6 && P.H.probeStale===P.H.probes && P.H.probeGo===0 && P.H.log.every(e=>e[1]===20 && e[4]===0 && e[6]===1) && at[0]===300 && gaps.every(g=>g===300) && P.H.det===knotDet && P.H.clear>=0.999
        && P.H2.probes>=1 && P.H2.probeGo===P.H2.probes && P.H2.log[0][4]===1 && P.H2.log[0][5]===1 && P.H2.log[0][1]>20 && P.H2.log[0][1]<1500 && P.H2.det===knotDet && P.H2.clear>=0.999 && P.H3.probes===0 && P.H3.steps===P.H.steps; }
    // (I) 5.08-exp: поле Physics probes = 0 посреди пробы — проба кончается сразу (сила груш возвращается, запись в журнале), дальше проб нет, раунд идёт до своего конца; поле обратно в 1 — пробы снова идут
    base30(); window.__probeCfg({on:true, det1:false, drop:0, stale:60, staleLoose:false, minGap:40, chk:10, off:200, goX:-1, goFall:0, goXd:-1, x0:'first', capP:6000});
    { let extIn=0, k=0; seeded(771, ()=>{ window.__stirSet([1]); window.__knotStir(1); while(_stir && k<5000 && !(_sw && _sw.pb && _sw.pb.n>=8)){ window.__knotStir(1); k++; if(_sw && _sw.pb && _rodExt) extIn++; } });
      const inProbe=!!(_sw && _sw.pb), log0=_sw? _sw.pbLog.length : -1, i0=_sw? _sw.i : -1; window.__stirCfg({s2p:0}); const pbAfter=!!(_sw && _sw.pb), extNow=!!_rodExt, fNow=relDiff(_rodExt, brute(true).F), log1=_sw? _sw.pbLog.length : -1, lastN=_sw && _sw.pbLog.length? _sw.pbLog[_sw.pbLog.length-1][1] : -1, lit=lits();
      window.__knotStir(2); const extAfter=!!_rodExt, iAfter=_sw? _sw.i : -1, st=status().slice(0,110); let quiet=0;
      seeded(772, ()=>{ let j=0; while(_stir && j<600){ window.__knotStir(1); j++; if(_sw && _sw.pb) quiet++; } }); const n600=_sw? _sw.pbN : -1; window.__stirCfg({s2p:1});
      seeded(773, ()=>{ let j=0; while(_stir && j<400000){ window.__knotStir(20); j+=20; } }); const sw=_dbgStir.sw; runEnd(400000); window.__stirAutoPending=null;
      P.I={extIn, inProbe, log0, pbAfter, extNow, fNow, log1, lastN, lit, extAfter, moved:iAfter-i0, st, quiet, n600, probes:sw.probes, det:_detRobust(3), clear:clearNow()}; }
    checks.probeField=P.I.inProbe && P.I.extIn===0 && P.I.pbAfter===false && P.I.extNow && P.I.fNow<1e-9 && P.I.log1===P.I.log0+1 && P.I.lastN===8 && P.I.lit==='1' && P.I.extAfter && P.I.moved===2 && !/Physics probe/.test(P.I.st) && P.I.quiet===0 && P.I.n600===1 && P.I.probes>=2 && P.I.det===knotDet && P.I.clear>=0.999;
    // (J) правила продолжения пробы: спад Ê за последнюю треть (goFall), порог «тени» (goX — у самого порога), предел шагов (capP), опора «форма покоя» (x0:'rest')
    const one=(cfg)=>{ base30(); window.__probeCfg(Object.assign({on:true, det1:false, drop:0.8, stale:0, minGap:60, chk:10, off:21, goX:-1, goFall:0, goXd:-1, x0:'first', capP:6000}, cfg)); return roundRun(); };
    { const X0=(()=>{ base30(); return shadowCount(); })();
      P.J={fallGo:one({goFall:0.02}), fallNo:one({goFall:0.95}), xAt:null, capped:one({goX:1e9, capP:10}), restRef:one({x0:'rest'}), firstRef:one({x0:'first'}), X0};
      const Xp=(()=>{ base30(); window.__probeCfg({on:true, det1:false, drop:0.8, stale:0, minGap:60, chk:10, off:21, goX:-1, goFall:0, goXd:-1, x0:'first', capP:6000}); let x=-1; seeded(731, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=1; while(_stir && k<5000 && !(_sw && _sw.pb && _sw.pb.n===20)){ window.__knotStir(1); k++; } window.__knotStir(1); x=shadowCount(); }); H.play(); return x; })();   // «тень» на 21-м шаге пробы — в этот момент решается, идти ли дальше
      P.J.xAt={X:Xp, eq:one({goX:Xp}), below:one({goX:Xp-1})}; }
    checks.probeGoRules=P.J.fallGo.probeGo>=1 && P.J.fallGo.log[0][4]===1 && P.J.fallNo.probeGo===0 && P.J.fallNo.log[0][1]===21 && P.J.xAt.X>0 && P.J.xAt.eq.log[0][4]===1 && P.J.xAt.below.log[0][4]===0
      && P.J.capped.log[0][4]===1 && P.J.capped.log[0][1]===31 && P.J.capped.log[0][5]===0 && (P.J.restRef.probes===0 || P.J.restRef.log[0][0]>60) && P.J.firstRef.probes>=1 && P.J.firstRef.log[0][0]===60 && P.J.X0>=3;   // опора «форма покоя»: безусловной первой пробы на шаге minGap нет (проба — только когда «тень» под силой упала ниже 0.8 «тени» покоя; бывает ли это в раунде — зависит от груш: с шириной 0.05 не было, с 0.02 — на 500-м шаге); опора 'first' — проба на шаге minGap
    // (F) умолчания страницы: пробы — только узлу с det 1; настоящему узлу они не достаются — раунд шаг в шаг тот же, что с выключенными пробами
    const same=(on)=>{ restore(); window.__stirCfg(pageDefBg); toRest(()=>rknot(30, 4343), 1, 3, 760); window.__probeCfg(Object.assign({}, pr0, {on}));
      seeded(761, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=1; while(_stir && k<400000){ window.__knotStir(20); k+=20; } }); const sw=_dbgStir.sw; let h=0; for(const v of verts){ for(const c of [v.x,v.y,v.z]){ h=(Math.imul(h,31)+Math.round(c*1e9))|0; } }
      const r={probes:sw.probes, steps:sw.steps, hash:h}; runEnd(400000); r.E=+normE().toFixed(6); window.__stirAutoPending=null; return r; };
    P.F={def:pr0.x0, on:same(true), off:same(false)};
    checks.probeDefaultsQuiet=pr0.det1===true && pr0.on===true && P.F.on.probes===0 && P.F.off.probes===0 && P.F.on.steps===P.F.off.steps && P.F.on.hash===P.F.off.hash && P.F.on.E===P.F.off.E;
    srep0.lapsKnot=lk0; window.__probeCfg(pr0); restore(); out.probe=P; }

  if(only.includes('jam')){ const J={}; restore(); window.__stirCfg(pageDefBg); window.__stirCfg({s2j:1});   /* 5.09-exp: правило действует только при фоне — фон явно */   // 5.07-exp: груши по требованию (JAM, поле on demand = 1). В остальных разделах s2j = 0 — там груши действуют всегда
    const jam0=Object.assign({}, window.__jamCfg()), pr0=Object.assign({}, window.__probeCfg()); J.def=jam0;
    window.__jamCfg({wait:0});   // части (A)–(F) идут без ожидания: первый замер зажатости — на первом же пересчёте силы; само ожидание проверяет часть (H)
    const jm=()=>D().sw.jam;
    const nearCount=(d)=>{ const n=N, X=_rod.x, a0=Math.max(SREP.a0, Math.ceil(Math.PI*_rod.sTarget/_rod.L0)), R=d*_rod.sTarget, R2=R*R, mk=new Uint8Array(n); let m=0;   // полный перебор: вершины, рядом с которыми (ближе d·s) есть чужая прядь — вершина дальше max(a0, π·s/l0) рёбер по нити
      for(let i=0;i<n;i++) for(let j=i+1;j<n;j++){ if(Math.min(j-i, n-(j-i))<=a0) continue; const dx=X[3*i]-X[3*j], dy=X[3*i+1]-X[3*j+1], dz=X[3*i+2]-X[3*j+2]; if(dx*dx+dy*dy+dz*dz<R2){ mk[i]=1; mk[j]=1; } } for(let i=0;i<n;i++) m+=mk[i]; return {m, inList:R<D().rc, arc:a0}; };
    const fr=(gA)=>relDiff(_rodExt, brute(true, gA).F);   // сила страницы против полного перебора с фоном и амплитудой A·gA (зоной Z·gA)
    let bad=[]; const ok=(cond, label)=>{ if(!cond) bad.push(label); return !!cond; };
    // (A) трилистник в покое при умолчаниях JAM (толщина 5): пряди касаются, ρ ≫ r0 — груши в полную силу
    toRest(KN.trefoil.prep, 1, 5, 800); const invT=lab.knotInvariant(flat(verts));
    seeded(801, ()=>startNoStep([1]));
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
    const step=(label)=>{ const gB=jm().g, act=!!((_stirSet&1) && JAM.on && window.__stirCfg().s2j && stirBg(_stirSet)); window.__knotStir(1); steps++; tick(true, !!act, gB, label); if(steps%15===0){ const c=lab.clearance(flat(verts), _rod.sEff).clear; if(c<cmin) cmin=c; } };
    seeded(811, ()=>startNoStep([1])); { const q=jm(), c=nearCount(jam0.d); J.l0={i:D().sw.i, n:q.n, rho:q.rho, g:q.g, cnt:c.m, fFull:fr(), fZero:fr(0)}; last={n:q.n, idle:q.idle}; extra++;
      ok(J.l0.i===0 && J.l0.n===1 && q.idle===0 && J.l0.rho*N===J.l0.cnt && J.l0.rho<=jam0.r1 && J.l0.g===0 && J.l0.fFull<1e-9 && J.l0.fZero>1e-3, 'loose start (first step at full strength)'); }
    step('loose 1'); J.l1={g:jm().g, fZero:fr(0), fFull:fr(), status:stirStatus().slice(0,120), lead:stirStatus().indexOf(sLabel()+' · pears idle')===0, run:/ · pears idle/.test(runStatus())};
    ok(J.l1.g===0 && J.l1.fZero<1e-9 && J.l1.fFull>1e-3 && J.l1.lead && J.l1.run, 'loose idle');
    { let fb=0; for(let k=0;k<30;k++){ step('loose run'); if(k%10===9){ const e=fr(0); if(!(e<1e-9) || jm().g!==0) fb++; } } J.lrun={fb, idle:jm().idle, n:jm().n}; ok(fb===0, 'loose run'); }
    // (D) без фона (background = 0) правила нет: груши в полную силу, rho/g — null, «pears idle» нет; фон обратно — правило снова действует (5.08-exp: фон — только поле background; «фон от Stir 1» удалён вместе со Stir 1)
    window.__stirCfg({s2b:0}); tick(false, false, null, 'bg0 cfg'); J.bg0={g:jm().g, rho:jm().rho, kind:D().kind, f:relDiff(_rodExt, brute(false).F)};
    step('bg0'); J.bg0.fStep=relDiff(_rodExt, brute(false).F); J.bg0.idle=/pears idle/.test(stirStatus()); J.bg0.g2=jm().g;
    ok(J.bg0.g===null && J.bg0.rho===null && J.bg0.kind===2 && J.bg0.f<1e-9 && J.bg0.fStep<1e-9 && !J.bg0.idle && J.bg0.g2===null, 'bg0 inactive');
    window.__stirCfg({s2b:1}); tick(false, true, null, 'bg1 back'); J.back={g:jm().g, kind:D().kind, f:fr()}; step('bg1 1'); J.back.fStep=fr(0); J.back.idle=stirStatus().indexOf(sLabel()+' · pears idle')===0;   // правило включилось этим пересчётом: сила ближайшего шага ещё полная (множитель только что замерен), со следующего шага — по множителю
    ok(J.back.g===0 && J.back.kind===3 && J.back.f<1e-9 && J.back.fStep<1e-9 && J.back.idle, 'background back');
    // (E) on demand 1 → 0 и 0 → 1 на ходу, JAM.on = false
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
    ok(J.knot.isUnknot && J.end.invOk && J.end.clear>=0.999 && J.end.clearMin>=0.999 && J.end.det===1 && /^P done \(round 1 after S\).*S: pears ×4 on self-repulsion \(Stir\) released/.test(J.end.status), 'end intact');
    window.__stirAutoPending=null;
    // (G) всё на место: пороги JAM, пробы, конфигурация теста
    window.__jamCfg(jam0); window.__probeCfg(pr0); restore(); J.after={jam:Object.assign({}, window.__jamCfg()), s2j:window.__stirCfg().s2j, shadow:SREP.shadow, exitE:SREP.exitE};
    ok(eq(jam0, {on:true, d:1.5, r0:0.10, r1:0.03, tau:200, wait:100}) && eq(J.after.jam, jam0) && J.after.s2j===0 && J.after.shadow===srep0.shadow && J.after.exitE===srep0.exitE, 'restore');
    J.bad=bad; out.jam=J; checks.jam=bad.length===0; console.error('jam', bad.length? 'FAIL '+bad.join('; ') : 'ok'); }

  // ---------- 5.09-exp: новые разделы ----------
  // запутанный тривиальный узел (P оборвана пределом шагов 40 — форма, на которой кончилась попытка, и есть «покой» для раунда: Ê старта известна)
  const tangle40=(seed, unk)=>{ const c0=ROD_CAP_MIN, c1=ROD_CAP_PER_N; let kn=null; fresh(()=>{ kn=unknot(unk||+(env.S3_UNK||14)); }, 1, 2); ROD_CAP_MIN=40; ROD_CAP_PER_N=0; seeded(seed, ()=>H.play()); runEnd(100000); ROD_CAP_MIN=c0; ROD_CAP_PER_N=c1; window.__stirAutoPending=null; return {knot:kn, E:normE(), runDet:_runDet, status:status().slice(0,90)}; };

  if(only.includes('eexit')){ const X={}; restore(); const pr0=Object.assign({}, window.__probeCfg());   // 5.09-exp (A4): раунд без фона кончается, когда Ê под грушами упала до доли energy exit (s2e) от Ê покоя на старте раунда; доля, набранная на ходу, действует со следующей проверки (раз в 20 шагов); с фоном — встроенная 0.12
    // каждая проверка выхода (шаг раунда кратен 20) записывается: Ê под силой (_ePrev) и доля, действовавшая на ней; ожидаемый шаг выхода — первая проверка с Ê < max(SREP.exitE, доля·Ê старта)
    const run=(cfg, seed, change)=>{ restore(); window.__stirCfg(pageDef); window.__stirCfg(cfg); window.__probeCfg({on:false}); SREP.shadow=false;   // правило «тени» выключено — раунд кончается только по энергии или по обходам
      const t=tangle40(140); const q={cfg, E:t.E, det:t.runDet, checks:[]};
      seeded(seed, ()=>{ window.__stirSet([1]); window.__knotStir(1); const w=D().sw; q.fr0=w.exitFrac; q.E0=w.E0; q.E0same=(w.E0===t.E); q.max=w.maxSteps; q.kind=D().kind; q.status=status().slice(0,80); let fr=w.exitFrac;
        let k=1; while(_stir && k<200000){ if(change && _sw && _sw.i===change.at){ window.__stirCfg(change.cfg); q.set={i:_sw.i, fr:D().sw.exitFrac}; fr=D().sw.exitFrac; }
          const extOn=!!_rodExt; window.__knotStir(1); k++; const i=_sw? _sw.i : _dbgStir.sw.steps; if(i%20===0) q.checks.push([i, _ePrev, fr, extOn]); } });
      const sw=_dbgStir.sw; q.S={steps:sw.steps, why:sw.why, loose:sw.loose, probes:sw.probes}; runEnd(200000); q.end={status:status().slice(0,220), det:_detRobust(3), clear:clearNow()}; window.__stirAutoPending=null;
      const thr=(f)=>Math.max(SREP.exitE, f*q.E0), hit=q.checks.find(c=>c[3] && c[1]>0 && c[1]<thr(c[2])); q.expect=hit? hit[0] : null; q.hitE=hit? hit[1] : null; return q; };
    X.A=run({}, 141);                                         // умолчание: без фона, energy exit 0.6
    X.B=run({s2e:0.05}, 142, {at:21, cfg:{s2e:0.95}});        // на ходу: 0.05 → 0.95 после проверки 20
    X.C=run({s2b:1, s2j:0, s2e:0.95}, 143);                   // с фоном поле energy exit не действует — доля 0.12
    window.__probeCfg(pr0); restore(); SREP.shadow=srep0.shadow; out.eexit=X;
    const A=X.A, B=X.B, C=X.C, thrC=Math.max(SREP.exitE, 0.12*C.E0);
    checks.eexit=A.det===1 && A.E>1.05 && A.fr0===0.6 && A.E0same && A.kind===2 && /^S \(Stir: 4 pears\) · round 1/.test(A.status) && A.expect!==null && A.S.why==='energy' && A.S.steps===A.expect && A.S.steps<A.max && A.S.probes===0 && A.checks.every(c=>c[2]===0.6) &&
      /S: pears ×4 \(Stir\) loosened the knot \(\d+ steps\)/.test(A.end.status) && A.end.det===1 && A.end.clear>=0.999 &&
      B.fr0===0.05 && !!B.set && B.set.i===21 && B.set.fr===0.95 && B.checks[0][0]===20 && B.checks[0][2]===0.05 && B.checks.slice(1).every(c=>c[2]===0.95) && B.expect!==null && B.expect>21 && B.S.why==='energy' && B.S.steps===B.expect && B.hitE>=Math.max(SREP.exitE, 0.05*B.E0) &&   // выход наступил по новой доле: по прежней (0.05) этой Ê было бы мало
      C.fr0===0.12 && C.kind===3 && /^S \(Stir: 4 pears on self-repulsion\) · round 1/.test(C.status) && C.checks.every(c=>c[2]===0.12) && C.S.steps===(C.expect!==null? C.expect : C.S.steps) && (C.expect!==null? C.S.why==='energy' : C.S.why!=='energy') &&
      C.checks.some(c=>c[0]<C.S.steps && c[1]>thrC && c[1]<0.95*C.E0) && C.end.det===1; }   // с фоном были проверки с Ê ниже 0.95·Ê старта — раунд не кончился: s2e при фоне не действует

  if(only.includes('probebg')){ const B={}; restore(); const pr0=Object.assign({}, window.__probeCfg());   // 5.09-exp: пробы Physics — только при фоне (background = 1); background → 0 посреди пробы кончает её сразу (как Physics probes = 0), без фона проб нет и потом; фон снова — пробы снова
    const prep=(cfg)=>{ restore(); window.__stirCfg(pageDef); window.__stirCfg(Object.assign({s2e:0.05, s2v:0.05}, cfg)); toRest(KN.trefoil.prep, 1, 5, 150); SREP.shadow=false; SREP.exitE=0; SREP.exitFrac=0;   // трилистник: Ê под грушами не падает до 0.05 Ê покоя, «тень» не бывает свободной — раунд не кончается сам; груши медленные — обход 5000 шагов
      window.__probeCfg({on:true, det1:false, minGap:40, chk:10, off:400, goX:-1, goFall:0, goXd:-1, x0:'first', drop:0.8, stale:60, staleLoose:false, capP:6000}); return {runDet:_runDet}; };   // пробы разрешены и настоящему узлу (det1:false) — так раздел не зависит от распутывания
    // (A) без фона, всё прочее как у пробы: ни одной пробы, сила груш на каждом шаге
    { const t=prep({s2b:0, s2p:1}); let pbSteps=0, noExt=0, k=0, st=false; seeded(151, ()=>{ window.__stirSet([1]); window.__knotStir(1); while(_stir && k<600){ window.__knotStir(1); k++; if(_sw && _sw.pb) pbSteps++; if(!_rodExt) noExt++; if(/Physics probe/.test(status())) st=true; } });
      B.A={det:t.runDet, steps:k, pbSteps, noExt, st, pbN:_sw? _sw.pbN : -1, stir:!!_stir}; if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; }
    // (B) с фоном: первая проба — на шаге minGap (опора 'first'), силы в пробе нет
    { prep({s2b:1, s2p:1}); let first=-1, extIn=0, k=0; seeded(152, ()=>{ window.__stirSet([1]); window.__knotStir(1); while(_stir && k<300){ window.__knotStir(1); k++; if(_sw && _sw.pb){ if(first<0) first=_sw.pb.at; if(_rodExt) extIn++; } } });
      B.B={first, extIn, pbN:_sw? _sw.pbN : -1}; if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; }
    // (C) с фоном до пробы; посреди пробы background → 0: проба кончается тут же, сила груш без фона (kind 2) возвращается этим же пересчётом; 600 шагов без фона — проб нет; фон снова — пробы снова
    { prep({s2b:1, s2p:1}); const q={};
      seeded(153, ()=>{ window.__stirSet([1]); window.__knotStir(1); let k=0; while(_stir && k<5000 && !(_sw && _sw.pb && _sw.pb.n>=5)){ window.__knotStir(1); k++; } });
      q.inProbe=!!(_sw && _sw.pb); q.n=_sw && _sw.pb? _sw.pb.n : -1; q.log0=_sw? _sw.pbLog.length : -1; q.st0=/Physics probe/.test(status());
      window.__stirCfg({s2b:0}); q.after={pb:_sw? _sw.pb : 'gone', ext:!!_rodExt, kind:D().kind, fNow:relDiff(_rodExt, brute(false).F), log:_sw? _sw.pbLog.length : -1, lastN:_sw && _sw.pbLog.length? _sw.pbLog[_sw.pbLog.length-1][1] : -1, st:status().slice(0,90), stir:!!_stir, lit:lits()};
      window.__knotStir(1); q.after.fNext=relDiff(_rodExt, brute(false).F); q.after.driven=!!(_rodInfo && _rodInfo.driven);
      let quiet=0, noExt=0; seeded(154, ()=>{ let j=0; while(_stir && j<600){ window.__knotStir(1); j++; if(_sw && _sw.pb) quiet++; if(!_rodExt) noExt++; } }); q.quiet=quiet; q.noExt=noExt; q.pbN600=_sw? _sw.pbN : -1; q.alive=!!_stir;
      window.__stirCfg({s2b:1}); let back=-1; seeded(155, ()=>{ let j=0; while(_stir && j<3000 && back<0){ window.__knotStir(1); j++; if(_sw && _sw.pb) back=j; } }); q.back=back; q.pbNBack=_sw? _sw.pbN : -1;
      B.C=q; if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null; }
    window.__probeCfg(pr0); restore(); Object.assign(SREP, srep0); out.probebg=B; const C=B.C;
    checks.probebg=B.A.det===3 && B.A.stir && B.A.steps===600 && B.A.pbSteps===0 && B.A.noExt===0 && !B.A.st && B.A.pbN===0 &&
      B.B.first===40 && B.B.extIn===0 && B.B.pbN>=1 &&
      C.inProbe && C.n===5 && C.st0 && C.after.stir && C.after.pb===null && C.after.ext && C.after.kind===2 && C.after.fNow<1e-9 && C.after.fNext<1e-9 && C.after.driven && C.after.log===C.log0+1 && C.after.lastN===5 && !/Physics probe/.test(C.after.st) && /^S \(Stir: 4 pears\) · /.test(C.after.st) && C.after.lit==='1' &&
      C.alive && C.quiet===0 && C.noExt===0 && C.pbN600===1 && C.back>0 && C.pbNBack===2; }

  if(only.includes('badshape')){ const Z={}; restore(); window.__stirCfg(pageDef);   // 5.09-exp (A2): раунд на форме, которую ядро не принимает (точное касание несмежных отрезков — как у лифта плотного рисунка до правки A1): ядро не создаётся на первом шаге раунда
    const breakShape=()=>{ const i=3, j=Math.floor(N/2); verts[j].copy(verts[i]); _restVerts=verts.map(v=>v.clone()); };   // две несмежные вершины в одной точке; форма считается формой покоя (раунд — «из покоя»: так стартовал раунд владельца)
    const snap=()=>({status:status(), round:D().round, run:D().run, stir:!!_stir, sw:D().sw===null, running:H.running(), noAuto:D().noAuto, pending:!!window.__stirAutoPending, lit:lits(), hid:hid(), ext:D().ext, carry:_msCarry? {rest:!!_msCarry.rest, E:_msCarry.E} : null, wins:_msWins.length, fromLift:_fromLift, liftDiag:_liftFromDiagram, play:H.el('play').textContent});
    const re=/^⚠ Stir cannot start from this shape: the thread touches itself \(distance [0-9.e+-]+·L0 between non-adjacent segments\) · press Physics to build a new lift$/;
    // (A) Tries 1, окна нет: окно №1 из негодной формы (A6b) снимается вместе с раундом; Physics строит новый лифт из диаграммы
    toRest(KN.trefoil.prep, 1, 5, 180); Z.r0=D().round; breakShape();
    seeded(181, ()=>{ H.el('stir').onclick(); Z.started={stir:!!_stir, round:D().round, i:D().sw? D().sw.i : -1}; window.__knotStir(5); }); Z.A=snap();
    seeded(182, ()=>H.play()); runEnd(400000); Z.A.p={status:status().slice(0,120), reason:window.__knotRod().endReason, det:_detRobust(3), clear:clearNow(), energies:_msEnergies.length, pending:!!window.__stirAutoPending}; window.__stirAutoPending=null;
    // (B) серия Tries 2 — лучшая попытка в окне (годная форма); раунд с негодной формы: перенос годной лучшей остаётся в зачёте следующей Physics, как после любого сбоя ядра
    toRest(KN.trefoil.prep, 2, 5, 183); Z.bestE=_msBest? _msBest.E : NaN; breakShape();
    seeded(184, ()=>{ H.el('stir').onclick(); window.__knotStir(5); }); Z.B=snap();
    seeded(185, ()=>H.play()); runEnd(400000); Z.B.p={status:status().slice(0,120), reason:window.__knotRod().endReason, det:_detRobust(3), energies:_msEnergies.slice(), clear:clearNow()}; window.__stirAutoPending=null;
    restore(); out.badshape=Z; const A=Z.A, B=Z.B;
    checks.badshape=Z.started.stir && Z.started.round===Z.r0+1 && Z.started.i===0 && re.test(A.status) && A.round===Z.r0 && A.run<=1 && !A.stir && A.sw && !A.running && A.noAuto && !A.pending && A.lit==='0' && A.hid==='0' && !A.ext && A.carry===null && A.wins===0 && A.fromLift && A.liftDiag && A.play==='Physics' &&
      /^P done · Min: [^,(]+ \(1: [^,)]+\)$/.test(A.p.status) && A.p.reason==='equilibrium' && A.p.det===3 && A.p.clear>=0.999 && !A.p.pending &&
      re.test(B.status) && !B.stir && !B.running && B.noAuto && !B.pending && !!B.carry && !B.carry.rest && Math.abs(B.carry.E/Z.bestE-1)<1e-12 && /^P done · Min: /.test(B.p.status) && B.p.reason==='equilibrium' && B.p.det===3 && B.p.clear>=0.999 && B.p.energies.length===2 && Math.abs(B.p.energies[0]/Z.bestE-1)<1e-12; }

  // раунд за раундом: нажатие, дальше автоповторы, пока страница их назначает; у каждого раунда — исход и пометка итоговой строки
  const chainRun=(click, max)=>{ const R=[]; let go=click; while(go && R.length<max){ window.__stirAutoPending=null; go(); const d=D(); const q={round:d.round, run:d.run, lit:d.lit, fails0:d.fails, lower0:d.lower, sh:d.sw? d.sw.sh : null};
      let k=0; while(_stir && k<400000){ window.__knotStir(50); k+=50; } q.steps=_dbgStir && _dbgStir.sw? _dbgStir.sw.steps : null; runEnd(400000); const st=status();
      Object.assign(q, {E0:_stirE0, E1:_lastTryE, same:stirSame(), lower:D().lower, fails:D().fails, run1:D().run, noAuto:D().noAuto, pending:!!window.__stirAutoPending, shown:normE(), det:_runDet, status:st.slice(0,240), tail:st.slice(st.lastIndexOf(' · ')), wins:_msWins.map(w=>w.E)}); R.push(q);
      go=window.__stirAutoPending; window.__stirAutoPending=null; }
    return R; };
  const noteOf=(q)=>q.same? ' · Stir changed nothing' : (!isFinite(q.E0)? '' : (q.E1<q.E0*(1-SREP.same) && fmtE(q.E1)!==fmtE(q.E0))? ' · lower minimum: Ê '+fmtE(q.E0)+' → '+fmtE(q.E1) : ' · no lower minimum found');   // пометка по правилу задания (A6), независимо от страницы
  const node22=+process.version.slice(1).split('.')[0]===22;   // траектории (а с ними — какой раунд дал «ниже») сняты на Node 22; на другой версии проверяются только общие правила

  if(only.includes('auto2')){ const A={}; restore(); window.__stirCfg(pageDef);   // 5.09-exp (A6): повторы раундов — исход «раунд → P до покоя» решает, идёт ли следующий раунд сам
    // (A) настоящий узел (40 пересечений, Tries 1): первая неудача — ещё не конец (раньше автоповтора у настоящего узла не было вовсе; правило «до первой неудачи» теряло выигрыш): следующий раунд с той же формы идёт с другой раскладкой груш и находит покой ниже; конец цепочки — две неудачи подряд
    { const a2=(env.S3_A2||'40,7').split(',').map(Number);   /* S3_A2=<пересечений>,<зерно> — другой узел для подбора */ toRest(()=>rknot(a2[0], a2[1]), 1, 3, 105); } A.p0={E:normE(), det:_runDet};
    seeded(1005, ()=>{ A.real=chainRun(()=>H.el('stir').onclick(), 10); });
    // (B) det 1, НЕ тривиальный узел (торический T(3, 5)): раунды ниже не находят — после первой неудачи следующий раунд сам, после второй подряд — конец
    restore(); window.__stirCfg(pageDef); window.__stirCfg({s2l:1}); fresh(()=>{ A.torus=build3D(torus(3, 5, 900)); }, 1, 5); seeded(211, ()=>H.play()); runEnd(200000); A.t0={E:normE(), det:_runDet}; window.__stirAutoPending=null;
    seeded(216, ()=>{ A.d1=chainRun(()=>H.el('stir').onclick(), 10); });
    // (C) предел SREP.rounds = 8 раундов от последнего нажатия — на самом правиле (живой цепочкой в 8 раундов его проверяет autocap): исход «ниже», det ≠ 1, всё прочее разрешает повтор
    { const sv={run:_stirRun, low:_stirLow, fails:_stirFails, noAuto:_stirNoAuto, last:_stirLast, det:_runDet}; _stirNoAuto=false; _stirLast=1; _stirLow=true; _stirFails=0; _runDet=7;
      A.cap={r7:(_stirRun=7, stirAutoNext()), r8:(_stirRun=8, stirAutoNext()), nul:(_stirRun=1, _stirLow=null, stirAutoNext()), d1f1:(_runDet=1, _stirLow=false, _stirFails=1, stirAutoNext()), d1f2:(_stirFails=2, stirAutoNext()), d1f3:(_stirFails=3, stirAutoNext()), d1f5:(_stirFails=5, stirAutoNext()), d1f6:(_stirFails=6, stirAutoNext()), d1r23:(_stirFails=0, _stirRun=23, stirAutoNext()), d1r24:(_stirRun=24, stirAutoNext()), dkLow:(_runDet=7, _stirLow=true, _stirFails=0, _stirRun=1, stirAutoNext()), dkNo:(_stirLow=false, _stirFails=1, stirAutoNext()), dkNo2:(_stirFails=2, stirAutoNext()), dkNo3:(_stirFails=3, stirAutoNext())};
      _stirRun=sv.run; _stirLow=sv.low; _stirFails=sv.fails; _stirNoAuto=sv.noAuto; _stirLast=sv.last; _runDet=sv.det; }
    // (D) 5.09-exp (разбор): вердикт на самом правиле — выигрыш, невидимый в трёх цифрах (52.93 → 52.87), «ниже» не считается (то же правило ничьей, что у рекорда серии: иначе «Ê 52.9 → 52.9» и автоповтор, а главный вид оставался на попытке №1); видимый — «ниже»; форма покоя при другой толщине — сравнения нет (как раунд не из покоя)
    { const sv={note:_stirNote, round:_spRound, e0:_stirE0, e1:_lastTryE, k0:(typeof _stirKey0!=='undefined'? _stirKey0 : null), s0:_stirSig0, s1:_lastTrySig, low:_stirLow, fails:_stirFails};
      const V=(e0, e1, k0)=>{ _stirNote=' · S: pears ×4 (Stir) done (100 steps)'; _spRound=1; _stirE0=e0; _lastTryE=e1; _stirKey0=k0; _stirSig0=null; _lastTrySig=null; _stirFails=0; const t=stirVerdict(); return {t, low:_stirLow, fails:_stirFails}; };
      A.verdict={tie:V(52.93, 52.87, constsKey()), vis:V(52.93, 52.80, constsKey()), up:V(52.93, 53.2, constsKey()), key:V(52.93, 52.80, 'other')};
      _stirNote=sv.note; _spRound=sv.round; _stirE0=sv.e0; _lastTryE=sv.e1; _stirKey0=sv.k0; _stirSig0=sv.s0; _lastTrySig=sv.s1; _stirLow=sv.low; _stirFails=sv.fails; }
    restore(); out.auto2=A;
    const rule=(q, i, R)=>q.run===i+1 && q.round===i+1 && eq(q.lit,[1]) && q.sh===shOf(q.round) && q.fails0===(i? R[i-1].fails : 0) && q.lower0===null &&   // старт: нажатие обнуляет счёт неудач, исход прошлого раунда забыт; раскладка раунда сдвинута
      q.lower===(!isFinite(q.E0) || (!q.same && q.E1<q.E0*(1-SREP.same) && fmtE(q.E1)!==fmtE(q.E0))) && q.fails===(q.lower? 0 : (i? R[i-1].fails : 0)+1) && q.tail===noteOf(q) &&
      q.pending===((q.det!==1 || q.shown>1.05) && q.fails<(q.det===1? SREP.dry1 : SREP.dry) && q.run<(q.det===1? SREP.rounds1 : SREP.rounds)) && (q.pending || q.noAuto);   /* 5.25-exp: узел с det 1 — до SREP.dry1 = 6 неудач подряд и SREP.rounds1 = 24 раундов, остальным — dry = 2 и rounds = 8 */   // 5.09-exp: любому узлу — до двух неудач подряд (узлу с det 1 — и пока не кольцо), предел SREP.rounds
    const R=A.real, T=A.d1;
    checks.auto2=A.p0.det!==1 && R.length>=1 && R.every((q,i)=>q.det===A.p0.det && rule(q, i, R)) && !R[R.length-1].pending && (R[R.length-1].fails===SREP.dry || R[R.length-1].run===SREP.rounds) &&   // конец цепочки настоящего узла — три неудачи подряд (5.26-exp: dry 2 → 3) (или предел раундов)
      (!node22 || (R.length===5 && !R[0].lower && R[0].pending && R[0].tail===' · no lower minimum found' && R[0].E1>R[0].E0 && R[1].lower && Math.abs(R[1].E0-R[0].E0)<=1e-12*R[0].E0 && / · lower minimum: Ê \d[\d.]* → \d[\d.]*$/.test(R[1].tail) && !R[2].lower && R[2].pending && !R[3].lower && R[3].pending && !R[4].lower && R[4].fails===3 && R[4].E0===R[1].E1))   /* 5.26-exp: три неудачи подряд — после «ниже» ещё три раунда (3, 4, 5) без выигрыша */ &&   // Node 22, узел 40/7 (с 5.23-exp: ведомые шаги ядра с мягкой точностью — траектории раундов другие; у 40/2 теперь две неудачи подряд): неудача (вид вернулся к исходной форме) → «ниже» с той же формы другой раскладкой → две неудачи подряд с новой лучшей формы — конец
      A.torus.det===1 && A.torus.isUnknot && A.t0.det===1 && A.t0.E>8 && T.length>=2 && T.every((q,i)=>q.det===1 && rule(q, i, T)) && !T[T.length-1].pending && (T[T.length-1].fails===SREP.dry1 || T[T.length-1].run===SREP.rounds1 || T[T.length-1].shown<=1.05) &&
      T.some(q=>!q.lower && q.pending) &&   // неудача у узла с det 1 — ещё не конец
      eq(A.cap, {r7:true, r8:false, nul:false, d1f1:true, d1f2:true, d1f3:false, d1f5:false, d1f6:false, d1r23:true, d1r24:false, dkLow:true, dkNo:true, dkNo2:true, dkNo3:false}) &&
      eq(A.verdict, {tie:{t:' · no lower minimum found', low:false, fails:1}, vis:{t:' · lower minimum: Ê 52.9 → 52.8', low:true, fails:0}, up:{t:' · no lower minimum found', low:false, fails:1}, key:{t:'', low:true, fails:0}}); }

  if(only.includes('restwin')){ const W={}; restore(); window.__stirCfg(pageDef);   // 5.09-exp (A6b): форма покоя, с которой раунд стартовал, — попытка №1 серии «S → P» и тогда, когда окна лучшей попытки нет (Tries 1); раунд, кончившийся покоем выше, возвращает главный вид к ней
    const maxDiff=(a, b)=>{ if(!a || !b || a.length!==b.length) return Infinity; let m=0; for(let i=0;i<a.length;i++) m=Math.max(m, Math.abs(a[i]-b[i])); return m; };
    // (A) настоящий узел (40 пересечений, Tries 1): после P окон нет; раунд кончился покоем ВЫШЕ — в списке обе попытки, главный вид — исходная форма покоя (до округления: 1e-13 ребра); первая неудача — не конец цепочки (следующий раунд назначен)
    toRest(()=>rknot(40, 2), 1, 3, 105); const x0=flat(verts), E0=normE(); W.p0={E:E0, wins:_msWins.length, carry:!!_msCarry, status:status().slice(0,80)};
    seeded(1005, ()=>{ H.el('stir').onclick(); const w=_msWins[0]; W.start={wins:_msWins.length, rest:!!(w && w.restWin), E:w? w.E : null, same:w? maxDiff(flat(w.verts), x0) : null, best:!!(w && _msBest && _msBest===w) || (_msBest && _msBest.E===E0), carry:_msCarry? {rest:!!_msCarry.rest, E:_msCarry.E} : null};
      let k=0; while(_stir && k<400000){ window.__knotStir(50); k+=50; } }); runEnd(400000);
    W.A={E1:_lastTryE, lower:D().lower, pending:!!window.__stirAutoPending, status:status().slice(0,220), shown:normE(), back:maxDiff(flat(verts), x0)/L0, wins:_msWins.map(w=>({E:w.E, rest:!!w.restWin})), energies:_msEnergies.slice(), det:_detRobust(3), kdet:knotDet}; window.__stirAutoPending=null;
    // (B) двойника нет: раунд с той же формы отменён Stop до первого шага — следующая Physics даёт одну попытку
    toRest(KN.rand30.prep, 1, 3, 105); const E0b=normE(); seeded(1006, ()=>{ H.el('stir').onclick(); }); W.B={mid:{stir:!!_stir, wins:_msWins.length}}; H.play(); W.B.cancel=status().slice(0,60); W.B.afterCancel={wins:_msWins.length, carry:!!_msCarry};   /* 5.09-exp (разбор): окно №1 из формы старта снято вместе с переносом */ seeded(1007, ()=>H.play()); runEnd(400000);
    W.B.end={status:status().slice(0,120), E:normE(), wins:_msWins.length, energies:_msEnergies.slice()}; window.__stirAutoPending=null;
    // (C) раунд не из покоя (Stop посреди P) — окна из формы не заводится, как раньше
    fresh(KN.rand30.prep, 1, 3); seeded(1008, ()=>H.play()); H.step(30); H.play(); seeded(1009, ()=>{ H.el('stir').onclick(); }); W.C={E0:_stirE0, wins:_msWins.length, carry:!!_msCarry, stir:!!_stir}; if(_stir) H.play(); if(H.running()) H.play(); window.__stirAutoPending=null;
    // (D) 5.09-exp (разбор): Thick. сдвинута в покое (1 → 1.6), затем Stir — окно №1 из формы покоя помечено ТОЙ толщиной (1), вне зачёта; главный вид в конце — попытка, посчитанная при 1.6 (пряди не ближе 3·D), исход раунда не сравнивается с Ê другой толщины
    { const gap=()=>{ const n=N, sn=sNominal(); let m=Infinity; const k0=Math.max(4, Math.ceil(Math.PI*sn/L0)); for(let i=0;i<n;i++) for(let j=i+k0;j<n;j++){ if(n-(j-i)<k0) break; const d=verts[i].distanceTo(verts[j]); if(d<m) m=d; } return m/sn; };
      toRest(()=>rknot(30, 5), 1, 1, 6); W.D={gap0:gap()}; H.setSlider('thick', 1.6); if(window.__physFlush) window.__physFlush(); W.D.gapT=gap(); W.D.key=constsKey();
      seeded(1010, ()=>{ H.el('stir').onclick(); W.D.w1=_msWins.map(w=>({key:w.key, rest:!!w.restWin})); W.D.E0=_stirE0; let k=0; while(_stir && k<400000){ window.__knotStir(50); k+=50; } }); runEnd(400000);
      W.D.end={gap:gap(), best:_msBest? _msBest.key : null, shown:normE(), E1:_lastTryE, low:D().lower, status:status().slice(0,240)}; window.__stirAutoPending=null; }
    restore(); out.restwin=W; const A=W.A, fE=fmtE;
    checks.restwin=W.p0.wins===0 && !W.p0.carry && /^P done · Min: /.test(W.p0.status) &&
      W.start.wins===1 && W.start.rest && W.start.E===E0 && W.start.same===0 && !!W.start.carry && W.start.carry.rest && W.start.carry.E===E0 &&
      A.wins.length===2 && A.wins[0].rest && A.wins[0].E===E0 && A.wins[1].E===A.E1 && A.det===A.kdet &&   /* det диаграммы — на момент части A (часть D строит другой узел) */
     
      (A.E1>E0*(1+SREP.same)? (A.lower===false && A.back<1e-9 && Math.abs(A.shown/E0-1)<1e-12 && A.pending && new RegExp('^P done \\(round 1 after S\\) · Min: '+rx(fE(E0))+' \\(1: '+rx(fE(E0))+', 2: '+rx(fE(A.E1))+'\\) .* · no lower minimum found$').test(A.status))
        : (A.E1<E0*(1-SREP.same) && Math.abs(A.shown/A.E1-1)<1e-12)) &&
      (!node22 || A.E1>E0*(1+SREP.same)) &&   // на Node 22 раунд этого узла кончается выше (55.9 против 53.5) — случай, ради которого правка
      W.B.mid.stir && /^S cancelled/.test(W.B.cancel) && /^P done · Min: [^,(]+ \(1: [^,)]+\)$/.test(W.B.end.status) && Math.abs(W.B.end.E/E0b-1)<1e-9 &&
      !isFinite(W.C.E0) && W.C.wins===0 && !W.C.carry && W.C.stir &&
      W.B.afterCancel.wins===0 && !W.B.afterCancel.carry && W.B.end.wins===0 &&
      W.D.gap0>0.999 && W.D.gapT<0.99 && W.D.key==='1.6' && eq(W.D.w1, [{key:'1', rest:true}]) && !isFinite(W.D.E0) &&
      W.D.end.gap>0.999 && W.D.end.best==='1.6' && Math.abs(W.D.end.shown/W.D.end.E1-1)<1e-12 && W.D.end.low===true && !/lower minimum/.test(W.D.end.status); }

  restore(); out.checks=checks; out.nChecks=Object.keys(checks).length; out.ok=Object.values(checks).length>0 && Object.values(checks).every(Boolean);
  return out;
})()
