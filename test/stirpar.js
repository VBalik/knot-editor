// stirpar.js — ПАРАЛЛЕЛЬНЫЕ РАУНДЫ STIR (5.22-exp) с НАСТОЯЩИМ исходником воркера (контексты vm вместо Web Worker, как rodlab/par_resume.js).
//   cd test && node harness.js stirpar.js        (~2–4 мин; SPR_ONLY=A,B,C,D; SPR_KNOT=r20; SPR_THICK=4; SPR_SEED=7)
// На стенде параллельные раунды выключены (раунд одной нитью, прежние тесты не меняются); здесь их включает window.__stirParOn.
//   A. узел → P до покоя → Stir: три воркера (hardwareConcurrency 4 → K = 3) получают 'stir' с раундами 1, 2, 3 и одной формой покоя;
//      главный поток берёт наименьшую Ê, P в главном потоке подтверждает покой (Ê та же), тип узла, запрет 3×D по эталону, длина нити целы;
//      пометка «best of 3 parallel rounds»; автоповтор — следующая тройка с раундами 4, 5, 6.
//   B. раунд воркера k совпадает с раундом r = k + 1 одной нитью с той же формы (тот же код): Ê покоя до 1e-9.
//   C. Stop посреди параллельных раундов: воркеры убиты, «S cancelled», дальше Physics из формы на экране — покой, тип цел.
//   D. воркер не создаётся — тот же раунд одной нитью (без «parallel»), конец обычный.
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
        postMessage(m){ if(me.dead) return; if(m && m.type==='sdone') me.done={E:m.E, r:m.r, steps:m.steps, note:m.note, reason:m.reason}; if(me.onmessage) me.onmessage({data:m}); } };
      sb.self=sb; vm.createContext(sb); this.sb=sb;
      try{ script.runInContext(sb); }catch(e){ setImmediate(()=>{ if(me.onerror) me.onerror({message:String(e && e.message || e)}); }); } }
    postMessage(m){ const me=this; if(m && m.type==='stir') this.msg=m; setImmediate(()=>{ if(me.dead) return; if(m && m.type==='stir') m.postMs=20; Promise.resolve(me.sb.self.onmessage({data:m})).catch(e=>{ if(me.onerror) me.onerror({message:String(e)}); }); }); }
    terminate(){ this.dead=true; try{ vm.runInContext('running=false; _stir=null;', this.sb); }catch(e){} } };
  parAvailable=()=>true; _parWorkerURL=()=>'blob:stirpar'; window.__stirParOn=true; navigator.hardwareConcurrency=4;
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ fn(); } finally{ Math.random=orig; } };
  const KN=env.SPR_KNOT||'r20', TH=+(env.SPR_THICK||4), BUD=+(env.SPR_BUD||300000);
  const flat=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const perim=vs=>{ let t=0; for(let i=0;i<vs.length;i++) t+=vs[i].distanceTo(vs[(i+1)%vs.length]); return t; };
  const status=()=>H.dbg().status;
  const until=(cond, budget)=>new Promise(res=>{ const t0=performance.now(); const iv=setInterval(()=>{ let ok=false; try{ ok=!!cond(); }catch(e){} if(ok || performance.now()-t0>budget){ clearInterval(iv); res(ok); } }, 5); });
  const runP=()=>{ let k=0; while(H.running() && k<400000){ H.step(20); k+=20; } return k; };
  const knot=()=>{ H.el('clear').onclick(); H.setSlider('thick', TH); H.setSlider('zone', 1); if(window.__physFlush) window.__physFlush();
    seeded(+(env.SPR_SEED||7), ()=>{ if(/^r\d+$/.test(KN)){ let t=0; do{ randomKnot(+KN.slice(1)); }while(isUnknot && t++<30); } else H.preset(KN); });
    dbg('knot built', N, knotDet); H.set({ms:1}); MULTI_START=1; H.play(); dbg('play', H.running(), !!_par); runP(); dbg('rest', normE()); return {det0:knotDet, len0:perim(verts), E:normE(), status:status().slice(0,80)}; };
  const sWant=()=>3*zoneHard(zoneCoef)*thickCoef*(perim(verts)/UNIT_DIV)*_thickFit;
  const state=(b)=>({status:status().slice(0,200), running:H.running(), stir:!!_stir, sp:!!_sp, E:+normE().toFixed(6), det:_detRobust(3), detOk:_detRobust(3)===b.det0, clear3D:+lab.clearance(flat(verts), sWant()).clear.toFixed(6), lenRel:+(perim(verts)/b.len0-1).toExponential(1), round:_spRound});
  const fire=()=>{ if(_stirPending){ const f=_stirPending; _stirPending=null; f(); } };
  const press=()=>{ window.__stirAutoPending=false; H.el('stir').onclick(); fire(); };
  const finishP=async()=>{ const ok=await until(()=>!_sp, BUD); while(_stir) window.__knotStir(200); runP(); return ok; };

  if(only.includes('A')){ const b=knot(), A={start:b}; dbg('A knot', JSON.stringify(b)); const Erest=normE(); ALL=[];
    press(); A.launch={mode:_stir? _stir.mode : null, sp:!!_sp, K:_sp? _sp.K : 0, msgs:ALL.map(w=>w.msg? {r:w.msg.r, n:w.msg.verts.length/3, det:w.msg.det} : null), status:status().slice(0,120)};
    dbg('A launch', JSON.stringify(A.launch)); A.fin=await finishP(); dbg('A fin', A.fin, status().slice(0,120)); A.workers=ALL.map(w=>w.done); A.dead=ALL.every(w=>w.dead); A.end=state(b);
    const Ew=A.workers.filter(Boolean).map(d=>d.E), Emin=Math.min(...Ew);
    A.pending=!!window.__stirAutoPending; const n0=ALL.length; let next=null;
    if(A.pending){ const go=window.__stirAutoPending; window.__stirAutoPending=false; go(); fire(); next={mode:_stir? _stir.mode : null, rs:ALL.slice(n0).map(w=>w.msg && w.msg.r), status:status().slice(0,100)}; await finishP(); }
    A.next=next; A.after=state(b); out.A=A;
    checks.launchThree=A.launch.mode==='par' && A.launch.sp && A.launch.K===3 && A.launch.msgs.length===3 && A.launch.msgs.map(m=>m && m.r).join()==='1,2,3' && A.launch.msgs.every(m=>m && m.n===N) && /3 rounds in parallel/.test(A.launch.status);
    checks.bestTaken=A.fin && A.dead && Ew.length===3 && Math.abs(A.end.E/Emin-1)<2e-3 && /best of 3 parallel rounds/.test(A.end.status) && /^P done \(round 3 after S\)/.test(A.end.status) && !A.end.running && !A.end.stir && !A.end.sp;
    checks.physicsIntact=A.end.detOk && A.end.clear3D>=0.999999 && Math.abs(A.end.lenRel)<1e-9 && A.after.detOk && A.after.clear3D>=0.999999 && Math.abs(A.after.lenRel)<1e-9;
    checks.autoNextTriple=!A.pending || (next && next.mode==='par' && next.rs.join()==='4,5,6');
    out.Erest=Erest; }

  if(only.includes('B')){ const b=knot(), B={}; const X0=verts.map(v=>v.clone()), E0=normE();
    ALL=[]; press(); await finishP(); B.workers=ALL.map(w=>w.done && {r:w.done.r, E:w.done.E}); B.par=state(b);
    // тот же раунд r = 1 и r = 2 одной нитью с той же формы
    const seq=[];
    for(const r of [1,2]){ msWinsClear(); _msCarry=null; _setVertsFrom(X0); _restVerts=verts.map(v=>v.clone()); _restKey=constsKey(); _restE=normE(); _stirKey0=null; _spRound=r-1; _stirAuto=true; _stirRun=0; _stirFails=0; _stirLast=1;
      window.__stirParOn=false; window.__stirAutoPending=false; STIR_MODE='swave'; _stirArm=1; stirStart(); fire(); window.__stirParOn=true;
      while(_stir) window.__knotStir(500); runP(); window.__stirAutoPending=false; seq.push({r, E:normE()}); }
    B.seq=seq; out.B=B;
    const w=(r)=>(B.workers.find(x=>x && x.r===r)||{}).E;
    checks.sameAsSequential=seq.every(q=>isFinite(w(q.r)) && Math.abs(w(q.r)/q.E-1)<1e-9) && Math.abs(E0)>0; }

  if(only.includes('C')){ const b=knot(), C={}; ALL=[];
    press(); C.ok=await until(()=>_sp && _sp.last.some(Boolean), BUD); C.during={status:status().slice(0,100), sp:!!_sp};
    H.el('play').onclick(); C.stopped={sp:!!_sp, stir:!!_stir, running:H.running(), dead:ALL.length===3 && ALL.every(w=>w.dead), status:status().slice(0,80), play:H.el('play').textContent};
    H.play(); runP(); C.end=state(b); out.C=C;
    checks.stopKills=C.ok && /rounds in parallel/.test(C.during.status) && !C.stopped.sp && !C.stopped.stir && !C.stopped.running && C.stopped.dead && /^S cancelled/.test(C.stopped.status) &&
      !C.end.running && C.end.detOk && C.end.clear3D>=0.999999 && Math.abs(C.end.lenRel)<1e-9 && /^P done/.test(C.end.status); }

  if(only.includes('D')){ const b=knot(), D={}; ALL=[]; window.__breakWorkers='throw';
    try{ press(); D.mode=_stir? _stir.mode : null; while(_stir) window.__knotStir(500); runP(); } finally{ window.__breakWorkers=undefined; window.__noWorkers=false; }
    D.end=state(b); out.D=D;
    checks.fallbackSequential=D.mode==='swave' && ALL.length===0 && !D.end.running && D.end.detOk && /^P done \(round 1 after S\)/.test(D.end.status) && !/parallel/.test(D.end.status); }

  out.checks=checks; out.ok=Object.keys(checks).length>0 && Object.values(checks).every(Boolean);
  return out;
})()
