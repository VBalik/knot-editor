// stirpar.js — ПАРАЛЛЕЛЬНЫЕ РАУНДЫ STIR (5.22-exp) с НАСТОЯЩИМ исходником воркера (контексты vm вместо Web Worker, как rodlab/par_resume.js).
//   cd test && node harness.js stirpar.js        (~6–8 мин; SPR_ONLY=A,B,C,D; SPR_KNOT=r12; SPR_THICK=4; SPR_SEED=7)
// На стенде параллельные раунды выключены (раунд одной нитью, прежние тесты не меняются); здесь их включает window.__stirParOn.
//   A. узел → P до покоя → Stir при Tries = 5 (5.26-exp, окна Stir; hardwareConcurrency 4 → K = 3): _sp.n = 5, три окна стартуют с одной формы покоя, окна 3, 4 ждут;
//      у окна 0 груши базовые, у остальных — в пределах ±30 %; каждый следующий цикл окна — с формы, на которой кончился его прежний цикл (окна форм не делят);
//      окно кончает после 3 циклов подряд без минимума ниже своего, ждущее стартует, когда кончило идущее; главный вид — с наименьшим минимумом окон,
//      тип узла, запрет 3×D по эталону, длина целы; «(window W of 5, M cycles in all,»; автоповтора нет; главный вид сам на другое окно не переходит.
//   B. цикл 0 окна 0 совпадает с раундом r = 1 одной нитью с той же формы (базовые груши): Ê покоя до 1e-9.
//   C. Stop посреди окон: C1 — ни одно окно не нашло минимум ниже: отмена, воркеры убиты, окна убраны, дальше Physics из формы на экране; щелчок по окну 2 переводит главный вид;
//      C2 — минимум уже найден: Stop кончает счёт лучшей формой («P done … window»).
//   D. воркер не создаётся — цепочка одной нитью, в итоге нет «window».
(async ()=>{
  const H=global.__H; window.__noAutoSave=true; window.__noAutoThick=true; const env=process.env;
  const out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')}, checks={};
  if(out.engine!=='rod') return Object.assign(out, {skipped:'rod engine only', ok:true});
  if(typeof stirParLaunch!=='function') return Object.assign(out, {error:'this page has no parallel Stir rounds (stirParLaunch is missing)', ok:false});
  const req=global.__require, vm=req('vm'), fs=req('fs'), path=req('path'); if(env.SPR_DBG) fs.writeSync(2,'[spr] start\n');
  const pageFile=path.resolve(path.dirname(process.mainModule.filename), env.KNOT_PAGE||'../index.html');
  const body=(fs.readFileSync(pageFile,'utf8').match(/<script>\n([\s\S]*?)<\/script>/)||[])[1]||'';
  const src=_workerSource(), cut=src.indexOf('\n;(function(){\n  const flat=');
  if(cut<0 || body.length<1000) return Object.assign(out, {error:'worker source layout not recognised', ok:false});
  const full=src.slice(0,cut)+body+src.slice(cut), script=new vm.Script(full, {filename:'worker.full.js'});
  const T=req('three'), lab=req(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js'));
  const only=(env.SPR_ONLY||'A,B,C,D').split(',');
  let ALL=[];
  const dbg=(...a)=>{ if(env.SPR_DBG) req('fs').writeSync(2, '[spr] '+a.join(' ')+'\n'); };
  global.Worker=class{
    constructor(){ if(window.__breakWorkers==='throw') throw new Error('simulated Worker constructor failure');
      const me=this; this.dead=false; this.onmessage=null; this.onerror=null; this.msg=null; this.done=null; ALL.push(this);
      const sb={ console, setTimeout, clearTimeout, setInterval, clearInterval, performance, MessageChannel, WebAssembly, atob:(typeof atob==='function'? atob : (s)=>Buffer.from(s,'base64').toString('binary')),
        TextDecoder, TextEncoder, URL, Blob:function(){}, navigator:{userAgent:'stirpar', hardwareConcurrency:4}, location:{protocol:'blob:', href:'blob:stirpar', host:''},
        addEventListener(){}, removeEventListener(){}, fetch:async()=>{ throw new Error('no fetch'); }, __noWallGate:true,
        importScripts(){ sb.THREE=Object.assign({}, T); },
        postMessage(m){ if(me.dead) return; if(m && m.type==='sdone') dbg('sdone k', me.msg && me.msg.k, 'r', m.r, 'E', m.E, 'steps', m.steps); if(m && m.type==='sdone') me.done={E:m.E, r:m.r, steps:m.steps, note:m.note, reason:m.reason, v0:m.verts? [m.verts[0], m.verts[1], m.verts[2]] : null}; if(me.onmessage) me.onmessage({data:m}); } };
      sb.self=sb; vm.createContext(sb); this.sb=sb;
      try{ script.runInContext(sb); }catch(e){ setImmediate(()=>{ if(me.onerror) me.onerror({message:String(e && e.message || e)}); }); } }
    postMessage(m){ const me=this; if(m && m.type==='stir'){ this.msg=m; if(window.__sprOnPost) window.__sprOnPost(this, m); } setImmediate(()=>{ if(me.dead) return; if(m && m.type==='stir') m.postMs=20; Promise.resolve(me.sb.self.onmessage({data:m})).catch(e=>{ if(me.onerror) me.onerror({message:String(e)}); }); }); }
    terminate(){ this.dead=true; try{ vm.runInContext('running=false; _stir=null;', this.sb); }catch(e){} } };
  parAvailable=()=>true; _parWorkerURL=()=>'blob:stirpar'; window.__stirParOn=true; navigator.hardwareConcurrency=4;
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ fn(); } finally{ Math.random=orig; } };
  const KN=env.SPR_KNOT||'r12', TH=+(env.SPR_THICK||4), BUD=+(env.SPR_BUD||300000);
  const flat=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const perim=vs=>{ let t=0; for(let i=0;i<vs.length;i++) t+=vs[i].distanceTo(vs[(i+1)%vs.length]); return t; };
  const status=()=>H.dbg().status;
  const until=(cond, budget)=>new Promise(res=>{ const t0=performance.now(); const iv=setInterval(()=>{ let ok=false; try{ ok=!!cond(); }catch(e){} if(ok || performance.now()-t0>budget){ clearInterval(iv); res(ok); } }, 5); });
  const runP=()=>{ let k=0; while(H.running() && k<400000){ H.step(20); k+=20; } return k; };
  const knot=()=>{ H.el('clear').onclick(); H.setSlider('thick', TH); H.setSlider('zone', 1); if(window.__physFlush) window.__physFlush();
    seeded(+(env.SPR_SEED||7), ()=>{ if(/^r\d+$/.test(KN)){ let t=0; do{ randomKnot(+KN.slice(1)); }while(isUnknot && t++<30); } else H.preset(KN); });
    dbg('knot built', N, knotDet); H.set({ms:1}); MULTI_START=1; H.set({tries:+(window.__sprTries||5)}); H.play(); dbg('play', H.running(), !!_par); runP(); dbg('rest', normE()); return {det0:knotDet, len0:perim(verts), E:normE(), status:status().slice(0,80)}; };
  const sWant=()=>3*zoneHard(zoneCoef)*thickCoef*(perim(verts)/UNIT_DIV)*_thickFit;
  const state=(b)=>({status:status().slice(0,200), running:H.running(), stir:!!_stir, sp:!!_sp, E:+normE().toFixed(6), det:_detRobust(3), detOk:_detRobust(3)===b.det0, clear3D:+lab.clearance(flat(verts), sWant()).clear.toFixed(6), lenRel:+(perim(verts)/b.len0-1).toExponential(1), round:_spRound});
  const fire=()=>{ if(_stirPending){ const f=_stirPending; _stirPending=null; f(); } };
  const press=()=>{ window.__stirAutoPending=false; H.el('stir').onclick(); fire(); };
  const finishP=async()=>{ const ok=await until(()=>!_sp, BUD); while(_stir) window.__knotStir(200); runP(); return ok; };

  if(only.includes('A')){ window.__sprTries=5; if(env.SPR_R) window.__srepCfg({rounds:+env.SPR_R});   // 5.26-exp: пять окон на r20 считаются > 15 мин, поэтому узел по умолчанию r12 (SPR_KNOT=r20 — прежний; SPR_R — свой предел циклов окна); на r12 все окна кончают по трём неудачам подряд
    const b=knot(), A={start:b}; dbg('A knot', JSON.stringify(b)); const Erest=normE(); ALL=[]; const base=Object.assign({}, STIRCFG), steps=[]; let maxRun=0, runNow=0;
    // запись: на каждое сообщение 'stir' — окно, цикл, сколько окон уже кончило и сколько идёт (для проверки «ждущее стартует, когда кончило идущее» и K)
    window.__sprOnPost=(w, m)=>{ dbg('post k', m.k, 'r', m.r); const S=_sp; if(!S) return; const run=S.win.filter(x=>x.state==='run').length; maxRun=Math.max(maxRun, run); steps.push({k:m.k, r:m.r, done:S.win.filter(x=>x.state==='done').length, run, v:[m.verts[0], m.verts[1], m.verts[2]], cfg:{v:m.cfg.stir.s2v, a:m.cfg.stir.s2a, w:m.cfg.stir.s2w}}); };
    press(); const S=_sp, X0a=[verts[0].x, verts[0].y, verts[0].z]; A.n=S.n; A.K=S.K; A.show0=S.show; let showMoved=false; const iv=setInterval(()=>{ if(_sp===S && S.show!==0) showMoved=true; }, 20);
    A.launch={mode:_stir? _stir.mode : null, states:S.win.map(x=>x.state), msgs:ALL.map(w=>w.msg? {k:w.msg.k, r:w.msg.r, n:w.msg.verts.length/3} : null), status:status().slice(0,140), tries:STIR_TRIES};
    dbg('A launch', JSON.stringify(A.launch)); A.fin=await finishP(); clearInterval(iv); dbg('A fin', A.fin, status().slice(0,140)); A.dead=ALL.every(w=>w.dead); A.end=state(b);
    A.pending=!!window.__stirAutoPending; window.__stirAutoPending=false; A.after=state(b);
    const sames=(a,c)=>a && c && a[0]===c[0] && a[1]===c[1] && a[2]===c[2];
    const byK=k=>ALL.filter(w=>w.msg && w.msg.k===k);   // воркеры окна k по порядку циклов (по одному на цикл)
    A.cyc=S.win.map(x=>x.cyc); A.dry=S.win.map(x=>x.dry); A.states=S.win.map(x=>x.state); A.bestE=S.win.map(x=>x.best && x.best.own? x.best.E : null); A.first=steps.slice(0,5).map(s=>s.k+':'+s.r);
    // цепочка окна: форма старта цикла c > 0 — форма, на которой кончился цикл c − 1 того же окна (и не форма покоя, и не форма соседнего окна)
    let chainOk=true, chainN=0, shared=0;
    for(let k=0;k<S.n;k++){ const ws=byK(k); for(let c=1;c<ws.length;c++){ const prev=ws[c-1].done, v=[ws[c].msg.verts[0], ws[c].msg.verts[1], ws[c].msg.verts[2]]; chainN++; if(!prev || !sames(prev.v0, v)) chainOk=false; if(sames(v, X0a)) shared++; } }
    A.chainN=chainN; A.shared=shared; A.cycles=ALL.filter(w=>w.done).length;
    const ratio=(a,c)=>a/c, st=S.win.map((x,k)=>steps.find(s=>s.k===k)), dev=(f)=>st.map(s=>s? Math.abs(ratio(s.cfg[f], base['s2'+f])-1) : 0);
    A.dev={v:dev('v').map(x=>+x.toFixed(3)), a:dev('a').map(x=>+x.toFixed(3)), w:dev('w').map(x=>+x.toFixed(3))};
    const Ebest=Math.min(...A.bestE.filter(x=>x!==null)), allSt=A.states.every(x=>x==='done');
    out.A=A; A.maxRun=maxRun;
    checks.launchWindows=A.n===5 && A.K===3 && A.launch.mode==='par' && A.launch.tries===5 && A.launch.msgs.length===3 && A.launch.msgs.map(m=>m && m.k).join()==='0,1,2' && A.launch.msgs.every(m=>m && m.n===N) && A.launch.states.join()==='run,run,run,wait,wait' && /window 1 of 5/.test(A.launch.status);
    checks.sameStart=steps.slice(0,3).every(s=>sames(s.v, X0a));   // первые три цикла — с одной формы покоя
    checks.windowCfg=st.every(Boolean) && A.dev.v[0]===0 && A.dev.a[0]===0 && A.dev.w[0]===0 && [A.dev.v, A.dev.a, A.dev.w].every(d=>d.every(x=>x<=0.3+1e-9) && d.some(x=>x>0.05));   // окно 0 — ровно базовые груши, остальные в пределах 30 %, по каждому параметру есть окно, отличное больше чем на 5 %
    checks.chain=chainN>=5 && chainOk && shared===0;   // окна форм не делят: каждый следующий цикл — с формы своего прошлого цикла
    checks.dryStop=allSt && S.win.every((x,k)=>S.ring===k || x.dry>=3 || x.cyc>=stirRoundMax()) && A.cyc.every(c=>c>=3) && A.cycles===A.cyc.reduce((p,c)=>p+c, 0);   // окно кончает после трёх неудач подряд (или предела циклов)
    checks.waitingStart=steps.filter(s=>s.k>=3).length>=2 && steps.filter(s=>s.k>=3).every(s=>s.done>=1) && maxRun<=3 && A.first.slice(0,3).join()==='0:1,1:2,2:3';   // окна 3, 4 стартуют лишь когда кончило идущее; одновременно ≤ K; номера r = r0 + цикл + k
    checks.bestWindow=A.fin && A.dead && Math.abs(A.end.E/Math.min(Ebest, Erest)-1)<1e-6 && new RegExp('\\(window \\d+ of 5, '+A.cycles+' cycles in all,').test(A.end.status) && new RegExp('^P done').test(A.end.status) && !A.end.running && !A.end.stir && !A.end.sp;
    checks.physicsIntact=A.end.detOk && A.end.clear3D>=0.999999 && Math.abs(A.end.lenRel)<1e-9 && A.after.detOk && A.after.clear3D>=0.999999 && Math.abs(A.after.lenRel)<1e-9;
    checks.noAutoRepeat=!A.pending && !showMoved && A.show0===0 && _swWins.length===5;   // после окон автоповтора нет; главный вид сам окно не менял
    out.Erest=Erest; window.__sprOnPost=null; }

  if(only.includes('B')){ window.__sprTries=5; const b=knot(), B={}; const X0=verts.map(v=>v.clone()), E0=normE();
    ALL=[]; press(); B.ok=await until(()=>ALL.some(w=>w.done && w.msg && w.msg.k===0), BUD); const w0=ALL.find(w=>w.done && w.msg && w.msg.k===0); B.w0={r:w0 && w0.done.r, E:w0 && w0.done.E};
    H.el('play').onclick(); await finishP(); B.par=state(b);
    // тот же раунд r = 1 одной нитью с той же формы (базовые груши — как у окна 0)
    for(const r of [1]){ msWinsClear(); swWinsClear(); _msCarry=null; _setVertsFrom(X0); _restVerts=verts.map(v=>v.clone()); _restKey=constsKey(); _restE=normE(); _stirKey0=null; _spRound=r-1; _stirAuto=true; _stirRun=0; _stirFails=0; _stirLast=1;
      window.__stirParOn=false; window.__stirAutoPending=false; STIR_MODE='swave'; _stirArm=1; stirStart(); fire(); window.__stirParOn=true;
      while(_stir) window.__knotStir(500); runP(); window.__stirAutoPending=false; B.seq={r, E:normE()}; }
    out.B=B;
    checks.sameAsSequential=B.ok && B.w0.r===1 && isFinite(B.w0.E) && Math.abs(B.w0.E/B.seq.E-1)<1e-9 && Math.abs(E0)>0; }

  if(only.includes('C')){ window.__sprTries=5; const b=knot(), C={}; ALL=[]; const Erest=normE();
    press(); const S=_sp; C.ok=await until(()=>_sp && _sp.last.some(Boolean), BUD); C.during={status:status().slice(0,120), sp:!!_sp, best:!!swBestWin(_sp), wins:_swWins.length};
    // щелчок по окну 2 (оно идёт): главный вид следит за ним, в статусе «window 2 of»
    const w1=_sp.win[1]; C.click={state:w1.state, ret:msSelect(w1.w), show:_sp.show, status:status().slice(0,140), st:H.el('stText')? H.el('stText').textContent : ''};
    H.el('play').onclick(); C.stopped={sp:!!_sp, stir:!!_stir, running:H.running(), dead:ALL.length>=3 && ALL.every(w=>w.dead), status:status().slice(0,80), play:H.el('play').textContent, wins:_swWins.length};
    H.play(); runP(); C.end=state(b); out.C=C;
    checks.stopCancels=C.ok && /window 1 of 5/.test(C.during.status) && !C.during.best && C.during.wins===5 && !C.stopped.sp && !C.stopped.stir && !C.stopped.running && C.stopped.dead && C.stopped.wins===0 && /^S cancelled/.test(C.stopped.status) &&
      !C.end.running && C.end.detOk && C.end.clear3D>=0.999999 && Math.abs(C.end.lenRel)<1e-9 && /^P done/.test(C.end.status);
    checks.clickWindow=C.click.state==='run' && C.click.ret===true && C.click.show===1 && /window 2 of/.test(C.click.status);
    // C2: минимум уже найден — Stop кончает счёт лучшей формой
    knot(); const Erest2=normE(); ALL=[]; press(); const S2=_sp; C.ok2=await until(()=>_sp===S2 && swBestWin(S2), BUD); const bw=_sp? swBestWin(_sp) : null; C.best2={k:bw? bw.k : -1, E:bw? bw.best.E : NaN, status:status().slice(0,120)};
    H.el('play').onclick(); C.stop2={sp:!!_sp, stir:!!_stir, dead:ALL.every(w=>w.dead), status:status().slice(0,100), wins:_swWins.length, caps:_swWins.map(w=>(w.cap||'').slice(0,40))};
    await finishP(); C.end2=state(b);
    checks.stopKeepsBest=C.ok2 && !!bw && C.stop2.dead && !C.stop2.sp && /window/.test(C.end2.status) && /^P done/.test(C.end2.status) && !C.end2.running && C.end2.E<=Erest2*(1+1e-6)+1e-9 && C.end2.detOk && C.end2.clear3D>=0.999999 && Math.abs(C.end2.lenRel)<1e-9 && C.stop2.wins===5 && C.stop2.caps.every(c=>/^(done|ring|stopped|not started|failed)/.test(c)) && C.stop2.caps.some(c=>/^stopped · min /.test(c) || /^done · min /.test(c)); out.C=C; }

  if(only.includes('D')){ const b=knot(), D={}; ALL=[]; window.__breakWorkers='throw';
    try{ press(); D.mode=_stir? _stir.mode : null; while(_stir) window.__knotStir(500); runP(); } finally{ window.__breakWorkers=undefined; window.__noWorkers=false; }
    D.end=state(b); out.D=D;
    checks.fallbackSequential=D.mode==='swave' && ALL.length===0 && !D.end.running && D.end.detOk && /^P done \(round 1 after S\)/.test(D.end.status) && !/parallel/.test(D.end.status); }

  out.checks=checks; out.ok=Object.keys(checks).length>0 && Object.values(checks).every(Boolean);
  return out;
})()
