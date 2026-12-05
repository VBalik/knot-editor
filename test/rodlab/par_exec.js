// par_exec.js — параллельная серия целиком на стенде: главный поток (parStart → parLaunch → parMessage → parFinish) и
// НАСТОЯЩИЙ исходник воркера, исполняемый в контекстах vm вместо Web Worker (все в одном потоке Node, по очереди):
//   cd test && node harness.js rodlab/par_exec.js
// Проверяет протокол run/alive/progress/done в обе стороны, статус параллельной серии, выбор лучшей попытки, итог.
// Две серии подряд: (A) толщина PX_THICK (5 — у трилистника она же автоматическая) и (B) толщина PX_THICK2 (8), НЕ равная автоматической:
// внутри каждого воркера читаются thickCoef и sNominal()/unitLen() — воркер обязан считать с толщиной из сообщения, а не с той,
// что ставит autoThick() при построении диаграммы (ошибка, найденная в браузере: пряди раздвигались не под нарисованную нить).
// Не проверяет: настоящие потоки, importScripts с CDN, blob-URL, отрисовку окон (animate/parRender на стенде не идут).
// 5.11-exp: серия (C) — при ширине запретной зоны PX_ZONE (×3; 0 — без серии C): воркер получает Zone в сообщении и считает с запретным расстоянием 3·D·Zone,
// ключи попыток — «5 Zone ×3», итог соблюдает запрет относительно ЗАДАННОЙ зоны.
// Переменные: PX_KNOT=trefoil|figure8|rN (по умолчанию trefoil) · PX_MS=<попыток, 3> · PX_THICK · PX_THICK2 (0 — без серии B) · PX_ZONE (0 — без серии C) · PX_SEED · PX_POST=<мс между progress, 20>
(async ()=>{
  const H=global.__H; window.__noAutoSave=true; const env=process.env;
  const out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')};
  const req=global.__require, vm=req('vm'), fs=req('fs'), path=req('path');
  const pageFile=path.resolve(path.dirname(process.mainModule.filename), '..', env.KNOT_PAGE||'index.html');
  const body=(fs.readFileSync(pageFile,'utf8').match(/<script>\n([\s\S]*?)<\/script>/)||[])[1]||'';
  const src=_workerSource(), cut=src.indexOf('\n;(function(){\n  const flat=');
  if(cut<0 || body.length<1000) return {err:'worker source layout not recognised'};
  const full=src.slice(0,cut)+body+src.slice(cut), script=new vm.Script(full, {filename:'worker.full.js'});
  let spawned=0, posted=0; const T=req('three'); const runMsgs=[];   // 5.16-exp: сообщения 'run' страницы — с остатками определителя диаграммы
  let lab=null; try{ lab=req(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js')); }catch(e){}
  let seen=new Set(), phases=[], frames=0, renderErr=null, inWorker=[];
  const sample=()=>{ const st=H.dbg().status, key=st.replace(/[\d.]+/g,'#'); if(!seen.has(key) && phases.length<14){ seen.add(key); phases.push(st.slice(0,170)); }
    if(_par){ try{ parRender(); frames++; }catch(e){ renderErr=String(e && e.message || e).slice(0,200); } } };   // как кадр animate: главный вид следит за попыткой
  global.Worker=class{   // поддельный Worker: тот же исходник в отдельном контексте, сообщения — через очередь событий
    constructor(){ spawned++; const me=this; this.dead=false; this.onmessage=null; this.onerror=null;
      const sb={ console, setTimeout, clearTimeout, setInterval, clearInterval, performance, MessageChannel, WebAssembly, atob:(typeof atob==='function'? atob : (s)=>Buffer.from(s,'base64').toString('binary')),
        TextDecoder, TextEncoder, URL, Blob:function(){}, navigator:{userAgent:'par-exec', hardwareConcurrency:4}, location:{protocol:'blob:', href:'blob:par-exec', host:''},
        addEventListener(){}, removeEventListener(){}, fetch:async()=>{ throw new Error('no fetch'); }, __noWallGate:true,   // 5.03-exp: сторож замирания (по часам) на стенде выключен и в воркере — как в главном потоке (harness.js)
        importScripts(){ sb.THREE=Object.assign({}, T); },
        postMessage(m){ posted++;
          if(m && (m.type==='done' || (m.type==='progress' && !me.seenProgress))){ if(m.type==='progress') me.seenProgress=true;   // что считает сам воркер: толщина и запретное расстояние в его единицах (в начале счёта и в конце)
            try{ const q=vm.runInContext('({tc:thickCoef, zc:(typeof zoneCoef==="undefined"? 1 : zoneCoef), su:sNominal()/unitLen(), fit:_thickFit, key:constsKey()})', sb); inWorker.push({k:m.k, at:m.type, tc:q.tc, zc:q.zc, s_over_u:+q.su.toFixed(9), fit:+q.fit.toFixed(6), key:q.key}); }catch(e){ inWorker.push({k:m.k, at:m.type, err:String(e && e.message || e).slice(0,120)}); } }
          if(!me.dead && me.onmessage){ me.onmessage({data:m}); sample(); } } };   // воркер → главный поток: сразу (воркеры здесь делят один поток Node и уступают очередь редко — отложенные сообщения пришли бы все в конце)
      sb.self=sb; vm.createContext(sb); this.sb=sb;
      try{ script.runInContext(sb); }catch(e){ setImmediate(()=>{ if(me.onerror) me.onerror({message:String(e && e.message || e)}); }); } }
    postMessage(m){ const me=this; if(m && m.type==='run') runMsgs.push({k:m.k, res:m.knotRes, exact:m.knotExact, det:m.knotDet}); setImmediate(()=>{ if(me.dead) return; if(m && m.type==='run' && env.PX_POST) m.postMs=+env.PX_POST; Promise.resolve(me.sb.self.onmessage({data:m})).catch(e=>{ if(me.onerror) me.onerror({message:String(e)}); }); }); }
    terminate(){ this.dead=true; } };
  parAvailable=()=>true; _parWorkerURL=()=>'blob:par-exec';
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ fn(); } finally{ Math.random=orig; } };
  const knot=env.PX_KNOT||'trefoil', ms=+(env.PX_MS||3);
  const flat=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const perim=vs=>{ let t=0; for(let i=0;i<vs.length;i++) t+=vs[i].distanceTo(vs[(i+1)%vs.length]); return t; };
  async function series(thick, zone){   // одна параллельная серия целиком при заданном положении Thick (и Zone, 5.11-exp; по умолчанию ×1)
    const zn=(zone>0? zone : 1), r={thick, zone:zn}; seen=new Set(); phases=[]; frames=0; renderErr=null; inWorker=[]; const spawned0=spawned, posted0=posted, rm0=runMsgs.length;
    H.el('clear').onclick(); H.setSlider('thick', thick); if(typeof zoneCoef!=='undefined'){ H.setSlider('zone', zn); if(window.__physFlush) window.__physFlush(); }
    if(/^r\d+$/.test(knot)) seeded(+(env.PX_SEED||4242), ()=>{ let t=0; do{ randomKnot(+knot.slice(1)); }while(isUnknot && t++<30); }); else H.clickPreset(knot);
    r.shownLen=perim(verts); H.set({ms}); const t0=performance.now();   // 5.05-exp: длина нити, показанной до старта
    H.play();
    r.start={par:!!_par, K:_par? _par.K : null, W:_par? _par.W : null, running:H.running(), kind:_par? _par.kind : null, thickMain:thickCoef, status:H.dbg().status.slice(0,120)};
    sample();
    await new Promise(res=>{ const iv=setInterval(()=>{ if(!_par || performance.now()-t0>+(env.PX_BUD||120000)){ clearInterval(iv); res(); } }, 15); });
    sample();
    r.ms=Math.round(performance.now()-t0); r.spawned=spawned-spawned0; r.posted=posted-posted0; r.frames=frames; r.renderErr=renderErr; r.phases=phases; r.inWorker=inWorker;
    r.winLens=_msWins.map(w=>perim(w.verts)); r.finalLen=perim(verts);   // 5.05-exp: длина нити каждой попытки (окна) и итога в главном виде
    r.lenDev=out.engine==='rod'? Math.max(Math.abs(r.finalLen/r.shownLen-1), ...r.winLens.map(L=>Math.abs(L/r.shownLen-1))) : null;
    const zH=(typeof zoneHard==='function')? zoneHard(zn) : zn, sWant=3*zH*thickCoef*(perim(verts)/UNIT_DIV)*_thickFit;   // запретное расстояние: три диаметра нарисованной нити × Zone (5.21-exp: Zone — мягкая зона, запрет снова 3·D — zoneHard)
    r.end={par:!!_par, running:H.running(), E:_msEnergies.map(e=>(e===undefined? null : +(+e).toFixed(5))), thick:_msThick.slice(), keys:_msKey.slice(), wins:_msWins.length, best:_msBest? +_msBest.E.toFixed(5) : null, bestKey:_msBest? _msBest.key : null, N, det:_detRobust(3), normE:+normE().toFixed(5),
      clear3D:lab? +lab.clearance(flat(verts), sWant).clear.toFixed(6) : null, status:H.dbg().status};
    const E=r.end.E, fin=E.filter(e=>e!==null && isFinite(e));
    r.checks={ startedParallel:r.start.par && r.start.K===ms && r.start.kind==='diagram' && !r.start.running && r.start.thickMain===thick, allSpawned:r.spawned===ms, finished:!r.end.par && !r.end.running,
      allFinite:E.length===ms && E.every(e=>e!==null && isFinite(e) && e>=0.99),
      bestIsMin:r.end.best!==null && fin.length>0 && fmtE(r.end.best)===fmtE(Math.min(...fin)),   // правило 3.7: энергия, равная рекордной в показанных цифрах, рекорд не отбирает — сравнение в показанных цифрах (строгий минимум был нестабилен: лифты не засеяны)
      mainIsBest:Math.abs(r.end.normE-r.end.best)<1e-4*r.end.best,
      detKept:(typeof detMatch==='function'? detMatch(r.end.det, knotDet, knotDetExact, knotDetRes) : r.end.det===knotDet),   /* 5.16-exp: определитель больше 2.8e14 сравнивается по остаткам (detMatch) — у диаграмм от ~170 пересечений число приблизительное */ statusDone:/^P done · Min: /.test(r.end.status) && / s parallel$/.test(r.end.status), wins:r.end.wins===ms, renderOk:!renderErr,
      liveStatus:phases.some(s=>/tries \d+\/\d+ done, \d+ running/.test(s)) && (out.engine!=='rod' || frames===0 || (phases.some(s=>/ · (swelling \d+%|straightening, step \d+) · E /.test(s)) && !phases.some(s=>/phase \d\/\d|· N \d/.test(s)))),
      workerThick:inWorker.length>=ms && inWorker.every(q=>!q.err && q.tc===thick && q.zc===zn && q.key===constsKey() && (out.engine!=='rod' || Math.abs(q.s_over_u-3*((typeof zoneHard==='function')? zoneHard(zn) : zn)*thick*q.fit)<1e-9)),   // воркер считает с толщиной из сообщения (а не с автоматической)
      fitsDrawnThread:out.engine!=='rod' || r.end.clear3D===null || r.end.clear3D>=0.999,
      oneLength:out.engine!=='rod' || (r.winLens.length===ms && r.lenDev<1e-6) };
    if(typeof detMatch==='function'){ const mine=runMsgs.slice(rm0);   // 5.16-exp: страница шлёт воркеру остатки определителя диаграммы (иначе у диаграммы с приблизительным определителем воркер сравнил бы числа и дал ложное «different knot»); в статусах серии нет предупреждений о типе узла
      r.checks.runMsgHasDetRes=mine.length>=ms && mine.every(q=>Array.isArray(q.res) && q.res.length===2 && q.res[0]===knotDetRes[0] && q.res[1]===knotDetRes[1] && q.exact===knotDetExact);
      r.checks.noKnotTypeWarn=!/different knot|knot type changed|realized a/.test(r.end.status) && !phases.some(x=>/different knot|knot type changed|realized a/.test(x)); }   // 5.05-exp (разбор): попытки параллельной серии — той же длины, что нить, показанная до старта (воркер получает длину в сообщении; допуск 1e-6 — итог возвращается одинарной точностью)   // rod: итог соблюдает запрет 3×D относительно нарисованной нити
    r.ok=Object.values(r.checks).every(Boolean);
    return r;
  }
  out.A=await series(+(env.PX_THICK||5));
  const th2=+(env.PX_THICK2!==undefined? env.PX_THICK2 : 8);
  if(th2>0){ out.B=await series(th2); out.B.autoThickWouldBe=(()=>{ const nc=crossings.length; return Math.max(1, Math.round(5-4*Math.min(nc,100)/100)); })(); out.B.checks.thickNotAutomatic=out.B.autoThickWouldBe!==th2; out.B.ok=Object.values(out.B.checks).every(Boolean); }
  const zn3=+(env.PX_ZONE!==undefined? env.PX_ZONE : 3);
  if(zn3>0 && out.engine==='rod' && typeof zoneCoef!=='undefined'){ out.C=await series(+(env.PX_THICK||5), zn3); out.C.checks.zoneKeys=out.C.end.keys.length===ms && out.C.end.keys.every(k=>k===(zn3===1? String(thickCoef) : thickCoef+' Zone ×'+zn3)) && zoneCoef===zn3;
    out.C.checks.zoneWiderThanA=knot!=='trefoil' || zn3<=1 || (out.C.end.best>out.A.end.best+0.01);   // шире зона — выше Ê покоя (трилистник: 4.01 → 4.08 при ×3)
    out.C.ok=Object.values(out.C.checks).every(Boolean); H.setSlider('zone', 1); if(window.__physFlush) window.__physFlush(); }
  out.checks=Object.assign({}, ...Object.entries(out.A.checks).map(([k,v])=>({['A_'+k]:v})), ...(out.B? Object.entries(out.B.checks).map(([k,v])=>({['B_'+k]:v})) : []), ...(out.C? Object.entries(out.C.checks).map(([k,v])=>({['C_'+k]:v})) : []));
  out.ok=Object.values(out.checks).every(Boolean); out.failed=Object.keys(out.checks).filter(k=>!out.checks[k]);
  return out;
})()
