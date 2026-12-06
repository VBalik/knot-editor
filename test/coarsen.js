// coarsen.js — 5.23-exp: перед раундом Stir у длинной ломаной вдвое меньше вершин (stirCoarsen, COARSE).
//   cd test && node harness.js coarsen.js     (~1–2 мин; CO_KNOT=r30, CO_THICK=4, CO_SEED=7)
// Порог COARSE.n на стенде снижается люком под число вершин узла. Проверки: N уменьшился до max(min, frac·N); длина нити та же (1e-9);
// det тот же; зазор не меньше gap·s; окно №1 — форма с прежними вершинами; раунд идёт и кончается, P до покоя: тип узла, запрет 3×D
// по эталону, длина целы; отказ (недостижимый зазор) — вершины прежние (тот же массив); n = 0 — пересадки нет.
(async ()=>{
  const H=global.__H; window.__noAutoSave=true; window.__noAutoThick=true; const env=process.env, req=global.__require, path=req('path');
  const out={engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')}, c={};
  if(out.engine!=='rod') return Object.assign(out, {skipped:'rod engine only', ok:true});
  if(typeof stirCoarsen!=='function') return Object.assign(out, {error:'stirCoarsen is missing', ok:false});
  const lab=req(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js'));
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ fn(); } finally{ Math.random=orig; } };
  const flat=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const perim=vs=>{ let t=0; for(let i=0;i<vs.length;i++) t+=vs[i].distanceTo(vs[(i+1)%vs.length]); return t; };
  const runP=()=>{ let k=0; while(H.running() && k<400000){ H.step(20); k+=20; } return k; };
  const fire=()=>{ if(_stirPending){ const f=_stirPending; _stirPending=null; f(); } };
  const KN=env.CO_KNOT||'r30', TH=+(env.CO_THICK||4);
  const knot=()=>{ H.el('clear').onclick(); H.setSlider('thick', TH); H.setSlider('zone', 1);
    seeded(+(env.CO_SEED||7), ()=>{ if(/^r\d+$/.test(KN)){ let t=0; do{ randomKnot(+KN.slice(1)); }while(isUnknot && t++<30); } else H.preset(KN); });
    H.set({ms:1}); MULTI_START=1; H.play(); runP(); return {det0:knotDet, len0:perim(verts), N0:N, E:normE()}; };
  const def=Object.assign({}, window.__coarseCfg());
  // A — пересадка и раунд
  { const b=knot(); window.__coarseCfg({n:b.N0-1, min:20, frac:0.5}); const v0=verts;
    H.el('stir').onclick(); fire();
    const want=Math.max(20, Math.round(b.N0*0.5)), last=window.__coarseCfg().last, s=sNominal();
    const A={N0:b.N0, N1:N, want, last, lenRel:Math.abs(perim(verts)/b.len0-1), det:_detRobust(3), gap_s:_gapScan(1,true)/s, carryN:_msCarry? _msCarry.verts.length : 0, status:H.dbg().status.slice(0,120)};
    c.reduced = N<b.N0 && N>=want && N<=Math.ceil(want*1.06**3)+1 && !!last && last.n0===b.N0 && last.n1===N;
    c.lengthKept = A.lenRel<1e-9;
    c.detKept = A.det===b.det0;
    c.gapOk = A.gap_s>=0.5;
    c.carryFine = A.carryN===b.N0 && v0.length===b.N0;
    A.E1=normE(); A.E0=b.E; c.energySame = Math.abs(A.E1/b.E-1)<0.03;
    let k=0; while(_stir && k<2000){ window.__knotStir(200); k++; } runP();
    const sW=3*zoneHard(zoneCoef)*thickCoef*(perim(verts)/UNIT_DIV)*_thickFit;
    A.end={status:H.dbg().status.slice(0,200), N, det:_detRobust(3), lenRel:Math.abs(perim(verts)/b.len0-1), clear:+lab.clearance(flat(verts), sW).clear.toFixed(4), E:normE()};
    c.roundEnds = !_stir && !H.running();
    c.endIntact = A.end.det===b.det0 && A.end.lenRel<1e-9 && A.end.clear>=1-1e-6;
    c.noteKept = /vertices \d+ → \d+/.test(A.end.status);
    out.A=A; }
  // B — отказ: недостижимый зазор, вершины прежние
  { const b=knot(); window.__coarseCfg({n:b.N0-1, min:20, frac:0.5, gap:1e9}); const v0=flat(verts);
    H.el('stir').onclick(); fire();
    const v1=flat(verts); let md=0; for(let i=0;i<Math.min(v0.length,v1.length);i++) md=Math.max(md,Math.abs(v0[i]-v1[i])); out.B={md, N0:b.N0, N, same:v1.length===v0.length && v1.every((x,i)=>x===v0[i]), last:window.__coarseCfg().last};
    c.rejectKeeps = N===b.N0 && md<1e-12 && !window.__coarseCfg().last;
    let k=0; while(_stir && k<2000){ window.__knotStir(200); k++; } runP(); }
  // C — выключено (n = 0)
  { window.__coarseCfg(Object.assign({}, def, {n:0})); const b=knot(); H.el('stir').onclick(); fire();
    c.offNoChange = N===b.N0 && !window.__coarseCfg().last; let k=0; while(_stir && k<2000){ window.__knotStir(200); k++; } runP(); }
  // D — умолчания: узел короче порога не трогается
  { window.__coarseCfg(def); const b=knot(); H.el('stir').onclick(); fire();
    c.defaultSkipsShort = b.N0<=def.n? (N===b.N0) : true; let k=0; while(_stir && k<2000){ window.__knotStir(200); k++; } runP(); }
  window.__coarseCfg(def);
  out.checks=c; out.ok=Object.values(c).every(Boolean); return out;
})()
