// browser_view.js — ВИД 3D В НАСТОЯЩЕМ БРАУЗЕРЕ НА ДОЛГОМ СЦЕНАРИИ (5.04-exp; жалоба владельца: «После Stir узел плохо визуализируется, масштабирование
// скачет в процессе. Возможно, изменяется длина узла»). НЕ через harness.js:
//   node test/browser_view.js                 — узел Хакена (test/out/hard/gordian.json): Physics → Stir (5.08-exp: кнопка одна — груши; до 5.08-exp здесь жалась Stir 1; до 5 нажатий, между ними автоповторы программы) → кольцо
//   BV_KNOT=unknot BV_C=40 BV_SEED=3 node test/browser_view.js   — тривиальный запутанный узел (нисходящая диаграмма, как в test/unknot.js): быстрый прогон
// Параметры: BV_PAGE=<страница> (по умолчанию index.html), BV_THICK (1), BV_MIN (минут на прогон, 50), BV_DIR (папка вывода, test/out/browser_view),
//            BV_EDGE=1 — весь счёт держать камеру в плоскости нити (5.05-exp: в конце страница сама доворачивает вид, кольцо не ребром),
//            BV_EVERY (рисовать каждый N-й кадр, 30; 1 — рисовать все).
// Программная отрисовка безголового Chromium медленная (кадр узла Хакена с тенями — около секунды, и она съедает главный поток: 1265 шагов за 20 минут),
// поэтому отрисовка прорежена: renderer.render главной сцены вызывается на каждом BV_EVERY-м кадре и перед каждым снимком; camFollow, шаги ядра и запись
// идут каждый кадр, как в обычном браузере (≈16 кадров/с вместо 1).
// Что пишется: out.json — исход (phase: circle | gaveup | timeout), длина нити (сумма рёбер по кадрам: постоянна от старта Physics до конца), камера
// (наибольший шаг расстояния за кадр, кадры с узлом за дальней плоскостью или за краем кадра), снимки s01.png… каждые 15 с и z_final.png; rec.json — запись по кадрам:
// [t мс, расстояние камеры, радиус узла, длина нити, N, мин. ребро, макс. ребро, near, far, running, stir, шаг, масштаб пола, радиус нарисованной трубки, tubeRadius].
// Ожидание (5.04-exp, узел Хакена, Thick. 1): phase circle; clip.frames = 0; frame.outFrames = 0; camJumps.maxRatePerSec < 2.5 — относительная скорость камеры в секунду (шаг за кадр
// зависит от длины кадра: при пропущенном кадре он вдвое больше, поэтому в ok входит скорость, а число шагов больше 3 % за кадр до 34 мс только печатается; на 5.03: кольцо радиуса 66 за дальней
// плоскостью, десятки рывков по 6–19 %); L.min = L.max начиная со старта Physics (первый кадр записи — диаграмма до старта, у неё длина другая).
'use strict';
const path=require('path'), fs=require('fs');
const { chromium }=require('playwright');
const ROOT=path.resolve(__dirname, '..');
const sleep=ms=>new Promise(r=>setTimeout(r, ms));
const SRC=process.env.BV_PAGE? path.resolve(process.env.BV_PAGE) : path.join(ROOT, 'index.html'), DIR=process.env.BV_DIR? path.resolve(process.env.BV_DIR) : path.join(ROOT, 'test/out/browser_view');
const KNOT=process.env.BV_KNOT||'haken', TH=+(process.env.BV_THICK||1), MIN=+(process.env.BV_MIN||50), EVERY=Math.max(1, +(process.env.BV_EVERY||30));
// тривиальный запутанный узел (нисходящая диаграмма, как в test/unknot.js): target пересечений, зерно seed
function makeUnknotInPage(page, target, seed, amp){
  return page.evaluate(({target, seed, amp})=>{
    let _s=seed; const rnd=()=>{ _s=(Math.imul(_s,1103515245)+12345)&0x7fffffff; return _s/0x7fffffff; };
    function wiggly(K, a){ const A=[], B=[];
      for(let k=1;k<=K;k++){ const w=a/Math.pow(k,0.55); A.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); B.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); }
      const M=Math.max(900, Math.min(24000, 20*K*K)), pts=[];
      for(let i=0;i<M;i++){ const t=2*Math.PI*i/M; let x=Math.cos(t), y=Math.sin(t);
        for(let k=1;k<=K;k++){ x+=A[k-1][0]*Math.cos(k*t+A[k-1][1]); y+=B[k-1][0]*Math.cos(k*t+B[k-1][1]); } pts.push({x, y}); }
      return pts; }
    const build=(K)=>{ raw=fitToCanvas(wiggly(K, amp), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, true); return crossings.length; };
    const s0=_s, buildAt=(K)=>{ _s=s0; return build(K); };
    let lo=3, hi=130, bestK=3, bestNc=0;
    while(lo<=hi){ const K=(lo+hi)>>1, nc=buildAt(K); if(!bestNc || Math.abs(nc-target)<Math.abs(bestNc-target)){ bestNc=nc; bestK=K; } if(nc===target) break; if(nc<target) lo=K+1; else hi=K-1; }
    _smoothCap=3000; _s=s0; raw=fitToCanvas(wiggly(bestK, amp), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, false);
    for(const c of crossings){ c.over=(c.sA<c.sB)? 'A':'B'; c.pending=false; }
    updateCrossInfo(); updateKnotType(); if(typeof renderDraw==='function') renderDraw();
    return {nc:crossings.length, det:knotDet, isUnknot, N, L0, L:N*L0, K:bestK};
  }, {target, seed, amp:amp||0.8});
}
// запись по кадрам: расстояние камеры, радиус узла, длина нити, плоскости отсечения
function startRec(page){
  return page.evaluate(()=>{ window.__rec=[]; let t0=-1;   // время кадра — метка requestAnimationFrame, та же, по которой страница считает шаг слежения (camFollow(ts))
    const f=(ts)=>{ if(t0<0) t0=ts; try{ let R=0, L=0, mn=Infinity, mx=0; const n=verts.length;
        for(let i=0;i<n;i++){ const v=verts[i], w=verts[(i+1)%n]; const d=v.length(); if(d>R) R=d; const e=Math.hypot(w.x-v.x, w.y-v.y, w.z-v.z); L+=e; if(e<mn) mn=e; if(e>mx) mx=e; }
        window.__rec.push([+(ts-t0).toFixed(1), +camera.position.length().toFixed(4), +R.toFixed(4), +L.toFixed(5), n, +mn.toFixed(6), +mx.toFixed(6), camera.near, camera.far, running? 1:0, (typeof _stir!=='undefined' && _stir)? 1:0, stepCounter,
          (typeof floor!=='undefined' && floor)? +floor.scale.x.toFixed(3) : 0, (tubeMesh && tubeMesh.geometry && tubeMesh.geometry.parameters)? +tubeMesh.geometry.parameters.radius.toFixed(5) : 0, +tubeRadius.toFixed(5)]);
      }catch(e){ window.__recErr=String(e); }
      window.__recId=requestAnimationFrame(f); };
    window.__recId=requestAnimationFrame(f); });
}
const stopRec=page=>page.evaluate(()=>{ cancelAnimationFrame(window.__recId); return {rec:window.__rec, err:window.__recErr||null}; });
function analyse(rec){   // rec: [t, camDist, R, L, N, eMin, eMax, near, far, running, stir, step, floorScale, drawnRad, tubeRadius]
  if(!rec.length) return {frames:0};
  const o={frames:rec.length, sec:+(rec[rec.length-1][0]/1000).toFixed(1)};
  const Ls=rec.map(r=>r[3]); o.L={first:Ls[0], min:Math.min(...Ls), max:Math.max(...Ls), last:Ls[Ls.length-1]}; o.N=[...new Set(rec.map(r=>r[4]))];
  o.edge={min:Math.min(...rec.map(r=>r[5])), max:Math.max(...rec.map(r=>r[6]))};
  const Rs=rec.map(r=>r[2]); o.R={first:Rs[0], min:Math.min(...Rs), max:Math.max(...Rs), last:Rs[Rs.length-1]};
  const Ds=rec.map(r=>r[1]); o.cam={first:Ds[0], min:Math.min(...Ds), max:Math.max(...Ds), last:Ds[Ds.length-1]};
  // шаг камеры. Кадр с настоящей отрисовкой (каждый BV_EVERY-й и перед снимком) при программном рендере длится 0.2–1 с — за такой кадр камера
  // проходит положенные 0.1 с слежения одним шагом; рывком считается шаг больше 3 % за ОБЫЧНЫЙ кадр (не длиннее 34 мс, то есть от 30 кадров/с) — так выглядел
  // порог 6 % до 5.04 (6–19 % за кадр в 16 мс: скорость 3.7–12 в секунду); вторая мера — наибольшая относительная скорость камеры в секунду (при росте кольца на 5.04 — до 1)
  let jumps=0, maxJump=0, maxSlow=0, slow=0, moves=0, maxRate=0; const jl=[];
  for(let i=1;i<rec.length;i++){ const q=Math.abs(Ds[i]-Ds[i-1])/Ds[i-1], dt=rec[i][0]-rec[i-1][0]; if(q>1e-6) moves++;
    if(dt>34){ slow++; if(q>maxSlow) maxSlow=q; } else { if(q>maxJump) maxJump=q; if(q>0.03){ jumps++; if(jl.length<12) jl.push([rec[i][0], +(Ds[i]/Ds[i-1]).toFixed(3), +dt.toFixed(0)]); } }
    if(dt>0){ const r=q/(Math.max(dt, 16)/1000); if(r>maxRate) maxRate=r; } }
  o.camJumps={over3pct:jumps, maxRel:+maxJump.toFixed(4), slowFrames:slow, maxRelSlowFrame:+maxSlow.toFixed(4), maxRatePerSec:+maxRate.toFixed(3), framesMoved:moves, first:jl};
  // обрезка дальней плоскостью: доля кадров, где дальняя сторона узла (dist+R) за far, и худший недобор
  let clipFrames=0, worst=0; for(const r of rec){ const need=r[1]+r[2]; if(need>r[8]){ clipFrames++; worst=Math.max(worst, need-r[8]); } }
  o.clip={frames:clipFrames, worstBeyondFar:+worst.toFixed(2), farLast:rec[rec.length-1][8], nearLast:rec[rec.length-1][7]};
  // узел в кадре: R относительно того, что помещается (R_fit = dist/3.62 при аспекте ≥ 1) — > 1.45 значит край за кадром
  let out=0, worstFill=0; for(const r of rec){ const fill=r[2]/(r[1]/3.62); if(fill>1.45) out++; if(fill>worstFill) worstFill=fill; }
  o.frame={outFrames:out, worstFill:+worstFill.toFixed(3), lastFill:+(rec[rec.length-1][2]/(rec[rec.length-1][1]/3.62)).toFixed(3)};
  o.floorScale={first:rec[0][12], last:rec[rec.length-1][12]}; o.drawn={first:rec[0][13], last:rec[rec.length-1][13], phys:rec[rec.length-1][14]};
  return o;
}

