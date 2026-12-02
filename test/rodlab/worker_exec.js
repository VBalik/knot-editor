// worker_exec.js — исполнение цикла воркера на стенде (обычные тесты исходник воркера только разбирают):
//   cd test && node harness.js rodlab/worker_exec.js
// Собирает настоящий исходник воркера (заглушки + текст страницы + main), выполняет его в отдельном контексте vm с
// поддельными self / importScripts / postMessage и шлёт сообщения протокола:
//   1) 'run' с диаграммой (узел WX_KNOT: trefoil | rN, по умолчанию r12) → ждём 'alive', 'progress' (по времени), 'done';
//      по ходу — 'set' с другой толщиной (ползунок на ходу);
//   2) 'run' с лифтом = форме из 'done' (Float32) → повторный старт из покоя должен быть почти пустым.
// Чего это НЕ проверяет: настоящий Worker, importScripts с CDN, blob-URL, передачу буферов — только в браузере.
(async ()=>{
  const H=global.__H; window.__noAutoSave=true; const out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')};
  const req=global.__require, vm=req('vm'), fs=req('fs'), path=req('path');
  const pageFile=path.resolve(path.dirname(process.mainModule.filename), '..', process.env.KNOT_PAGE||'index.html');
  const body=(fs.readFileSync(pageFile,'utf8').match(/<script>\n([\s\S]*?)<\/script>/)||[])[1]||'';
  const src=_workerSource(), cut=src.indexOf('\n;(function(){\n  const flat=');
  if(cut<0 || body.length<1000) return {err:'worker source layout not recognised', cut, body:body.length};
  const full=src.slice(0,cut)+body+src.slice(cut);   // как в браузере: shim + __PAGE_SRC + main
  // диаграмма — из главной страницы стенда
  const knot=process.env.WX_KNOT||'r12';
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ fn(); } finally{ Math.random=orig; } };
  H.el('clear').onclick(); const thick0=+(process.env.WX_THICK||5); H.setSlider('thick', thick0);
  if(/^r\d+$/.test(knot)) seeded(+(process.env.WX_SEED||4242), ()=>{ let t=0; do{ randomKnot(+knot.slice(1)); }while(isUnknot && t++<30); }); else H.clickPreset(knot);
  const diagram={raw:raw.map(p=>({x:p.x,y:p.y})), crossings:crossings.map(c=>({x:c.x,y:c.y,over:c.over}))};
  out.knot={name:knot, crossings:crossings.length, knotDet, isUnknot};
  function makeWorker(){
    const msgs=[]; const T=req('three');
    const sb={ console, setTimeout, clearTimeout, setInterval, clearInterval, performance, MessageChannel, WebAssembly, atob:(typeof atob==='function'? atob : (s)=>Buffer.from(s,'base64').toString('binary')),
      TextDecoder, TextEncoder, URL, Blob:function(){}, navigator:{userAgent:'worker-exec', hardwareConcurrency:4}, location:{protocol:'blob:', href:'blob:worker-exec', host:''},
      addEventListener(){}, removeEventListener(){}, fetch:async()=>{ throw new Error('no fetch'); }, __noWallGate:true,   // 5.03-exp: сторож замирания (по часам) на стенде выключен и в воркере — как в главном потоке (harness.js)
      importScripts(){ sb.THREE=Object.assign({}, T); },
      postMessage(m){ msgs.push(Object.assign({t:performance.now()}, m)); } };
    sb.self=sb; vm.createContext(sb);
    vm.runInContext(full, sb, {filename:'worker.full.js'});
    return {sb, msgs};
  }
  const base=(k)=>({type:'run', k, phys:out.engine==='rod'? 'rod' : 'old', thick:thickCoef, rep:repCoef, bend:bendCoef, postMs:+(process.env.WX_POST||20), budget:(out.engine==='rod'? 1000000 : 80000), knotDet, isUnknot, n0:0, waves:false, nc:crossings.length, noWasm:false});
  const sum=(msgs)=>{ const pr=msgs.filter(m=>m.type==='progress'), dn=msgs.find(m=>m.type==='done'), er=msgs.find(m=>m.type==='error');
    let minGap=Infinity; for(let i=1;i<pr.length;i++) minGap=Math.min(minGap, pr[i].t-pr[i-1].t);
    const infl=pr.map(p=>p.inflate); let mono=true; for(let i=1;i<infl.length;i++) if(infl[i]<infl[i-1]-1e-12) mono=false;
    return {types:msgs.map(m=>m.type[0]).join('').replace(/p+/g, s=>'p×'+s.length+' '), alive:msgs.some(m=>m.type==='alive'), progress:pr.length, minGapMs:isFinite(minGap)? +minGap.toFixed(1) : null,
      progFields:pr.length? Object.keys(pr[0]).filter(k=>k!=='t' && k!=='verts').join(',') : '', inflateFirstLast:pr.length? [+pr[0].inflate.toFixed(4), +pr[pr.length-1].inflate.toFixed(4)] : null, inflateMonotone:mono,
      motionOk:pr.every(p=>p.motion>=0 && isFinite(p.motion)), vertsOk:pr.every(p=>!!p.verts && p.verts.length>0 && p.verts.length%3===0), times:pr.map(p=>p.t), inflates:infl,
      error:er? String(er.message).slice(0,400) : null,
      done:dn? {steps:dn.steps, E:+(+dn.E).toFixed(5), jammed:dn.jammed, circle:dn.circle, det:dn.det, runDet:dn.runDet, N:dn.N, thick:dn.thick, key:dn.key, reason:dn.reason, rnote:dn.rnote, vertsLen:dn.verts? dn.verts.length : 0, f32:!!(dn.verts && dn.verts.constructor && dn.verts.constructor.name==='Float32Array'), status:String(dn.status).slice(0,120)} : null}; };
  // 1) диаграмма + 'set' на ходу
  { const W=makeWorker(); const t0=performance.now(); let setSent=0;
    const newThick=+(process.env.WX_SET||Math.max(1, thick0-2));
    const timer=setInterval(()=>{ if(!setSent && W.msgs.some(m=>m.type==='progress')){ setSent=performance.now()-t0; W.sb.self.onmessage({data:{type:'set', thick:newThick}}); } }, 5);
    await W.sb.self.onmessage({data:Object.assign(base(0), {diagram})}); clearInterval(timer);
    const s=sum(W.msgs); s.ms=Math.round(performance.now()-t0); s.setAtMs=setSent? Math.round(setSent) : null; s.setThick=newThick;
    { let mono=true, prev=0; for(let i=0;i<s.times.length;i++){ if(setSent && s.times[i]-t0>=setSent) break; if(s.inflates[i]<prev-1e-12) mono=false; prev=s.inflates[i]; } s.inflateMonotoneBeforeSet=mono; }
    delete s.times; delete s.inflates; out.run1=s;
    const dn=W.msgs.find(m=>m.type==='done'); if(dn && dn.verts){ out._v=dn.verts; out._thick=dn.key; } }
  // 2) лифт = готовая форма (Float32): почти пустой повторный старт
  if(out._v){ const W=makeWorker(); const t0=performance.now(); const lift=new Float32Array(out._v);
    const b=base(1); if(out.run1.setAtMs!==null) b.thick=out.run1.setThick;   // та же толщина, при которой форма досчитана
    await W.sb.self.onmessage({data:Object.assign(b, {lift, stretch:false})});
    const s=sum(W.msgs); s.ms=Math.round(performance.now()-t0); delete s.times; delete s.inflates; out.run2=s; }
  delete out._v; delete out._thick;
  const d1=out.run1.done, d2=out.run2 && out.run2.done;
  out.checks={ alive:out.run1.alive, noError:!out.run1.error && !(out.run2 && out.run2.error), done:!!d1, finiteE:!!d1 && isFinite(d1.E) && d1.E>0.99, notJammedFlag:!!d1 && d1.jammed===false,
    detKept:!!d1 && d1.det===d1.runDet && d1.runDet===knotDet, f32:!!d1 && d1.f32 && d1.vertsLen===3*d1.N, progressByTime:out.run1.progress<=out.run1.ms/(+(process.env.WX_POST||20))+2 && (out.run1.minGapMs===null || out.run1.minGapMs>=0.5*(+(process.env.WX_POST||20))) && out.run1.progress<out.run1.done.steps,   // по времени, а не по шагам: сообщений не больше, чем интервалов (метка времени ставится при приёме — отдельный промежуток может быть чуть короче)
    inflateMonotoneBeforeSet:out.run1.inflateMonotoneBeforeSet, progressFields:out.run1.progress===0 || (out.run1.motionOk && out.run1.vertsOk), restartFromRestCheap:!!d2 && d2.det===d1.det && (out.engine!=='rod' || (d2.steps<=Math.max(30, 0.2*d1.steps) && Math.abs(d2.E-d1.E)<1e-3*d1.E)) };   // «почти пустой запуск из покоя» — требование к ядру ROD; у прежней физики проверяется только тип узла
  out.ok=Object.values(out.checks).every(Boolean);
  return out;
})()
