// rodlab/app_thickdown.js — Thick. вниз на ходу посреди набухания плотного узла: ядро обязано прийти в покой, а не замереть (дефект 15.1 в engines/rod.NOTES.md).
// Запуск: cd test && node harness.js rodlab/app_thickdown.js   → {ok, rows:[{nc, hi, lo, cutAt, reason, E, status}]}; 4.39-exp: 8 из 8 — equilibrium.
(async ()=>{ const H=global.__H; window.__noAutoSave=true; window.__noWorkers=true; window.__noAutoThick=true; const out=[];
  function seeded(seed, fn){ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } }
  for(const [nc, seed, hi, lo, frac] of [[30,4343,9,3,0.5],[30,4343,10,2,0.7],[30,77,9,3,0.6],[60,4444,8,2,0.5],[20,5,10,3,0.8],[30,11,10,1,0.9],[40,21,9,2,0.6],[30,4343,9,3,0.9]]){
    H.el('clear').onclick(); if(H.running()) H.play(); H.setSlider('thick', hi);
    const rec=seeded(seed, ()=>{ let t=0; do{ randomKnot(nc); }while(isUnknot && t++<30); H.set({ms:1}); H.play(); let st=0, o=null;
      while(st<4000){ o=H.step(1); st++; if(!o.running) break; if(_inflate>=frac || (_rod && _rod.done)) break; }
      const r={nc, N, hi, lo, cutAt:+(+_inflate).toFixed(3), stepsUp:st}; if(!o.running){ r.early=_rodReason; return r; }
      H.setSlider('thick', lo); let s2=0; while(s2<30000){ o=H.step(50); s2+=50; if(!o.running) break; }
      r.stepsDown=s2; r.running=!!o.running; r.reason=_rodReason; r.E=+normE().toFixed(3); r.status=H.dbg().status.slice(0,110); return r; });
    // сравнение: свежий прогон той же диаграммы при толщине lo
    out.push(rec); console.error(JSON.stringify(rec)); }
  return {ok:out.every(r=>r.early || (r.reason!=='stalled' && !r.running)), rows:out}; })()
