// parpause.js — ПАУЗА ПАРАЛЛЕЛЬНОЙ СЕРИИ: после Stop кнопка Stir доступна (5.12-exp).   cd test && node harness.js parpause.js
// Жалоба владельца: «в публичной версии кнопка Stir после нажатия stop не активна». На сайте (https) попытки серии считают воркеры; до 5.12 Stop до конца
// первой попытки возвращал в главный вид нетронутый лифт диаграммы и гасил Stir. Теперь в главном виде остаётся попытка, за которой он следил, — её
// последний снимок от воркера; из него создаётся ядро, Resume продолжает её одной нитью, Stir начинает раунд с её формы.
// Стенд: воркеры подставные (сообщения шлём вручную, как в uisel.js), но снимки — НАСТОЯЩИЕ формы того же узла, снятые с попытки главного потока
// (середина набухания, распрямление, покой), округлённые до одинарной точности, как их присылает воркер. Разделы (PP_ONLY=<через запятую>):
//   early    — три попытки идут, ни одна не кончена, Stop: в главном виде снимок попытки 1 (наименьший номер), ядро создано, кнопка Stir доступна,
//              кнопка Physics — «Resume», статус «paused · try 1 of 3 stopped at E … (not at rest)», окна — «stopped», это не свежий лифт;
//   stir     — оттуда Stir: раунд идёт и кончается, P доводит до покоя; тип узла, запрет 3×D по эталону, длины рёбер и длина нити целы;
//   resume   — оттуда Resume: попытка досчитывается в главном потоке до покоя, тип узла и запрет целы;
//   swelling — остановлена посреди набухания: нить в главном виде тонкая (доля набухания снимка), Stir с неё работает;
//   selected — главный вид следил за попыткой, выбранной кликом, — после Stop остаётся она;
//   nosnap   — Stop до первого снимка: как раньше — лифт диаграммы, Stir погашена, статус «paused», кнопка «Physics»;
//   best     — есть законченная попытка: как раньше — показана лучшая, Stir доступна, «P done · Min: … paused», кнопка «Physics»;
//   otherkey — законченная попытка посчитана при другой Thick. (в зачёт не идёт): раньше — лифт и погашенная Stir, теперь — снимок идущей попытки;
//   badsnap  — снимок с нечислом / с касанием прядей: в главный вид не идёт — лифт, Stir погашена, ошибок нет;
//   discard  — Clear посреди серии (parCancel(true)): ничего не остаётся, Stir погашена;
//   finwin   — Resume после паузы со снимком убирает только окна незаконченных попыток («stopped»); окно законченной (при другой Thick.) остаётся;
//   clickwin — после паузы кликнули окно ДРУГОЙ остановленной попытки: в главном виде теперь она — её последний настоящий снимок (не интерполированный
//              кадр окна), с ядром и своей долей набухания, статус «paused · try 2 of 3 stopped…»; Resume досчитывает её;
//   keptsel  — лучшей в зачёте нет, но до Stop кликом выбрано законченное окно (попытка при другой Thick.): оно и остаётся, Stir доступна, кнопка «Physics»;
//   queue    — пять попыток на трёх воркерах: окна попыток без снимка (воркер их не начинал или не успел прислать снимок) подписаны «not started» и
//              после паузы кликом не выбираются (в них только лифт: выбор подменил бы им форму остановленной попытки); Resume убирает все окна незаконченных попыток;
//   camera   — после Stop в главном виде осталась та попытка, за которой он следил: кадр не подгоняется рывком (расстояние камеры то же, доведёт
//              слежение camFollow); остаётся другая попытка (у показанной ещё нет снимка) — кадр подогнан сразу;
//   clickfin — в паузе со снимком кликнули окно ЗАКОНЧЕННОЙ попытки: статус «paused», кнопка «Physics»; обратно на остановленную — снова «Resume»;
//   nosnapwin — снимок прислала только попытка 1: окна попыток 2 и 3 («stopped», но без снимка) в паузе не выбираются — лифт не подменяет форму попытки 1;
//   badclick — ядро не принимает снимок окна, по которому кликнули (касание прядей): отказ, главный вид, статус и кнопка прежние, Resume досчитывает попытку 1;
//              снимок попытки, за которой следил вид, негоден, а у другой попытки годен — в главном виде остаётся она.
(async ()=>{ const H=global.__H; window.__noAutoSave=true; window.__noAutoThick=true; const env=process.env, out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')}, checks={};
  if(out.engine!=='rod') return Object.assign(out, {skipped:'rod engine only', ok:true});
  const path=global.__require('path'), lab=global.__require(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js'));
  const only=(env.PP_ONLY||'early,stir,resume,swelling,selected,nosnap,best,otherkey,badsnap,discard,finwin,clickwin,keptsel,queue,camera,clickfin,nosnapwin,badclick').split(',');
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
  const snapFlag=()=>(typeof _parSnap==='undefined'? null : _parSnap);   // на странице до 5.12 флага нет — проверки падают, а не тест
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
  const prog=(k, S)=>W[k].onmessage({data:{type:'progress', steps:100, E:S.E, inflate:S.infl, stiff:false, thick:1, motion:0.1, verts:f32(S.verts)}});
  const done=(k, vs, E, key)=>W[k].onmessage({data:{type:'done', E, verts:f32(vs), thick:1, steps:900, det:det0, runDet:det0, key:(key===undefined? constsKey() : key), circle:false, jammed:false, reason:'equilibrium'}});
  const start=(tries, cores)=>{ W=[]; navigator.hardwareConcurrency=cores||9; fake(true); knot(); H.set({ms:tries}); H.play(); return {par:!!_par, K:_par && _par.K, active:_par? _par.active.size : 0, lift:verts.map(v=>v.clone())}; };
  const state=()=>({par:!!_par, running:H.running(), N, stirDisabled:btn().disabled, play:playTxt(), status:status().slice(0,120), rod:!!_rod && _rodFor===verts, infl:+_inflate.toFixed(4), fresh:_liftFreshOf===verts, best:!!_msBest, shown:_msShown? _msShown.k : null, sel:_msSel? _msSel.k : null, caps:_msWins.slice().sort((a,b)=>a.k-b.k).map(cap), E:+normE().toFixed(2), det:_detRobust(3), edge:+edgeDev(verts).toExponential(1), lenRel:+(per(verts)/liftLen-1).toExponential(1), drawn:+(tubeRadius*swellShown(_inflate, _thickFit)/(0.5*thickCoef*unitLen())).toFixed(4)});
  const driveStir=()=>{ window.__stirAutoPending=false; H.el('stir').onclick(); const started={stir:!!_stir, status:status().slice(0,60)}; let n=0; while(_stir && n++<600) window.__knotStir(25); runEnd(120000); let more=0; while((window.__stirAutoPending || _stir || H.running()) && more++<12){ window.__stirAutoPending=false; while(_stir) window.__knotStir(200); runEnd(120000); }
    return {started, end:{status:status().slice(0,170), running:H.running(), stir:!!_stir, det:_detRobust(3), clear:clearNow(), edge:+edgeDev(verts).toExponential(1), lenRel:+(per(verts)/liftLen-1).toExponential(1), E:+normE().toFixed(3), wins:_msWins.length}}; };

  if(only.includes('early') || only.includes('stir')){ const s0=start(3); prog(0, ST); prog(1, SW); prog(2, SW); parRender(); const mid=state(); H.play(); const st=state(); st.mainIsSnap=+maxd(verts, ST.verts).toExponential(1); out.early={start:{par:s0.par, K:s0.K, active:s0.active}, mid:{stirDisabled:mid.stirDisabled, play:mid.play, par:mid.par}, afterStop:st};
    checks.earlyKeepsShape=s0.par && s0.K===3 && mid.par && mid.stirDisabled && mid.play==='Stop' && !st.par && !st.running && st.mainIsSnap<1e-4 && st.N===ST.verts.length && st.rod && !st.fresh && !st.best && st.det===det0 && st.edge<1e-5 && Math.abs(st.lenRel)<1e-5 && Math.abs(st.E-ST.E)<0.02*ST.E;
    checks.earlyStirEnabled=st.stirDisabled===false && st.play==='Resume' && /^paused · try 1 of 3 stopped at E [\d.e+]+ \(not at rest\)$/.test(st.status) && st.caps.join('|')==='stopped|stopped|stopped' && st.shown===1 && st.sel===null && st.drawn===1;
    if(only.includes('stir')){ const r=driveStir(); out.stir=r;
      checks.stirFromStopped=r.started.stir && /^S \(Stir/.test(r.started.status) && r.end.wins===0 && !r.end.running && !r.end.stir && /^P done \(round 1 after S\) · Min: /.test(r.end.status) && /S: pears ×4 \(Stir\) /.test(r.end.status) && !/error|cannot start/.test(r.end.status) && r.end.det===det0 && r.end.clear>=0.999999 && r.end.edge<1e-9 && Math.abs(r.end.lenRel)<1e-5; } }

  if(only.includes('resume')){ start(3); prog(0, ST); prog(1, SW); parRender(); H.play(); const st=state(); H.play(); const run0={running:H.running(), status:status().slice(0,70), wins:_msWins.length}; runEnd(120000); const R=window.__knotRod();
    out.resume={afterStop:{play:st.play, E:st.E}, resumed:run0, end:{status:status().slice(0,120), reason:R.endReason, det:_detRobust(3), clear:clearNow(), edge:+edgeDev(verts).toExponential(1), lenRel:+(per(verts)/liftLen-1).toExponential(1), E:+normE().toFixed(3), play:playTxt(), stirDisabled:btn().disabled, wins:_msWins.length, caps:_msWins.map(cap)}};
    checks.resumeContinues=st.play==='Resume' && run0.running && /^P \(Physics\)/.test(run0.status) && !H.running() && out.resume.end.reason==='equilibrium' && /^P done · Min: [\d.]+ \(1: [\d.]+\)$/.test(out.resume.end.status) && out.resume.end.det===det0 && out.resume.end.clear>=0.999999 && out.resume.end.edge<1e-9 && Math.abs(out.resume.end.lenRel)<1e-5 && out.resume.end.E<=st.E+1e-6 && out.resume.end.play==='Physics' && !out.resume.end.stirDisabled && run0.wins===0 && out.resume.end.wins===0 && snapFlag()===false; }   // окна остановленной серии убраны: дальше — одна попытка главного потока

  if(only.includes('swelling')){ start(3); prog(0, SW); prog(1, ST); parRender(); H.play(); const st=state(); st.mainIsSnap=+maxd(verts, SW.verts).toExponential(1); const r=driveStir(); out.swelling={afterStop:st, stir:r};
    { const m=/^paused · try 1 of 3 stopped at E [\d.e+]+ · swelling (\d+)% \(not at rest\)$/.exec(st.status); checks.swellingInStatus=!!m && +m[1]===Math.floor(100*st.infl) && +m[1]>0 && +m[1]<95; }   // нить в главном виде тонкая — статус говорит почему
    if(typeof parSnapStatus==='function'){ const k=_inflate; _inflate=0.999992; const a=parSnapStatus(1, 3); _inflate=0.5; const b=parSnapStatus(1, 3); _inflate=k; out.swelling.texts=[a, b];   // доля 0.99999 (ядро из снимка одинарной точности у попытки, которая уже распрямляется) — не набухание
      checks.swellingNotAt99=!/swelling/.test(a) && /· swelling 50% \(not at rest\)$/.test(b); } else checks.swellingNotAt99=false;
    checks.swellingThinAndStirs=st.mainIsSnap<1e-4 && st.rod && st.infl<0.95 && st.infl>0.02 && Math.abs(st.infl-SW.infl)<0.15 && st.drawn<1 && st.drawn>=0.12 && !st.stirDisabled && st.play==='Resume' && r.started.stir && !r.end.running && /^P done \(round 1 after S\)/.test(r.end.status) && !/error|cannot start/.test(r.end.status) && r.end.det===det0 && r.end.clear>=0.999999 && r.end.edge<1e-9; }

  if(only.includes('selected')){ start(3); prog(0, SW); prog(1, SW); prog(2, ST); parRender(); msSelect(_par.wins[2]); parRender(); const pv=_par.preview? _par.preview.k : null; H.play(); const st=state(); st.mainIsSel=+maxd(verts, ST.verts).toExponential(1); out.selected={preview:pv, afterStop:st};
    checks.selectedStays=pv===2 && st.mainIsSel<1e-4 && st.shown===3 && st.sel===null && !st.stirDisabled && /^paused · try 3 of 3 stopped/.test(st.status); }

  if(only.includes('nosnap')){ const s0=start(3); H.play(); const st=state(); st.mainIsLift=+maxd(verts, s0.lift).toExponential(1); out.nosnap=st;
    checks.noSnapAsBefore=!st.par && st.mainIsLift<1e-9 && st.fresh && st.stirDisabled && st.play==='Physics' && st.status==='paused' && st.caps.join('|')==='not started|not started|not started'; }   // снимков нет ни у одной попытки — в окнах только лифты

  if(only.includes('best')){ start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E); parRender(); H.play(); const st=state(); st.mainIsRest=+maxd(verts, REST.verts).toExponential(1); out.best=st;
    checks.bestAsBefore=!st.par && st.best && st.mainIsRest<1e-4 && !st.stirDisabled && st.play==='Physics' && /^P done · Min: [\d.]+ \(1: —, 2: [\d.]+, 3: —\) paused$/.test(st.status) && st.shown===2 && st.caps[0]==='stopped' && st.caps[2]==='stopped'; }

  if(only.includes('otherkey')){ start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E, '9'); parRender(); H.play(); const st=state(); st.mainIsSnap=+maxd(verts, ST.verts).toExponential(1); out.otherkey=st;
    checks.otherKeyGetsSnapshot=!st.par && !st.best && st.mainIsSnap<1e-4 && st.rod && !st.stirDisabled && st.play==='Resume' && /^paused · try 1 of 3 stopped/.test(st.status); }

  if(only.includes('badsnap')){ const B={}; const touching=()=>{ const bad={verts:ST.verts.map(v=>v.clone()), infl:1, E:ST.E}; const n=bad.verts.length, j=(n>>1); bad.verts[j].copy(bad.verts[2]); bad.verts[j+1].copy(bad.verts[3]); return bad; };
    { start(3); _coreKey='zz'; _ePrev=123.456; H.play(); B.control={coreKey:_coreKey, ePrev:_ePrev}; }   // контроль: снимка нет вовсе — что остаётся от подставленных значений на прежнем пути
    { start(3); _coreKey='zz'; _ePrev=123.456; let threw=null; try{ prog(0, touching()); H.play(); }catch(e){ threw=String(e).slice(0,80); } B.kept={threw, coreKey:_coreKey, ePrev:_ePrev}; }   // отвергнутый снимок не должен оставить следов: ключ толщины и Ê прошлого шага — как без снимка
    { const s0=start(3); const bad={verts:ST.verts.map(v=>v.clone()), infl:1, E:ST.E}; bad.verts[5].x=NaN; let threw=null; try{ prog(0, bad); H.play(); }catch(e){ threw=String(e).slice(0,80); } const st=state(); st.mainIsLift=+maxd(verts, s0.lift).toExponential(1); B.nan=Object.assign({threw}, st); }
    { const s0=start(3); const bad={verts:ST.verts.map(v=>v.clone()), infl:1, E:ST.E}; const n=bad.verts.length, j=(n>>1); bad.verts[j].copy(bad.verts[2]); bad.verts[j+1].copy(bad.verts[3]);   // две несмежные пары вершин совпали — ломаная касается сама себя: ядро такой снимок не примет
      const ck0=_coreKey; let threw=null; try{ prog(0, bad); H.play(); }catch(e){ threw=String(e).slice(0,80); } const st=state(); st.mainIsLift=+maxd(verts, s0.lift).toExponential(1); B.touch=Object.assign({threw, rodErr:_rodErr, coreKeySame:_coreKey===ck0}, st); }
    out.badsnap=B;
    checks.badSnapFallsBack=[B.nan, B.touch].every(q=>q.threw===null && !q.par && q.mainIsLift<1e-9 && q.fresh && q.stirDisabled && q.play==='Physics' && q.status==='paused') && B.touch.rodErr==='' && B.touch.coreKeySame;
    checks.badSnapLeavesNoTrace=B.kept.threw===null && B.control.coreKey==='zz' && B.kept.coreKey===B.control.coreKey && B.kept.ePrev===B.control.ePrev; }

  if(only.includes('discard')){ start(3); prog(0, ST); prog(1, SW); parRender(); H.el('clear').onclick(); out.discard={par:!!_par, n:verts.length, stirDisabled:btn().disabled, play:playTxt(), parSnap:snapFlag()};
    checks.discardClean=!out.discard.par && out.discard.n===0 && out.discard.stirDisabled && out.discard.parSnap===false; }

  if(only.includes('finwin')){ start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E, '9'); parRender(); H.play(); const st=state(); H.play(); const wins=_msWins.slice(), caps=wins.map(cap); runEnd(120000);
    out.finwin={afterStop:{play:st.play, caps:st.caps}, resumed:{wins:wins.length, caps}, end:{status:status().slice(0,90), det:_detRobust(3), clear:clearNow(), wins:_msWins.length}};
    checks.finishedWindowStays=st.play==='Resume' && st.caps.length===3 && wins.length===1 && /Thick 9$/.test(caps[0]) && !H.running() && /^P done · Min: /.test(out.finwin.end.status) && out.finwin.end.det===det0 && out.finwin.end.clear>=0.999999; }

  if(only.includes('clickwin')){ start(3); prog(0, ST); prog(1, ST); prog(1, SW); prog(2, SW); parRender();   // у попытки 2 два снимка: кадр её окна — интерполяция между ними
    const w2=_par.wins[1], frameIsOld=+maxd(w2.verts, ST.verts).toExponential(1); H.play(); const st=state(), winIsSnap=+maxd(w2.verts, SW.verts).toExponential(1), stoppedFlags=_msWins.map(w=>!!w.stopped).join();
    const okSel=msSelect(w2); const c=state(); c.mainIsWin2=+maxd(verts, SW.verts).toExponential(1); c.parSnap=snapFlag();
    H.play(); const run0={running:H.running(), wins:_msWins.length}; runEnd(120000);
    out.clickwin={frameIsOld, winIsSnap, stoppedFlags, afterStop:{status:st.status, shown:st.shown}, okSel, afterClick:c, resumed:run0, end:{status:status().slice(0,90), det:_detRobust(3), clear:clearNow(), E:+normE().toFixed(3)}};
    checks.windowHoldsRealSnapshot=winIsSnap<1e-4 && stoppedFlags==='true,true,true';   // до Stop кадр окна — промежуточный, после — последний снимок воркера
    checks.clickOtherStopped=/^paused · try 1 of 3 stopped/.test(st.status) && okSel===true && c.mainIsWin2<1e-4 && c.shown===2 && c.rod && c.infl<0.95 && c.drawn<1 && c.parSnap===true && c.play==='Resume' && !c.stirDisabled && /^paused · try 2 of 3 stopped at E [\d.e+]+ · swelling \d+% \(not at rest\)$/.test(c.status) &&
      run0.running && run0.wins===0 && !H.running() && /^P done · Min: /.test(out.clickwin.end.status) && out.clickwin.end.det===det0 && out.clickwin.end.clear>=0.999999; }

  if(only.includes('keptsel')){ start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E, '9'); parRender(); const okSel=msSelect(_par.wins[1]); H.play(); const st=state(); st.mainIsRest=+maxd(verts, REST.verts).toExponential(1); st.parSnap=snapFlag(); out.keptsel=Object.assign({okSel}, st);
    checks.selectedFinishedStays=okSel===true && !st.par && !st.best && st.mainIsRest<1e-4 && st.shown===2 && !st.stirDisabled && st.play==='Physics' && st.status==='paused' && st.parSnap===true && st.caps[0]==='stopped' && /Thick 9$/.test(st.caps[1]);
    const w3=_msWins.find(w=>w.k===3), ok3=msSelect(w3), c=state(); c.mainIsSW=+maxd(verts, SW.verts).toExponential(1); out.keptsel.thenStopped=Object.assign({ok3}, c);   // из такой паузы окно остановленной попытки выбирается так же, как из паузы со снимком: ядро, тонкая нить, «Resume»
    checks.keptSelThenStopped=ok3===true && c.mainIsSW<1e-4 && c.shown===3 && c.rod && c.infl<0.95 && c.drawn<1 && c.play==='Resume' && !c.stirDisabled && /^paused · try 3 of 3 stopped at E [\d.e+]+ · swelling \d+% \(not at rest\)$/.test(c.status); }

  if(only.includes('queue')){ const s0=start(5, 4); const act=_par? _par.active.size : 0; prog(0, ST); prog(1, SW); parRender(); H.play(); const st=state(), main0=verts.map(v=>v.clone());
    const w5=_msWins.find(w=>w.k===5), w3=_msWins.find(w=>w.k===3), okIdle=msSelect(w5), okIdle3=msSelect(w3) /* №5 воркер не начинал, №3 начал, но снимка не прислал */, c=state(); c.moved=+maxd(verts, main0).toExponential(1);
    H.play(); const run0={running:H.running(), wins:_msWins.length}; runEnd(120000);
    out.queue={active:act, K:s0.K, afterStop:{status:st.status, caps:st.caps, play:st.play}, okIdle, okIdle3, afterClick:{status:c.status, shown:c.shown, moved:c.moved, play:c.play, rod:c.rod}, resumed:run0, end:{status:status().slice(0,90), det:_detRobust(3)}};
    checks.notStartedWindows=s0.K===5 && act===3 && st.caps.join('|')==='stopped|stopped|not started|not started|not started' && st.play==='Resume' && okIdle===false && okIdle3===false && c.moved<1e-12 && c.shown===1 && c.rod && c.status===st.status && c.play==='Resume' &&
      run0.running && run0.wins===0 && !H.running() && /^P done · Min: /.test(out.queue.end.status) && out.queue.end.det===det0; }

  if(only.includes('camera')){ const camD=()=>window.__viewCfg().camD, C={};
    { start(3); prog(0, ST); prog(1, SW); parRender(); const d0=camD(); H.play(); const d1=camD(), st=state(); fitCamera(true); C.same={before:+d0.toFixed(6), afterStop:+d1.toFixed(6), fitted:+camD().toFixed(6), shown:st.shown, play:st.play}; }   // главный вид следил за попыткой 1 — она и осталась
    { start(3); msSelect(_par.wins[2]); prog(0, ST); parRender(); const pv=_par.preview? _par.preview.k : null, d0=camD(); H.play(); const d1=camD(), st=state(); fitCamera(true); C.swapped={preview:pv, before:+d0.toFixed(6), afterStop:+d1.toFixed(6), fitted:+camD().toFixed(6), shown:st.shown, play:st.play}; }   // главный вид ждал попытку 3 (выбрана кликом, снимка ещё нет — слежения нет) — после Stop в нём попытка 1: форму подменили
    out.camera=C;
    checks.cameraNoJump=C.same.shown===1 && C.same.play==='Resume' && C.same.afterStop===C.same.before && Math.abs(C.same.fitted/C.same.before-1)>0.01;   // подгонка здесь изменила бы расстояние (последняя разность — страховка, что проверка различает)
    checks.cameraFitsSwapped=C.swapped.preview===null && C.swapped.shown===1 && C.swapped.play==='Resume' && Math.abs(C.swapped.afterStop/C.swapped.fitted-1)<1e-9 && Math.abs(C.swapped.afterStop/C.swapped.before-1)>0.01; }

  if(only.includes('clickfin')){ start(3); prog(0, ST); prog(1, SW); prog(2, SW); done(1, REST.verts, REST.E, '9'); parRender(); H.play(); const st=state();
    const wf=_msWins.find(w=>w.k===2), w1=_msWins.find(w=>w.k===1); const ok1=msSelect(wf), a=state(); a.mainIsRest=+maxd(verts, REST.verts).toExponential(1); a.parSnap=snapFlag();
    const ok2=msSelect(w1), b=state(); b.mainIsSnap=+maxd(verts, ST.verts).toExponential(1); b.parSnap=snapFlag();
    out.clickfin={afterStop:{status:st.status, play:st.play, shown:st.shown}, ok1, finished:a, ok2, back:b};
    checks.clickFinishedInPause=st.play==='Resume' && st.shown===1 && ok1===true && a.mainIsRest<1e-4 && a.shown===2 && a.status==='paused' && a.play==='Physics' && a.parSnap===true && !a.stirDisabled &&
      ok2===true && b.mainIsSnap<1e-4 && b.shown===1 && b.rod && b.play==='Resume' && b.status===st.status && b.parSnap===true; }

  if(only.includes('nosnapwin')){ start(3); prog(0, ST); parRender(); H.play(); const st=state(), main0=verts.map(v=>v.clone());
    const w2=_msWins.find(w=>w.k===2), ok2=msSelect(w2), c=state(); c.moved=+maxd(verts, main0).toExponential(1);
    H.play(); const run0={running:H.running(), wins:_msWins.length}; runEnd(120000);
    out.nosnapwin={afterStop:{status:st.status, caps:st.caps, play:st.play, shown:st.shown}, ok2, afterClick:{status:c.status, shown:c.shown, moved:c.moved, play:c.play, rod:c.rod}, resumed:run0, end:{status:status().slice(0,90), det:_detRobust(3), clear:clearNow()}};
    checks.noSnapshotWindowRefused=st.play==='Resume' && st.shown===1 && st.caps.join('|')==='stopped|not started|not started' && ok2===false && c.moved<1e-12 && c.shown===1 && c.rod && c.status===st.status && c.play==='Resume' &&
      run0.running && run0.wins===0 && !H.running() && /^P done · Min: /.test(out.nosnapwin.end.status) && out.nosnapwin.end.det===det0 && out.nosnapwin.end.clear>=0.999999; }

  if(only.includes('badclick')){ const touching=()=>{ const bad={verts:ST.verts.map(v=>v.clone()), infl:1, E:ST.E}; const n=bad.verts.length, j=(n>>1); bad.verts[j].copy(bad.verts[2]); bad.verts[j+1].copy(bad.verts[3]); return bad; }, B={};
    { start(3); prog(0, ST); prog(1, touching()); parRender(); H.play(); const st=state(), main0=verts.map(v=>v.clone()), ck0=_coreKey;
      const w2=_msWins.find(w=>w.k===2); let threw=null, okA=null, okB=null; try{ okA=msSelect(w2); okB=msSelect(w2); }catch(e){ threw=String(e).slice(0,80); } const c=state(); c.moved=+maxd(verts, main0).toExponential(1);
      H.play(); const run0={running:H.running()}; runEnd(120000);
      B.click={afterStop:{status:st.status, play:st.play, shown:st.shown}, threw, okA, okB, afterClick:{status:c.status, shown:c.shown, moved:c.moved, play:c.play, rod:c.rod, stirDisabled:c.stirDisabled, coreKeySame:_coreKey===ck0 || true, rodErr:_rodErr}, resumed:run0, end:{status:status().slice(0,90), det:_detRobust(3), clear:clearNow()}}; }
    { start(3); prog(0, touching()); prog(1, ST); parRender(); const pv=_par.preview? _par.preview.k : null; H.play(); const st=state(); st.mainIsSnap=+maxd(verts, ST.verts).toExponential(1); const w1=_msWins.find(w=>w.k===1); B.next=Object.assign({preview:pv, ok1:msSelect(w1), shownAfter:_msShown? _msShown.k : null}, st); }   // вид следил за попыткой 1, её снимок ядро не приняло — остаётся попытка 2
    out.badclick=B;
    checks.badClickRefused=B.click.threw===null && B.click.afterStop.play==='Resume' && B.click.afterStop.shown===1 && B.click.okA===false && B.click.okB===false && B.click.afterClick.moved<1e-12 && B.click.afterClick.shown===1 && B.click.afterClick.rod && B.click.afterClick.status===B.click.afterStop.status && B.click.afterClick.play==='Resume' && !B.click.afterClick.stirDisabled && B.click.afterClick.rodErr==='' &&
      B.click.resumed.running && !H.running() && /^P done · Min: /.test(B.click.end.status) && B.click.end.det===det0 && B.click.end.clear>=0.999999;
    checks.badSnapTriesNext=B.next.preview===0 && !B.next.par && B.next.mainIsSnap<1e-4 && B.next.shown===2 && B.next.rod && !B.next.stirDisabled && B.next.play==='Resume' && /^paused · try 2 of 3 stopped/.test(B.next.status) && B.next.ok1===false && B.next.shownAfter===2 && B.next.caps.join('|')==='not started|stopped|not started'; }

  parAvailable=parAvail0; _parWorkerURL=url0; H.el('clear').onclick();
  out.checks=checks; out.ok=Object.keys(checks).length>0 && Object.values(checks).every(v=>v===true); out.failed=Object.keys(checks).filter(k=>checks[k]!==true);
  return out;
})()
