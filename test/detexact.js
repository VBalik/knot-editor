// detexact.js — ОПРЕДЕЛИТЕЛЬ ДИАГРАММЫ СЧИТАЕТСЯ ТОЧНО (5.16-exp).   cd test && node harness.js detexact.js
// До 5.16 определитель диаграммы считался исключением Гаусса в плавающей точке и с ~140 пересечений был неточен при любой величине
// (2138486481 вместо 2138486477 у диаграммы на 150 пересечений), а определитель 3D-формы (_detRobust) — точно, по двум простым модулям. Числа не
// совпадали никогда: лифт такой диаграммы строился пять раз и брался с числом вершин в 2.44 раза больше расчётного, на старте Physics появлялось
// ложное «⚠ the 3D model realized a different knot», в статусе стояли неверные младшие цифры. Теперь определитель диаграммы — остатки по простым
// модулям и число по китайской теореме (точно до 2.8·10^14, подтверждается третьим модулем); больше — число приблизительное («≈»), сравнение с
// 3D-формой по остаткам.
// Разделы (DX_ONLY=<через запятую>):
//   exact — пресеты и Random 12…170: knotDet равен точному определителю (BigInt, алгоритм Барейса на той же матрице), knotDetExact, остатки верны;
//   big   — Random 200 и 260 (определитель больше 2.8·10^14): knotDetExact=false, остатки равны точному определителю по обоим модулям, число
//           отличается от точного меньше чем на 10^-6 его величины, в статусе и в чипе type — «≈»;
//   lift  — у всех этих диаграмм лифт принят с первого раза (_liftCheck.ok, множитель 1) и число вершин равно числу вершин лифта без повторов;
//   warn  — старт Physics: ложного предупреждения нет (Random 150 — точный определитель; Random 200 — приблизительный); контроль: трилистник с
//           подменённым определителем диаграммы (5 вместо 3) — предупреждение с числами; диаграмма с приблизительным определителем и подменённым
//           остатком — предупреждение без чисел; диаграмма-узел с тривиальной 3D-формой и наоборот — прежние тексты;
//   run    — диаграмма с приблизительным определителем (Random 135, определитель 8.9·10^14) досчитывается до покоя: в итоге нет «knot type
//            changed» и вообще «⚠»; определитель попытки (_runDet) — определитель 3D-формы;
//   worker — настоящий исходник воркера (контекст vm, как в rodlab/worker_exec.js) на Random 150 с приблизительным определителем: сообщения
//            'run' трёх видов — с готовым лифтом, продолжение остановленной попытки (resume), с диаграммой — не дают предупреждения, определитель
//            попытки равен определителю 3D-формы главного потока; сообщение без остатков (собранное не страницей) тоже без ложного предупреждения;
//   match  — правило detMatch на подставленных значениях: точное число сравнивается как число, приблизительное — по остаткам с общим знаком.
// На странице 5.15 падают exact (с 140 пересечений), big, lift, warn, run и worker.
(async ()=>{ const H=global.__H; window.__noAutoSave=true; const env=process.env, out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')}, checks={};
  const only=(env.DX_ONLY||'exact,big,lift,warn,run,worker,match').split(',');
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } };
  // матрица раскраски диаграммы — независимо от страницы (те же правила, что в computeDeterminant до 5.16)
  const minor=()=>{ const n=crossings.length, unders=[]; crossings.forEach((c,ci)=>{ unders.push({ s:(c.over==='A'?c.sB:c.sA), ci }); }); unders.sort((a,b)=>a.s-b.s);
    const arcOf=(s)=>{ let k=-1; for(let i=0;i<n;i++) if(unders[i].s<=s) k=i; return k===-1?n-1:k; }; const M=Array.from({length:n},()=>new Array(n).fill(0));
    crossings.forEach((c,ci)=>{ const sO=(c.over==='A'?c.sA:c.sB); let ku=-1; for(let i=0;i<n;i++) if(unders[i].ci===ci){ ku=i; break; } const aIn=(ku-1+n)%n, aOut=ku, aOv=arcOf(sO); M[ci][aIn]+=1; M[ci][aOut]+=1; M[ci][aOv]-=2; });
    const m=n-1; return M.slice(0,m).map(r=>r.slice(0,m)); };
  const bareiss=(A)=>{ const n=A.length; if(n===0) return 1n; const M=A.map(r=>r.map(v=>BigInt(v))); let prev=1n, sign=1n;
    for(let k=0;k<n-1;k++){ if(M[k][k]===0n){ let p=-1; for(let r=k+1;r<n;r++) if(M[r][k]!==0n){ p=r; break; } if(p<0) return 0n; const t=M[p]; M[p]=M[k]; M[k]=t; sign=-sign; }
      for(let i=k+1;i<n;i++) for(let j=k+1;j<n;j++) M[i][j]=(M[i][j]*M[k][k]-M[i][k]*M[k][j])/prev; prev=M[k][k]; }
    const d=sign*M[n-1][n-1]; return d<0n? -d : d; };
  const P1=33554393n, P2=16777213n, HALF=(P1*P2)/2n;
  const has=(typeof knotDetExact!=='undefined' && typeof knotDetRes!=='undefined' && typeof detMatch==='function');   // страница до 5.16 этих имён не знает
  const resOk=(ex)=>{ if(!has || !knotDetRes) return false; const a1=BigInt(knotDetRes[0]), a2=BigInt(knotDetRes[1]), e1=ex%P1, e2=ex%P2; return (a1===e1 && a2===e2) || (a1===(P1-e1)%P1 && a2===(P2-e2)%P2); };
  const status=()=>H.dbg().status, chip=()=>{ const el=H.el('knotType'); return String(el && el.innerHTML || ''); };
  const row=(name)=>{ const ex=bareiss(minor()), lc=_liftCheck||{}; const N1=N; let N0=null; if(only.includes('lift')){ window.__liftMaxMult=1; buildKnot3D(); N0=N; window.__liftMaxMult=0; buildKnot3D(); }
    return {name, n:crossings.length, exact:String(ex), page:String(knotDet), pageExact:(has? knotDetExact : null), same:(Number.isSafeInteger(knotDet) && BigInt(knotDet)===ex), over:(ex>HALF), resOk:resOk(ex),
      rel:(ex>0n? Math.abs(Number(knotDet)-Number(ex))/Number(ex) : 0), liftOk:lc.ok, mult:lc.mult, N:N1, N0, approxInStatus:/det ≈/.test(status()), approxInChip:/det ≈/.test(chip()), unknot:isUnknot}; };
  const gen=(t, s)=>{ H.el('clear').onclick(); if(H.running()) H.play(); seeded(s*7919+t, ()=>randomKnot(t)); };

  const small=[], big=[];
  if(only.includes('exact') || only.includes('lift')){ for(const k of ['trefoil','figure8','cinquefoil','septafoil']){ H.el('clear').onclick(); H.clickPreset(k); small.push(row(k)); }
    for(const [t, s] of [[12,1],[12,2],[60,1],[100,1],[130,1],[140,1],[140,2],[150,1],[150,2],[170,1]]){ gen(t, s); small.push(row('r'+t+'/'+s)); } out.small=small; }
  if(only.includes('exact')){ const want={trefoil:'3', figure8:'5', cinquefoil:'5', septafoil:'7'};
    checks.presetsExact=['trefoil','figure8','cinquefoil','septafoil'].every(k=>{ const r=small.find(q=>q.name===k); return r && r.page===want[k] && r.exact===want[k] && r.pageExact===true; });
    checks.randomExact=small.filter(r=>/^r/.test(r.name)).every(r=>!r.over && r.same && r.pageExact===true && r.resOk && !r.approxInStatus && !r.approxInChip);   // на странице 5.15 — неверно с 140 пересечений
    checks.reachesInexactFloat=small.some(r=>r.n>=140 && Number(r.exact)>1e9); }   // страховка: в наборе есть диаграммы, где плавающая точка ошибалась
  if(only.includes('big') || only.includes('lift')){ for(const [t, s] of [[200,1],[260,1],[260,2]]){ gen(t, s); big.push(row('r'+t+'/'+s)); } out.big=big; }
  if(only.includes('big')){ checks.bigIsApprox=big.every(r=>r.over && r.pageExact===false && !r.same && r.rel<1e-6 && r.resOk);
    checks.bigTextApprox=big.every(r=>r.approxInStatus && r.approxInChip && !r.unknot); }
  if(only.includes('lift')){ const all=small.concat(big);
    checks.liftFirstTry=all.every(r=>r.liftOk===true && r.mult===1 && (!/^r/.test(r.name) || r.N===r.N0));   // у пресета в 3D показана затравка, а не лифт — число вершин сверяется у случайных диаграмм;   // на странице 5.15 с 140 пересечений: ok=false, множитель 2.44
    out.liftN=all.filter(r=>r.n>=140).map(r=>r.name+': '+r.N); }

  if(only.includes('warn') && out.engine==='rod'){ const W={}; const start=()=>{ H.set({ms:1, thick:1}); seeded(5, ()=>H.play()); const st=status().slice(0,200), w=String(_liftWarn||''), dz3=String(_detRobust(3)); H.step(2); const st2=status().slice(0,200); if(H.running()) H.play(); return {st, st2, warn:w, runDet:String(_runDet), dz3}; };
    gen(150, 1); W.r150=Object.assign({det:String(knotDet)}, start());
    gen(200, 1); W.r200=Object.assign({det:String(knotDet)}, start());
    // контроль 1: трилистник, определитель диаграммы подменён (число точное) — предупреждение с числами
    H.el('clear').onclick(); H.clickPreset('trefoil'); knotDet=5; isUnknot=false; W.swap=start();
    // контроль 2: большая диаграмма (определитель приблизительный), подменён остаток — предупреждение без чисел
    gen(200, 1); if(has){ knotDetRes=[(knotDetRes[0]+1)%33554393, knotDetRes[1]]; } W.swapRes=start();
    // контроль 3: диаграмма — узел, 3D-форма тривиальна (и наоборот): прежние тексты
    H.el('clear').onclick(); H.clickPreset('trefoil'); knotDet=1; isUnknot=true; W.knotFromUnknot=start();
    out.warn=W; const none=x=>x.warn==='' && !/⚠/.test(x.st) && !/⚠/.test(x.st2);
    checks.noFalseWarnExact=none(W.r150);   // на странице 5.15: «⚠ the 3D model realized a different knot (det … instead of …)»
    checks.noFalseWarnApprox=none(W.r200);
    checks.runDetIsShapeDet=W.r150.runDet===W.r150.dz3 && W.r150.runDet===W.r150.det && W.r200.runDet===W.r200.dz3 && W.r200.runDet!==W.r200.det;   // у приблизительного определителя попытка помнит остаток 3D-формы — с ним сверяется конец счёта
    checks.realMismatchWarns=/different knot \(det 3 instead of 5\)/.test(W.swap.warn);
    checks.realMismatchApproxWarns=/the 3D model realized a different knot · $/.test(W.swapRes.warn) && !/det \d/.test(W.swapRes.warn);
    checks.knotFromUnknotWarns=/the 3D lift realized a knot \(det 3\)/.test(W.knotFromUnknot.warn); H.el('clear').onclick(); }

  if(only.includes('run') && out.engine==='rod'){ gen(135, 2); const R={n:crossings.length, det:String(knotDet), exact:(has? knotDetExact : null)}; H.set({ms:1, thick:1}); seeded(5, ()=>H.play()); let k=0; while(H.running() && k<30000){ H.step(50); k+=50; }
    R.steps=k; R.done=!H.running(); R.status=status().slice(0,160); R.runDet=String(_runDet); R.dz=String(_detRobust(3)); if(H.running()) H.play(); out.run=R;
    checks.approxRunEndsClean=R.n===135 && R.exact===false && R.done && /^P done · Min: /.test(R.status) && !/⚠|knot type changed|different knot/.test(R.status) && R.runDet===R.dz; H.el('clear').onclick(); }

  if(only.includes('worker') && out.engine==='rod' && typeof _workerSource==='function'){ const req=global.__require, vm=req('vm'), fs=req('fs'), path=req('path'), T3=req('three');
    const pageFile=path.resolve(path.dirname(process.mainModule.filename), '..', env.KNOT_PAGE||'index.html'), body=(fs.readFileSync(pageFile,'utf8').match(/<script>\n([\s\S]*?)<\/script>/)||[])[1]||'';
    const src=_workerSource(), cut=src.indexOf('\n;(function(){\n  const flat='), full=src.slice(0,cut)+body+src.slice(cut), script=new vm.Script(full, {filename:'worker.full.js'}); const Wk={layout:(cut>0 && body.length>1000)};
    gen(150, 1); H.set({thick:1}); seeded(1150, ()=>randomKnot(150));   // определитель 1.23·10^15 — приблизительный
    const diagram={raw:raw.map(q=>({x:q.x,y:q.y})), crossings:crossings.map(c=>({x:c.x,y:c.y,over:c.over})), len0:_liftLen0}, dzMain=_detRobust(3);
    Wk.page={n:crossings.length, det:String(knotDet), exact:(has? knotDetExact : null), dzMain:String(dzMain)};
    const lift=new Float32Array(verts.length*3); verts.forEach((v,i)=>{ lift[3*i]=v.x; lift[3*i+1]=v.y; lift[3*i+2]=v.z; });
    const base=()=>({type:'run', k:0, phys:'rod', thick:1, zone:1, rep:repCoef, bend:bendCoef, postMs:20, budget:6, knotDet, isUnknot, n0:0, waves:false, nc:crossings.length, noWasm:false});
    const run=async(extra)=>{ const msgs=[]; const sb={ console, setTimeout, clearTimeout, setInterval, clearInterval, performance, MessageChannel, WebAssembly, atob:(typeof atob==='function'? atob : (x)=>Buffer.from(x,'base64').toString('binary')), TextDecoder, TextEncoder, URL, Blob:function(){},
        navigator:{userAgent:'detexact', hardwareConcurrency:4}, location:{protocol:'blob:', href:'blob:detexact', host:''}, addEventListener(){}, removeEventListener(){}, fetch:async()=>{ throw new Error('no fetch'); }, __noWallGate:true, importScripts(){ sb.THREE=Object.assign({}, T3); }, postMessage(m){ msgs.push(m); } };
      sb.self=sb; vm.createContext(sb); script.runInContext(sb); await sb.self.onmessage({data:Object.assign(base(), extra)}); const d=msgs.find(m=>m.type==='done'), e=msgs.find(m=>m.type==='error');
      return {err:e? String(e.message).slice(0,200) : null, liftWarn:d? String(d.liftWarn||'') : null, runDet:d? String(d.runDet) : null, status:d? String(d.status||'').slice(0,120) : null}; };
    const fields=has? {knotRes:knotDetRes, knotExact:knotDetExact} : {};
    Wk.lift=await run(Object.assign({lift, stretch:false}, fields)); Wk.resume=await run(Object.assign({resume:true, lift, len0:_liftLen0, stretch:false}, fields)); Wk.diagram=await run(Object.assign({diagram}, fields)); Wk.legacy=await run({lift, stretch:false});
    out.worker=Wk; const clean=x=>x.err===null && x.liftWarn==='' && !/⚠/.test(x.status||'');
    checks.workerNoFalseWarn=Wk.layout && Wk.page.exact===false && clean(Wk.lift) && clean(Wk.resume) && clean(Wk.diagram);   // на странице 5.15: «⚠ the 3D model realized a different knot (det … instead of …)»
    checks.workerRunDetIsShapeDet=Wk.lift.runDet===Wk.page.dzMain && Wk.resume.runDet===Wk.page.dzMain && Wk.diagram.runDet===Wk.page.dzMain;
    checks.workerLegacyMessageQuiet=clean(Wk.legacy); H.el('clear').onclick(); }

  if(only.includes('match') && has){ const p1=33554393, p2=16777213, P=p1*p2; const M={};
    const fold=x=>Math.min(x, P-x), big=987654321012345, dz=fold(big%P), res=[big%p1, big%p2], neg=[(p1-big%p1)%p1, (p2-big%p2)%p2];
    M.exactEq=detMatch(7, 7, true, [7,7])===true; M.exactNe=detMatch(7, 9, true, [7,7])===false;   // точное число — только как число (остатки не спасают)
    M.approxSame=detMatch(dz, 9.87654321012e14, false, res)===true; M.approxNeg=detMatch(dz, 9.87654321012e14, false, neg)===true;   // общий знак
    M.approxMixed=detMatch(dz, 9.87654321012e14, false, [res[0], neg[1]])===false; M.approxOther=detMatch(dz, 9.87654321012e14, false, [(res[0]+1)%p1, res[1]])===false;
    M.nulls=detMatch(null, 1, true, [1,1])===false && detMatch(undefined, 1, false, [1,1])===false && detMatch(NaN, 1, false, [1,1])===false;
    M.noRes=detMatch(5, 5, true, null)===true && detMatch(5, 6, true, null)===false && detMatch(5, 6, false, null)===true;   // без остатков: точное число — как число, приблизительное сравнить нечем — не «другой узел»
    out.match=M; checks.matchRule=Object.values(M).every(v=>v===true); }

  H.el('clear').onclick();
  out.checks=checks; out.ok=Object.keys(checks).length>0 && Object.values(checks).every(v=>v===true); out.failed=Object.keys(checks).filter(k=>checks[k]!==true);
  return out;
})()
