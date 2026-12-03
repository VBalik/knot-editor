// calm.js — сторож замирания на ядре ROD (5.03-exp): попытка P кончается с причиной 'settled', когда (1) последняя проверка
// покоя ядра дала невязку не больше CALM.kkt допусков и (2) форма стоит — за последние CALM.win шагов ни одна вершина не ушла
// дальше CALM.x радиуса узла, — не дожидаясь абсолютного условия строгого покоя ядра.   cd test && node harness.js calm.js
// На стенде сторож выключен (флаг __noWallGate): тест включает его люком window.__calmCfg. Чтобы правило сработало на малом
// узле (с рабочими порогами оно срабатывает только в хвосте плотных узлов — узел Хакена, минуты счёта), окно здесь короткое.
// Разделы: off — по умолчанию на стенде выключен, исход прежний; cut — одна форма (kkt выключен): причина 'settled', шагов
// меньше, Ê та же в пределах порога, тип узла, зазор и длины рёбер целы, пометки «stopped» в статусе нет; kkt — с условием
// на невязку срабатывание не раньше, чем без него, и невязка ядра в этот момент в допуске; при недостижимом пороге невязки
// сторож молчит (та же траектория, что без него); again — Physics на вставшей форме кончается сразу; swell — пока нить
// набухает, сторож молчит; stir — во время раунда Stir молчит; resume — после Stop/Resume окно набирается заново;
// thick — Thick. уменьшили в хвосте попытки: окно заново, попытка доходит до покоя новой задачи;
// strict — рабочие пороги на малом узле: та же траектория, что без сторожа; worker — тот же сторож в исходнике воркера
// (параллельная серия: на сайте по https попытки считают воркеры): с флагом стенда __noWallGate выключен, без флага —
// работает, причина 'settled' уходит в сообщении 'done'.
(async ()=>{
  const H=__H, out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')}, checks={};
  if(out.engine!=='rod') return Object.assign(out, {skipped:'rod engine only', ok:true});
  const path=global.__require('path'); const lab=global.__require(path.join(path.dirname(process.mainModule.filename), 'rodlab', 'lab.js'));
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } };
  const flat=vs=>{ const a=new Float64Array(3*vs.length); for(let i=0;i<vs.length;i++){ a[3*i]=vs[i].x; a[3*i+1]=vs[i].y; a[3*i+2]=vs[i].z; } return a; };
  const runEnd=(bud)=>{ let k=0; while(H.running() && k<bud){ H.step(1); k++; } return k; };
  const status=()=>H.dbg().status, rod=()=>window.__knotRod();
  const fresh=(prep, ms, thick)=>{ H.el('clear').onclick(); if(H.running()) H.play(); H.setSlider('thick', thick); prep(); H.set({ms}); };
  const cfg0=Object.assign({}, window.__calmCfg()); delete cfg0.cuts; delete cfg0.d;
  const SHAPE={on:true, win:20, every:5, x:0.05, kkt:0}, BOTH=Object.assign({}, SHAPE, {kkt:1.5});   // короткое окно: форма «стоит», если за 20 шагов сдвиг меньше 5 % радиуса
  const restore=()=>{ window.__calmCfg(cfg0); };
  const end=()=>{ const r=rod(); return {steps:stepCounter, reason:r.endReason, E:+normE().toFixed(5), det:_detRobust(3), infl:_inflate, thickFit:_thickFit, kkt:(r.info && r.info.kkt===r.info.kkt)? +(+r.info.kkt).toFixed(3) : null,
    status:status().slice(0,120), cuts:window.__calmCfg().cuts}; };
  const fig8=()=>{ fresh(()=>H.clickPreset('figure8'), 1, 5); seeded(11, ()=>H.play()); runEnd(100000); return end(); };

  // off: на стенде сторож выключен — исход прежний
  const base=fig8(); base.on=cfg0.on;
  out.off=base; checks.off=cfg0.on===false && base.reason==='equilibrium' && base.cuts===0 && /^P done/.test(base.status) && base.det===5;

  // cut: одна форма (условие на невязку выключено) — сторож кончает попытку раньше строгого покоя
  window.__calmCfg(SHAPE); const cut=fig8();
  { const inv=lab.knotInvariant(flat(verts)); cut.invOk=!!inv.ok; cut.clear=+lab.clearance(flat(verts), rod().sTarget).clear.toFixed(6); cut.edge=+lab.edgeStats(flat(verts)).maxRelErr.toExponential(2); }
  out.cut=cut;
  checks.cut=cut.reason==='settled' && cut.cuts===base.cuts+1 && cut.steps<base.steps && cut.steps>=SHAPE.win && Math.abs(cut.E/base.E-1)<0.02 && cut.det===5 && cut.invOk && cut.clear>=0.999 && cut.edge<1e-4 && cut.infl===1 && cut.thickFit===1 &&
    /^P done · Min: /.test(cut.status) && !/stopped|not at rest|⚠/.test(cut.status) && !H.running();

  // again: Physics на вставшей форме — попытка кончается раньше прежней (окно сторожа набирается заново, а ядро на старте само
  // проверяет, в покое ли форма); энергия не растёт
  { H.play(); const k=runEnd(100000); out.again={steps:k, reason:rod().endReason, E:+normE().toFixed(5), status:status().slice(0,80), cuts:window.__calmCfg().cuts};
    checks.again=!H.running() && k<base.steps && (out.again.reason==='settled' || out.again.reason==='equilibrium') && out.again.E<=cut.E*(1+1e-9) && Math.abs(out.again.E/base.E-1)<0.02 && /^P done/.test(out.again.status); }

  // kkt: то же с условием на невязку ядра — не раньше, чем по одной форме; в момент срабатывания невязка в допуске.
  // Недостижимый порог невязки — сторож молчит: та же траектория, что без него
  { window.__calmCfg(BOTH); const both=fig8(); window.__calmCfg(Object.assign({}, BOTH, {kkt:1e-12})); const never=fig8();
    out.kkt={both, never};
    checks.kkt=both.steps>=cut.steps && both.steps<=base.steps && (both.reason==='settled'? (both.kkt!==null && both.kkt<=1.5) : (both.reason==='equilibrium' && both.steps===base.steps)) && both.det===5 && Math.abs(both.E/base.E-1)<0.02 &&
      never.reason==='equilibrium' && never.steps===base.steps && never.E===base.E; }

  // swell: пока нить набухает, сторож молчит (толстая нить на плотной диаграмме набухает десятки шагов)
  { window.__calmCfg(SHAPE); fresh(()=>seeded(4343, ()=>{ let t=0; do{ randomKnot(20); }while(isUnknot && t++<30); }), 1, 8); const c0=window.__calmCfg().cuts; seeded(12, ()=>H.play());
    let sw=0, cutInSwell=false, k=0, firstFull=-1; while(H.running() && k<100000){ const inflBefore=_inflate; H.step(1); k++; if(inflBefore<1){ sw++; if(!H.running() && rod().endReason==='settled') cutInSwell=true; } else if(firstFull<0) firstFull=k; }
    out.swell={steps:k, swellSteps:sw, firstFull, cutInSwell, reason:rod().endReason, infl:_inflate, thickFit:+_thickFit.toFixed(4), cuts:window.__calmCfg().cuts-c0, det:[knotDet, _detRobust(3)]};
    checks.swell=sw>=5 && !cutInSwell && !H.running() && out.swell.det[0]===out.swell.det[1] && (out.swell.reason!=='settled' || (out.swell.infl===1 && out.swell.thickFit===1 && k-firstFull>=SHAPE.win)); }   // окно сторожа — целиком при полной толщине

  // stir: во время раунда Stir сторож молчит (раунд кончается своими правилами); 5.07-exp: Stir 3 (волны без силы) убран; 5.08-exp: метод один — раунд груш (Stir)
  { fresh(()=>H.clickPreset('trefoil'), 1, 5); seeded(13, ()=>H.play()); runEnd(100000); const c0=window.__calmCfg().cuts;
    seeded(14, ()=>{ window.__stirSet([1]); window.__knotStir(300); }); out.stir={stir:!!_stir, i:_sw? _sw.i : -1, cuts:window.__calmCfg().cuts-c0, running:H.running()};
    if(_stir) H.play(); checks.stir=out.stir.stir && out.stir.i===300 && out.stir.cuts===0 && out.stir.running; }

  // resume: Stop посреди попытки и Resume — окно сторожа набирается заново (новое ядро), попытка доходит до конца
  { fresh(()=>H.clickPreset('cinquefoil'), 1, 5); seeded(15, ()=>H.play()); H.step(30); H.play(); const st=status().slice(0,90), btn=H.el('play').textContent; H.play(); const r0=H.running(); H.step(3); const early=!H.running(); runEnd(100000);
    out.resume={stopped:st, button:btn, resumed:r0, endedAtOnce:early, end:end()}; checks.resume=/stopped$/.test(st) && btn==='Resume' && r0 && !early && !H.running() && /^P done/.test(out.resume.end.status) && out.resume.end.det===5; }

  // thick: Thick. уменьшили в хвосте попытки (та же нить, новая цель толщины) — окно сторожа начинается заново: попытка не кончается
  // на прежней «стоящей» форме по невязке, посчитанной для старой толщины, а доходит до покоя новой задачи (Ê ниже)
  { window.__calmCfg(cfg0); fresh(()=>H.clickPreset('figure8'), 1, 5); seeded(11, ()=>H.play()); H.step(base.steps-12);   // сторож выключен: до хвоста попытки (ядро уже считает невязку, форма почти стоит)
    const mid={running:H.running(), step:stepCounter, E:+normE().toFixed(5), kkt:(rod().info && rod().info.kkt===rod().info.kkt)? +(+rod().info.kkt).toFixed(3) : null};
    window.__calmCfg(Object.assign({}, BOTH, {win:5, every:1})); H.step(6); const pre={running:H.running(), d:window.__calmCfg().d};   // окно из пяти шагов набрано
    const sT0=rod().sTarget, probe0=calmCheck({kkt:1});   // прямой вопрос сторожу с невязкой «в допуске»: форма стоит — он ответил бы «кончать»
    H.setSlider('thick', 3); const sT1=rod().sTarget, probe1=calmCheck({kkt:1});   // та же невязка сразу после смены толщины: окно начато заново — «нет»
    let k=0, early=-1; while(H.running() && k<100000){ H.step(1); k++; if(!H.running() && k<=5) early=k; }
    out.thick={mid, pre, probe:[probe0, probe1], sT:[+sT0.toFixed(6), +sT1.toFixed(6)], after:k, early, end:end()};
    checks.thick=mid.running && pre.running && probe0===true && sT1<sT0*(1-1e-6) && probe1===false && early<0 && k>5 && out.thick.end.E<mid.E*(1-1e-3) && (out.thick.end.reason==='equilibrium' || (out.thick.end.reason==='settled' && out.thick.end.kkt!==null && out.thick.end.kkt<=1.5)) && out.thick.end.det===5 && /^P done/.test(out.thick.end.status); H.setSlider('thick', 5); }

  // strict: рабочие пороги — на малом узле сторож не срабатывает: та же траектория, что без него
  { window.__calmCfg(Object.assign({}, cfg0, {on:true})); const c0=window.__calmCfg().cuts; const e=fig8(); out.strict={cfg:window.__calmCfg(), end:e};
    checks.strict=e.reason==='equilibrium' && e.cuts===c0 && e.steps===base.steps && e.E===base.E; }

  // worker: исходник воркера (shim + текст страницы + main) в отдельном контексте vm, как в rodlab/worker_exec.js. С флагом стенда
  // __noWallGate сторож выключен и там (строгий покой); без флага, с коротким окном — 'settled' не позже
  { const req=global.__require, vm=req('vm'), fs=req('fs'), T=req('three');
    const pageFile=path.resolve(path.dirname(process.mainModule.filename), '..', process.env.KNOT_PAGE||'index.html');
    const body=(fs.readFileSync(pageFile,'utf8').match(/<script>\n([\s\S]*?)<\/script>/)||[])[1]||'';
    const src=_workerSource(), cutAt=src.indexOf('\n;(function(){\n  const flat=');
    if(cutAt<0 || body.length<1000){ out.worker={err:'worker source layout not recognised'}; checks.worker=false; }
    else{
      const full=src.slice(0,cutAt)+body+src.slice(cutAt);
      window.__calmCfg(cfg0); fresh(()=>H.clickPreset('figure8'), 1, 5);
      const lift=new Float32Array(flat(verts));   // тонкий лифт диаграммы: воркер набухает и распрямляет сам
      const run=async (gateOff, prep)=>{ const msgs=[];
        const sb={ console, setTimeout, clearTimeout, setInterval, clearInterval, performance, MessageChannel, WebAssembly, atob:(typeof atob==='function'? atob : (x)=>Buffer.from(x,'base64').toString('binary')),
          TextDecoder, TextEncoder, URL, Blob:function(){}, navigator:{userAgent:'calm', hardwareConcurrency:4}, location:{protocol:'blob:', href:'blob:calm', host:''},
          addEventListener(){}, removeEventListener(){}, fetch:async()=>{ throw new Error('no fetch'); }, importScripts(){ sb.THREE=Object.assign({}, T); }, postMessage(m){ msgs.push(m); } };
        if(gateOff) sb.__noWallGate=true;
        sb.self=sb; vm.createContext(sb); vm.runInContext(full, sb, {filename:'worker.full.js'}); const def=vm.runInContext('__calmCfg()', sb); if(prep) vm.runInContext(prep, sb);
        await sb.self.onmessage({data:{type:'run', k:0, phys:'rod', thick:thickCoef, rep:repCoef, bend:bendCoef, postMs:20, budget:1000000, knotDet, isUnknot, n0:0, waves:false, nc:crossings.length, noWasm:false, lift, stretch:false}});
        const dn=msgs.find(m=>m.type==='done'), er=msgs.find(m=>m.type==='error'), c=vm.runInContext('__calmCfg()', sb);
        return {err:er? String(er.message).slice(0,200) : null, steps:dn? dn.steps : -1, reason:dn? dn.reason : '', E:dn? +(+dn.E).toFixed(5) : NaN, det:dn? [dn.det, dn.runDet] : null, jammed:dn? dn.jammed : null,
          status:dn? String(dn.status).slice(0,100) : '', onByDefault:def.on, on:c.on, cuts:c.cuts}; };
      const off=await run(true), on=await run(false, '__calmCfg('+JSON.stringify(SHAPE)+');');
      out.worker={off, on};
      checks.worker=!off.err && !on.err && off.onByDefault===false && off.reason==='equilibrium' && off.cuts===0 && on.onByDefault===true && on.on===true && on.reason==='settled' && on.cuts===1 && on.steps<=off.steps && on.steps>=SHAPE.win &&
        Math.abs(on.E/off.E-1)<0.02 && !!on.det && on.det[0]===on.det[1] && on.det[0]===5 && on.jammed===false && !/stopped|not at rest|⚠/.test(on.status); } }

  restore(); out.checks=checks; out.ok=Object.values(checks).every(Boolean);
  return out;
})()