(async ()=>{
  fs.mkdirSync(DIR, {recursive:true}); const out={page:path.basename(SRC), knot:KNOT, thick:TH};
  let html=fs.readFileSync(SRC, 'utf8');   // копия страницы: два тега three.js с CDN → локальные файлы стенда
  html=html.replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>', '<script src="file://'+path.join(ROOT, 'test/node_modules/three/build/three.min.js')+'"></script>')
           .replace('<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>', '<script src="file://'+path.join(ROOT, 'test/node_modules/three/examples/js/controls/OrbitControls.js')+'"></script>');
  const COPY=path.join(DIR, 'page.html'); fs.writeFileSync(COPY, html);
  const browser=await chromium.launch({headless:true, args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl']});
  const ctx=await browser.newContext({viewport:{width:1500, height:900}, deviceScaleFactor:1}); const page=await ctx.newPage(); const log={console:[], pageErrors:[]};
  page.on('console', m=>{ const t=m.type(); if(t==='error' || t==='warning') log.console.push(m.text().slice(0,300)); });
  page.on('pageerror', e=>{ log.pageErrors.push(String(e && e.stack || e).slice(0,600)); }); page.on('dialog', async d=>{ try{ await d.dismiss(); }catch(e){} });
  const t0=Date.now();
  try{
    await page.goto('file://'+COPY); await page.waitForFunction(()=>typeof window.__stirDbg==='function' && !!document.getElementById('gl'), null, {timeout:60000}); await sleep(600);
    await page.evaluate(()=>{ try{ localStorage.removeItem('knotEditorSettings'); }catch(e){} }); await page.reload(); await page.waitForFunction(()=>typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(600);
    await page.evaluate(()=>window.__knotSet({ms:1}));   // 5.26-exp: Physics — одна попытка, поле Tries скрыто до первой Physics
    await page.evaluate(th=>{ const el=document.getElementById('thick'); el.value=String(th); el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }, TH);
    if(KNOT==='unknot') out.built=await makeUnknotInPage(page, +(process.env.BV_C||40), +(process.env.BV_SEED||3));
    else{ const J=JSON.parse(fs.readFileSync(path.join(ROOT, 'test/out/hard/gordian.json'), 'utf8'));   // импорт диаграммы по укладке, как в test/pdknot.js
    out.built=await page.evaluate((J)=>{   // импорт диаграммы по укладке, как в test/pdknot.js
      const V=J.verts, A=J.arrows, n=A.length, pts=[], seg=[]; for(const [i,j] of A) seg.push([V[i], V[j]]);
      for(let k=0;k<n;k++){ const [a,b]=seg[k]; const Ln=Math.hypot(b[0]-a[0], b[1]-a[1]), m=Math.max(2, Math.round(Ln/4)); for(let t=0;t<m;t++) pts.push({x:a[0]+(b[0]-a[0])*t/m, y:a[1]+(b[1]-a[1])*t/m}); }
      _smoothCap=3000; const fitted=fitToCanvas(pts, 0.9, true); raw=fitted; closedCurve=false; drawing=false; finishCurve(true, false);
      const mn=[Math.min(...pts.map(p=>p.x)), Math.min(...pts.map(p=>p.y))], mx=[Math.max(...pts.map(p=>p.x)), Math.max(...pts.map(p=>p.y))];
      const fmn=[Math.min(...fitted.map(p=>p.x)), Math.min(...fitted.map(p=>p.y))], fmx=[Math.max(...fitted.map(p=>p.x)), Math.max(...fitted.map(p=>p.y))];
      const sx=(fmx[0]-fmn[0])/Math.max(1e-9,mx[0]-mn[0]), sy=(fmx[1]-fmn[1])/Math.max(1e-9,mx[1]-mn[1]); const map=(p)=>({x:fmn[0]+(p[0]-mn[0])*sx, y:fmn[1]+(p[1]-mn[1])*sy});
      const cum=[0]; for(let k=0;k<n;k++){ const [a,b]=seg[k]; const ma=map(a), mb=map(b); cum.push(cum[k]+Math.hypot(mb.x-ma.x, mb.y-ma.y)); } const total=cum[n];
      const inter=(p1,p2,p3,p4)=>{ const d1x=p2.x-p1.x,d1y=p2.y-p1.y,d2x=p4.x-p3.x,d2y=p4.y-p3.y, den=d1x*d2y-d1y*d2x; if(Math.abs(den)<1e-9) return null; const t=((p3.x-p1.x)*d2y-(p3.y-p1.y)*d2x)/den, u=((p3.x-p1.x)*d1y-(p3.y-p1.y)*d1x)/den; return {x:p1.x+t*d1x, y:p1.y+t*d1y, t, u}; };
      const cyc=(a,b)=>{ const d=Math.abs(a-b)%total; return Math.min(d,total-d); }; let matched=0; const used=new Set();
      for(const [ua, oa] of J.cross){ const [a1,a2]=seg[ua].map(map), [b1,b2]=seg[oa].map(map); const X=inter(a1,a2,b1,b2); if(!X) continue;
        let best=null, bd=Infinity; for(const c of crossings){ if(used.has(c)) continue; const d=Math.hypot(c.x-X.x, c.y-X.y); if(d<bd){ bd=d; best=c; } } if(!best || bd>12) continue;
        used.add(best); matched++; const sOver=cum[oa]+X.u*(cum[oa+1]-cum[oa]); const sA=best.sA/totalLen2D*total, sB=best.sB/totalLen2D*total; best.over=(cyc(sA,sOver)<=cyc(sB,sOver))? 'A':'B'; best.pending=false; }
      updateCrossInfo(); updateKnotType(); if(typeof renderDraw==='function') renderDraw();
      return {nc:crossings.length, matched, expect:J.crossings, det:knotDet, isUnknot, pending:pendingCount(), N, L0, L:N*L0};
    }, J); }
    // Thick. — ПОСЛЕ постройки узла: страница сама подбирает толщину новому узлу (тривиальному в 42 пересечения ставит 3, узлу Хакена — 1); в out.json — настоящая
    await page.evaluate(th=>{ const el=document.getElementById('thick'); el.value=String(th); el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }, TH); await sleep(400);
    out.thick=await page.evaluate(()=>thickCoef);
    await page.evaluate((every)=>{ const rr=renderer.render.bind(renderer); let c=0; renderer.render=function(s, cam){ if(window.__forceRender || s!==scene || (c++ % every)===0) rr(s, cam); }; }, EVERY);
    const shot=async(file)=>{ await page.evaluate(()=>{ window.__forceRender=true; }); await sleep(250); await page.screenshot({path:file}); await page.evaluate(()=>{ window.__forceRender=false; }); };
    await sleep(500); await shot(path.join(DIR, '0_built.png'));
    // 5.05-exp: «не ребром к зрителю». __edgeInfo — плоскость нити (главные оси инерции) и угол взгляда к ней; BV_EDGE=1 — весь счёт камеру держат
    // в плоскости нити (как если бы пользователь смотрел на неё сбоку): в конце счёта страница сама должна довернуть вид до ~37° над плоскостью кольца
    await page.evaluate((hold)=>{
      window.__edgeInfo=()=>{ const n=verts.length; let cx=0,cy=0,cz=0; for(const v of verts){ cx+=v.x; cy+=v.y; cz+=v.z; } cx/=n; cy/=n; cz/=n; let xx=0,xy=0,xz=0,yy=0,yz=0,zz=0;
        for(const v of verts){ const x=v.x-cx, y=v.y-cy, z=v.z-cz; xx+=x*x; xy+=x*y; xz+=x*z; yy+=y*y; yz+=y*z; zz+=z*z; }
        const ei=jacobiEig([[xx/n,xy/n,xz/n],[xy/n,yy/n,yz/n],[xz/n,yz/n,zz/n]]), o=[0,1,2].sort((a,b)=>ei.vals[b]-ei.vals[a]), e=ei.vecs[o[2]], u=ei.vecs[o[0]], d=camera.position.clone().normalize();
        return {flat:Math.sqrt(Math.max(0, ei.vals[o[2]])/ei.vals[o[1]]), c:Math.abs(d.x*e[0]+d.y*e[1]+d.z*e[2]), n:[e[0],e[1],e[2]], u:[u[0],u[1],u[2]], y:d.y, turning:(typeof _camTurn!=='undefined' && !!_camTurn)}; };
      window.__edgeHeld=0;
      if(hold){ const tick=()=>{ if(running || _stir){ const q=window.__edgeInfo(), len=camera.position.length(), d=new THREE.Vector3(q.u[0],q.u[1],q.u[2]); if(d.y<0) d.negate();
            d.addScaledVector(new THREE.Vector3(q.n[0],q.n[1],q.n[2]), 0.03).normalize(); if(d.y<0.12){ d.y=0.12; d.normalize(); } camera.position.copy(d.multiplyScalar(len)); window.__edgeHeld++; }
          requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
    }, process.env.BV_EDGE==='1');
    await startRec(page); await page.click('#play');
    let shots=0, lastShot=0, pressed=0, phase='timeout'; const marks=[];
    while(Date.now()-t0<MIN*60000){ await sleep(1000); const st=await page.evaluate(()=>({s:document.getElementById('status').textContent, running, stir:!!_stir, step:stepCounter, R:knotRadius()}));
      if(Date.now()-lastShot>15000 && shots<120){ lastShot=Date.now(); shots++; await shot(path.join(DIR, 's'+String(shots).padStart(2,'0')+'.png')); marks.push({shot:shots, t:Math.round((Date.now()-t0)/1000), status:st.s.slice(0,90), R:+st.R.toFixed(1)}); }
      if(!st.running && /· circle/.test(st.s) && !/not a circle/.test(st.s)){ phase='circle'; break; }
      if(!st.running && /^P done/.test(st.s)){ if(pressed>=5){ phase='gaveup'; break; } pressed++; marks.push({press:pressed, t:Math.round((Date.now()-t0)/1000), status:st.s.slice(0,120)}); await page.click('#stir'); await sleep(1500); } }
    await sleep(2500); { let w=0; while(w++<40 && await page.evaluate(()=>window.__edgeInfo().turning)) await sleep(500); }   // доворот «не ребром» — до конца (кадры программной отрисовки длинные)
    out.edge=await page.evaluate(()=>{ const q=window.__edgeInfo(); return {flat:+q.flat.toFixed(3), c:+q.c.toFixed(3), y:+q.y.toFixed(3), held:window.__edgeHeld, turning:q.turning}; });
    await shot(path.join(DIR, 'z_final.png'));
    out.phase=phase; out.pressed=pressed; out.marks=marks; out.sec=Math.round((Date.now()-t0)/1000);
    out.final=await page.evaluate(()=>({N, L0, L:N*L0, status:document.getElementById('status').textContent.slice(0,220), camD:camera.position.length(), near:camera.near, far:camera.far, R:knotRadius(), tubeRadius, shown:window.__viewCfg? window.__viewCfg().shown : null, floorScale:floor.scale.x}));
    const r=await stopRec(page); out.recErr=r.err; out.an=analyse(r.rec); fs.writeFileSync(path.join(DIR, 'rec.json'), JSON.stringify(r.rec));
    // длина нити от старта Physics (первые кадры записи — диаграмма до старта)
    { const run=r.rec.filter(q=>q[9]===1 || q[11]>0), Ls=run.map(q=>q[3]); out.lengthInRun=Ls.length? {min:Math.min(...Ls), max:Math.max(...Ls), frames:Ls.length} : null; }
    out.lengthVsBuilt=(out.built && out.built.L>0)? +(out.final.L/out.built.L-1).toExponential(2) : null;   // 5.05-exp: длина нити в конце — та же, что у диаграммы до старта
    const edgeOk=(process.env.BV_EDGE==='1')? (out.edge.held>10 && out.edge.flat<0.5 && Math.abs(out.edge.c-0.6)<0.04 && !out.edge.turning) : !(out.edge.flat<0.5 && out.edge.c<0.4);   // кольцо в конце не стоит ребром; с BV_EDGE=1 — именно довёрнуто до 37°
    out.edgeOk=edgeOk;
    out.ok=edgeOk && (out.lengthVsBuilt===null || Math.abs(out.lengthVsBuilt)<1e-6) && phase==='circle' && out.an.clip.frames===0 && out.an.frame.outFrames===0 && out.an.camJumps.maxRatePerSec<2.5 && out.thick===TH && !!out.lengthInRun && (out.lengthInRun.max-out.lengthInRun.min)<=1e-6*out.lengthInRun.max && log.pageErrors.length===0;
  }catch(e){ out.error=String(e && e.stack || e).slice(0,800); out.ok=false; }
  out.pageErrors=log.pageErrors; out.consoleErr=log.console.filter(t=>!/GPU stall|ERR_CONNECTION_REFUSED/.test(t)).slice(0,5);
  fs.writeFileSync(path.join(DIR, 'out.json'), JSON.stringify(out, null, 1)); console.log(JSON.stringify(out)); await browser.close();
})().catch(e=>{ console.error('BROWSER_VIEW ERROR', e && e.stack || e); process.exit(1); });
