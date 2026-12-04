// randsmall.js — RANDOM НА УЗКОМ ПОЛЕ 2D (5.14-exp).   cd test && node harness.js randsmall.js
// Жалоба владельца со снимком телефона: при заданных 60 пересечениях на рисунке около 30. Сеточный генератор Random держит пересечения не ближе
// 1.5 радиуса маркера, и в поле 2D шириной 228 px (телефон) помещается только сетка 10×10 — выходило 23–27 пересечений; предупреждение
// «⚠ requested 60 (window limit 10×10)» было только в строке статуса, которой на телефоне не видно. С 5.14: когда окно урезает перебор сеток и
// число не точное, та же сетка с тем же шагом строится в «виртуальном» поле побольше (той же формы), а вид 2D уменьшается под холст (fitView) —
// диаграмма как на большом экране, только нарисована мельче. Волнистая кривая (слипшиеся пересечения, Physics на ней вязнет) остаётся запасной.
// Разделы (RS_ONLY=<через запятую>):
//   phone   — поле 228×720: цели 30, 36, 45, 60, 80, 100, 150 дают ровно столько пересечений (по три зерна на цель; 100 и 150 — по одному),
//             диаграмма замкнута, у каждого пересечения выбран проход, пересечения в координатах диаграммы не ближе обычных 1.5 радиуса маркера,
//             вся диаграмма на холсте (вид уменьшен), в статусе «drawn at NN% scale», предупреждений нет;
//   small   — там же цели 8 и 20: сетка помещается — как раньше, без уменьшения и без повторного перебора;
//   dense   — там же цели 151 и 200 (плотная сетка, шаг 0.75): ровно столько, сетка, а не волнистая кривая (до 5.14 — волна);
//   desktop — обычное поле 800×600: цели 12, 30, 60, 100, 150 — ровно столько, шаг 1.5, вид 1:1, пометки нет, перебор сетки один (случайных чисел
//             Math.random потрачено одинаково) — диаграммы обычного окна прежние (эталоны bench.js: rand30, rand60);
//   limit   — поле 420×420 (обычная сетка упирается в окно на цели 100): раньше «⚠ requested 100 (window limit …)», теперь ровно 100, вид уменьшен;
//   view    — поля вида 2D: у холста от 400 px прежние 28 px, у поля 228 px — 16 px (7 % меньшей стороны, не меньше 12): диаграмма на 20
//             пересечений в поле телефона занимает больше 85 % ширины (раньше 75 %), в поле 800×600 вид прежний;
//   physics — диаграмма на 60 пересечений из узкого поля: Physics доходит до покоя, тип узла цел.
// На странице 5.13 падают phone, dense, limit, view и physics.
(async ()=>{ const H=global.__H; window.__noAutoSave=true; const env=process.env, out={tag:window.__buildTag, engine:(typeof PHYS_ENGINE!=='undefined'? PHYS_ENGINE : 'old')}, checks={};
  const only=(env.RS_ONLY||'phone,small,dense,desktop,limit,view,physics').split(',');
  const cv=H.el('draw'), size0={w:cv.width, h:cv.height, cw:cv.clientWidth, ch:cv.clientHeight};
  let FW=800, FH=600; const field=(w, h)=>{ FW=w; FH=h; cv.width=w; cv.height=h; cv.clientWidth=w; cv.clientHeight=h; if(cv.parentElement){ cv.parentElement.clientWidth=w; cv.parentElement.clientHeight=h; } };
  // зерно: Math.random — линейный генератор; считаем, сколько раз его спросили
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed, calls=0; Math.random=()=>{ calls++; sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ fn(); } finally{ Math.random=orig; } return calls; };
  const status=()=>H.dbg().status;
  const minDist=()=>{ let m=Infinity; for(let i=0;i<crossings.length;i++) for(let j=i+1;j<crossings.length;j++){ const d=Math.hypot(crossings[i].x-crossings[j].x, crossings[i].y-crossings[j].y); if(d<m) m=d; } return m; };
  // рамка диаграммы на экране (после преобразования вида) и её поля до краёв холста
  const screenBox=()=>{ fitView(); let x0=1e9, x1=-1e9, y0=1e9, y1=-1e9; for(const q of smooth){ const x=q.x*_v2.s+_v2.tx, y=q.y*_v2.s+_v2.ty; if(x<x0) x0=x; if(x>x1) x1=x; if(y<y0) y0=y; if(y>y1) y1=y; }
    return {s:+_v2.s.toFixed(4), margin:+Math.min(x0, FW-x1, y0, FH-y1).toFixed(1), wFrac:+((x1-x0)/FW).toFixed(3), hFrac:+((y1-y0)/FH).toFixed(3)}; };
  const gen=(target, seed)=>{ H.el('clear').onclick(); const calls=seeded(seed, ()=>randomKnot(target)); const st=status(), g=/\(grid (\d+)×\d+\)/.exec(st), sc=/drawn at (\d+)% scale/.exec(st), b=screenBox();
    return {target, seed, got:crossings.length, closed:!!closedCurve, picked:crossings.every(c=>c.over==='A' || c.over==='B') && crossings.every(c=>!c.pending), minDist:+minDist().toFixed(2), grid:g? +g[1] : 0, wavy:/wavy curve/.test(st),
      scaled:sc? +sc[1] : 0, s:b.s, margin:b.margin, wFrac:b.wFrac, warn:/⚠ requested/.test(st), close:/crossings closer than/.test(st), calls, det:String(knotDet), status:st.slice(0,170)}; };
  const R=(typeof CROSS_R!=='undefined')? CROSS_R : 14;

  if(only.includes('phone')){ field(228, 720); const rows=[]; for(const t of [30, 36, 45, 60, 80]) for(const s of [11, 222, 3333]) rows.push(gen(t, s)); rows.push(gen(100, 11), gen(150, 222)); out.phone=rows;
    checks.phoneExactCount=rows.every(r=>r.got===r.target && r.closed && r.picked && !r.wavy && r.grid>0 && !r.warn);   // ровно заданное число
    checks.phoneSpacing=rows.every(r=>!r.close && r.minDist>=1.5*R*0.999);   // в координатах диаграммы — обычный шаг, как на большом экране
    checks.phoneFitsView=rows.every(r=>r.s<0.75 && r.s>=0.15 && r.margin>=11.5 && r.wFrac>0.6);   // вид уменьшен, диаграмма целиком на холсте и занимает его ширину
    checks.phoneNoted=rows.every(r=>r.scaled>0 && Math.abs(r.scaled-100*r.s)<=0.51); }   // «drawn at NN% scale» — настоящий масштаб вида

  if(only.includes('small')){ field(228, 720); const rows=[gen(8, 5), gen(20, 6), gen(20, 77)]; out.small=rows;
    checks.smallAsBefore=rows.every(r=>r.got===r.target && r.closed && !r.scaled && !r.wavy && !r.warn && r.minDist>=1.5*R*0.999 && r.calls===rows[0].calls); }   // один перебор сетки: случайных чисел потрачено одинаково

  if(only.includes('dense')){ field(228, 720); const rows=[gen(151, 9), gen(200, 19)]; out.dense=rows;
    checks.denseIsGrid=rows.every(r=>r.got===r.target && r.grid>0 && !r.wavy && r.closed && r.picked && !r.warn && r.scaled>0 && r.minDist>=0.75*R*0.999 && r.margin>=11.5); }   // до 5.14 — волнистая кривая

  if(only.includes('desktop')){ field(800, 600); const rows=[]; for(const t of [12, 30, 60, 100, 150]) rows.push(gen(t, 4000+t)); out.desktop=rows;
    checks.desktopUnchanged=rows.every(r=>r.got===r.target && r.closed && !r.scaled && r.s===1 && !r.wavy && !r.warn && r.minDist>=1.5*R*0.999 && r.calls===rows[0].calls); }   // один перебор сетки, вид 1:1 (точное совпадение диаграмм с прежними — эталоны bench.js: rand30, rand60)

  if(only.includes('limit')){ field(420, 420); const rows=[gen(100, 31), gen(100, 32), gen(90, 33)]; out.limit=rows;
    checks.windowLimitGivesExact=rows.every(r=>r.got===r.target && r.closed && r.picked && !r.wavy && !r.warn && r.scaled>0 && r.s<1 && r.margin>=11.5 && r.minDist>=1.5*R*0.999); }

  if(only.includes('view')){ const v={}; field(228, 720); v.phone20=gen(20, 6); field(300, 300); v.sq300=gen(12, 8); field(800, 600); v.desk60=gen(60, 4060);
    // поля вида по формуле: рамка диаграммы, растянутая на весь холст, даёт масштаб (меньшая сторона − 2·поле)/размах
    const marginOf=(w, h)=>{ field(w, h); H.el('clear').onclick(); seeded(3, ()=>randomKnot(40)); fitView(); let x0=1e9, x1=-1e9, y0=1e9, y1=-1e9; for(const q of smooth){ if(q.x<x0) x0=q.x; if(q.x>x1) x1=q.x; if(q.y<y0) y0=q.y; if(q.y>y1) y1=q.y; }
      const mx=(w-_v2.s*(x1-x0))/2, my=(h-_v2.s*(y1-y0))/2; return +Math.min(mx, my).toFixed(2); };
    v.margins={m228:marginOf(228, 720), m300:marginOf(300, 420), m360:marginOf(362, 287), m420:marginOf(420, 420)}; out.view=v;
    checks.viewMarginsSmallField=v.phone20.got===20 && !v.phone20.scaled && v.phone20.s>0.93 && v.phone20.wFrac>0.85 && v.phone20.margin>=11.5 &&   // телефон: 20 пересечений занимают больше 85 % ширины поля (до 5.14 — 75 %)
      Math.abs(v.margins.m228-0.07*228)<0.05 && Math.abs(v.margins.m300-0.07*300)<0.05 && Math.abs(v.margins.m360-0.07*287)<0.05 && Math.abs(v.margins.m420-28)<0.05;
    checks.viewDesktopAsBefore=v.desk60.s===1 && v.desk60.got===60 && v.desk60.margin>=28; }

  if(only.includes('physics') && out.engine==='rod'){ field(228, 720); H.el('clear').onclick(); if(H.running()) H.play(); let t=0; seeded(11, ()=>{ do{ randomKnot(60); }while(isUnknot && t++<30); });
    const n0=crossings.length, det0=knotDet, scaled=/drawn at \d+% scale/.test(status()); H.set({ms:1}); seeded(5, ()=>H.play()); let k=0; while(H.running() && k<200000){ H.step(20); k+=20; }
    out.physics={crossings:n0, det0, scaled, steps:k, status:status().slice(0,120), det:_detRobust(3), reason:(window.__knotRod? window.__knotRod().endReason : null)};
    checks.physicsFromPhoneDiagram=n0===60 && scaled && !H.running() && /^P done · Min: /.test(out.physics.status) && !/error|different knot|stopped/.test(out.physics.status) && out.physics.det===det0; }

  field(size0.cw||800, size0.ch||600); cv.width=size0.w; cv.height=size0.h; H.el('clear').onclick();
  out.checks=checks; out.ok=Object.keys(checks).length>0 && Object.values(checks).every(v=>v===true); out.failed=Object.keys(checks).filter(k=>checks[k]!==true);
  return out;
})()
