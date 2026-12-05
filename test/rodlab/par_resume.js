// par_resume.js — ПАУЗА И ВОЗОБНОВЛЕНИЕ ПАРАЛЛЕЛЬНОЙ СЕРИИ С НАСТОЯЩИМ КОДОМ ВОРКЕРА (5.13-exp).   cd test && node harness.js rodlab/par_resume.js
// Как par_exec.js: главный поток (parStart → parLaunch → parMessage → parFinish) и настоящий исходник воркера в контекстах vm вместо Web Worker.
// parpause.js проверяет логику паузы на подставных воркерах (сообщения шлются вручную); здесь — что остановленная попытка ДЕЙСТВИТЕЛЬНО продолжается
// со своего снимка внутри воркера, а серия после пауз доходит до честного итога:
//   A. серия → Stop, как только у всех идущих попыток есть снимок (часть ещё набухает) → Resume → Stop посреди распрямления → Resume → конец серии.
//      У каждой возобновлённой попытки: воркер получил resume и её снимок (без диаграммы), внутри воркера нет нового лифта (_liftFromDiagram, _fromLift
//      сняты), длина нити — точно длина серии, первая же Ê не выше остановленной (свежий лифт дал бы тысячи), набухание не началось заново, шаги
//      продолжаются. Итог: все попытки конечны, лучшая — в главном виде, тип узла цел, запрет 3×D по эталону, длины попыток равны показанной нити.
//   B. серия → Stop после первой законченной попытки → «P done · Min: … paused», кнопка «Resume» → Resume: законченная остаётся с той же Ê,
//      остальные досчитываются.
//   C. серия → нажатие Stir поверх идущей серии (воркеры считают): серия остановлена, раунд идёт в главном потоке с последнего снимка попытки,
//      кончается, P доводит до покоя; тип узла, запрет и длина нити целы.
// Переменные: PR_KNOT=rN|пресет (r20) · PR_SEED · PR_THICK (6) · PR_MS (3) · PR_ONLY=A,B,C · PR_BUD=<мс на серию, 240000> · PR_POST=<мс между progress, 20>
(async ()=>{
  const H=global.__H; window.__noAutoSave=true; window.__noAutoThick=true; const env=process.env;
  const out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')}, checks={};
  if(out.engine!=='rod') return Object.assign(out, {skipped:'rod engine only', ok:true});
  if(typeof parResume!=='function') return Object.assign(out, {error:'this page cannot resume a paused parallel series (parResume is missing)', ok:false});
  const req=global.__require, vm=req('vm'), fs=req('fs'), path=req('path');
  const pageFile=path.resolve(path.dirname(process.mainModule.filename), '..', env.KNOT_PAGE||'index.html');
  const body=(fs.readFileSync(pageFile,'utf8').match(/<script>\n([\s\S]*?)<\/script>/)||[])[1]||'';
  const src=_workerSource(), cut=src.indexOf('\n;(function(){\n  const flat=');
  if(cut<0 || body.length<1000) return Object.assign(out, {error:'worker source layout not recognised', ok:false});
  const full=src.slice(0,cut)+body+src.slice(cut), script=new vm.Script(full, {filename:'worker.full.js'});
  const T=req('three'), lab=req(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js'));
  const only=(env.PR_ONLY||'A,B,C').split(',');
  let ALL=[], renderErr=null, hook=null;
  // Условие проверяется сразу после каждого сообщения воркера, действие — в той же задаче (как щелчок в браузере в момент события): таймер опроса здесь не годится —
  // воркеры делят один поток Node и уступают очередь редко, серия успевает кончиться между опросами.
  const pump=()=>{ const h=hook; if(!h) return; let ok=false; try{ ok=!!h.cond(); }catch(e){} if(ok){ hook=null; try{ if(h.act) h.act(); }catch(e){ out.hookErr=String(e && e.stack || e).slice(0,300); } h.res(true); } else if(h.needPar && !_par){ hook=null; h.res(false); } };
  const when=(cond, act, needPar)=>new Promise(res=>{ const t=setTimeout(()=>{ if(hook && hook.res===fin) hook=null; res(false); }, +(process.env.PR_BUD||240000)); const fin=(v)=>{ clearTimeout(t); res(v); }; hook={cond, act, res:fin, needPar:!!needPar}; pump(); });
  global.Worker=class{   // тот же исходник воркера в отдельном контексте vm; сообщения воркер → главный поток — сразу, главный → воркер — через очередь событий
    constructor(){ const me=this; this.dead=false; this.onmessage=null; this.onerror=null; this.run=null; this.first=null; this.inside=null; ALL.push(this);
      const sb={ console, setTimeout, clearTimeout, setInterval, clearInterval, performance, MessageChannel, WebAssembly, atob:(typeof atob==='function'? atob : (s)=>Buffer.from(s,'base64').toString('binary')),
        TextDecoder, TextEncoder, URL, Blob:function(){}, navigator:{userAgent:'par-resume', hardwareConcurrency:4}, location:{protocol:'blob:', href:'blob:par-resume', host:''},
        addEventListener(){}, removeEventListener(){}, fetch:async()=>{ throw new Error('no fetch'); }, __noWallGate:true,
        importScripts(){ sb.THREE=Object.assign({}, T); },
        postMessage(m){ if(me.dead) return;
          if(m && m.type==='progress' && !me.first){ me.first={E:m.E, inflate:m.inflate, steps:m.steps, n:m.verts.length/3};   // первое сообщение попытки и что в этот момент внутри воркера
            try{ me.inside=vm.runInContext('({len:N*L0, n:N, fromLift:_fromLift, fromDiagram:_liftFromDiagram, fit:_thickFit, key:constsKey()})', sb); }catch(e){ me.inside={err:String(e && e.message || e).slice(0,120)}; } }
          if(me.onmessage){ me.onmessage({data:m}); if(_par){ try{ parRender(); }catch(e){ renderErr=String(e && e.message || e).slice(0,200); } } pump(); } } };
      sb.self=sb; vm.createContext(sb); this.sb=sb;
      try{ script.runInContext(sb); }catch(e){ setImmediate(()=>{ if(me.onerror) me.onerror({message:String(e && e.message || e)}); }); } }
    postMessage(m){ const me=this; if(m && m.type==='run') this.run=m; setImmediate(()=>{ if(me.dead) return; if(m && m.type==='run') m.postMs=+(env.PR_POST||20); Promise.resolve(me.sb.self.onmessage({data:m})).catch(e=>{ if(me.onerror) me.onerror({message:String(e)}); }); }); }
    terminate(){ this.dead=true; try{ vm.runInContext('running=false', this.sb); }catch(e){} } };   // настоящий terminate обрывает поток; здесь цикл попытки сам выходит на ближайшей уступке очереди
  parAvailable=()=>true; _parWorkerURL=()=>'blob:par-resume';
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ fn(); } finally{ Math.random=orig; } };
  const KN=env.PR_KNOT||'r20', TH=+(env.PR_THICK||6), ms=+(env.PR_MS||3), BUD=+(env.PR_BUD||240000);
  const flat=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const perim=vs=>{ let t=0; for(let i=0;i<vs.length;i++) t+=vs[i].distanceTo(vs[(i+1)%vs.length]); return t; };
  const edgeDev=vs=>{ const l0=perim(vs)/vs.length; let m=0; for(let i=0;i<vs.length;i++) m=Math.max(m, Math.abs(vs[i].distanceTo(vs[(i+1)%vs.length])/l0-1)); return m; };
  const status=()=>H.dbg().status, btn=()=>window.__stirDbg().buttons[0], playTxt=()=>H.el('play').textContent;
  const until=(cond, budget)=>new Promise(res=>{ const t0=performance.now(); const iv=setInterval(()=>{ let ok=false; try{ ok=!!cond(); }catch(e){} if(ok || performance.now()-t0>budget){ clearInterval(iv); res(ok); } }, 5); });
  const knot=()=>{ H.el('clear').onclick(); H.setSlider('thick', TH); H.setSlider('zone', 1); if(window.__physFlush) window.__physFlush(); seeded(+(env.PR_SEED||7), ()=>{ if(/^r\d+$/.test(KN)){ let t=0; do{ randomKnot(+KN.slice(1)); }while(isUnknot && t++<30); } else H.clickPreset(KN); }); if(typeof _fatOn!=='undefined') _fatOn=false; };
  const begin=()=>{ ALL=[]; renderErr=null; navigator.hardwareConcurrency=9; knot(); const shownLen=perim(verts), det0=knotDet; H.set({ms}); H.play(); return {shownLen, det0, par:!!_par, K:_par? _par.K : 0}; };
  // Stop нажимается в том же обратном вызове, где выполнилось условие (иначе попытка успевает кончиться)
  const stopWhen=async(cond)=>{ let snap=null; const ok=await when(()=>!!_par && cond(_par), ()=>{ snap={active:[..._par.active.entries()].map(([k,a])=>({k, steps:a.steps, E:a.E, inflate:a.inflate, has:!!a.verts})), done:_par.done, stirDisabled:btn().disabled}; H.play(); }, true);
    const jobs=_parHold? _parHold.jobs.map((j,k)=>({k, from:!!j.from, n:j.from? j.from.length/3 : 0, steps0:j.steps0|0, E0:j.E0, infl:j.infl})) : [];
    return {ok, before:snap, hold:!!_parHold, par:!!_par, jobs, play:playTxt(), stirDisabled:btn().disabled, status:status().slice(0,140), caps:_msWins.slice().sort((a,b)=>a.k-b.k).map(w=>{ try{ return w.el.querySelector('.msE').textContent; }catch(e){ return ''; } }), mainLenRel:null}; };
  // Resume и проверка каждой возобновлённой попытки по её первому сообщению
  const resume=async(paused, shownLen)=>{ const n0=ALL.length; if(!paused.ok || !_parHold) return {started:{par:false, play:playTxt(), status:status().slice(0,120), spawned:0}, rows:[]}; H.play(); const started={par:!!_par, play:playTxt(), status:status().slice(0,120), spawned:ALL.length-n0};
    await when(()=>!_par || ALL.slice(n0).filter(w=>w.run && w.run.resume).every(w=>w.first || w.dead), null, false);   // у каждой возобновлённой попытки есть первое сообщение
    const rows=ALL.slice(n0).map(w=>{ const m=w.run||{}, j=paused.jobs[m.k]||{}; return {k:m.k, resume:!!m.resume, diagram:!!m.diagram, n:m.lift? m.lift.length/3 : 0, jobN:j.n, E0:j.E0, infl0:j.infl, steps0:j.steps0, first:w.first, inside:w.inside, lenRel:(w.inside && w.inside.len>0)? +(w.inside.len/shownLen-1).toExponential(1) : null}; });
    return {started, rows}; };
  const contOK=(q)=>q.resume && !q.diagram && q.n===q.jobN && q.n>0 && !!q.first && !!q.inside && !q.inside.err && q.inside.fromLift===false && q.inside.fromDiagram===false && q.inside.n===q.n && Math.abs(q.lenRel)<1e-12 &&
    q.first.E<=1.1*q.E0 && q.first.E>=0.2*q.E0 && q.first.inflate>=Math.min(1, q.infl0)-0.03;   // та же нить: Ê не выше остановленной (свежий лифт — в разы выше), набухание — не с нуля, длина — точно длина серии
  const endState=(shownLen, det0)=>{ const sWant=3*zoneCoef*thickCoef*(perim(verts)/UNIT_DIV)*_thickFit, E=_msEnergies.map(e=>(e===undefined? null : +(+e).toFixed(5))), winLens=_msWins.map(w=>perim(w.verts));
    return {par:!!_par, hold:!!_parHold, running:H.running(), status:status().slice(0,170), play:playTxt(), stirDisabled:btn().disabled, E, wins:_msWins.length, best:_msBest? +_msBest.E.toFixed(5) : null, det:_detRobust(3), det0, same:(typeof detMatch==='function'? detMatch(_detRobust(3), det0, knotDetExact, knotDetRes) : _detRobust(3)===det0), normE:+normE().toFixed(5),
      clear3D:+lab.clearance(flat(verts), sWant).clear.toFixed(6), edge:+edgeDev(verts).toExponential(1), lenDev:+Math.max(Math.abs(perim(verts)/shownLen-1), ...winLens.map(L=>Math.abs(L/shownLen-1))).toExponential(1), steps:_msSteps.slice(), renderErr}; };
  const seriesOK=(e)=>{ const fin=e.E.filter(x=>x!==null && isFinite(x)); return !e.par && !e.hold && !e.running && e.E.length===ms && fin.length===ms && fin.every(x=>x>=0.99) && e.best!==null && fmtE(e.best)===fmtE(Math.min(...fin)) && Math.abs(e.normE-e.best)<1e-4*e.best &&
    e.same===true && !/different knot|knot type changed/.test(e.status) && /^P done · Min: /.test(e.status) && / s parallel$/.test(e.status) && e.wins===ms && e.clear3D>=0.999 && e.lenDev<1e-6 && !e.renderErr && e.play==='Physics' && !e.stirDisabled; };

  if(only.includes('A')){ const b=begin(), A={start:b};
    A.p1=await stopWhen(P=>P.done===0 && P.active.size===Math.min(ms, P.W) && [...P.active.values()].every(a=>a.verts));   // у каждой идущей попытки есть первый снимок — часть ещё набухает
    A.r1=await resume(A.p1, b.shownLen);
    A.p2=await stopWhen(P=>P.done===0 && [...P.active.values()].every(a=>a.verts) && [...P.active.entries()].some(([k,a])=>a.inflate>=1 && a.steps>=((A.p1.jobs[k]||{steps0:0}).steps0|0)+60));   // вторая пауза — заметно позже: одна из попыток уже распрямляется (воркеры vm делят один поток Node и идут неровно — ведущая попытка уходит далеко вперёд)
    A.r2=await resume(A.p2, b.shownLen);
    await until(()=>!_par, BUD); A.end=endState(b.shownLen, b.det0); out.A=A;
    const rows=A.r1.rows.concat(A.r2.rows), res=rows.filter(q=>q.resume);
    checks.pausedSeriesWaits=b.par && b.K===ms && A.p1.ok && A.p1.hold && !A.p1.par && A.p1.play==='Resume' && !A.p1.stirDisabled && A.p1.before.stirDisabled===false && /^paused · try \d of \d stopped at E /.test(A.p1.status) && A.p1.jobs.every(j=>j.from) && A.p2.ok && A.p2.hold && A.p2.play==='Resume';
    checks.resumeRestartsWorkers=A.r1.started.par && A.r1.started.play==='Stop' && A.r1.started.spawned===ms && A.r2.started.par && A.r2.started.spawned===ms && /^P \(Physics\) · tries 0\/\d done, \d running/.test(A.r1.started.status);
    checks.stoppedTriesContinue=res.length===2*ms && res.every(contOK);   // обе паузы, все попытки: воркер продолжил ту же нить со снимка
    checks.swellingContinues=A.p1.jobs.some(j=>j.infl<0.97) && A.r1.rows.filter(q=>q.infl0<0.97).every(q=>q.first && q.first.inflate>=q.infl0-0.03 && (q.infl0<0.08 || q.first.inflate>0.05));   /* 5.16-exp: попытку большой диаграммы пауза застаёт на первых процентах набухания — там порог 0.05 ничего не различает */   // попытка, остановленная посреди набухания, набухает дальше, а не с нуля
    checks.stepsContinue=A.end.steps.length===ms && Math.max(...A.end.steps)>Math.max(...A.p2.jobs.map(j=>j.steps0)) && A.p2.jobs.every(j=>j.steps0>=(A.p1.jobs[j.k]||{steps0:0}).steps0) && A.p2.jobs.some(j=>j.steps0>=(A.p1.jobs[j.k]||{steps0:0}).steps0+60);   // счёт шагов попытки идёт через обе паузы
    checks.resumedSeriesHonestEnd=seriesOK(A.end) && A.end.edge<1e-5; }   // итог воркера приходит в одинарной точности — рёбра равны до 1e-5

  if(only.includes('B')){ const b=begin(), B={start:b};
    B.p=await stopWhen(P=>P.done>=1 && P.active.size>=1 && [...P.active.values()].every(a=>a.verts));   // первая попытка закончена, остальные идут
    const E1=_msEnergies.map(e=>(e===undefined? null : +(+e).toFixed(5))), bestBefore=_msBest? +_msBest.E.toFixed(5) : null, mainIsBest=_msBest? +Math.abs(normE()/_msBest.E-1).toExponential(1) : null;
    B.r=await resume(B.p, b.shownLen); await until(()=>!_par, BUD); B.end=endState(b.shownLen, b.det0); B.Epaused=E1; B.bestBefore=bestBefore; B.mainIsBest=mainIsBest; out.B=B;
    const kept=E1.every((e,i)=>e===null || B.end.E[i]===e), res=B.r.rows.filter(q=>q.resume);
    checks.bestPauseResumes=B.p.ok && B.p.hold && B.p.play==='Resume' && !B.p.stirDisabled && /^P done · Min: .* paused$/.test(B.p.status) && bestBefore!==null && mainIsBest<1e-6 && E1.filter(e=>e!==null).length>=1 &&
      B.r.started.par && B.r.started.spawned===ms-E1.filter(e=>e!==null).length && res.length>=1 && res.every(contOK) && kept && seriesOK(B.end) && B.end.best<=bestBefore+1e-9; }   // законченная попытка остаётся в зачёте с той же Ê; итог серии не хуже неё

  if(only.includes('C')){ const b=begin(), C={start:b}; let click=null;
    C.ok=await when(()=>{ const P=_par; const a=(P && P.preview)? P.active.get(P.preview.k) : null; return !!P && P.done===0 && !!a && !!a.verts && a.steps>=60; }, ()=>{ const P=_par, pv=P.preview, a=pv? P.active.get(pv.k) : null, Eshown=a? a.E : NaN; window.__stirAutoPending=false; H.el('stir').onclick();   // Stir поверх идущей серии
      click={Eshown, par:!!_par, hold:!!_parHold, stir:!!_stir, status:status().slice(0,60), wins:_msWins.length, dead:ALL.every(w=>w.dead), Emain:+normE().toFixed(3), lenRel:+(perim(verts)/b.shownLen-1).toExponential(1)}; }, true);
    await new Promise(r=>setTimeout(r, 300));   // воркеры vm выходят из своих циклов
    let n=0; while(_stir && n++<800) window.__knotStir(25); let k=0; while(H.running() && k<200000){ H.step(20); k+=20; }
    let more=0; while((window.__stirAutoPending || _stir || H.running()) && more++<12){ window.__stirAutoPending=false; while(_stir) window.__knotStir(200); k=0; while(H.running() && k<200000){ H.step(20); k+=20; } }
    const sWant=3*zoneCoef*thickCoef*(perim(verts)/UNIT_DIV)*_thickFit;
    C.click=click; C.end={status:status().slice(0,170), running:H.running(), stir:!!_stir, par:!!_par, hold:!!_parHold, det:_detRobust(3), clear3D:+lab.clearance(flat(verts), sWant).clear.toFixed(6), edge:+edgeDev(verts).toExponential(1), lenRel:+(perim(verts)/b.shownLen-1).toExponential(1), play:playTxt()}; out.C=C;
    checks.stirOverRunningSeries=!!click && !click.par && !click.hold && click.stir && /^S \(Stir/.test(click.status) && click.dead && Math.abs(click.Emain/click.Eshown-1)<0.25 && Math.abs(click.lenRel)<1e-12 &&
      !C.end.running && !C.end.stir && !C.end.par && !C.end.hold && /^P done \(round \d after S\)/.test(C.end.status) && !/error|cannot start/.test(C.end.status) && (typeof detMatch==='function'? detMatch(C.end.det, b.det0, knotDetExact, knotDetRes) : C.end.det===b.det0) && C.end.clear3D>=0.999999 && C.end.edge<1e-9 && Math.abs(C.end.lenRel)<1e-9 && C.end.play==='Physics'; }

  H.el('clear').onclick();
  out.checks=checks; out.ok=Object.keys(checks).length>0 && Object.values(checks).every(v=>v===true); out.failed=Object.keys(checks).filter(k=>checks[k]!==true);
  return out;
})()
