// parpause.js — ПАУЗА ПАРАЛЛЕЛЬНОЙ СЕРИИ (5.12; переписан в 5.13-exp под возобновляемую серию).   cd test && node harness.js parpause.js
// На сайте (https) попытки серии считают воркеры. 5.12: Stop до конца первой попытки больше не выбрасывает счёт и не гасит Stir (жалоба владельца:
// «в публичной версии кнопка Stir после нажатия stop не активна»). 5.13: остановленная серия хранится (_parHold), Resume снова запускает воркеры всех
// незаконченных попыток (остановленные — со своих снимков), кнопка Stir доступна после любого Stop и во время идущей серии.
// Стенд: воркеры подставные (сообщения шлём вручную, как в uisel.js; воркер попытки — последний созданный для неё, wk(k)), но снимки — НАСТОЯЩИЕ формы
// того же узла, снятые с попытки главного потока (середина набухания, распрямление, покой) и округлённые до одинарной точности. Что остановленная
// попытка действительно продолжается внутри воркера, проверяет rodlab/par_resume.js (настоящий исходник воркера). Разделы (PP_ONLY=<через запятую>):
//   early     — три попытки идут (Stir уже доступна), ни одна не кончена, Stop: в главном виде снимок попытки 1, ядро создано, длина нити прежняя,
//               Stir доступна, кнопка «Resume», статус «paused · try 1 of 3 stopped at E … (not at rest)», окна «stopped», серия ждёт (_parHold);
//   stir      — оттуда Stir: раунд идёт и кончается, P до покоя; тип узла, запрет 3×D, рёбра и длина нити целы; серия брошена — Physics её не возобновляет;
//   resume    — оттуда Resume: воркеры всех незаконченных попыток созданы заново — остановленным resume и их снимок (без диаграммы), не начатой диаграмма;
//               на экране сразу снимок паузы и её счётчики, шаги продолжаются, время паузы в «N s parallel» не входит, доля 0.99999 — не «swelling»;
//               второй Stop сразу после Resume снимков не теряет; серия кончается итогом всех попыток;
//   swelling  — остановлена посреди набухания: нить в главном виде тонкая, в статусе «· swelling NN%», Stir с неё работает;
//   selected  — главный вид следил за попыткой, выбранной кликом, — после Stop остаётся она;
//   nosnap    — Stop до первого снимка: лифт диаграммы, Stir доступна, «Resume», окна «not started»; Resume — вся серия заново; Stir с лифта работает;
//   best      — есть законченная попытка: она в главном виде, «P done · Min: … paused», «Resume»; Resume досчитывает остальные, она остаётся в зачёте;
//   otherkey  — законченная попытка посчитана при другой Thick. (в зачёт не идёт): в главном виде снимок идущей попытки;
//   badsnap   — снимок с нечислом / с касанием прядей: лифт, следов нет (ключ толщины, Ê прошлого шага), попытка при Resume считается заново;
//   discard   — Clear и новый узел в паузе и посреди идущей серии: серия брошена, Stir погашена, окон нет;
//   finwin    — окно законченной попытки (при другой Thick.) остаётся и после Resume, и в итоге серии;
//   clickwin  — в паузе кликнули окно ДРУГОЙ остановленной попытки: в главном виде она (последний настоящий снимок, ядро, своя доля набухания);
//               после Resume главный вид следит за ней;
//   keptsel   — лучшей в зачёте нет, до Stop кликом выбрано законченное окно: оно остаётся; окно остановленной попытки оттуда выбирается так же;
//   queue, nosnapwin — окна без настоящего снимка подписаны «not started» и в паузе не выбираются; Resume: попытки со снимками — первыми;
//   camera    — кадр при Stop не подгоняется рывком, если попытка в главном виде та же, и подгоняется сразу, если форму подменили;
//   clickfin  — в паузе кликнули окно ЗАКОНЧЕННОЙ попытки: статус «paused», кнопка остаётся «Resume»;
//   badclick  — ядро не принимает снимок окна, по которому кликнули, — отказ, главный вид прежний, при Resume эта попытка считается заново;
//               негоден снимок попытки, за которой следил вид, — в главном виде следующая;
//   stirlive  — Stir поверх идущей серии: раунд с последнего снимка попытки на экране; с законченной лучшей — она остаётся окном №1;
//               с законченного окна, выбранного кликом, — раунд с него;
//   rejected  — воркер отверг снимок при возобновлении (reason 'error'): попытка считается заново, сбоем не помечена, её окно снова показывает лифт;
//   settings  — Thick. и Tries сменили в паузе: воркерам — нынешняя толщина, в итоге «settings changed mid-run», серия прежней длины;
//   fallback  — воркер не создаётся при Resume: с законченной попыткой серия кончается ею, без неё — счёт одной нитью.
(async ()=>{ const H=global.__H; window.__noAutoSave=true; window.__noAutoThick=true; const env=process.env, out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')}, checks={};
  if(out.engine!=='rod') return Object.assign(out, {skipped:'rod engine only', ok:true});
  const path=global.__require('path'), lab=global.__require(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js'));
  const only=(env.PP_ONLY||'early,stir,resume,swelling,selected,nosnap,best,otherkey,badsnap,discard,finwin,clickwin,keptsel,queue,camera,clickfin,nosnapwin,badclick,stirlive,rejected,settings,fallback').split(',');
  // --- подставной DOM окон и воркеры (как в uisel.js)
  const mkCls=()=>{ const s=new Set(); return {add:(...a)=>a.forEach(x=>s.add(x)), remove:(...a)=>a.forEach(x=>s.delete(x)), toggle:(x,f)=>{ if(f===undefined) f=!s.has(x); if(f) s.add(x); else s.delete(x); return f; }, contains:x=>s.has(x), list:()=>[...s]}; };
  function mkEl(tag){ const L={}; const el={tag, classList:mkCls(), dataset:{}, style:{}, children:[], parentNode:null, textContent:'', q:{},
    set className(v){ el.classList.add(v); }, get className(){ return el.classList.list().join(' '); }, set innerHTML(v){ el._html=v; el.textContent=v.replace(/<[^>]+>/g,''); }, get innerHTML(){ return el._html||''; },
    querySelector:(sel)=>{ if(!el.q[sel]) el.q[sel]=mkEl('sub'); return el.q[sel]; }, querySelectorAll:()=>[], getBoundingClientRect:()=>({left:0,top:0,width:172,height:172,right:172,bottom:172}),
    addEventListener:(t,f)=>{ (L[t]=L[t]||[]).push(f); }, removeEventListener:()=>{}, dispatch:(t,ev)=>{ for(const f of (L[t]||[])) f(ev); },
    appendChild:(c)=>{ el.children.push(c); c.parentNode=el; }, removeChild:(c)=>{ el.children=el.children.filter(x=>x!==c); c.parentNode=null; }, insertBefore:(c)=>{ el.children.push(c); c.parentNode=el; } }; return el; }
  document.createElement=(tag)=>mkEl(tag);
  const dock=H.el('msDock'); dock.querySelectorAll=()=>[]; dock.appendChild=(c)=>{ (dock.children=dock.children||[]).push(c); c.parentNode=dock; }; dock.removeChild=(c)=>{ dock.children=(dock.children||[]).filter(x=>x!==c); c.parentNode=null; }; dock.insertBefore=dock.appendChild;
  let W=[]; global.Worker=class{ constructor(){ this.msgs=[]; this.onmessage=null; this.onerror=null; this.dead=false; W.push(this); } postMessage(m){ this.msgs.push(m); } terminate(){ this.dead=true; } };
  const parAvail0=parAvailable, url0=_parWorkerURL; const fake=on=>{ if(on){ parAvailable=()=>true; _parWorkerURL=()=>'fake'; } else { parAvailable=()=>false; } };
  // --- замеры
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } };
  const f32=vs=>{ const f=new Float32Array(vs.length*3); for(let i=0;i<vs.length;i++){ f[3*i]=vs[i].x; f[3*i+1]=vs[i].y; f[3*i+2]=vs[i].z; } return f; };
  const f64=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const per=vs=>{ let t=0; for(let i=0;i<vs.length;i++) t+=vs[i].distanceTo(vs[(i+1)%vs.length]); return t; };
  const edgeDev=vs=>{ const l0=per(vs)/vs.length; let m=0; for(let i=0;i<vs.length;i++) m=Math.max(m, Math.abs(vs[i].distanceTo(vs[(i+1)%vs.length])/l0-1)); return m; };
  const cen=vs=>{ const c=new THREE.Vector3(); for(const v of vs) c.add(v); return c.multiplyScalar(1/vs.length); };
  const maxd=(a,b)=>{ if(!a || !b || a.length!==b.length) return Infinity; const ca=cen(a), cb=cen(b); let m=0; for(let i=0;i<a.length;i++) m=Math.max(m, a[i].clone().sub(ca).distanceTo(b[i].clone().sub(cb))); return m; };
  const holdFlag=()=>(typeof _parHold==='undefined'? null : !!_parHold);   // на странице до 5.13 остановленная серия не хранится — проверки падают, а не тест
  const status=()=>H.dbg().status, btn=()=>window.__stirDbg().buttons[0], playTxt=()=>H.el('play').textContent, cap=w=>w.el? w.el.querySelector('.msE').textContent : null;
  const runEnd=(bud)=>{ let k=0; while(H.running() && k<bud){ H.step(20); k+=20; } return k; };
  const clearNow=()=>+lab.clearance(f64(verts), 3*zoneCoef*thickCoef*(per(verts)/UNIT_DIV)*_thickFit).clear.toFixed(6);
  const KN=env.PP_KNOT||'r20', TH=+(env.PP_THICK||6);   // Thick. 6: набухание длится ~20 шагов — есть снимок «посреди набухания» (при Thick. 3 оно кончается за три шага)
  const knot=()=>{ H.el('clear').onclick(); if(H.running()) H.play(); H.setSlider('thick', TH); H.setSlider('zone', 1); if(window.__physFlush) window.__physFlush(); seeded(7, ()=>{ if(/^r\d+$/.test(KN)){ let t=0; do{ randomKnot(+KN.slice(1)); }while(isUnknot && t++<30); } else H.clickPreset(KN); }); if(typeof _fatOn!=='undefined') _fatOn=false; };
  // --- настоящие формы: одна попытка главного потока — снимки посреди набухания, посреди распрямления и в покое
  fake(false); knot(); const det0=knotDet, liftLen=per(verts); H.set({ms:1}); seeded(11, ()=>H.play());
  let SW=null, ST=null, g=0; while(H.running() && g++<4000){ H.step(1); if(!SW && _inflate<0.8 && _inflate>0.3) SW={verts:verts.map(v=>v.clone()), infl:_inflate, E:normE()}; if(!ST && _inflate>=1 && g>=40) { ST={verts:verts.map(v=>v.clone()), infl:1, E:normE()}; break; } }
  runEnd(60000); const REST={verts:verts.map(v=>v.clone()), E:normE()}; out.shapes={N, det0, liftLen:+liftLen.toFixed(4), swelling:SW? {infl:+SW.infl.toFixed(3), E:+SW.E.toFixed(1)} : null, straightening:ST? {E:+ST.E.toFixed(2)} : null, restE:+REST.E.toFixed(3), restStatus:status().slice(0,60)};
  if(!SW || !ST) return Object.assign(out, {error:'no real snapshots captured', ok:false});
  const wk=k=>{ for(let i=W.length-1;i>=0;i--){ const m=W[i].msgs[0]; if(m && m.k===k) return W[i]; } return null; };   // воркер попытки k — последний созданный для неё (после Resume у попытки новый воркер)
  const prog=(k, S, steps)=>wk(k).onmessage({data:{type:'progress', steps:(steps||100), sstep:(S.infl>=1? 60 : 0), E:S.E, inflate:S.infl, stiff:false, thick:1, motion:0.1, verts:f32(S.verts)}});
  const done=(k, vs, E, key)=>wk(k).onmessage({data:{type:'done', E, verts:f32(vs), thick:1, steps:900, det:det0, runDet:det0, key:(key===undefined? constsKey() : key), circle:false, jammed:false, reason:'equilibrium'}});
  const start=(tries, cores)=>{ W=[]; navigator.hardwareConcurrency=cores||9; fake(true); knot(); H.set({ms:tries}); H.play(); return {par:!!_par, K:_par && _par.K, active:_par? _par.active.size : 0, lift:verts.map(v=>v.clone())}; };
  const state=()=>({hold:holdFlag(), par:!!_par, running:H.running(), N, stirDisabled:btn().disabled, play:playTxt(), status:status().slice(0,120), rod:!!_rod && _rodFor===verts, infl:+_inflate.toFixed(4), fresh:_liftFreshOf===verts, best:!!_msBest, shown:_msShown? _msShown.k : null, sel:_msSel? _msSel.k : null, caps:_msWins.slice().sort((a,b)=>a.k-b.k).map(cap), E:+normE().toFixed(2), det:_detRobust(3), edge:+edgeDev(verts).toExponential(1), lenRel:+(per(verts)/liftLen-1).toExponential(1), drawn:+(tubeRadius*swellShown(_inflate, _thickFit)/(0.5*thickCoef*unitLen())).toFixed(4)});
  const driveStir=()=>{ window.__stirAutoPending=false; H.el('stir').onclick(); const started={stir:!!_stir, status:status().slice(0,60)}; let n=0; while(_stir && n++<600) window.__knotStir(25); runEnd(120000); let more=0; while((window.__stirAutoPending || _stir || H.running()) && more++<12){ window.__stirAutoPending=false; while(_stir) window.__knotStir(200); runEnd(120000); }
    return {started, end:{status:status().slice(0,170), running:H.running(), stir:!!_stir, det:_detRobust(3), clear:clearNow(), edge:+edgeDev(verts).toExponential(1), lenRel:+(per(verts)/liftLen-1).toExponential(1), E:+normE().toFixed(3), wins:_msWins.length}}; };

  // --- возобновление серии: какие воркеры созданы и что им послано; доведение серии до конца подставными итогами
  const runsOf=(from)=>W.slice(from).map(w=>{ const m=w.msgs[0]||{}; return {k:m.k, resume:!!m.resume, n:m.lift? m.lift.length/3 : 0, len0:m.len0||0, diagram:!!m.diagram, thick:m.thick, zone:m.zone}; });
  const liftIs=(w, S)=>(w && w.msgs[0] && w.msgs[0].lift)? +maxd(_vertsFromFlat(w.msgs[0].lift), S.verts).toExponential(1) : Infinity;
  const finish=(E0)=>{ let g=0; while(_par && g++<30){ const ks=[..._par.active.keys()]; if(!ks.length) break; for(const k of ks){ if(_par && _par.active.has(k)) done(k, REST.verts, (E0||REST.E)+0.01*k); } }
    return {ended:!_par, status:status().slice(0,150), play:playTxt(), stirDisabled:btn().disabled, wins:_msWins.length, caps:_msWins.slice().sort((a,b)=>a.k-b.k).map(cap), det:_detRobust(3), hold:holdFlag(), best:_msBest? +_msBest.E.toFixed(3) : null, mainIsRest:+maxd(verts, REST.verts).toExponential(1), steps:_msSteps.slice()}; };
  const stirRun=()=>{ let n=0; while(_stir && n++<600) window.__knotStir(25); runEnd(120000); let more=0; while((window.__stirAutoPending || _stir || H.running()) && more++<12){ window.__stirAutoPending=false; while(_stir) window.__knotStir(200); runEnd(120000); }
    return {status:status().slice(0,170), running:H.running(), stir:!!_stir, det:_detRobust(3), clear:clearNow(), edge:+edgeDev(verts).toExponential(1), lenRel:+(per(verts)/liftLen-1).toExponential(1), hold:holdFlag(), play:playTxt(), wins:_msWins.length}; };

  try{   // на странице до 5.13 разделы обрываются исключением (воркер попытки после «Resume» не создан) — тест сообщает об этом, а не падает
  if(only.includes('early') || only.includes('stir')){ const s0=start(3); prog(0, ST); prog(1, SW); prog(2, SW); parRender(); const mid=state(); H.play(); const st=state(); st.mainIsSnap=+maxd(verts, ST.verts).toExponential(1); out.early={start:{par:s0.par, K:s0.K, active:s0.active}, mid:{stirDisabled:mid.stirDisabled, play:mid.play, par:mid.par}, afterStop:st};
    checks.earlyKeepsShape=s0.par && s0.K===3 && mid.par && mid.play==='Stop' && !st.par && !st.running && st.mainIsSnap<1e-4 && st.N===ST.verts.length && st.rod && !st.fresh && !st.best && st.det===det0 && st.edge<1e-5 && Math.abs(st.lenRel)<1e-9 && Math.abs(st.E-ST.E)<0.02*ST.E;   // длина нити после паузы — прежняя (снимок одинарной точности приведён к длине серии)
    checks.stirEnabledDuringSeries=mid.stirDisabled===false;   // 5.13: кнопка Stir доступна и пока серия идёт
    checks.earlyStirEnabled=st.stirDisabled===false && st.play==='Resume' && st.hold===true && /^paused · try 1 of 3 stopped at E [\d.e+]+ \(not at rest\)$/.test(st.status) && st.caps.join('|')==='stopped|stopped|stopped' && st.shown===1 && st.sel===null && st.drawn===1;
    if(only.includes('stir')){ const r=driveStir(); out.stir=r; out.stir.holdAfter=holdFlag(); H.play(); const again={par:!!_par, running:H.running(), status:status().slice(0,40)}; if(H.running()) H.play(); out.stir.again=again;
      checks.stirFromStopped=r.started.stir && /^S \(Stir/.test(r.started.status) && r.end.wins===0 && !r.end.running && !r.end.stir && /^P done \(round 1 after S\) · Min: /.test(r.end.status) && /S: pears ×4 \(Stir\) /.test(r.end.status) && !/error|cannot start/.test(r.end.status) && r.end.det===det0 && r.end.clear>=0.999999 && r.end.edge<1e-9 && Math.abs(r.end.lenRel)<1e-9 &&
        out.stir.holdAfter===false && !again.par && again.running; } }   // раунд Stir серию бросает: следующая Physics — одна нить с этой формы, а не возобновление серии

  if(only.includes('resume')){ const pn0=performance.now, pnOwn=Object.prototype.hasOwnProperty.call(performance, 'now'); let clockOff=0; performance.now=function(){ return pn0.call(performance)+clockOff; };   // часы теста: пауза «длится» минуту
    start(3); prog(0, ST, 100); prog(1, SW, 30); parRender(); H.play(); clockOff+=60000; const st=state(), n0=W.length; H.play();
    const R=state(), runs=runsOf(n0), l0=liftIs(W[n0], ST), l1=liftIs(W[n0+1], SW); parRender(); const mainIs=+maxd(verts, ST.verts).toExponential(1), a0=_par? _par.active.get(0) : null, seeded0=a0? {steps:a0.steps, sstep:a0.sstep, infl:a0.inflate} : null, oldDead=W.slice(0, n0).every(w=>w.dead);
    wk(0).onmessage({data:{type:'progress', steps:50, sstep:50, E:ST.E, inflate:1, stiff:false, thick:1, motion:0.1, verts:f32(ST.verts)}}); const cont=_par? {steps:_par.active.get(0).steps, sstep:_par.active.get(0).sstep} : null;
    wk(0).onmessage({data:{type:'progress', steps:51, sstep:51, E:ST.E, inflate:0.999992, stiff:false, thick:1, motion:0.1, verts:f32(ST.verts)}}); const st99=status().slice(0,110);   // ядро воркера из снимка одинарной точности сообщает долю 0.99999 — это не набухание
    H.play(); const st2=state(), n1=W.length; H.play(); const runs2=runsOf(n1), l1b=liftIs(W[n1+1], SW);   // второй Stop сразу после Resume: у попытки 2 новых снимков нет — её снимок первой паузы не потерян
    const fin=finish(); if(pnOwn) performance.now=pn0; else delete performance.now;
    out.resume={st99, afterStop:{play:st.play, status:st.status, hold:st.hold}, resumed:{par:R.par, running:R.running, play:R.play, stirDisabled:R.stirDisabled, status:R.status, caps:R.caps, hold:R.hold, shown:R.shown}, runs, lift0:l0, lift1:l1, mainIs, seeded0, cont, oldDead, second:{status:st2.status, caps:st2.caps, runs:runs2, lift1:l1b}, end:fin};
    checks.resumeRelaunchesSeries=st.play==='Resume' && st.hold===true && R.par && !R.running && R.play==='Stop' && R.hold===false && !R.stirDisabled && oldDead && runs.length===3 && runs.map(q=>q.k).join()==='0,1,2' && runs[0].resume && runs[1].resume && !runs[2].resume && runs[2].diagram && !runs[0].diagram &&
      l0<1e-5 && l1<1e-5 && Math.abs(runs[0].len0/liftLen-1)<1e-9 && R.caps.join('|')==='running|running|running' && /^P \(Physics\) · tries 0\/3 done, 3 running · \d+% · straightening, step 60 · E /.test(R.status) && R.shown===1 && mainIs<1e-4;   // остановленные попытки — со своих снимков (без диаграммы и нового лифта), не начатая — с нуля; на экране сразу снимок паузы и её счётчики
    checks.resumeKeepsCounters=!!seeded0 && seeded0.steps===100 && seeded0.sstep===60 && seeded0.infl===1 && !!cont && cont.steps===150 && cont.sstep===110;   // шаги и «straightening, step N» продолжаются, а не начинаются с нуля
    checks.secondPauseKeepsSnapshots=/^paused · try 1 of 3 stopped/.test(st2.status) && st2.caps.join('|')==='stopped|stopped|not started' && runs2.length===3 && runs2[0].resume && runs2[1].resume && !runs2[2].resume && l1b<1e-5;
    checks.resumedSeriesEnds=fin.ended && /^P done · Min: [\d.]+ \(1: [\d.]+, 2: [\d.]+, 3: [\d.]+\).* s parallel$/.test(fin.status) && fin.play==='Physics' && !fin.stirDisabled && fin.wins===3 && fin.det===det0 && fin.hold===false && fin.mainIsRest<1e-4 && fin.steps.indexOf(1051)>=0 && / · \d(\.\d)? s parallel$/.test(fin.status) && /straightening, step 111/.test(st99) && !/swelling/.test(st99); }   // итог серии — все три попытки; шаги возобновлённой попытки — с теми, что были до пауз (100 + 51 + 900); время паузы в «N s parallel» не входит

  if(only.includes('swelling')){ start(3); prog(0, SW); prog(1, ST); parRender(); H.play(); const st=state(); st.mainIsSnap=+maxd(verts, SW.verts).toExponential(1); const r=driveStir(); out.swelling={afterStop:st, stir:r};
    { const m=/^paused · try 1 of 3 stopped at E [\d.e+]+ · swelling (\d+)% \(not at rest\)$/.exec(st.status); checks.swellingInStatus=!!m && +m[1]===Math.floor(100*st.infl) && +m[1]>0 && +m[1]<95; }   // нить в главном виде тонкая — статус говорит почему
    if(typeof parSnapStatus==='function'){ const k=_inflate; _inflate=0.999992; const a=parSnapStatus(1, 3); _inflate=0.5; const b=parSnapStatus(1, 3); _inflate=k; out.swelling.texts=[a, b];   // доля 0.99999 (ядро из снимка одинарной точности у попытки, которая уже распрямляется) — не набухание
      checks.swellingNotAt99=!/swelling/.test(a) && /· swelling 50% \(not at rest\)$/.test(b); } else checks.swellingNotAt99=false;
    checks.swellingThinAndStirs=st.mainIsSnap<1e-4 && st.rod && st.infl<0.95 && st.infl>0.02 && Math.abs(st.infl-SW.infl)<0.15 && st.drawn<1 && st.drawn>=0.12 && !st.stirDisabled && st.play==='Resume' && r.started.stir && !r.end.running && /^P done \(round 1 after S\)/.test(r.end.status) && !/error|cannot start/.test(r.end.status) && r.end.det===det0 && r.end.clear>=0.999999 && r.end.edge<1e-9; }

  if(only.includes('selected')){ start(3); prog(0, SW); prog(1, SW); prog(2, ST); parRender(); msSelect(_par.wins[2]); parRender(); const pv=_par.preview? _par.preview.k : null; H.play(); const st=state(); st.mainIsSel=+maxd(verts, ST.verts).toExponential(1); out.selected={preview:pv, afterStop:st};
    checks.selectedStays=pv===2 && st.mainIsSel<1e-4 && st.shown===3 && st.sel===null && !st.stirDisabled && /^paused · try 3 of 3 stopped/.test(st.status); }

  if(only.includes('nosnap')){ const s0=start(3); H.play(); const st=state(); st.mainIsLift=+maxd(verts, s0.lift).toExponential(1); const n0=W.length; H.play(); const R=state(), runs=runsOf(n0), fin=finish();
    start(3); H.play(); const r=driveStir();   // и Stir с такой паузы: ядра ещё нет — раунд создаёт его сам, как при Stir на первом шаге P одной нити
    out.nosnap={afterStop:st, resumed:{par:R.par, caps:R.caps, runs}, end:fin, stir:r};
    checks.noSnapPauseResumable=!st.par && st.mainIsLift<1e-9 && st.fresh && st.stirDisabled===false && st.play==='Resume' && st.status==='paused' && st.caps.join('|')==='not started|not started|not started' && st.hold===true &&
      R.par && runs.length===3 && runs.every(q=>!q.resume && q.diagram) && R.caps.join('|')==='running|running|running' && fin.ended && fin.wins===3 && /^P done · Min: [\d.]+ \(1: [\d.]+, 2: [\d.]+, 3: [\d.]+\)/.test(fin.status);   // снимков нет ни у одной попытки: серия начинается заново, окон-сирот нет
    checks.noSnapStirWorks=r.started.stir && !r.end.running && !r.end.stir && /^P done \(round \d after S\)/.test(r.end.status) && !/error|cannot start/.test(r.end.status) && r.end.det===det0 && r.end.clear>=0.999999 && r.end.edge<1e-9 && Math.abs(r.end.lenRel)<1e-9 && holdFlag()===false; }

  if(only.includes('best')){ start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E); parRender(); H.play(); const st=state(); st.mainIsRest=+maxd(verts, REST.verts).toExponential(1); const n0=W.length; H.play(); const R=state(), runs=runsOf(n0), fin=finish(REST.E+1); out.best={afterStop:st, resumed:{par:R.par, caps:R.caps, runs, status:R.status}, end:fin};
    checks.bestPauseResumable=!st.par && st.best && st.mainIsRest<1e-4 && !st.stirDisabled && st.play==='Resume' && st.hold===true && /^P done · Min: [\d.]+ \(1: —, 2: [\d.]+, 3: —\) paused$/.test(st.status) && st.shown===2 && st.caps[0]==='stopped' && st.caps[2]==='stopped' &&
      R.par && runs.map(q=>q.k).join()==='0,2' && runs.every(q=>q.resume) && R.caps[0]==='running' && R.caps[2]==='running' && /^P \(Physics\) · tries 1\/3 done, 2 running/.test(R.status) && fin.ended && fin.wins===3 && /^P done · Min: [\d.]+ \(1: [\d.]+, 2: [\d.]+, 3: [\d.]+\)/.test(fin.status) && Math.abs(fin.best-REST.E)<1e-3 && fin.mainIsRest<1e-4; }   // законченная попытка остаётся в зачёте, две остановленные досчитываются

  if(only.includes('otherkey')){ start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E, '9'); parRender(); H.play(); const st=state(); st.mainIsSnap=+maxd(verts, ST.verts).toExponential(1); out.otherkey=st;
    checks.otherKeyGetsSnapshot=!st.par && !st.best && st.mainIsSnap<1e-4 && st.rod && !st.stirDisabled && st.play==='Resume' && /^paused · try 1 of 3 stopped/.test(st.status); }

  if(only.includes('badsnap')){ const B={}; const touching=()=>{ const bad={verts:ST.verts.map(v=>v.clone()), infl:1, E:ST.E}; const n=bad.verts.length, j=(n>>1); bad.verts[j].copy(bad.verts[2]); bad.verts[j+1].copy(bad.verts[3]); return bad; };   // две несмежные пары вершин совпали — ломаная касается сама себя: ядро такой снимок не примет
    { start(3); _coreKey='zz'; _ePrev=123.456; H.play(); B.control={coreKey:_coreKey, ePrev:_ePrev}; }   // контроль: снимка нет вовсе — что остаётся от подставленных значений на прежнем пути
    { start(3); _coreKey='zz'; _ePrev=123.456; let threw=null; try{ prog(0, touching()); H.play(); }catch(e){ threw=String(e).slice(0,80); } B.kept={threw, coreKey:_coreKey, ePrev:_ePrev}; }   // отвергнутый снимок не должен оставить следов: ключ толщины и Ê прошлого шага — как без снимка
    { const s0=start(3); const bad={verts:ST.verts.map(v=>v.clone()), infl:1, E:ST.E}; bad.verts[5].x=NaN; let threw=null; try{ prog(0, bad); H.play(); }catch(e){ threw=String(e).slice(0,80); } const st=state(); st.mainIsLift=+maxd(verts, s0.lift).toExponential(1); B.nan=Object.assign({threw}, st); }
    { const s0=start(3); const ck0=_coreKey; let threw=null; try{ prog(0, touching()); H.play(); }catch(e){ threw=String(e).slice(0,80); } const st=state(); st.mainIsLift=+maxd(verts, s0.lift).toExponential(1); const n0=W.length; H.play(); const runs=runsOf(n0); const fin=finish(); B.touch=Object.assign({threw, rodErr:_rodErr, coreKeySame:_coreKey===ck0, runs, ended:fin.ended}, st); }
    out.badsnap=B;
    checks.badSnapFallsBack=[B.nan, B.touch].every(q=>q.threw===null && !q.par && q.mainIsLift<1e-9 && q.fresh && q.stirDisabled===false && q.play==='Resume' && q.status==='paused' && q.caps.join('|')==='not started|not started|not started') && B.touch.rodErr==='' && B.touch.coreKeySame && B.touch.runs.length===3 && B.touch.runs.every(q=>!q.resume) && B.touch.ended;   // негодный снимок: в главном виде лифт, попытка при Resume считается заново
    checks.badSnapLeavesNoTrace=B.kept.threw===null && B.control.coreKey==='zz' && B.kept.coreKey===B.control.coreKey && B.kept.ePrev===B.control.ePrev; }

  if(only.includes('discard')){ start(3); prog(0, ST); prog(1, SW); parRender(); H.el('clear').onclick(); const a={par:!!_par, n:verts.length, stirDisabled:btn().disabled, play:playTxt(), hold:holdFlag()};
    start(3); prog(0, ST); parRender(); H.play(); const h1=holdFlag(); H.el('clear').onclick(); const b={n:verts.length, stirDisabled:btn().disabled, play:playTxt(), hold:holdFlag(), wins:_msWins.length};   // Clear в паузе
    start(3); prog(0, ST); parRender(); H.play(); seeded(9, ()=>randomKnot(12)); const c={hold:holdFlag(), stirDisabled:btn().disabled, play:playTxt(), wins:_msWins.length};   // новый узел в паузе
    start(3); prog(0, ST); parRender(); seeded(9, ()=>randomKnot(12)); const d={par:!!_par, hold:holdFlag(), stirDisabled:btn().disabled, play:playTxt(), wins:_msWins.length};   // новый узел посреди идущей серии: Stir гаснет (узел ещё не считался)
    out.discard={clearRunning:a, holdBefore:h1, clearPaused:b, newKnotPaused:c, newKnotRunning:d};
    checks.discardClean=!a.par && a.n===0 && a.stirDisabled && a.hold===false && h1===true && b.n===0 && b.stirDisabled && b.hold===false && b.play==='Physics' && b.wins===0 && c.hold===false && c.stirDisabled && c.play==='Physics' && c.wins===0 && !d.par && d.hold===false && d.stirDisabled && d.play==='Physics' && d.wins===0; }

  if(only.includes('finwin')){ start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E, '9'); parRender(); H.play(); const st=state(), n0=W.length; H.play(); const R=state(), runs=runsOf(n0), fin=finish(REST.E+2);
    out.finwin={afterStop:{play:st.play, caps:st.caps}, resumed:{par:R.par, caps:R.caps, runs}, end:fin};
    checks.finishedWindowStays=st.play==='Resume' && st.caps.length===3 && R.par && R.caps.length===3 && R.caps[0]==='running' && /Thick 9$/.test(R.caps[1]) && R.caps[2]==='running' && runs.map(q=>q.k).join()==='0,2' && fin.ended && fin.wins===3 && /Thick 9$/.test(fin.caps[1]) && /^P done · Min: /.test(fin.status) && fin.det===det0; }   // окно законченной попытки (при другой Thick.) остаётся и после Resume, и в итоге серии

  if(only.includes('clickwin')){ start(3); prog(0, ST); prog(1, ST); prog(1, SW); prog(2, SW); parRender();   // у попытки 2 два снимка: кадр её окна — интерполяция между ними
    const w2=_par.wins[1], frameIsOld=+maxd(w2.verts, ST.verts).toExponential(1); H.play(); const st=state(), winIsSnap=+maxd(w2.verts, SW.verts).toExponential(1), stoppedFlags=_msWins.map(w=>!!w.stopped).join();
    const okSel=msSelect(w2); const c=state(); c.mainIsWin2=+maxd(verts, SW.verts).toExponential(1);
    const n0=W.length; H.play(); parRender(); const R=state(); R.mainIsWin2=+maxd(verts, SW.verts).toExponential(1); const runs=runsOf(n0), fin=finish();
    out.clickwin={frameIsOld, winIsSnap, stoppedFlags, afterStop:{status:st.status, shown:st.shown}, okSel, afterClick:c, resumed:{par:R.par, shown:R.shown, mainIsWin2:R.mainIsWin2, runs}, end:fin};
    checks.windowHoldsRealSnapshot=winIsSnap<1e-4 && stoppedFlags==='true,true,true';   // до Stop кадр окна — промежуточный, после — последний снимок воркера
    checks.clickOtherStopped=/^paused · try 1 of 3 stopped/.test(st.status) && okSel===true && c.mainIsWin2<1e-4 && c.shown===2 && c.rod && c.infl<0.95 && c.drawn<1 && c.hold===true && c.play==='Resume' && !c.stirDisabled && /^paused · try 2 of 3 stopped at E [\d.e+]+ · swelling \d+% \(not at rest\)$/.test(c.status) &&
      R.par && R.shown===2 && R.mainIsWin2<1e-4 && runs.length===3 && runs.every(q=>q.resume) && fin.ended && /^P done · Min: /.test(fin.status) && fin.det===det0; }   // после Resume главный вид следит за выбранной попыткой

  if(only.includes('keptsel')){ start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E, '9'); parRender(); const okSel=msSelect(_par.wins[1]); H.play(); const st=state(); st.mainIsRest=+maxd(verts, REST.verts).toExponential(1); out.keptsel=Object.assign({okSel}, st);
    checks.selectedFinishedStays=okSel===true && !st.par && !st.best && st.mainIsRest<1e-4 && st.shown===2 && !st.stirDisabled && st.play==='Resume' && st.status==='paused' && st.hold===true && st.caps[0]==='stopped' && /Thick 9$/.test(st.caps[1]);
    const w3=_msWins.find(w=>w.k===3), ok3=msSelect(w3), c=state(); c.mainIsSW=+maxd(verts, SW.verts).toExponential(1); out.keptsel.thenStopped=Object.assign({ok3}, c);   // из такой паузы окно остановленной попытки выбирается так же, как из паузы со снимком: ядро, тонкая нить, «Resume»
    checks.keptSelThenStopped=ok3===true && c.mainIsSW<1e-4 && c.shown===3 && c.rod && c.infl<0.95 && c.drawn<1 && c.play==='Resume' && !c.stirDisabled && /^paused · try 3 of 3 stopped at E [\d.e+]+ · swelling \d+% \(not at rest\)$/.test(c.status); }

  if(only.includes('queue')){ const s0=start(5, 4); const act=_par? _par.active.size : 0; prog(0, ST); prog(1, SW); parRender(); H.play(); const st=state(), main0=verts.map(v=>v.clone());
    const w5=_msWins.find(w=>w.k===5), w3=_msWins.find(w=>w.k===3), okIdle=msSelect(w5), okIdle3=msSelect(w3) /* №5 воркер не начинал, №3 начал, но снимка не прислал */, c=state(); c.moved=+maxd(verts, main0).toExponential(1);
    const n0=W.length; H.play(); const R=state(), runs=runsOf(n0), fin=finish();
    out.queue={active:act, K:s0.K, afterStop:{status:st.status, caps:st.caps, play:st.play}, okIdle, okIdle3, afterClick:{status:c.status, shown:c.shown, moved:c.moved, play:c.play, rod:c.rod}, resumed:{par:R.par, caps:R.caps, runs, status:R.status}, end:fin};
    checks.notStartedWindows=s0.K===5 && act===3 && st.caps.join('|')==='stopped|stopped|not started|not started|not started' && st.play==='Resume' && okIdle===false && okIdle3===false && c.moved<1e-12 && c.shown===1 && c.rod && c.status===st.status && c.play==='Resume' &&
      R.par && runs.map(q=>q.k+(q.resume? 'r' : '')).join()==='0r,1r,2' && R.caps.join('|')==='running|running|running|running|running' && fin.ended && fin.wins===5 && /^P done · Min: [\d.]+ \(1: [\d.]+, 2: [\d.]+, 3: [\d.]+, 4: [\d.]+, 5: [\d.]+\)/.test(fin.status) && fin.det===det0; }   // Resume: три воркера — две остановленные попытки со снимков и одна с нуля; очередь досчитывается следом

  if(only.includes('camera')){ const camD=()=>window.__viewCfg().camD, C={};
    { start(3); prog(0, ST); prog(1, SW); parRender(); const d0=camD(); H.play(); const d1=camD(), st=state(); fitCamera(true); C.same={before:+d0.toFixed(6), afterStop:+d1.toFixed(6), fitted:+camD().toFixed(6), shown:st.shown, play:st.play}; }   // главный вид следил за попыткой 1 — она и осталась
    { start(3); msSelect(_par.wins[2]); prog(0, ST); parRender(); const pv=_par.preview? _par.preview.k : null, d0=camD(); H.play(); const d1=camD(), st=state(); fitCamera(true); C.swapped={preview:pv, before:+d0.toFixed(6), afterStop:+d1.toFixed(6), fitted:+camD().toFixed(6), shown:st.shown, play:st.play}; }   // главный вид ждал попытку 3 (выбрана кликом, снимка ещё нет — слежения нет) — после Stop в нём попытка 1: форму подменили
    out.camera=C;
    checks.cameraNoJump=C.same.shown===1 && C.same.play==='Resume' && C.same.afterStop===C.same.before && Math.abs(C.same.fitted/C.same.before-1)>0.01;   // подгонка здесь изменила бы расстояние (последняя разность — страховка, что проверка различает)
    checks.cameraFitsSwapped=C.swapped.preview===null && C.swapped.shown===1 && C.swapped.play==='Resume' && Math.abs(C.swapped.afterStop/C.swapped.fitted-1)<1e-9 && Math.abs(C.swapped.afterStop/C.swapped.before-1)>0.01; }

  if(only.includes('clickfin')){ start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E, '9'); parRender(); H.play(); const st=state();
    const wf=_msWins.find(w=>w.k===2), w1=_msWins.find(w=>w.k===1); const ok1=msSelect(wf), a=state(); a.mainIsRest=+maxd(verts, REST.verts).toExponential(1);
    const ok2=msSelect(w1), b=state(); b.mainIsSnap=+maxd(verts, ST.verts).toExponential(1);
    out.clickfin={afterStop:{status:st.status, play:st.play, shown:st.shown}, ok1, finished:a, ok2, back:b};
    checks.clickFinishedInPause=st.play==='Resume' && st.shown===1 && ok1===true && a.mainIsRest<1e-4 && a.shown===2 && a.status==='paused' && a.play==='Resume' && a.hold===true && !a.stirDisabled &&
      ok2===true && b.mainIsSnap<1e-4 && b.shown===1 && b.rod && b.play==='Resume' && b.status===st.status && b.hold===true; }   // серия на паузе — кнопка «Resume», что бы ни было в главном виде

  if(only.includes('nosnapwin')){ start(3); prog(0, ST); parRender(); H.play(); const st=state(), main0=verts.map(v=>v.clone());
    const w2=_msWins.find(w=>w.k===2), ok2=msSelect(w2), c=state(); c.moved=+maxd(verts, main0).toExponential(1);
    const n0=W.length; H.play(); const R=state(), runs=runsOf(n0), fin=finish();
    out.nosnapwin={afterStop:{status:st.status, caps:st.caps, play:st.play, shown:st.shown}, ok2, afterClick:{status:c.status, shown:c.shown, moved:c.moved, play:c.play, rod:c.rod}, resumed:{par:R.par, runs}, end:fin};
    checks.noSnapshotWindowRefused=st.play==='Resume' && st.shown===1 && st.caps.join('|')==='stopped|not started|not started' && ok2===false && c.moved<1e-12 && c.shown===1 && c.rod && c.status===st.status && c.play==='Resume' &&
      R.par && runs.map(q=>q.k+(q.resume? 'r' : '')).join()==='0r,1,2' && fin.ended && fin.wins===3 && /^P done · Min: /.test(fin.status) && fin.det===det0; }

  if(only.includes('badclick')){ const touching=()=>{ const bad={verts:ST.verts.map(v=>v.clone()), infl:1, E:ST.E}; const n=bad.verts.length, j=(n>>1); bad.verts[j].copy(bad.verts[2]); bad.verts[j+1].copy(bad.verts[3]); return bad; }, B={};
    { start(3); prog(0, ST); prog(1, touching()); parRender(); H.play(); const st=state(), main0=verts.map(v=>v.clone());
      const w2=_msWins.find(w=>w.k===2); let threw=null, okA=null, okB=null; try{ okA=msSelect(w2); okB=msSelect(w2); }catch(e){ threw=String(e).slice(0,80); } const c=state(); c.moved=+maxd(verts, main0).toExponential(1);
      const n0=W.length; H.play(); const R=state(), runs=runsOf(n0), fin=finish();
      B.click={afterStop:{status:st.status, play:st.play, shown:st.shown}, threw, okA, okB, afterClick:{status:c.status, shown:c.shown, moved:c.moved, play:c.play, rod:c.rod, stirDisabled:c.stirDisabled, rodErr:_rodErr}, resumed:{par:R.par, runs}, end:fin}; }
    { start(3); prog(0, touching()); prog(1, ST); parRender(); const pv=_par.preview? _par.preview.k : null; H.play(); const st=state(); st.mainIsSnap=+maxd(verts, ST.verts).toExponential(1); const w1=_msWins.find(w=>w.k===1); B.next=Object.assign({preview:pv, ok1:msSelect(w1), shownAfter:_msShown? _msShown.k : null}, st); }   // вид следил за попыткой 1, её снимок ядро не приняло — остаётся попытка 2
    out.badclick=B;
    checks.badClickRefused=B.click.threw===null && B.click.afterStop.play==='Resume' && B.click.afterStop.shown===1 && B.click.okA===false && B.click.okB===false && B.click.afterClick.moved<1e-12 && B.click.afterClick.shown===1 && B.click.afterClick.rod && B.click.afterClick.status===B.click.afterStop.status && B.click.afterClick.play==='Resume' && !B.click.afterClick.stirDisabled && B.click.afterClick.rodErr==='' &&
      B.click.resumed.par && B.click.resumed.runs.map(q=>q.k+(q.resume? 'r' : '')).join()==='0r,1,2' && B.click.end.ended && /^P done · Min: /.test(B.click.end.status) && B.click.end.det===det0;   // попытка с негодным снимком при Resume считается заново
    checks.badSnapTriesNext=B.next.preview===0 && !B.next.par && B.next.mainIsSnap<1e-4 && B.next.shown===2 && B.next.rod && !B.next.stirDisabled && B.next.play==='Resume' && /^paused · try 2 of 3 stopped/.test(B.next.status) && B.next.ok1===false && B.next.shownAfter===2 && B.next.caps.join('|')==='not started|stopped|not started'; }

  if(only.includes('stirlive')){ const S={};
    { start(3); prog(0, ST); prog(1, SW); parRender(); const mid=state(); window.__stirAutoPending=false; H.el('stir').onclick();   // Stir поверх идущей серии, законченных попыток нет
      const a={par:!!_par, hold:holdFlag(), stir:!!_stir, status:status().slice(0,60), wins:_msWins.length, dead:W.every(w=>w.dead), mainIsSnap:+maxd(verts, ST.verts).toExponential(1)}; S.nobest={mid:{stirDisabled:mid.stirDisabled}, click:a, end:stirRun()}; }
    { start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E); parRender(); window.__stirAutoPending=false; H.el('stir').onclick();   // есть законченная попытка: раунд — с идущей (что на экране), лучшая остаётся в зачёте окном №1
      const a={par:!!_par, hold:holdFlag(), stir:!!_stir, wins:_msWins.length, mainIsSnap:+maxd(verts, ST.verts).toExponential(1), carry:(typeof _msCarry!=='undefined' && _msCarry)? +(+_msCarry.E).toFixed(3) : null};
      H.play(); S.best={click:a, cancelled:{status:status().slice(0,70), stir:!!_stir, hold:holdFlag(), play:playTxt(), wins:_msWins.length}}; }
    { start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E); parRender(); msSelect(_par.wins[1]); window.__stirAutoPending=false; H.el('stir').onclick();   // на экране законченная попытка, выбранная кликом, — раунд с неё (из покоя)
      const a={par:!!_par, stir:!!_stir, wins:_msWins.length, mainIsRest:+maxd(verts, REST.verts).toExponential(1)}; H.play(); S.selfin={click:a, cancelled:status().slice(0,40)}; }
    out.stirlive=S;
    checks.stirOverRunningSeries=S.nobest.mid.stirDisabled===false && !S.nobest.click.par && S.nobest.click.hold===false && S.nobest.click.stir && /^S \(Stir/.test(S.nobest.click.status) && S.nobest.click.wins===0 && S.nobest.click.dead && S.nobest.click.mainIsSnap<1e-4 &&
      /^P done \(round \d after S\)/.test(S.nobest.end.status) && !/error|cannot start/.test(S.nobest.end.status) && !S.nobest.end.running && S.nobest.end.det===det0 && S.nobest.end.clear>=0.999999 && S.nobest.end.edge<1e-9 && Math.abs(S.nobest.end.lenRel)<1e-9 && S.nobest.end.hold===false;
    checks.stirOverSeriesKeepsBest=!S.best.click.par && S.best.click.hold===false && S.best.click.stir && S.best.click.wins===1 && S.best.click.mainIsSnap<1e-4 && S.best.click.carry!==null && Math.abs(S.best.click.carry-REST.E)<1e-3 && /^S cancelled/.test(S.best.cancelled.status) && !S.best.cancelled.stir && S.best.cancelled.hold===false && S.best.cancelled.wins===1 &&
      !S.selfin.click.par && S.selfin.click.stir && S.selfin.click.mainIsRest<1e-4 && S.selfin.click.wins===1; }

  if(only.includes('rejected')){ start(3); prog(0, ST); prog(1, SW); parRender(); H.play(); H.play(); const w0=wk(0), nA=W.length;
    w0.onmessage({data:{type:'done', E:NaN, verts:f32(ST.verts), thick:1, steps:0, det:det0, runDet:det0, key:constsKey(), circle:false, jammed:false, reason:'error', rnote:''}});   // ядро воркера не приняло снимок, с которого попытку возобновляли
    const after={par:!!_par, spawned:W.length-nA, run:runsOf(nA)[0]||null, winIsLift:+maxd(_msWins.find(w=>w.k===1).verts, _msLift).toExponential(1), cap1:cap(_msWins.find(w=>w.k===1)), bad:_msBad.filter(Boolean).length, done:_par? _par.done : -1, dead:w0.dead}; const fin=finish();
    out.rejected={after, end:fin};
    checks.rejectedSnapshotRestartsTry=after.par && after.spawned===1 && !!after.run && after.run.k===0 && !after.run.resume && after.run.diagram && after.cap1==='running' && after.winIsLift<1e-9 && after.bad===0 && after.done===0 && after.dead && fin.ended && fin.wins===3 && /^P done · Min: [\d.]+ \(1: [\d.]+, 2: [\d.]+, 3: [\d.]+\)/.test(fin.status); }   // попытка не помечена сбоем, а считается заново с нового лифта

  if(only.includes('settings')){ start(3); prog(0, ST); prog(1, SW); parRender(); H.play(); H.setSlider('thick', TH-1); if(window.__physFlush) window.__physFlush(); const n0=W.length; H.play(); const runs=runsOf(n0);
    wk(0).onmessage({data:{type:'progress', steps:3, sstep:3, E:ST.E, inflate:0.6, stiff:false, thick:1, motion:0.1, verts:f32(ST.verts)}}); wk(0).onmessage({data:{type:'progress', steps:9, sstep:5, E:ST.E, inflate:1, stiff:false, thick:1, motion:0.1, verts:f32(ST.verts)}}); const reswell=_par? {sstep:_par.active.get(0).sstep, steps:_par.active.get(0).steps} : null;   // при новой толщине попытка снова набухает — шаги распрямления считаются заново, общий счёт шагов продолжается
    const fin=finish(); H.setSlider('thick', TH); if(window.__physFlush) window.__physFlush();
    start(5); prog(0, ST); parRender(); H.play(); H.set({ms:2}); const n1=W.length; H.play(); const runs5=runsOf(n1), fin5=finish(); H.set({ms:3});   // Tries сменили в паузе — серия досчитывается прежней длины (как у серии одной нити)
    out.settings={runs, reswell, end:fin, runs5:runs5.length, end5:{ended:fin5.ended, wins:fin5.wins, status:fin5.status}};
    checks.resumeUsesCurrentSettings=runs.length===3 && runs.every(q=>q.thick===TH-1) && runs[0].resume && fin.ended && /^P done · Min: /.test(fin.status) && /settings changed mid-run/.test(fin.status) && !!reswell && reswell.sstep===5 && reswell.steps===109 && runs5.length===5 && fin5.ended && fin5.wins===5; }

  if(only.includes('fallback')){ const F={};
    { start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E); parRender(); H.play(); window.__breakWorkers='throw'; let threw=null; try{ H.play(); }catch(e){ threw=String(e).slice(0,80); } window.__breakWorkers=null; const st=state(); st.mainIsRest=+maxd(verts, REST.verts).toExponential(1);
      F.best={threw, noWorkers:!!window.__noWorkers, st, energies:_msEnergies.map(e=>e===undefined? null : +(+e).toFixed(3))}; window.__noWorkers=false; }   // воркер не создался при Resume, законченная попытка есть — серия кончается ею
    { start(3); prog(0, ST); parRender(); H.play(); window.__breakWorkers='throw'; let threw=null; try{ H.play(); }catch(e){ threw=String(e).slice(0,80); } window.__breakWorkers=null; const st=state(); F.none={threw, st, full:status().slice(0,260), wins:_msWins.length}; if(H.running()) H.play(); window.__noWorkers=false; }   // законченных нет — счёт одной нитью, как при отказе воркеров на старте
    out.fallback=F;
    checks.workerLossKeepsFinished=F.best.threw===null && !F.best.st.par && F.best.st.hold===false && !F.best.st.running && F.best.st.best && F.best.st.mainIsRest<1e-4 && F.best.st.play==='Physics' && !F.best.st.stirDisabled && /^P done · Min: [\d.]+ \(1: —, 2: [\d.]+, 3: —\)/.test(F.best.st.status) && /remaining 2 tries skipped/.test(F.best.st.status) && /workers unavailable/.test(F.best.st.status) && F.best.st.caps.join('|').replace(/E [\d.]+ Min/,'E')==='skipped|E|skipped' &&
      F.none.threw===null && !F.none.st.par && F.none.st.hold===false && F.none.st.running && /workers unavailable, sequential/.test(F.none.full); }

  }catch(e){ out.error='a section threw: '+String(e && e.stack || e).slice(0,300); }
  parAvailable=parAvail0; _parWorkerURL=url0; H.el('clear').onclick();
  out.checks=checks; out.ok=!out.error && Object.keys(checks).length>0 && Object.values(checks).every(v=>v===true); out.failed=Object.keys(checks).filter(k=>checks[k]!==true);
  return out;
})()
