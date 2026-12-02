// СТЕНД СКОРОСТИ: три узла с фиксированными seed-ами, одна попытка, STEPS шагов (по умолчанию 1500):
// мс/шаг, E после STEPS шагов, хэш траектории (координаты ×1e9) — оптимизация обязана сохранять хэш
// (точная эквивалентность) или объяснять расхождение. FULL=1 — досчитать до покоя (шаги, время, E, det).
// STEPS=1500 FULL=0 KNOTS=trefoil,rand30,rand60 node harness.js bench.js   (KNOT_PAGE=… — другой файл; NOWASM=1 — JS-путь ядра пар, 3.2)
// ЭТАЛОН ЗАВИСИТ ОТ ВЕРСИИ NODE: Math.pow/exp/sin и т. п. в разных V8 расходятся в последних битах, за 1500 шагов хэш траектории другой при той же физике
// (проверено облачной сессией 2026-09-15: v3.7, v3.8, v3.9 и NOWASM=1 на Node 22 дают одну и ту же тройку). Эталоны — по главной версии Node, только для STEPS=1500.
// 4.39-exp: ФИЗИКА ПОСТРОЕНА ЗАНОВО (ядро ROD). Эталон новой физики — REF_ROD (страница по умолчанию); REF_HASH — прежняя физика,
// она осталась в странице только для сравнения: PHYS=old node harness.js bench.js. Ядро ROD детерминировано (ни Math.random, ни времени),
// узлы bench приходят в покой раньше 1500 шагов (трилистник — около 110 шагов, rand30 и rand60 — 500–700), хэш берётся с покоящейся формы.
(async ()=>{ const REF_ROD={ 22:{trefoil:-2083386371, rand30:-2029681011, rand60:-319672422} };   // облако Claude Code, Node v22.23.5, 5.05-exp: лифт каждой попытки приводится к длине базового лифта (длина нити одна на весь путь узла) — та же задача в другом масштабе, координаты покоя другие (Ê совпадает с прежней до пятого знака: трилистник 4.008668 → 4.008668, rand30 28.76681 → 28.7677, rand60 93.04876 → 93.0492; у пресета база длины — показанная затравка, а не лифт до расстановки проходов: трилистник на 1.4·10⁻⁵ длиннее первого варианта 5.05-exp). До 5.05-exp: {trefoil:-374023528, rand30:632515097, rand60:1898357115} — 4.40-exp (ядро после независимых проверок и двух кругов исправлений; 4.39-exp было -1549354654 / -1466413163 / -756499852); для Node 26 (Air) эталона нет — hashMatch null, снять на Air
  const REF_HASH={ // 26: эталон Air (Node v26.8.1) снят 4.17 — физика серии изменилась (волны отжига в Physics), пересчитать на Air: hashMatch null до этого
                   22:{trefoil:1554812379, rand30:1263256446, rand60:-1908973189} };   // облако Claude Code, Node v22.22.2, 4.38-exp (терпение отжига и сторож замирания меняют траекторию; 4.18–4.37: 1784076471, 599538315, 313950817) (4.30-exp: отжиг возвращён, эталоны прежние; 4.29-exp без отжига давал 1606125275, 1134526189, -426057462; 4.17: -1230814549, 2101400752, 1283745663; до 4.17: 348751188, 1089954128, -1041345001)
  const H=global.__H; window.__noAutoSave=true; const out={}; if(process.env.NOWASM) window.__noWasm=true;
  out.wasm0=window.__wasm? window.__wasm() : null;
  const STEPS=+(process.env.STEPS||1500), FULL=+(process.env.FULL||0), KNOTS=(process.env.KNOTS||'trefoil,rand30,rand60').split(',');
  function seeded(seed, fn){ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } }
  const hash=()=>{ let h=0; for(const v of verts){ for(const c of [v.x,v.y,v.z]){ const q=Math.round(c*1e9); h=(Math.imul(h,31)+q)|0; h=(Math.imul(h,31)+Math.floor(q/4294967296))|0; } } return h; };
  const defs={ trefoil:{mk:()=>H.clickPreset('trefoil'), sl:[5,2,9]}, figure8:{mk:()=>H.clickPreset('figure8'), sl:[5,2,9]},
    rand30:{mk:()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }, sl:[3,1,9], seed:4343},
    rand60:{mk:()=>{ let t=0; do{ randomKnot(60); }while(isUnknot && t++<30); }, sl:[3,1,9], seed:4444} };
  for(const name of KNOTS){ const d=defs[name]; if(!d) continue;
    H.el('clear').onclick(); if(H.running()) H.play(); H.setSlider('thick',d.sl[0]); H.setSlider('repCoef',d.sl[1]); H.setSlider('bendCoef',d.sl[2]);
    const rec=seeded(d.seed||9001, ()=>{ d.mk(); const N0=N, det=knotDet;
      H.set({ms:1}); const t0=Date.now(); H.play(); let o=null, st=0;
      while(st<STEPS){ o=H.step(100); st+=100; if(!o.running) break; }
      const ms=Date.now()-t0; const r={N:N0, det, steps:st, msPerStep:+(ms/st).toFixed(3), E:+_ePrev.toPrecision(7), hash:hash(), running:!!o.running, inflate:+(+_inflate).toFixed(4)};
      if(FULL && o.running){ const t1=Date.now(); let s2=st; while(s2<200000){ o=H.step(200); s2+=200; if(!o.running) break; } r.full={steps:s2, sec:+((Date.now()-t1+ms)/1000).toFixed(1), settled:!o.running, E:+_ePrev.toPrecision(7), det:_detRobust(3), status:H.dbg().status.slice(0,80)}; }
      return r; });
    out[name]=rec; console.error(name, JSON.stringify(rec)); }
  { const major=+process.versions.node.split('.')[0], rodEng=(typeof PHYS_ENGINE!=='undefined' && PHYS_ENGINE==='rod'), ref=STEPS===1500? (rodEng? REF_ROD : REF_HASH)[major] : null;
    out.engine=rodEng? 'rod' : 'old';
    out.node=process.version;
    if(ref){ const bad=KNOTS.filter(k=>ref[k]!==undefined && out[k] && out[k].hash!==ref[k]); out.hashMatch=bad.length===0; if(bad.length) out.hashMismatch=bad.map(k=>({knot:k, expected:ref[k], got:out[k].hash})); }
    else out.hashMatch=null;   // для этой версии Node или STEPS эталона нет: сравнивать только между версиями страницы на одной машине
    console.error('node', process.version, 'hashMatch', out.hashMatch); }
  out.wasm=window.__wasm? window.__wasm() : null; console.error('wasm', JSON.stringify(out.wasm));   // 3.2: ok, проходы Wasm (used) и JS (js)
  return out; })()
