// app_smoke.js — дым встроенного ядра ROD через приложение (стенд):
//   cd test && KNOT_PAGE=index.rod.html node harness.js rodlab/app_smoke.js
// Для трилистника и случайного узла на 30 пересечений (сид) жмёт Physics, шагает до конца серии и сообщает по каждой
// попытке: шаги, итоговую Ê, наименьший clear(x, s) — независимо, эталонным перебором test/rodlab/lab.js (если lab.js
// загрузился), равенство рёбер, сохранён ли тип узла; по прогону: монотонность набухания, рост Ê после набухания,
// наибольшее смещение за шаг, дрейф центра, статус «P done», ноль вызовов старой энергии.
// Переменные: AS_KNOTS=trefoil,r30 · AS_MS=<попыток> (по умолчанию 3 и 2) · AS_SEED=4343 · AS_THICK=<ползунок> · AS_BUD=<шагов на узел>
(async ()=>{
  const H=global.__H; window.__noAutoSave=true; window.__noWorkers=true;
  const env=process.env, out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old (no switch)'), knots:{}};
  let lab=null; try{ const path=global.__require('path'); lab=global.__require(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js')); }catch(e){ out.labErr=String(e && e.message || e).slice(0,200); }
  out.lab=!!lab;
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ fn(); } finally{ Math.random=orig; } };
  const flat=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const per=vs=>{ let t=0; for(let i=0;i<vs.length;i++) t+=vs[i].distanceTo(vs[(i+1)%vs.length]); return t; };
  const edgeDev=vs=>{ const l0=per(vs)/vs.length; let m=0; for(let i=0;i<vs.length;i++) m=Math.max(m, Math.abs(vs[i].distanceTo(vs[(i+1)%vs.length])/l0-1)); return m; };
  const rodMode=(out.engine==='rod');
  function one(name, prep, ms, thick){
    H.el('clear').onclick(); if(H.running()) H.play();
    H.setSlider('thick', thick); prep(); H.set({ms});
    const r={N0:N, det2d:knotDet, crossings:crossings.length, thick, ms};
    const calls0=(window.__knotRod && window.__knotRod().oldEnergyCalls)||0;
    H.play(); if(!H.running()){ r.err='PLAY FAILED: '+H.dbg().status; return r; }
    const t0=Date.now(), bud=+(env.AS_BUD||60000); let st=0, round=-1, inflPrev=0, ePrev=Infinity, swellDone=false;
    const g={steps:0, inflDrops:0, eRises:0, eRiseMax:0, maxMoveL0:0, maxDriftR:0, nan:0, phases:[]};
    const seen=new Set();
    while(H.running() && st<bud){
      if(_msRound!==round){ round=_msRound; inflPrev=0; ePrev=Infinity; swellDone=false; }
      H.step(1); st++;
      if(!H.running()) break;
      if(_msRound!==round) continue;   // шаг закончил попытку и начал следующую
      const infl=_inflate, e=_ePrev;
      if(!(isFinite(e) && isFinite(infl))) g.nan++;
      if(infl<inflPrev-1e-12) g.inflDrops++; inflPrev=infl;
      if(infl>=1){ if(swellDone && e>ePrev*(1+1e-6)){ g.eRises++; g.eRiseMax=Math.max(g.eRiseMax, e/ePrev-1); } swellDone=true; ePrev=e; }
      g.maxMoveL0=Math.max(g.maxMoveL0, _dbgMoved/L0);
      { let cx=0,cy=0,cz=0; for(const v of verts){ cx+=v.x; cy+=v.y; cz+=v.z; } g.maxDriftR=Math.max(g.maxDriftR, Math.hypot(cx,cy,cz)/N/Math.max(1e-12,knotRadius())); }
      const ph=pPhase().replace(/\d+/g,'#'); if(!seen.has(ph)){ seen.add(ph); g.phases.push(runStatus().slice(0,140)); }
    }
    g.steps=st; g.ms=Date.now()-t0; g.maxMoveL0=+g.maxMoveL0.toFixed(4); g.maxDriftR=+g.maxDriftR.toExponential(2); g.eRiseMax=+g.eRiseMax.toExponential(2);
    r.run=g; r.settled=!H.running(); r.status=H.dbg().status; r.pDone=/^(⚠[^·]*· )?P done/.test(r.status);
    r.detEnd=_detRobust(3); r.runDet=_runDet; r.detKept=(r.detEnd===_runDet);
    if(window.__knotRod){ const k=window.__knotRod(); r.oldEnergyCalls=(k.oldEnergyCalls||0)-calls0; r.endReason=k.endReason; }
    // по попыткам: окна серии (форма конца попытки), шаги, энергия; независимые замеры — lab.js
    const wins=_msWins.slice().sort((a,b)=>a.k-b.k), bestW=_msWins.find(w=>w===_msShown) || null; r.tries=[];
    for(let i=0;i<wins.length;i++){ const w=wins[i], vs=w.verts, n=vs.length, L=per(vs), th=(w.thick>0? w.thick : 1), s=3*thickCoef*(L/UNIT_DIV)*th;
      const t={k:w.k, N:n, steps:_msSteps[i], E:+(+w.E).toFixed(5), thick:+th.toFixed(4), note:(w.note||'').slice(0,80), edgeDev:+edgeDev(vs).toExponential(2), L_over_s:+(L/s).toFixed(1)};
      if(lab){ const x=flat(vs), c=lab.clearance(x, s); t.clear=+c.clear.toFixed(6); t.clearAt=c.kind+' '+c.i+'/'+c.j; t.E_lab=+lab.normE(x).toFixed(5); }
      r.tries.push(t); }
    { const keep=verts.map(v=>v.clone()); r.tryDet=[]; for(const w of wins){ _setVertsFrom(w.verts); r.tryDet.push(_detRobust(3)); } _setVertsFrom(keep); }   // тип узла каждой попытки (verts возвращены)
    r.allDetKept=r.tryDet.every(d=>d===r.runDet);
    r.ok=r.settled && r.pDone && r.detKept && r.allDetKept && g.nan===0 && g.inflDrops===0 && (!rodMode || (r.oldEnergyCalls===0 && g.eRises===0 && g.maxMoveL0<=0.6)) &&
      r.tries.length===ms && r.tries.every(t=>isFinite(t.E) && (!lab || t.clear>=0.999) && t.edgeDev<1e-4);
    return r;
  }
  const list=(env.AS_KNOTS||'trefoil,r30').split(',');
  for(const k of list){
    if(k==='trefoil') out.knots.trefoil=one('trefoil', ()=>H.clickPreset('trefoil'), +(env.AS_MS||3), +(env.AS_THICK||5));
    else if(/^r\d+$/.test(k)){ const nc=+k.slice(1); out.knots[k]=one(k, ()=>seeded(+(env.AS_SEED||4343), ()=>{ let t=0; do{ randomKnot(nc); }while(isUnknot && t++<30); }), +(env.AS_MS||2), +(env.AS_THICK||3)); }
    else out.knots[k]=one(k, ()=>H.clickPreset(k), +(env.AS_MS||3), +(env.AS_THICK||5));
    console.error(k, JSON.stringify(out.knots[k]).slice(0,1500));
  }
  out.ok=Object.values(out.knots).every(r=>r.ok);
  return out;
})()
