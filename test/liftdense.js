// liftdense.js — лифт плотной диаграммы не даёт ломаной с самопересечением (5.09-exp).   cd test && node harness.js liftdense.js
// Сбой владельца «⚠ S stopped: physics engine error (makeRod: the polyline touches or crosses itself …)» (5.08-exp): у плотного
// рисунка liftFromDiagram строил ломаную с ТОЧНЫМ самопересечением. Причина — короткий «зацеп»: две пряди пересекаются дважды
// подряд, проходы чередуются (на одном пересечении прядь сверху, на другом снизу), и между двумя якорями (вершинами в точках
// пересечений) не было ни одной промежуточной вершины: обе пряди шли одной и той же хордой между двумя точками пересечений
// (одна вертикальная плоскость, высоты концов меняются местами) — хорды пересекаются точно, ядро отвергает лифт. Правка 5.09:
// между соседними якорями с разным проходом — хотя бы одна промежуточная вершина.
// Рисунок владельца в репозиторий не кладётся, поэтому здесь своя плотная диаграмма: кривая генератора гармоник unknot.js
// (wiggly, ~150 пересечений) со СЛУЧАЙНЫМИ проходами (у нисходящих диаграмм unknot.js зацепов почти нет — прядь сверху на обоих
// пересечениях, у кнопки Random пересечения разнесены). 150, а не 300 пересечений: у случайных проходов на 200–300 пересечениях
// определитель больше 2^53, проверка лифта по det в странице никогда не совпадает, число вершин растёт до ×2.44 — и зацепы
// пропадают (замер 5.09: 0 сбоев из 66 лифтов); на 150 пересечениях det точен, лифт строится с базовым числом вершин, как у
// рисунка владельца (≈6 вершин на пересечение). Зёрна подобраны замером на странице 5.08: диаграмма 7 — лифты 7, 16, 30 из 0…39
// отвергнуты ядром; диаграмма 18 — лифт 9; диаграмма 19 — лифт 1 (остальные лифты — фон). На 5.08 тест обязан падать (ok:false),
// с правкой — проходить.
// Проверка каждого лифта: ядро создаётся из его вершин тем же путём, что в приложении (rodMake: makeRod при толщине Thick. 1),
// и наименьшее расстояние между несмежными отрезками (точный перебор O(N²)) больше 1e-9·L0 (порог makeRod). Вспомогательно: число тесных зацепов
// диаграммы (без них тест ничего не ловил бы — проверяется, что они есть) и совпадение det лифта с det диаграммы (_liftCheck).
// LD_ALL=1 — все лифты 0…39 у каждой диаграммы (дольше, для разбора).
(async ()=>{
  const H=__H, out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')};
  if(out.engine!=='rod') return Object.assign(out, {skipped:'rod engine only', ok:true});
  window.__noAutoSave=true; window.__noWorkers=true; window.__noAutoThick=true;
  let sdM=12345; const mr0=Math.random; Math.random=()=>{ sdM=(Math.imul(sdM,1103515245)+12345)&0x7fffffff; return sdM/0x7fffffff; };   // детерминизм: всё случайное на странице — от зерна
  const ALL=process.env.LD_ALL==='1';
  const CASES=[ {seed:7, K:39, lifts:[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31]}, {seed:18, K:39, lifts:[8,9]}, {seed:19, K:38, lifts:[0,1]} ];
  let _s=1; const rnd=()=>{ _s=(Math.imul(_s,1103515245)+12345)&0x7fffffff; return _s/0x7fffffff; };
  function wiggly(K, amp){   // та же кривая, что в unknot.js: окружность плюс случайные гармоники 1…K
    const A=[], B=[];
    for(let k=1;k<=K;k++){ const w=amp/Math.pow(k,0.55); A.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); B.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); }
    const M=Math.max(900, Math.min(24000, 20*K*K)), pts=[];
    for(let i=0;i<M;i++){ const t=2*Math.PI*i/M; let x=Math.cos(t), y=Math.sin(t);
      for(let k=1;k<=K;k++){ x+=A[k-1][0]*Math.cos(k*t+A[k-1][1]); y+=B[k-1][0]*Math.cos(k*t+B[k-1][1]); }
      pts.push({x, y}); }
    return pts; }
  function diagram(seed, K){
    H.el('clear').onclick(); H.setSlider('thick', 1);
    _s=seed; _smoothCap=3000; raw=fitToCanvas(wiggly(K, 0.8), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, true);
    _s=seed*7919+13; for(const c of crossings){ c.over=rnd()<0.5? 'A':'B'; c.pending=false; }   // СЛУЧАЙНЫЕ проходы
    updateCrossInfo(); updateKnotType(); }
  // тесные зацепы: два пересечения подряд на ОБЕИХ прядях, проходы чередуются, обе дуги короче 1.25 шага вершин (шаг — по N лифта)
  function clasps(Nv){
    const an=[]; crossings.forEach((c,ci)=>{ const aO=c.over==='A'; an.push({s:c.sA, ci, g:aO? 1:-1}, {s:c.sB, ci, g:aO? -1:1}); });
    an.sort((a,b)=>a.s-b.s); const n=an.length, at={}; an.forEach((a,k)=>{ (at[a.ci]=at[a.ci]||[]).push(k); });
    const h=1.25*totalLen2D/Nv, arc=(a,b)=>{ let d=Math.abs(a.s-b.s); return Math.min(d, totalLen2D-d); };
    let cnt=0; for(let k=0;k<n;k++){ const a=an[k], b=an[(k+1)%n]; if(a.ci===b.ci || a.g===b.g || arc(a,b)>h) continue;
      const pa=at[a.ci].find(j=>j!==k), pb=at[b.ci].find(j=>j!==(k+1)%n);   // вторые якоря тех же пересечений
      if((pa+1)%n!==pb && (pb+1)%n!==pa) continue;
      if(arc(an[pa],an[pb])<=h) cnt++; }
    return cnt>>1; }   // каждый зацеп виден с обеих прядей
  function segd(P,Q,R,S){ const d1=[Q[0]-P[0],Q[1]-P[1],Q[2]-P[2]], d2=[S[0]-R[0],S[1]-R[1],S[2]-R[2]], r=[P[0]-R[0],P[1]-R[1],P[2]-R[2]];
    const a=d1[0]*d1[0]+d1[1]*d1[1]+d1[2]*d1[2], e=d2[0]*d2[0]+d2[1]*d2[1]+d2[2]*d2[2], f=d2[0]*r[0]+d2[1]*r[1]+d2[2]*r[2], c=d1[0]*r[0]+d1[1]*r[1]+d1[2]*r[2], b=d1[0]*d2[0]+d1[1]*d2[1]+d1[2]*d2[2], den=a*e-b*b;
    let s=den>1e-300? Math.min(1,Math.max(0,(b*f-c*e)/den)) : 0, t=(b*s+f)/e; if(t<0){ t=0; s=Math.min(1,Math.max(0,-c/a)); } else if(t>1){ t=1; s=Math.min(1,Math.max(0,(b-c)/a)); }
    const dx=P[0]+d1[0]*s-R[0]-d2[0]*t, dy=P[1]+d1[1]*s-R[1]-d2[1]*t, dz=P[2]+d1[2]*s-R[2]-d2[2]*t; return Math.sqrt(dx*dx+dy*dy+dz*dz); }
  function gap(){   // наименьшее расстояние между несмежными отрезками, в рёбрах L0 (точный перебор)
    const n=N, X=verts.map(v=>[v.x,v.y,v.z]); let tl=0; for(let i=0;i<n;i++) tl+=verts[i].distanceTo(verts[(i+1)%n]);
    let best=Infinity; for(let i=0;i<n;i++) for(let j=i+2;j<n;j++){ if(i===0 && j===n-1) continue; const d=segd(X[i],X[(i+1)%n],X[j],X[(j+1)%n]); if(d<best) best=d; }
    return best/(tl/n); }
  function make(){   // ядро из вершин лифта — тем же путём, что попытка приложения (rodMake → makeRod при sNominal)
    if(typeof rodMake==='function'){ const ok=rodMake(); return ok? '' : String(_rodErr||'rodMake failed'); }
    const x=new Float64Array(3*N); for(let i=0;i<N;i++){ x[3*i]=verts[i].x; x[3*i+1]=verts[i].y; x[3*i+2]=verts[i].z; }
    try{ makeRod({x, sTarget:sNominal()}); return ''; }catch(e){ return String(e.message); } }
  const t0=Date.now(); out.diagrams=[]; let nL=0, nBad=0, gmin=Infinity, nClasp=0, nDet=0; const bad=[];
  for(const cs of CASES){
    diagram(cs.seed, cs.K);
    const row={seed:cs.seed, nc:crossings.length, det:knotDet, lifts:0, rejected:[], detMismatch:0, gmin:Infinity, clasps:0};
    for(const l of (ALL? Array.from({length:40},(_,i)=>i) : cs.lifts)){
      let ls=1000+l; const lr=()=>{ ls=(Math.imul(ls,1103515245)+12345)&0x7fffffff; return ls/0x7fffffff; };   // своё зерно у каждого лифта
      if(liftFromDiagram(lr)===false){ row.rejected.push({lift:l, e:'liftFromDiagram returned false'}); continue; }
      if(row.lifts===0) row.clasps=clasps(N);
      const g=gap(), e=make(); row.lifts++; if(g<row.gmin) row.gmin=g;
      if(_liftCheck && !_liftCheck.ok) row.detMismatch++;
      if(e || !(g>1e-9)){ row.rejected.push({lift:l, N, gap:+g.toExponential(2), e:e.slice(0,110)}); bad.push(cs.seed+'/'+l); } }
    nL+=row.lifts; nBad+=row.rejected.length; nClasp+=row.clasps; nDet+=row.detMismatch; if(row.gmin<gmin) gmin=row.gmin;
    row.gmin=+row.gmin.toExponential(2); out.diagrams.push(row); }
  Math.random=mr0;
  Object.assign(out, {lifts:nL, rejected:nBad, rejectedList:bad, minGap_L0:+gmin.toExponential(2), clasps:nClasp, detMismatch:nDet, sec:+((Date.now()-t0)/1000).toFixed(1)});
  out.checks={ claspsPresent:nClasp>0,   // диаграммы содержат тесные чередующиеся зацепы — то, на чём ломался лифт 5.08
    allAccepted:nBad===0,                // ни один лифт не отвергнут ядром
    gapPositive:gmin>1e-9 };             // несмежные отрезки не касаются (порог — тот же, что у makeRod: 1e-9·L0)
  out.ok=Object.values(out.checks).every(Boolean);
  return out; })()
