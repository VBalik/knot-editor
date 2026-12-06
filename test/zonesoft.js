// zonesoft.js — 5.21-exp: Zone — мягкая зона отталкивания. cd test && node harness.js zonesoft.js
// Проверки: при ×1 внешней силы нет и счёт прежний; при ×3 запрет остаётся 3·D (sTarget не зависит от Zone), попытка кончается сама
// (сторож по стоящей форме, причина 'settled'), пряди расходятся (медиана расстояния до чужой пряди растёт), тип узла цел; Stir при ×3 идёт
// и кончается; ZONE.soft = false — прежний запрет 5.11 (s = 3·D·Zone).
(async ()=>{ const H=global.__H; window.__noAutoSave=true; window.__noWorkers=true; window.__noAutoThick=true;
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } };
  const med=()=>{ const n=verts.length, s=_rod.sTarget, arc=Math.ceil(Math.PI*3*s/_rod.L0), ds=[]; for(let i=0;i<n;i++){ let b=1e9; for(let j=0;j<n;j++){ const d=Math.abs(i-j), ad=Math.min(d,n-d); if(ad<=arc) continue; const q=verts[i].distanceTo(verts[j]); if(q<b) b=q; } ds.push(b/s); } ds.sort((a,b)=>a-b); return {med:ds[n>>1], min:ds[0]}; };
  const run=(z, soft)=>{ window.__zoneCfg({soft}); H.el('clear').onclick(); if(H.running()) H.play(); H.setSlider('thick', 3); H.setSlider('zone', z); seeded(5, ()=>randomKnot(30)); H.set({ms:1}); seeded(6, ()=>H.play());
    let k=0; while(H.running() && k<30000){ H.step(100); k+=100; } const R=window.__knotRod(), m=med();
    return {z, soft, steps:k, running:H.running(), reason:R.endReason, sOverU:+(R.sTarget/unitLen()).toFixed(4), E:+normE().toFixed(3), det:_detRobust(3), med:+m.med.toFixed(3), min:+m.min.toFixed(4)}; };
  const a=run(1, true), b=run(3, true), c=run(3, false);
  window.__zoneCfg({soft:true}); const E0=normE(); H.setSlider('zone', 3); const r0=run(3, true); const st=window.__knotStir(); let j=0; while(_stir && j<100000){ window.__knotStir(); j++; } let k2=0; while(H.running() && k2<30000){ H.step(100); k2+=100; }
  const stir={started:!!(st && st.stir), ended:!_stir && !H.running(), det:_detRobust(3), status:H.dbg().status.slice(0,160)};
  const checks={
    oneNoForce: a.reason==='equilibrium' && a.sOverU===9,
    softEnds: !b.running && b.reason==='settled',
    softHardDistance: b.sOverU===9 && b.min>=0.999,
    softOpens: b.med>a.med*1.1,
    softDet: b.det===a.det,
    hardOld: c.sOverU===27,
    stirAtSoft: stir.started && stir.ended && stir.det===a.det };
  return {a, b, c, stir, checks, ok:Object.values(checks).every(v=>v===true), failed:Object.keys(checks).filter(k=>!checks[k])};
})()
