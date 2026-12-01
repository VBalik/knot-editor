// par_exec.js — параллельная серия целиком на стенде: главный поток (parStart → parLaunch → parMessage → parFinish) и
// НАСТОЯЩИЙ исходник воркера, исполняемый в контекстах vm вместо Web Worker (все в одном потоке Node, по очереди):
//   cd test && KNOT_PAGE=index.rod.html node harness.js rodlab/par_exec.js
// Проверяет протокол run/alive/progress/done в обе стороны, статус параллельной серии, выбор лучшей попытки, итог.
// Не проверяет: настоящие потоки, importScripts с CDN, blob-URL, отрисовку окон (animate/parRender на стенде не идут).
// Переменные: PX_KNOT=trefoil|figure8|rN (по умолчанию trefoil) · PX_MS=<попыток, 3> · PX_THICK · PX_SEED · PX_POST=<мс между progress, 20>
(async ()=>{
  const H=global.__H; window.__noAutoSave=true; const env=process.env;
  const out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')};
  const req=global.__require, vm=req('vm'), fs=req('fs'), path=req('path');
  const pageFile=path.resolve(path.dirname(process.mainModule.filename), '..', env.KNOT_PAGE||'index.html');
  const body=(fs.readFileSync(pageFile,'utf8').match(/<script>\n([\s\S]*?)<\/script>/)||[])[1]||'';
  const src=_workerSource(), cut=src.indexOf('\n;(function(){\n  const flat=');
  if(cut<0 || body.length<1000) return {err:'worker source layout not recognised'};
  const full=src.slice(0,cut)+body+src.slice(cut), script=new vm.Script(full, {filename:'worker.full.js'});
  let spawned=0, posted=0; const T=req('three');
  const seen=new Set(), phases=[]; let frames=0, renderErr=null;
  const sample=()=>{ const st=H.dbg().status, key=st.replace(/[\d.]+/g,'#'); if(!seen.has(key) && phases.length<14){ seen.add(key); phases.push(st.slice(0,170)); }
    if(_par){ try{ parRender(); frames++; }catch(e){ renderErr=String(e && e.message || e).slice(0,200); } } };   // как кадр animate: главный вид следит за попыткой
  global.Worker=class{   // поддельный Worker: тот же исходник в отдельном контексте, сообщения — через очередь событий
    constructor(){ spawned++; const me=this; this.dead=false; this.onmessage=null; this.onerror=null;
      const sb={ console, setTimeout, clearTimeout, setInterval, clearInterval, performance, MessageChannel, WebAssembly, atob:(typeof atob==='function'? atob : (s)=>Buffer.from(s,'base64').toString('binary')),
        TextDecoder, TextEncoder, URL, Blob:function(){}, navigator:{userAgent:'par-exec', hardwareConcurrency:4}, location:{protocol:'blob:', href:'blob:par-exec', host:''},
        addEventListener(){}, removeEventListener(){}, fetch:async()=>{ throw new Error('no fetch'); }, importScripts(){ sb.THREE=Object.assign({}, T); },
        postMessage(m){ posted++; if(!me.dead && me.onmessage){ me.onmessage({data:m}); sample(); } } };   // воркер → главный поток: сразу (воркеры здесь делят один поток Node и уступают очередь редко — отложенные сообщения пришли бы все в конце)
      sb.self=sb; vm.createContext(sb); this.sb=sb;
      try{ script.runInContext(sb); }catch(e){ setImmediate(()=>{ if(me.onerror) me.onerror({message:String(e && e.message || e)}); }); } }
    postMessage(m){ const me=this; setImmediate(()=>{ if(me.dead) return; if(m && m.type==='run' && env.PX_POST) m.postMs=+env.PX_POST; Promise.resolve(me.sb.self.onmessage({data:m})).catch(e=>{ if(me.onerror) me.onerror({message:String(e)}); }); }); }
    terminate(){ this.dead=true; } };
  parAvailable=()=>true; _parWorkerURL=()=>'blob:par-exec';
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ fn(); } finally{ Math.random=orig; } };
  const knot=env.PX_KNOT||'trefoil', ms=+(env.PX_MS||3);
  H.el('clear').onclick(); H.setSlider('thick', +(env.PX_THICK||5));
  if(/^r\d+$/.test(knot)) seeded(+(env.PX_SEED||4242), ()=>{ let t=0; do{ randomKnot(+knot.slice(1)); }while(isUnknot && t++<30); }); else H.clickPreset(knot);
  H.set({ms}); const t0=performance.now();
  H.play();
  out.start={par:!!_par, K:_par? _par.K : null, W:_par? _par.W : null, running:H.running(), kind:_par? _par.kind : null, status:H.dbg().status.slice(0,120)};
  sample();
  await new Promise(res=>{ const iv=setInterval(()=>{ if(!_par || performance.now()-t0>+(env.PX_BUD||120000)){ clearInterval(iv); res(); } }, 15); });
  sample();
  out.ms=Math.round(performance.now()-t0); out.spawned=spawned; out.posted=posted; out.frames=frames; out.renderErr=renderErr; out.phases=phases;
  out.end={par:!!_par, running:H.running(), E:_msEnergies.map(e=>(e===undefined? null : +(+e).toFixed(5))), thick:_msThick.slice(), wins:_msWins.length, best:_msBest? +_msBest.E.toFixed(5) : null, N, det:_detRobust(3), normE:+normE().toFixed(5), status:H.dbg().status};
  const E=out.end.E;
  out.checks={ startedParallel:out.start.par && out.start.K===ms && out.start.kind==='diagram' && !out.start.running, allSpawned:spawned===ms, finished:!out.end.par && !out.end.running,
    allFinite:E.length===ms && E.every(e=>e!==null && isFinite(e) && e>=0.99), bestIsMin:out.end.best!==null && Math.abs(out.end.best-Math.min(...E))<1e-9, mainIsBest:Math.abs(out.end.normE-out.end.best)<1e-4*out.end.best,
    detKept:out.end.det===knotDet, statusDone:/^P done · Min: /.test(out.end.status) && / s parallel$/.test(out.end.status), wins:out.end.wins===ms, renderOk:!renderErr,
    liveStatus:phases.some(s=>/tries \d+\/\d+ done, \d+ running/.test(s)) && (out.engine!=='rod' || phases.some(s=>/phase [12]\/2: (swelling|straightening)/.test(s)) || frames===0) };
  out.ok=Object.values(out.checks).every(Boolean);
  return out;
})()
