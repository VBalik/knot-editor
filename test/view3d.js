// view3d.js — ВИД 3D ЗА РАЗМЕРОМ УЗЛА (5.04-exp; жалоба владельца: «После Stir узел плохо визуализируется, масштабирование скачет в процессе.
// Возможно, изменяется длина узла»). Через стенд:  cd test && node harness.js view3d.js   (V3_ONLY=<разделы через запятую> — выборочно)
//  clip   — кольцо любого размера (2.5 … 1000 единиц; у распутанного узла Хакена 66) целиком между плоскостями отсечения, пол и тень — в масштабе узла;
//  zoom   — подгонка кадра с сохранением ракурса сохраняет и зум пользователя; новый узел — вид по умолчанию;
//  follow — слежение камеры: рост узла в 12 раз за 5 с — без рывков (шаг камеры за кадр ≤ 2.5 %), узел всё время в кадре; дрожание размера ±6 % — камера стоит;
//           спад — лениво; в покое — точно по узлу; зум пользователя посреди слежения цел; после паузы в кадрах (скрытая вкладка) — без прыжка;
//  glide  — толщина показа во времени: контакт прядей размыкается и смыкается за кадр — нить толстеет и худеет плавно, не выше жёсткого потолка; на кадре конца
//           счёта толщина не прыгает, в покое доезжает до правила и встаёт точно; без кадров — ровно правило;
//  fat    — наименьшая толщина показа: равна полному перебору пар (сетка не теряет ближних прядей), не тоньше настоящей, не толще четверти просвета
//           и половины радиуса изгиба; толстая нить и VIEW.minR = 0 — без изменений; случайные ломаные;
//  floor  — пол ниже узла на толщину показа и зазор в масштабе вида; сетка — из отрезков длиной в клетку;
//  win    — окна попыток: плоскости отсечения по расстоянию камеры, зум пользователя цел, нить не тоньше настоящей;
//  length — длина нити постоянна на всём пути P → Stir → P (рёбра нерастяжимы) и с 5.05-exp одна у всех попыток серии (лифт попытки приводится к длине базового лифта).
//  edge   — «не ребром к зрителю» (5.05-exp): правило unEdgeDir, плавный доворот главного вида в конце счёта, отмена пользователем и новым счётом, окна попыток.
(async ()=>{ const H=global.__H; window.__noAutoSave=true; window.__noWorkers=true; const out={checks:{}}, C=out.checks;
  const ONLY=(process.env.V3_ONLY||'').split(',').filter(Boolean), want=n=>!ONLY.length || ONLY.includes(n);
  const ring=(R, n, tilt)=>{ const a=[]; for(let i=0;i<n;i++){ const t=2*Math.PI*i/n; a.push([R*Math.cos(t), R*Math.sin(t)*Math.sin(tilt||0.5), R*Math.sin(t)*Math.cos(tilt||0.5)]); } return a; };
  const setRing=(R)=>{ for(let i=0;i<N;i++){ const t=2*Math.PI*i/N; verts[i].set(R*Math.cos(t), R*Math.sin(t)*Math.sin(0.5), R*Math.sin(t)*Math.cos(0.5)); } };
  const camD=()=>camera.position.length(), V=()=>window.__viewCfg();
  function seeded(seed, fn){ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } }
  const runEnd=(bud)=>{ let st=0; while(H.running() && st<(bud||400000)){ H.step(50); st+=50; } return st; };
  const winMock=()=>{ // DOM-мок побогаче, как в uiwins.js: msResultAdd создаёт окно только при querySelector/querySelectorAll у элементов
      const mkCls=()=>{ const s=new Set(); return {add:(...a)=>a.forEach(x=>s.add(x)), remove:(...a)=>a.forEach(x=>s.delete(x)), toggle:(x,f)=>{ if(f===undefined) f=!s.has(x); if(f) s.add(x); else s.delete(x); return f; }, contains:x=>s.has(x), list:()=>[...s]}; };
      const mkEl=(tag)=>{ const L={}; const el={tag, classList:mkCls(), dataset:{}, style:{}, children:[], parentNode:null, textContent:'', q:{},
        set className(v){ el.classList.add(v); }, get className(){ return el.classList.list().join(' '); }, set innerHTML(v){ el._html=v; el.textContent=v.replace(/<[^>]+>/g,''); }, get innerHTML(){ return el._html||''; },
        querySelector:(sel)=>{ if(!el.q[sel]) el.q[sel]=mkEl('sub'); return el.q[sel]; }, querySelectorAll:()=>[], getBoundingClientRect:()=>({left:0,top:0,width:172,height:172,right:172,bottom:172}),
        addEventListener:(t,f)=>{ (L[t]=L[t]||[]).push(f); }, removeEventListener:()=>{}, dispatch:(t,ev)=>{ for(const f of (L[t]||[]).slice()) f(ev); }, appendChild:(c)=>{ el.children.push(c); c.parentNode=el; }, removeChild:(c)=>{ el.children=el.children.filter(x=>x!==c); c.parentNode=null; }, insertBefore:(c)=>{ el.children.push(c); c.parentNode=el; } }; return el; };
      document.createElement=(tag)=>mkEl(tag); const dock=H.el('msDock'); dock.querySelectorAll=()=>[]; dock.appendChild=(c)=>{ (dock.children=dock.children||[]).push(c); c.parentNode=dock; }; dock.removeChild=(c)=>{ dock.children=(dock.children||[]).filter(x=>x!==c); c.parentNode=null; }; dock.insertBefore=dock.appendChild; };
  const fresh=(thick)=>{ H.el('clear').onclick(); if(H.running()) H.play(); H.setSlider('thick', thick||5); _fatOn=false; };   // доводку толщины показа ведут только кадры: каждый раздел начинает без неё

  if(want('clip')){ fresh(1); const rows=[]; let ok=true;
    for(const R of [2.5, 5, 15.3, 66.2, 200, 1000]){ window.__knotSetVerts(ring(R, 906)); const v=V(), d=camD(), k=v.k, sc=keyLight.shadow.camera;
      const row={R, camD:+d.toFixed(2), near:+v.near.toFixed(4), far:+v.far.toFixed(1), k:+k.toFixed(3), floor:+floor.scale.x.toFixed(3), grid:+grid.scale.x.toFixed(3), shadow:+sc.right.toFixed(2), shFar:+sc.far.toFixed(1), light:+keyLight.position.length().toFixed(2)};
      row.ok=v.far>=d+R*1.02 && v.near<=d-R && v.near>0 && v.far>=d+85*k && Math.abs(k-R/5)<1e-6*R && Math.abs(floor.scale.x-k)<1e-9 && Math.abs(floor.scale.y-k)<1e-9 && Math.abs(grid.scale.x-k)<1e-9 && Math.abs(grid.scale.z-k)<1e-9
        && sc.right>=1.9*R && sc.left<=-1.9*R && sc.top>=1.9*R && sc.far>=keyLight.position.length()+2*R && sc.near<keyLight.position.length()-1.2*R && v.far/v.near<5000;
      if(!row.ok) ok=false; rows.push(row); }
    // зум колесом: расстояние камеры меняет пользователь — плоскости отсечения за ним (camClip зовётся каждый кадр)
    window.__knotSetVerts(ring(66.2, 906)); const z=[]; for(const q of [0.05, 0.3, 3, 40]){ camera.position.setLength(V().fitD*q); camClip(); const d=camD(); z.push({q, near:+camera.near.toFixed(4), far:+camera.far.toFixed(1), ok:camera.far>=d+66.2*1.02 && camera.near<=Math.max(0.011*d, 1e-3) && camera.near>0}); }
    C.clip=ok && z.every(r=>r.ok); out.clip={rows, zoom:z}; }

  if(want('zoom')){ fresh(5); window.__knotSetVerts(ring(10, 300)); const d0=camD(), f0=V().fitD; const res={fit0:+(d0/f0).toFixed(6)};
    camera.position.multiplyScalar(0.4); const dir0=camera.position.clone().normalize(); fitCamera(true); res.keep=+(camD()/V().fitD).toFixed(6); res.dirKept=+dir0.dot(camera.position.clone().normalize()).toFixed(9);
    setRing(30); fitCamera(true); res.keepBigger=+(camD()/V().fitD).toFixed(6); res.fitDGrew=+(V().fitD/f0).toFixed(4);
    camera.aspect=camera.aspect*0.5; camera.updateProjectionMatrix(); fitCamera(true); res.keepAspect=+(camD()/V().fitD).toFixed(6);   // смена пропорций окна (onResize): зум тот же
    camera.position.set(1,2,3).normalize().multiplyScalar(camD()); const dir1=camera.position.clone().normalize(); fitCamera(true); res.dir2=+dir1.dot(camera.position.clone().normalize()).toFixed(9);
    window.__knotSetVerts(ring(7, 300)); res.fresh=+(camD()/V().fitD).toFixed(6); res.freshDir=+camera.position.clone().normalize().dot(new THREE.Vector3(0.32,0.30,1).normalize()).toFixed(9);
    C.zoom=res.fit0===1 && Math.abs(res.keep-0.4)<1e-6 && res.dirKept>1-1e-9 && Math.abs(res.keepBigger-0.4)<1e-6 && Math.abs(res.fitDGrew-3)<1e-3 && Math.abs(res.keepAspect-0.4)<1e-6 && res.dir2>1-1e-9 && res.fresh===1 && res.freshDir>1-1e-9; out.zoom=res; }

  if(want('follow')){ fresh(5); const res={}; const DT=1/60;
    const drive=(sec, Rf, live, hook, dt)=>{ const h=dt||DT, n=Math.round(sec/h); let maxStep=0, maxFill=0, minFill=9, moved=0, lastMove=-1; const d00=camD();
      for(let i=0;i<n;i++){ const R=Rf(i*h); setRing(R); running=live; fatFollow(h); camFollow(h); controls.update(); camClip(); if(hook) hook(i);
        const d=camD(), q=Math.abs(d-(drive.prev||d))/(drive.prev||d); if(q>maxStep) maxStep=q; if(q>1e-9){ moved++; lastMove=i; } drive.prev=d; const fill=R/(d/(V().fitD/V().viewR)); if(fill>maxFill) maxFill=fill; if(fill<minFill) minFill=fill; }
      running=false; return {maxStep:+maxStep.toFixed(5), maxFill:+maxFill.toFixed(4), minFill:+minFill.toFixed(4), moved, stillFor:+((n-1-lastMove)*h).toFixed(2), d0:+d00.toFixed(3), d1:+camD().toFixed(3), fillEnd:+(Rf((n-1)*h)/V().viewR).toFixed(4)}; };
    window.__knotSetVerts(ring(5, 400)); drive.prev=camD();
    res.grow=drive(5, t=>5*Math.pow(12, t/5), true);                      // рост в 12 раз за 5 с (распутывание в кольцо)
    res.rest1=drive(3, t=>60, false); res.rest1.exact=+(camD()/fitDist(60)).toFixed(6);
    res.flap=drive(5, t=>60*(1-0.03+0.03*Math.cos(9*t)), true);          // размер дрожит на 6 % ниже кадра — камера стоит
    res.shrink=drive(4, t=>60*Math.pow(0.5, Math.min(1, t/2)), true);     // спад вдвое за 2 с — камера идёт лениво, без рывков
    res.settle=drive(12, t=>30, true);                                    // узел стоит, счёт идёт: кадр доходит до 94 % заполнения и останавливается (мёртвая зона с гистерезисом)
    res.rest2=drive(3, t=>30, false); res.rest2.exact=+(camD()/fitDist(30)).toFixed(6);
    let zq=null; res.zoomMid=drive(3, t=>30*Math.pow(2, t/3), true, i=>{ if(i===40){ camera.position.multiplyScalar(0.5); drive.prev=camD(); } if(i===179) zq=camD()/V().fitD; }); res.zoomMid.ratio=+zq.toFixed(6);
    // минута без кадров (скрытая вкладка), счёт шёл, узел вырос вдвое: один шаг как у кадра в 0.1 с (треть разрыва), не прыжок; без потолка dt шаг был бы ×2
    { window.__knotSetVerts(ring(30, 400)); const d0=camD(); setRing(60); running=true; fatFollow(60); camFollow(60); const q1=camD()/d0; running=false; res.gap={firstStep:+q1.toFixed(4), viewR:+V().viewR.toFixed(3), viewT:+V().viewT.toFixed(3)}; }
    // новая попытка: форма подменена скачком (другой лифт) — вверх и вниз кадр доезжает плавно и быстро, шаг за кадр ограничен
    window.__knotSetVerts(ring(10, 400)); drive.prev=camD(); res.jumpUp=drive(2, t=>18, true); res.jumpDown=drive(2, t=>9, true); res.jumpDownRest=drive(3, t=>9, false); res.jumpDownRest.exact=+(camD()/fitDist(9)).toFixed(6);
    // покой при 5 кадрах/с (программная отрисовка): доводка по настоящему времени — точный кадр за 2.4 с (при потолке шага 0.1 с было бы вдвое дольше)
    window.__knotSetVerts(ring(20, 400)); drive.prev=camD(); drive(2, t=>20+3*t, true); res.slow=drive(2.4, t=>23, false, null, 0.2); res.slow.exact=+(camD()/fitDist(23)).toFixed(6);
    C.follow=res.grow.maxStep<0.025 && res.grow.maxFill<1.3 && res.grow.d1>10*res.grow.d0 && Math.abs(res.rest1.exact-1)<1e-4 && res.flap.moved===0 && res.shrink.maxStep<0.012 && res.shrink.maxFill<=1.0001
      && Math.abs(res.settle.fillEnd-0.94)<0.005 && res.settle.stillFor>3 && res.settle.maxStep<0.004 && Math.abs(res.rest2.exact-1)<1e-4
      && Math.abs(res.zoomMid.ratio-0.5)<1e-6 && res.gap.firstStep>1.2 && res.gap.firstStep<1.5 && res.gap.viewT===60 && res.jumpUp.maxStep<0.07 && res.jumpDown.maxStep<0.045 && Math.abs(res.jumpDown.fillEnd-0.94)<0.01
      && Math.abs(res.jumpDownRest.exact-1)<1e-4 && Math.abs(res.slow.exact-1)<1e-4; out.follow=res; }

  // полный перебор пар по тому же правилу, что в комментарии к fatRadius: предел по изгибу, затем просвет между отрезками, разнесёнными не меньше чем на m рёбер
  function segD(a,b,c,d,KK){ let best=Infinity; const K=KK||64;   // независимо от segSegD2 страницы: частая выборка одного отрезка + точное расстояние точка–отрезок
    const pt=(p,q,r)=>{ const vx=r.x-q.x, vy=r.y-q.y, vz=r.z-q.z, wx=p.x-q.x, wy=p.y-q.y, wz=p.z-q.z, vv=vx*vx+vy*vy+vz*vz; let t=vv>0? (wx*vx+wy*vy+wz*vz)/vv : 0; t=Math.max(0, Math.min(1, t)); return Math.hypot(wx-t*vx, wy-t*vy, wz-t*vz); };
    for(let k=0;k<=K;k++){ const t=k/K, p={x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t, z:a.z+(b.z-a.z)*t}; const q=pt(p,c,d); if(q<best) best=q; const p2={x:c.x+(d.x-c.x)*t, y:c.y+(d.y-c.y)*t, z:c.z+(d.z-c.z)*t}; const q2=pt(p2,a,b); if(q2<best) best=q2; } return best; }
  function fatBrute(vs, rad, Rv, share){ const v=V(), wantR=share*Rv, n=vs.length; if(!(wantR>rad) || !(rad>0) || n<8) return {r:rad, why:'thick'};
    let lsum=0, amin=Infinity; for(let i=0;i<n;i++){ const p=vs[(i+n-1)%n], q=vs[i], r=vs[(i+1)%n], e=new THREE.Vector3().subVectors(q,p), f=new THREE.Vector3().subVectors(r,q), th=e.angleTo(f); if(th>1e-9) amin=Math.min(amin, 0.5*(e.length()+f.length())/th); lsum+=f.length(); }
    const lim=Math.min(wantR, v.capK*amin); if(!(lim>rad)) return {r:rad, why:'bend', amin};
    const reach=lim/v.cap, l=lsum/n, m=1+Math.ceil(1.1*reach/l); if(2*m>n) return {r:lim, why:'short', amin};
    let c=reach; for(let i=0;i<n;i++) for(let j=i+1;j<n;j++){ const sep=j-i; if(sep<m || n-sep<m) continue; const q=segD(vs[i], vs[(i+1)%n], vs[j], vs[(j+1)%n]); if(q<c) c=q; }
    return {r:Math.max(rad, Math.min(lim, v.cap*c)), why:c<reach? 'clear' : 'free', amin, clear:c, m}; }
  if(want('fat')){ const res={cases:[]}; let ok=true; const v0=V();
    const one=(name, thick, prep, expect)=>{ fresh(thick); prep(); const Rv=viewRadius(), phys=tubeRadius*swellShown((!_rod || _rodFor!==verts)? 1 : _inflate, _thickFit), got=fatRadius(verts, phys, Rv, v0.minR), br=fatBrute(verts, phys, Rv, v0.minR);
      rebuildTube(true); const built=tubeMesh.geometry.parameters.radius;
      const row={name, N, Rv:+Rv.toFixed(3), phys, want:v0.minR*Rv, got, brute:br.r, why:br.why, x:+(got/phys).toFixed(3), built};
      row.ok=Math.abs(got-br.r)<=2e-3*br.r+1e-12 && got>=phys-1e-15 && got<=Math.max(phys, v0.minR*Rv)+1e-12 && Math.abs(built-got)<1e-9 && (br.clear===undefined || got<=Math.max(phys, v0.cap*br.clear)*1.002) && (!expect || expect(row, br));
      if(!row.ok) ok=false; for(const k of ['phys','want','got','brute','built']) row[k]=+row[k].toPrecision(5); res.cases.push(row); return row; };
    one('ring66_thick1', 1, ()=>window.__knotSetVerts(ring(66.2, 906)), (r)=>r.why==='free' && Math.abs(r.got-r.want)<1e-9 && r.x>2);
    one('ring66_thick5', 5, ()=>window.__knotSetVerts(ring(66.2, 906)), (r)=>r.why==='thick' && r.got===r.phys);
    one('ring3_thick1', 1, ()=>window.__knotSetVerts(ring(3, 262)), (r)=>r.why==='free' && r.x>3 && Math.abs(r.got-r.want)<1e-9);
    one('trefoil_rest_thick1', 1, ()=>{ H.clickPreset('trefoil'); H.set({ms:1}); seeded(5, ()=>{ H.play(); runEnd(); }); }, (r, b)=>r.why==='clear' && r.x>1.05 && r.x<1.75 && r.got<=0.2501*b.clear);
    one('trefoil_rest_thick5', 5, ()=>{ H.clickPreset('trefoil'); H.set({ms:1}); seeded(5, ()=>{ H.play(); runEnd(); }); }, (r)=>r.got===r.phys);
    one('rand30_lift_thick1', 1, ()=>{ seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }); });
    one('rand30_rest_thick1', 1, ()=>{ seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }); H.set({ms:1}); seeded(6, ()=>{ H.play(); runEnd(); }); }, (r, b)=>r.got<=Math.max(r.phys, 0.2501*(b.clear||Infinity)));
    one('rand60_swelling_thick1', 1, ()=>{ seeded(4343, ()=>{ let t=0; do{ randomKnot(60); }while(isUnknot && t++<30); }); H.set({ms:1}); seeded(6, ()=>{ H.play(); H.step(1); }); res.swellInflate=+_inflate.toFixed(3); }, (r)=>_inflate<1 && r.why!=='thick' && r.x>1.05);   // посреди набухания (счёт идёт, _inflate < 1): нить рисуется тоньше заданной, и наименьшая толщина показа действует
    if(H.running()) H.play();
    // сетка против полного перебора на случайных ломаных (узлы Фурье разной плотности, толщины и радиуса вида)
    let fz=0, fzBad=[], sd=77; const rnd=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; const whys={};
    for(let q=0;q<60;q++){ const n=12+Math.floor(rnd()*500), K=1+Math.floor(rnd()*6), A=[]; for(let k=0;k<K;k++) A.push([rnd()-0.5, rnd()-0.5, rnd()-0.5, rnd()*6.28, rnd()*6.28, rnd()*6.28, 1+Math.floor(rnd()*5)]);
      const sc=Math.pow(10, -1+3*rnd()), vs=[]; for(let i=0;i<n;i++){ const t=2*Math.PI*i/n; let x=Math.cos(t), y=Math.sin(t), z=0; for(const a of A){ x+=a[0]*Math.cos(a[6]*t+a[3]); y+=a[1]*Math.cos(a[6]*t+a[4]); z+=a[2]*Math.cos(a[6]*t+a[5]); } vs.push(new THREE.Vector3(x*sc, y*sc, z*sc)); }
      const Rv=viewRadius(vs)*(0.6+rnd()), share=0.002+0.02*rnd(), rad=share*Rv*Math.pow(10, -2.2*rnd()), g=fatRadius(vs, rad, Rv, share), b=fatBrute(vs, rad, Rv, share); fz++; whys[b.why]=(whys[b.why]||0)+1;
      if(!(Math.abs(g-b.r)<=2e-3*b.r) || g<rad) fzBad.push({q, n, g, b:b.r, why:b.why}); }
    res.fuzz={n:fz, bad:fzBad.slice(0,5), whys};
    // segSegD2 страницы против независимого расстояния (segD: частая выборка + точка–отрезок) на случайных парах отрезков, включая параллельные, вырожденные и пары «конец–конец»
    let sgBad=0, sgMax=0; for(let q=0;q<4000;q++){ const P=()=>new THREE.Vector3(rnd()*2-1, rnd()*2-1, rnd()*2-1), a=P(), b=P(), c=P(), d=P(); const mode=q%8;
      if(mode===1){ d.copy(c).add(b.clone().sub(a).multiplyScalar(0.3+rnd())); } if(mode===2){ b.copy(a); } if(mode===3){ c.copy(b).addScaledVector(P(), 0.05); d.copy(c).addScaledVector(b.clone().sub(a), 1+rnd()); } if(mode===4){ d.copy(c).addScaledVector(P(), 1e-3); }
      const g=Math.sqrt(segSegD2(a.x,a.y,a.z, b.x,b.y,b.z, c.x,c.y,c.z, d.x,d.y,d.z)), e=segD(a,b,c,d,400), err=Math.abs(g-e); if(err>sgMax) sgMax=err; if(err>6e-3 || g>e+1e-9) sgBad++; }   // выборка через 1/400 отрезка (длина до 3.5): её наименьшее расстояние не меньше настоящего и не больше его на шаг выборки
    res.segSeg={n:4000, bad:sgBad, maxErr:+sgMax.toExponential(2)};
    // выключатель и окно попытки
    fresh(1); window.__knotSetVerts(ring(66.2, 906)); window.__viewCfg({minR:0}); rebuildTube(true); res.off=+tubeMesh.geometry.parameters.radius.toFixed(6); res.phys=+tubeRadius.toFixed(6); window.__viewCfg({minR:v0.minR}); rebuildTube(true); res.on=+tubeMesh.geometry.parameters.radius.toFixed(6);
    C.fat=ok && fz===60 && fzBad.length===0 && (whys.clear||0)>=5 && (whys.free||0)>=5 && sgBad===0 && res.off===res.phys && res.on>2*res.phys; out.fat=res; }

  if(want('glide')){ fresh(1); const res={}, DT=1/60, v0=V(), R0=20;
    // кольцо радиуса 20 при Thick. 1 (настоящий радиус нити ρ = L/6000) и оно же с «талией»: две пряди сведены на 6ρ — тесный контакт «3 диаметра»
    window.__knotSetVerts(ring(R0, 600)); const rho=tubeRadius, CON=6*rho;
    const shape=(gap, R)=>{ const RR=R||R0, b=(gap>0)? Math.max(0, 1-gap/(2*RR)) : 0; for(let i=0;i<N;i++){ const a=2*Math.PI*i/N, x=RR*Math.cos(a), y=RR*Math.sin(a)*(1-b*Math.exp(-(x/6)*(x/6))); verts[i].set(x, y, 0); } };
    const built=()=>tubeMesh.geometry.parameters.radius;
    const run=(sec, gapOf, R)=>{ const n=Math.round(sec/DT); let up=0, dn=0, hi=0, lo=Infinity, first=null, prev=built(); for(let i=0;i<n;i++){ running=true; fatFollow(DT); shape(gapOf(i*DT), R); rebuildTube(); camFollow(DT);
        const r=built(), q=r/prev-1; if(first===null) first=q; if(q>up) up=q; if(-q>dn) dn=-q; if(r>hi) hi=r; if(r<lo) lo=r; prev=r; } running=false; return {first:+first.toFixed(4), maxUp:+up.toFixed(4), maxDown:+dn.toFixed(4), hi:+(hi/rho).toFixed(4), lo:+(lo/rho).toFixed(4), end:+(built()/rho).toFixed(4)}; };
    res.rho=+rho.toFixed(5); res.want=+(v0.minR*R0/rho).toFixed(4);
    res.contact=run(2, t=>CON);                                   // стоим в контакте: правило — четверть просвета, ×1.5
    res.open=run(4, t=>0);                                        // контакт разомкнулся за один кадр: правило прыгает до 0.35 % радиуса вида (×3.34) — нить толстеет плавно
    res.close=run(2, t=>CON);                                     // пряди снова на 6ρ за один кадр: не выше жёсткого потолка (0.6 просвета) и плавно вниз
    res.open2=run(4, t=>0);
    res.approach=run(1.5, t=>CON*(1+ (t<0.2? (1-t/0.2)*6 : 0)));  // пряди сходятся с 42ρ до 6ρ за 0.2 с (как в счёте: несколько шагов ядра)
    // конец счёта: радиус вида больше радиуса узла (мёртвая зона) — на кадре остановки толщина не прыгает, в покое доезжает до правила «по самому узлу» и встаёт точно
    window.__knotSetVerts(ring(R0*1.12, 600)); run(0.5, t=>0, R0*1.12); res.before=run(5, t=>0, R0); const vr=V().viewR, b0=built();
    shape(0, R0); running=false; rebuildTube(true); res.stopFrame={viewR:+vr.toFixed(3), step:+(built()/b0-1).toFixed(5), fatOn:V().fatOn};
    { let up=0, dn=0, prev=built(), frames=0; for(let i=0;i<600 && (V().fatOn || V().viewR!==V().viewT);i++){ fatFollow(DT); camFollow(DT); const r=built(), q=r/prev-1; if(q>up) up=q; if(-q>dn) dn=-q; prev=r; frames++; }
      const rule=fatRadius(verts, rho, viewRadius(), v0.minR); res.rest={frames, maxUp:+up.toFixed(4), maxDown:+dn.toFixed(4), exact:+(built()/rule).toFixed(9), fatOn:V().fatOn, viewExact:+(V().viewR/viewRadius()).toFixed(6)}; }
    // --- второй круг разбора: то, чего прежние проверки не ловили
    // жёсткий потолок: желаемая толщина (0.8 % радиуса вида = 7.6ρ) выше 0.6 просвета (3.6ρ) — на первом же кадре после смыкания контакта трубка не выше потолка
    { window.__knotSetVerts(ring(R0, 600)); window.__viewCfg({minR:0.008}); run(5, t=>0); const fat0=built()/rho; const c=run(1.5, t=>CON); window.__viewCfg({minR:v0.minR}); res.hardCap={before:+fat0.toFixed(3), firstStep:c.first, hi:c.hi, end:c.end}; }
    // нижняя граница: настоящий радиус вырос выше сглаженного (Thick. подняли на ходу) — трубка сразу не тоньше настоящей
    { window.__knotSetVerts(ring(R0, 600)); run(3, t=>0); const keep=tubeRadius; tubeRadius=keep*5; running=true; fatFollow(DT); rebuildTube(); camFollow(DT); running=false; res.lower={built:+(built()/keep).toFixed(4), phys:5}; tubeRadius=keep; _fatOn=false; }
    // потолок шага времени в счёте: кадр через минуту двигает толщину как кадр в 0.1 с (15 % разрыва), а не до цели
    { window.__knotSetVerts(ring(R0, 600)); run(2, t=>CON); running=true; shape(0); rebuildTube(); const a=V().fatR, tg=V().fatTgt; fatFollow(60); running=false; res.dtCap={part:+((V().fatR-a)/(tg-a)).toFixed(4)}; _fatOn=false; }
    // стык попыток серии: форму подменили вчетверо меньшей в том же массиве вершин — радиус вида быстро падает, доля радиуса вида уходит ниже настоящего радиуса; толщина спадает плавно (было −17…−20 % за кадр)
    { window.__knotSetVerts(ring(R0, 600)); run(3, t=>0); const s=run(2, t=>0, R0/4); res.junction={maxDown:s.maxDown, end:s.end}; _fatOn=false; }
    // подмена узла посреди доводки (пресет, рисунок, выбор попытки): другой массив вершин — сразу правило его формы, хотя доводка ещё включена
    { window.__knotSetVerts(ring(R0, 600)); run(3, t=>0); const on0=V().fatOn; window.__knotSetVerts(ring(3, 262)); res.newKnot={fatOnBefore:on0, exact:+(built()/fatRadius(verts, tubeRadius, viewRadius(), v0.minR)).toFixed(9), over:+(built()/tubeRadius).toFixed(3)};
      running=true; fatFollow(DT); rebuildTube(); camFollow(DT); const q=_vertsFromFlat(Float32Array.from(ring(8, 300).flat())); _setVertsFrom(q); updateGeomUnits(); rebuildTube(); res.newKnot.midRun=+(built()/fatRadius(verts, tubeRadius, V().viewR, v0.minR)).toFixed(9); running=false; _fatOn=false; }
    // без кадров (стенд, покой): ровно правило
    window.__knotSetVerts(ring(R0, 600)); res.noFrames={fatOn:V().fatOn, exact:+(built()/fatRadius(verts, tubeRadius, viewRadius(), v0.minR)).toFixed(9)};
    C.glide=Math.abs(res.contact.end-1.5)<0.02 && res.open.maxUp<0.03 && res.open.maxDown<1e-3 && Math.abs(res.open.end-res.want)<0.02*res.want && res.close.maxDown<0.05 && res.close.hi<=V().hard*6+1e-6 && res.close.maxUp<1e-3 && Math.abs(res.close.end-1.5)<0.02
      && res.approach.maxDown<0.05 && res.approach.lo>=1.5-1e-6 && Math.abs(res.approach.end-1.5)<0.02 && res.before.lo>=1-1e-9 && Math.abs(res.stopFrame.step)<0.005 && res.stopFrame.fatOn===true && res.stopFrame.viewR>1.05*R0
      && res.rest.frames<600 && res.rest.maxDown<0.03 && res.rest.maxUp<0.03 && res.rest.exact===1 && res.rest.fatOn===false && res.rest.viewExact===1 && res.noFrames.fatOn===false && res.noFrames.exact===1
      && res.hardCap.before>7 && res.hardCap.hi<=V().hard*6+1e-6 && res.hardCap.firstStep<-0.4 && Math.abs(res.hardCap.end-1.5)<0.02 && Math.abs(res.lower.built-5)<1e-9 && res.dtCap.part>0.1 && res.dtCap.part<0.2
      && res.junction.maxDown<0.06 && Math.abs(res.junction.end-1)<0.02 && res.newKnot.fatOnBefore===true && res.newKnot.exact===1 && res.newKnot.over>3 && res.newKnot.midRun===1; out.glide=res; }

  if(want('floor')){ fresh(1); const res={}; window.__knotSetVerts(ring(66.2, 906)); rebuildTube(true); let minY=Infinity; for(const v of verts) if(v.y<minY) minY=v.y; const v=V();
    res.big={minY:+minY.toFixed(3), floorY:+floor.position.y.toFixed(3), gridY:+grid.position.y.toFixed(4), shown:+v.shown.toFixed(4), k:+v.k.toFixed(3)};
    const okBig=Math.abs(floor.position.y-(minY-v.shown-0.35*v.k))<1e-9 && grid.position.y>floor.position.y && grid.position.y-floor.position.y<0.01*v.k;
    const g=grid.geometry.attributes.position; res.grid={type:grid.type, verts:g.count, segs:g.count/2}; let maxSeg=0; for(let i=0;i<g.count;i+=2){ const d=Math.hypot(g.getX(i)-g.getX(i+1), g.getZ(i)-g.getZ(i+1)); if(d>maxSeg) maxSeg=d; } res.grid.maxSeg=maxSeg;
    let ext=0; for(let i=0;i<g.count;i++) ext=Math.max(ext, Math.abs(g.getX(i)), Math.abs(g.getZ(i))); res.grid.ext=ext;
    C.floor=okBig && grid.type==='LineSegments' && g.count===2*2*121*120 && Math.abs(maxSeg-1)<1e-6 && ext===60 && floor.material.polygonOffset===true; out.floor=res; }

  if(want('win')){ fresh(1); const res={};
    winMock(); seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }); H.set({ms:2}); seeded(9, ()=>{ H.play(); runEnd(); });
    res.wins=_msWins.length; const rows=[]; let ok=_msWins.length>=2;
    for(const w of _msWins){ if(!w.camera || !w.verts) continue; const tgt=w.controls? w.controls.target : new THREE.Vector3(), d=w.camera.position.distanceTo(tgt), R=w.fitR, phys=0.5*thickCoef*unitLen()*w.thick*swellShown(1, w.thick), built=w.mesh.geometry.parameters.radius;
      const fitD0=w.fitD; const r0={d:+d.toFixed(2), R:+R.toFixed(2), near:+w.camera.near.toFixed(4), far:+w.camera.far.toFixed(2), fitD:+(w.fitD||0).toFixed(2), phys:+phys.toFixed(5), built:+built.toFixed(5)};
      w.camera.position.sub(tgt).multiplyScalar(0.5).add(tgt); msWinFit(w, true); const d2=w.camera.position.distanceTo(tgt); r0.zoomKept=+(d2/w.fitD).toFixed(6);
      const big=ring(80, w.verts.length).map(p=>new THREE.Vector3(p[0],p[1],p[2])); const keep=w.verts; w.verts=big; msWinFit(w, false); const d3=w.camera.position.distanceTo(w.controls? w.controls.target : new THREE.Vector3()); r0.big={d:+d3.toFixed(1), far:+w.camera.far.toFixed(1), near:+w.camera.near.toFixed(3), zoom:+(d3/w.fitD).toFixed(6)};
      w.verts=keep; msWinFit(w, true);
      { const tg=()=>w.controls? w.controls.target : new THREE.Vector3(), dA=w.camera.position.distanceTo(tg()); w.verts=keep.map(v=>v.clone().multiplyScalar(1.03)); msWinFit(w, false); r0.grow3pct=+(w.camera.position.distanceTo(tg())/dA).toFixed(5); w.verts=keep; msWinFit(w, true); }   // живое окно: радиус вырос на 3 % — камера отошла на 3 % (при пороге 6 % стояла бы)
      { const small=Math.max(phys, V().winR*viewRadius(w.verts)); r0.smallExact=Math.abs(built-small)<1e-12; _msMax=w; msWinRetube(w); const big=w.mesh.geometry.parameters.radius; r0.maxExact=Math.abs(big-fatRadius(w.verts, phys, viewRadius(w.verts), V().minR))<1e-12; r0.maxOverSmall=+(big/small).toFixed(3);
        _msMax=null; msWinRetube(w); r0.backExact=Math.abs(w.mesh.geometry.parameters.radius-small)<1e-12; }   // маленькое окно — не тоньше 1.1 % радиуса узла без пределов по просвету; раскрытое — правило главного вида
      r0.ok=r0.far>=d+R && r0.near<=Math.max(d-R, 0.011*d) && w.camera.near>0 && Math.abs(fitD0-d)<1e-6*d && Math.abs(r0.grow3pct-1.03)<1e-3 && r0.smallExact && r0.maxExact && r0.backExact && r0.maxOverSmall<1 && Math.abs(r0.zoomKept-0.5)<1e-6 && r0.big.far>=d3+80 && Math.abs(r0.big.zoom-0.5)<1e-6 && built>=phys-1e-12 && built<=Math.max(phys, V().winR*viewRadius(w.verts))+1e-12; if(!r0.ok) ok=false; rows.push(r0); }
    // раскрытие и сворачивание настоящими msExpand / msCollapse: трубка окна перестраивается по правилу нового состояния
    try{ const w=_msWins[0], phys=0.5*thickCoef*unitLen()*w.thick*swellShown(1, w.thick), small=Math.max(phys, V().winR*viewRadius(w.verts)), big=fatRadius(w.verts, phys, viewRadius(w.verts), V().minR);
      msExpand(w); const e1=w.mesh.geometry.parameters.radius, isMax=(_msMax===w); msCollapse(w); w.el.dispatch('transitionend', {}); const e2=w.mesh.geometry.parameters.radius;
      res.expand={isMax, expanded:Math.abs(e1-big)<1e-12, collapsed:Math.abs(e2-small)<1e-12, back:_msMax===null}; }catch(e){ res.expand={err:String(e).slice(0,200)}; }
    // раскрытое ЖИВОЕ окно параллельной серии: правило — цель, радиус идёт к ней во времени (контакт разомкнулся между двумя снимками)
    try{ const w=_msWins[0], n=300, mk=(gap)=>{ const a=[], R1=20, rr=0.5*thickCoef*unitLen(), b=(gap>0)? 1-gap/(2*R1) : 0; for(let i=0;i<n;i++){ const u=2*Math.PI*i/n, x=R1*Math.cos(u); a.push(new THREE.Vector3(x, R1*Math.sin(u)*(1-b*Math.exp(-(x/6)*(x/6))), 0)); } return a; };
      const ph=0.5*thickCoef*unitLen()*0.6, A=mk(6*ph), B=mk(0); _msMax=w; w.fatR=0; w.fatT=0; const r0=msWinRad(w, A, ph, true); await new Promise(r=>setTimeout(r, 40)); const r1=msWinRad(w, A, ph, true), tA=performance.now(); await new Promise(r=>setTimeout(r, 40)); const tB=performance.now(), r2=msWinRad(w, B, ph, true), dtReal=Math.min(0.25, (tB-tA)/1000+0.004);   // настоящая пауза (на занятой машине 40 мс растягиваются) — предел шага считается от неё
      const ruleB=fatRadius(B, ph, viewRadius(B), V().minR), exact=msWinRad(w, B, ph, false); _msMax=null; const sm=msWinRad(w, B, ph, true);
      res.liveMax={contact:+(r0/ph).toFixed(3), same:+(r1/r0).toFixed(4), step:+(r2/r1).toFixed(4), dt:+dtReal.toFixed(3), stepMax:+Math.pow(ruleB/r1, 1-Math.exp(-dtReal/V().fatUp)).toFixed(4), ruleJump:+(ruleB/r1).toFixed(3), finished:Math.abs(exact-ruleB)<1e-12, small:Math.abs(sm-Math.max(ph, V().winR*viewRadius(B)))<1e-12}; }catch(e){ res.liveMax={err:String(e).slice(0,200)}; }
    // выбор попытки во время параллельной серии (счёт идёт у воркеров, главный вид показывал большую форму): трубка — сразу по правилу СВОЕГО вида (сначала кадр, потом трубка; другая нить — без сглаживания)
    try{ const w=_msWins[0]; window.__knotSetVerts(ring(40, 500)); _fatOn=true; const keepPar=_par; _par={preview:null}; msShowWin(w); const b=tubeMesh.geometry.parameters.radius, rule=fatRadius(verts, tubeRadius, viewRadius(), V().minR); _par=keepPar; _fatOn=false;
      res.showInSeries={ratio:+(b/rule).toFixed(9), viewR:+V().viewR.toFixed(3), R:+viewRadius().toFixed(3)}; }catch(e){ _par=null; _fatOn=false; res.showInSeries={err:String(e).slice(0,200)}; }
    C.win=ok && rows.length>=2 && res.expand.isMax===true && res.expand.expanded && res.expand.collapsed && res.expand.back && res.liveMax.ruleJump>1.3 && res.liveMax.step>1 && res.liveMax.step<=res.liveMax.stepMax*1.0005 && res.liveMax.stepMax<0.6*res.liveMax.ruleJump && Math.abs(res.liveMax.same-1)<1e-9 && res.liveMax.finished && res.liveMax.small
      && res.showInSeries.ratio===1 && res.showInSeries.viewR===res.showInSeries.R; res.rows=rows; out.win=res; }

  if(want('length')){ const res={}; const len=()=>{ let L=0, mn=Infinity, mx=0; for(let i=0;i<N;i++){ const a=verts[i], b=verts[(i+1)%N], e=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z); L+=e; if(e<mn) mn=e; if(e>mx) mx=e; } return {L, mn, mx}; };
    fresh(2); seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }); H.set({ms:1}); const Ldiag=len().L; res.diagram=+Ldiag.toFixed(4);
    let lo=Infinity, hi=0, emn=Infinity, emx=0, nS=0, nP=0, e0=null; const note=()=>{ const q=len(); lo=Math.min(lo,q.L); hi=Math.max(hi,q.L); if(!e0) e0=[+q.mn.toFixed(6), +q.mx.toFixed(6)]; if(_inflate>=1){ emn=Math.min(emn,q.mn); emx=Math.max(emx,q.mx); } };   // рёбра лифта чуть разной длины: ядро выравнивает их за первые шаги набухания (сумма та же) — постоянство рёбер меряем после набухания
    seeded(11, ()=>{ H.play(); H.step(1); note(); let st=0; while(H.running() && st<400000){ H.step(20); st+=20; nP++; note(); } }); const LafterP=len().L; res.afterP=+LafterP.toFixed(4);
    seeded(12, ()=>{ H.el('stir1').onclick(); let st=0; while(H.running() && st<400000){ H.step(10); st+=10; if(_stir || _sw) nS++; note(); } });
    const LafterS=len().L; res.afterS=+LafterS.toFixed(4); res.edgesAtStart=e0; res.span={L:[+lo.toFixed(6), +hi.toFixed(6)], edge:[+emn.toFixed(7), +emx.toFixed(7)], samplesP:nP, samplesS:nS}; res.status=H.dbg().status.slice(0,120);
    // у каждой попытки серии — свой лифт диаграммы и своя длина (печатается; в ok не входит)
    // 5.05-exp: длина нити — одна на весь путь узла: у каждой попытки серии свой лифт диаграммы (и своё число вершин), но длина — базового лифта, показанного до старта
    fresh(2); seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }); H.set({ms:4}); const base=len().L, tries=[]; let lastStart=-1; const Ns=new Set();
    seeded(21, ()=>{ H.play(); let st=0; while(H.running() && st<400000){ if(_rodStarts!==lastStart){ lastStart=_rodStarts; tries.push(len().L); Ns.add(N); } H.step(5); st+=5; tries.push(len().L); } });
    const dev=Math.max(...tries.map(L=>Math.abs(L/base-1))); res.tries={base:+base.toFixed(6), starts:_rodStarts, samples:tries.length, vertexCounts:[...Ns], maxDev:+dev.toExponential(2), liftLen0:+_liftLen0.toFixed(6)};
    const l0ok=Math.abs(_liftLen0/base-1)<1e-12, starts0=_rodStarts;
    // пресет: показанная затравка — база длины; последовательные попытки той же длины (параллельные — в rodlab/par_exec.js)
    const pres={}; let okPreset=true; for(const key of ['trefoil','septafoil']){ fresh(5); H.clickPreset(key); H.set({ms:2}); const shown=len().L, ls=[]; let ls0=-1; seeded(31, ()=>{ H.play(); let st=0; while(H.running() && st<200000){ if(_rodStarts!==ls0){ ls0=_rodStarts; } H.step(5); st+=5; ls.push(len().L); } });
      const dv=Math.max(...ls.map(L=>Math.abs(L/shown-1)), Math.abs(_liftLen0/shown-1)); pres[key]={shown:+shown.toFixed(6), dev:+dv.toExponential(2), samples:ls.length}; if(!(dv<1e-9) || ls.length<10) okPreset=false; } res.preset=pres;
    res.devs={SP:+(LafterS/LafterP-1).toExponential(2), Pdiag:+(LafterP/Ldiag-1).toExponential(2), span:+((hi-lo)/hi).toExponential(2), edge:+((emx-emn)/emx).toExponential(2), okPreset, starts:starts0, Ns:Ns.size, dev:+dev.toExponential(2), l0ok, nS, nP};
    C.length=nS>50 && nP>5 && (hi-lo)<=1e-9*hi && (emx-emn)<=1e-9*emx && Math.abs(LafterS/LafterP-1)<1e-12 && Math.abs(LafterP/Ldiag-1)<1e-9 && okPreset && starts0>=4 && Ns.size>=2 && dev<1e-9 && l0ok; out.length=res; }

  if(want('edge')){ fresh(5); const res={}; const DT=1/60, deg=r=>r*180/Math.PI, rad=d=>d*Math.PI/180;
    const basis=(nrm)=>{ const n=new THREE.Vector3(nrm[0],nrm[1],nrm[2]).normalize(), u=Math.abs(n.x)>0.9? new THREE.Vector3(0,1,0) : new THREE.Vector3(1,0,0); u.addScaledVector(n,-u.dot(n)).normalize(); return {n, u, w:new THREE.Vector3().crossVectors(n,u)}; };
    const flat=(R, cnt, B, ell, bump)=>{ const a=[]; for(let i=0;i<cnt;i++){ const t=2*Math.PI*i/cnt; a.push(new THREE.Vector3().addScaledVector(B.u,R*Math.cos(t)).addScaledVector(B.w,(ell||1)*R*Math.sin(t)).addScaledVector(B.n,(bump||0)*R*Math.sin(3*t))); } return a; };
    const dirAt=(B, el, az, side)=>{ const inp=new THREE.Vector3().addScaledVector(B.u,Math.cos(az)).addScaledVector(B.w,Math.sin(az)); return new THREE.Vector3().addScaledVector(inp,Math.cos(rad(el))).addScaledVector(B.n,(side||1)*Math.sin(rad(el))).normalize(); };
    // (1) правило: плоская форма под разными углами к взгляду, с обеих сторон, при разных положениях плоскости
    { const thr=deg(Math.asin(VIEW.edge)), toA=deg(Math.asin(VIEW.edgeTo)); let n=0, turned=0, bad=[], maxTurn=0, lifted=0, other=0;
      for(const nrm of [[0,1,0],[1,0,0],[0,0,1],[1,1,1],[0.3,-0.8,0.5],[0.99,-0.1,0],[0.2,0.1,-1]]){ const B=basis(nrm);
        for(const sh of [[1,0],[0.6,0],[1,0.05],[0.25,0.02]]){ const vs=flat(20, 240, B, sh[0], sh[1]);
          for(const el of [0, 5, 15, thr-0.6, thr+0.6, 40, 89]) for(const az of [0, 1.1, 2.6, 4.4]) for(const side of [1,-1]){ const dir=dirAt(B, el, az, side), d0=dir.clone(), d1=unEdgeDir(vs, dir, VIEW.minY); n++;
            const pn=(()=>{ let cx=0,cy=0,cz=0; for(const v of vs){ cx+=v.x; cy+=v.y; cz+=v.z; } return B.n; })();   // нормаль плоскости формы: у «бугристой» (bump) главная ось та же с точностью до долей градуса
            if(dir.distanceTo(d0)>0){ bad.push(['input changed', nrm, el]); continue; }
            if(el>thr+0.3){ if(d1!==null) bad.push(['turn not needed', nrm, sh, el, az, side]); continue; }
            if(el<thr-0.3){ if(!d1){ bad.push(['no turn', nrm, sh, el, az, side]); continue; } turned++;
              const lim=Math.min(VIEW.minY, dir.y), c=Math.abs(d1.dot(pn)), ang=deg(dir.angleTo(d1)), isLift=d1.y<=lim+1e-6, sameSide=(d1.dot(pn)*dir.dot(pn)>=-1e-9);
              if(isLift) lifted++; if(!sameSide) other++; if(ang>maxTurn) maxTurn=ang;
              if(Math.abs(d1.length()-1)>1e-9 || d1.y<lim-1e-9) bad.push(['unit/floor', nrm, sh, el, az, side, d1.y, lim]);
              else if(!isLift && Math.abs(deg(Math.asin(Math.min(1,c)))-toA)>1.5) bad.push(['angle', nrm, sh, el, az, side, deg(Math.asin(Math.min(1,c)))]);
              else if(isLift && c<VIEW.edge-0.12) bad.push(['lifted but still edge-on', nrm, sh, el, az, side, c]);
              else if(sameSide && !isLift && ang>toA-el+2) bad.push(['not the shortest way', nrm, sh, el, az, side, ang]);
              else if(ang>toA+el+14) bad.push(['turn too big', nrm, sh, el, az, side, ang]); } } } }
      // объёмные формы ребра не имеют
      const vol=[]; for(let i=0;i<300;i++){ const t=2*Math.PI*i/300; vol.push(new THREE.Vector3((2+Math.cos(3*t))*Math.cos(2*t), (2+Math.cos(3*t))*Math.sin(2*t), 2*Math.sin(3*t)).multiplyScalar(5)); }
      let volNull=0; for(let k=0;k<40;k++){ const d=new THREE.Vector3(Math.sin(k*1.3), Math.cos(k*0.7), Math.sin(k*2.1+1)).normalize(); if(unEdgeDir(vol, d, VIEW.minY)===null) volNull++; }
      const few=unEdgeDir(vol.slice(0,5), new THREE.Vector3(0,0,1), VIEW.minY);
      // порог плоскости: форма с толщиной 0.4 ширины — плоская (ребром не оставляют), 0.6 — объёмная (не трогают); flat(…, bump) даёт √(λ₃/λ₂) = bump·√… — меряем само отношение
      const ratio=(vs)=>{ let cx=0,cy=0,cz=0; for(const v of vs){ cx+=v.x; cy+=v.y; cz+=v.z; } const n=vs.length; cx/=n; cy/=n; cz/=n; let xx=0,xy=0,xz=0,yy=0,yz=0,zz=0; for(const v of vs){ const x=v.x-cx,y=v.y-cy,z=v.z-cz; xx+=x*x; xy+=x*y; xz+=x*z; yy+=y*y; yz+=y*z; zz+=z*z; } const e=jacobiEig([[xx,xy,xz],[xy,yy,yz],[xz,yz,zz]]).vals.slice().sort((a,b)=>b-a); return Math.sqrt(Math.max(0,e[2])/e[1]); };
      const Bf=basis([0.1,1,0.2]), thin=flat(20, 300, Bf, 1, 0.42), fatS=flat(20, 300, Bf, 1, 0.58), dEdge=dirAt(Bf, 3, 0.9, 1), rT=ratio(thin), rF=ratio(fatS), tT=unEdgeDir(thin, dEdge, VIEW.minY), tF=unEdgeDir(fatS, dEdge, VIEW.minY);
      const flatOk=rT>0.38 && rT<VIEW.flat-0.03 && rF>VIEW.flat+0.03 && rF<0.62 && tT!==null && tF===null;
      res.rule={cases:n, turned, bad:bad.slice(0,6), badN:bad.length, maxTurn:+maxTurn.toFixed(1), lifted, otherSide:other, volNull, few:few===null, flat:{thin:+rT.toFixed(3), fat:+rF.toFixed(3), thinTurns:tT!==null, fatTurns:tF!==null}};
      C.edgeRule=bad.length===0 && turned>300 && volNull===40 && few===null && other>0 && lifted>0 && flatOk; }
    // (2) главный вид: счёт кончился, кольцо стоит ребром → плавный доворот до 37° над плоскостью
    const B0=basis([0.2,1,0.1]), put=(el, az)=>{ window.__knotSetVerts(flat(30, 400, B0, 1, 0).map(v=>[v.x,v.y,v.z])); const d=dirAt(B0, el, az||0.7, 1); camera.position.copy(d.multiplyScalar(V().fitD)); controls.update(); _camTurn=null; _viewLive=false; _viewStop=false; _camHeld=false; };
    const elev=()=>deg(Math.asin(Math.min(1, Math.abs(camera.position.clone().normalize().dot(B0.n)))));
    const frames=(sec, live, hook)=>{ const n=Math.round(sec/DT); let maxStep=0, mono=true, prevE=elev(), prev=camera.position.clone().normalize(); const d0=camD();
      for(let i=0;i<n;i++){ running=live; fatFollow(DT); camFollow(DT); controls.update(); camClip(); if(hook) hook(i); const cur=camera.position.clone().normalize(), st=deg(prev.angleTo(cur)); if(st>maxStep) maxStep=st; const e=elev(); if(e<prevE-1e-6) mono=false; prevE=e; prev=cur; }
      running=false; return {maxStep:+maxStep.toFixed(3), mono, el:+elev().toFixed(2), dRatio:+(camD()/d0).toFixed(6), turning:!!_camTurn, y:+camera.position.clone().normalize().y.toFixed(3)}; };
    put(4); res.live=frames(0.5, true);                                   // идёт счёт: вид не трогается
    const half=frames(VIEW.turn/2, false); res.half=half;                 // счёт кончился: доворот начался…
    res.end=frames(VIEW.turn/2+0.2, false);                               // …и закончился
    res.after=frames(1, false);                                           // дальше вид стоит
    const okTurn=res.live.el<5 && !res.live.turning && half.turning && half.el>8 && half.el<34 && half.mono && res.end.mono && !res.end.turning && Math.abs(res.end.el-deg(Math.asin(VIEW.edgeTo)))<0.5
      && Math.max(half.maxStep, res.end.maxStep)<1.6 && Math.abs(res.end.dRatio-1)<1e-6 && Math.abs(half.dRatio-1)<1e-6 && res.after.maxStep<1e-6 && res.end.y>=VIEW.minY-1e-9;
    // пользователь взялся за вид посреди доворота — доворот отменён, вид больше не трогается
    put(4); frames(0.2, true); const g1=frames(0.2, false); const hasEv=typeof controls.dispatchEvent==='function'; if(hasEv) controls.dispatchEvent({type:'start'}); else _camTurn=null; const g2=frames(1, false);
    res.grab={before:g1, after:g2, event:hasEv}; const okGrab=hasEv && g1.turning && !g2.turning && g2.maxStep<1e-6 && g2.el<30;
    // новый счёт посреди доворота — отмена; его конец — новый доворот
    put(4); frames(0.2, true); frames(0.2, false); const n1=frames(0.3, true), n2=frames(VIEW.turn+0.3, false); res.rerun={live:n1, end:n2};
    const okRerun=!n1.turning && n1.maxStep<1e-6 && Math.abs(n2.el-deg(Math.asin(VIEW.edgeTo)))<0.5;
    // и так видно (40° над плоскостью) — не трогается; пользователь сам повернул готовую форму ребром — не трогается (доворот только на конец счёта и показ попытки)
    put(40); frames(0.2, true); const s1=frames(1, false); put(3); const s2=frames(1, false); res.still={seen:s1, own:s2};
    const okStill=s1.maxStep<1e-6 && !s1.turning && s2.maxStep<1e-6 && !s2.turning && s2.el<4;
    // камера под полом: доворот её не поднимает через пол и не опускает ещё ниже
    { window.__knotSetVerts(flat(30, 400, basis([1,0,0]), 1, 0).map(v=>[v.x,v.y,v.z])); const d=new THREE.Vector3(0.03,-0.5,0.86).normalize(); camera.position.copy(d.clone().multiplyScalar(V().fitD)); controls.update(); _camTurn=null; _viewLive=true; const y0=camera.position.clone().normalize().y;
      const B1=basis([1,0,0]); let minY=9; for(let i=0;i<90;i++){ fatFollow(DT); camFollow(DT); controls.update(); const y=camera.position.clone().normalize().y; if(y<minY) minY=y; }
      const c=Math.abs(camera.position.clone().normalize().dot(B1.n)); res.below={y0:+y0.toFixed(3), minY:+minY.toFixed(3), endY:+camera.position.clone().normalize().y.toFixed(3), c:+c.toFixed(3)}; }
    const okBelow=res.below.minY>=res.below.y0-1e-6 && res.below.c>=VIEW.edge-0.12;
    // разбор 5.05: (а) ближняя сторона плоскости под полом — главный вид уходит на другую (camUnedge обязан передать minY)
    { const Bt=basis([0,-0.8,0.6]); window.__knotSetVerts(flat(30, 400, Bt, 1, 0).map(v=>[v.x,v.y,v.z])); const inp=new THREE.Vector3(0,0.6,0.8), d=inp.clone().addScaledVector(Bt.n, 0.05).normalize(); camera.position.copy(d.multiplyScalar(V().fitD)); controls.update(); _camTurn=null; _viewLive=false; _viewStop=false; _camHeld=false;
      const y0=camera.position.clone().normalize().y; frames(0.2, true); let minY=9; const n=Math.round((VIEW.turn+0.3)/DT); for(let i=0;i<n;i++){ fatFollow(DT); camFollow(DT); controls.update(); const y=camera.position.clone().normalize().y; if(y<minY) minY=y; }
      const dE=camera.position.clone().normalize(); res.floor={y0:+y0.toFixed(3), minY:+minY.toFixed(3), endY:+dE.y.toFixed(3), c:+Math.abs(dE.dot(Bt.n)).toFixed(3)}; }
    const okFloor=res.floor.y0>0.5 && res.floor.minY>=VIEW.minY-1e-9 && Math.abs(res.floor.c-VIEW.edgeTo)<0.01 && res.floor.endY>0.9;
    // (б) медленные кадры (программная отрисовка, возврат вкладки): доворот не проходит одним скачком — шаг времени доворота не длиннее 0.1 с
    { put(4); frames(0.2, true); const prev0=camera.position.clone().normalize(); let maxSt=0, nTurn=0, prev=prev0; for(let i=0;i<14;i++){ running=false; fatFollow(0.5); camFollow(0.5); controls.update(); const cur=camera.position.clone().normalize(), st=deg(prev.angleTo(cur)); if(st>maxSt) maxSt=st; if(st>1e-6) nTurn++; prev=cur; }
      res.slow={maxStep:+maxSt.toFixed(2), framesTurning:nTurn, el:+elev().toFixed(2), turning:!!_camTurn}; }
    const okSlow=res.slow.framesTurning>=7 && res.slow.maxStep<7.5 && Math.abs(res.slow.el-deg(Math.asin(VIEW.edgeTo)))<0.5 && !res.slow.turning;
    // (в) пользователь держит вид мышью в момент конца счёта (start был ДО конца) — доворот не начинается и после отпускания
    put(4); frames(0.2, true); controls.dispatchEvent({type:'start'}); const h1=frames(0.5, false); controls.dispatchEvent({type:'end'}); const h2=frames(1, false); res.held={during:h1, after:h2, held:_camHeld};
    const okHeld=!h1.turning && h1.maxStep<1e-6 && !h2.turning && h2.maxStep<1e-6 && _camHeld===false;
    // (г) счёт остановлен кнопкой Stop — вид не трогается; следующий конец счёта (сам) — доворачивается. Флаг ставит настоящий обработчик кнопки
    put(4); frames(0.2, true); _viewStop=true; const u1=frames(1, false); const flagAfter=_viewStop; frames(0.2, true); const u2=frames(VIEW.turn+0.3, false);
    fresh(5); H.clickPreset('trefoil'); H.set({ms:1}); H.play(); H.step(3); const wasRunning=H.running(); H.play(); const stopFlag=_viewStop, stopped=!H.running(); H.play(); const resumeFlag=_viewStop; if(H.running()) H.play();
    res.stop={afterStop:u1, flagAfter, nextEnd:u2, wasRunning, stopFlag, stopped, resumeFlag};
    const okStop=!u1.turning && u1.maxStep<1e-6 && flagAfter===false && Math.abs(u2.el-deg(Math.asin(VIEW.edgeTo)))<0.5 && wasRunning && stopFlag===true && stopped && resumeFlag===false;
    // (д) доворот, начатый показом попытки посреди параллельной серии (_par считается «идёт счёт»), не отменяется; новый счёт из покоя — отменяет
    put(4); _viewLive=true; const par0=_par; _par={preview:null, jobs:[], results:[], active:new Set()}; camUnedge(); const pStart=!!_camTurn; let pMax=0; { let prev=camera.position.clone().normalize(); for(let i=0;i<Math.round((VIEW.turn+0.2)/DT);i++){ camFollow(DT); controls.update(); const cur=camera.position.clone().normalize(); pMax=Math.max(pMax, deg(prev.angleTo(cur))); prev=cur; } }
    const pEl=elev(), pTurning=!!_camTurn; _par=par0; _viewLive=false; res.par={started:pStart, el:+pEl.toFixed(2), maxStep:+pMax.toFixed(3), turning:pTurning};
    const okPar=pStart && Math.abs(pEl-deg(Math.asin(VIEW.edgeTo)))<0.5 && pMax<1.6 && !pTurning;
    // новый узел посреди доворота — вид по умолчанию, доворот забыт
    put(4); frames(0.1, true); frames(0.1, false); const wasTurn=!!_camTurn; fitCamera(false); res.fresh={wasTurn, turn:!!_camTurn}; const okFresh=wasTurn && !_camTurn;
    // (3) окна попыток: плоская форма в окне — не ребром; окно, которое вращал пользователь, не трогается; показ попытки из окна в главном виде — доворот
    winMock(); fresh(1); seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }); H.set({ms:2}); seeded(9, ()=>{ H.play(); runEnd(); });
    const wres={wins:_msWins.length}; let okWin=_msWins.length>=2;
    if(okWin){ const w=_msWins[0], B=basis([0.4,0.2,1]), wdir=()=>w.camera.position.clone().sub(w.controls.target).normalize(), keep=w.verts;
      const edgeOn=()=>{ const d=wdir(), inp=d.clone().addScaledVector(B.n,-d.dot(B.n)); if(inp.length()<1e-3) inp.copy(B.u); inp.normalize(); const dd=inp.clone().addScaledVector(B.n, 0.05).normalize(), len=w.camera.position.clone().sub(w.controls.target).length(); w.camera.position.copy(w.controls.target).addScaledVector(dd, len); };
      w.verts=flat(12, w.verts.length, B, 1, 0); w.turned=false; edgeOn(); const c0=Math.abs(wdir().dot(B.n)), len0=w.camera.position.clone().sub(w.controls.target).length(), r1=msWinUnedge(w), c1=Math.abs(wdir().dot(B.n)), len1=w.camera.position.clone().sub(w.controls.target).length();
      const r2=msWinUnedge(w);                                               // уже видно — второй раз не трогается
      edgeOn(); w.turned=true; const r3=msWinUnedge(w), c3=Math.abs(wdir().dot(B.n)); w.turned=false;
      edgeOn(); msWinUpdate(w, flat(12, keep.length, B, 1, 0), 1.0, '', 1); const c4=Math.abs(wdir().dot(B.n));   // новая форма живого окна (конец попытки параллельной серии)
      const hasEv=typeof w.controls.dispatchEvent==='function'; w.turned=false; if(hasEv){ w.controls.dispatchEvent({type:'start'}); w.controls.dispatchEvent({type:'end'}); } const clickTurned=w.turned===true;   // щелчок выбора / колесо: start и end без смены направления — окно не «повёрнуто»
      if(hasEv){ w.controls.dispatchEvent({type:'start'}); const t=w.controls.target, off=w.camera.position.clone().sub(t); off.applyAxisAngle(new THREE.Vector3(0,1,0), 0.3); w.camera.position.copy(t).add(off); w.controls.dispatchEvent({type:'end'}); } const turnedByEvent=w.turned===true; w.turned=false;
      // показ попытки в главном виде: её форма — кольцо ребром к главной камере
      const md=camera.position.clone().normalize(), Bm=basis([md.y, -md.x, 0.0001]); w.verts=flat(12, keep.length, Bm, 1, 0); _camTurn=null; msShowWin(w); const showTurn=!!_camTurn, cShow0=Math.abs(camera.position.clone().normalize().dot(Bm.n));
      for(let i=0;i<Math.round((VIEW.turn+0.2)/DT);i++){ camFollow(DT); controls.update(); } const cShow1=Math.abs(camera.position.clone().normalize().dot(Bm.n));
      Object.assign(wres, {c0:+c0.toFixed(3), r1, c1:+c1.toFixed(3), lenKept:+(len1/len0).toFixed(9), r2, r3, c3:+c3.toFixed(3), c4:+c4.toFixed(3), turnedByEvent, clickTurned, showTurn, cShow0:+cShow0.toFixed(3), cShow1:+cShow1.toFixed(3)});
      okWin=c0<0.1 && r1===true && Math.abs(c1-VIEW.edgeTo)<1e-6 && Math.abs(len1/len0-1)<1e-9 && r2===false && r3===false && c3<0.1 && Math.abs(c4-VIEW.edgeTo)<1e-6 && turnedByEvent && !clickTurned && showTurn && cShow0<0.1 && Math.abs(cShow1-VIEW.edgeTo)<0.01; }
    res.win=wres; res.checks={okTurn, okGrab, okRerun, okStill, okBelow, okFloor, okSlow, okHeld, okStop, okPar, okFresh, okWin};
    C.edge=okTurn && okGrab && okRerun && okStill && okBelow && okFloor && okSlow && okHeld && okStop && okPar && okFresh && okWin; out.edge=res; }

  out.ok=Object.keys(C).length>0 && Object.values(C).every(Boolean); return out; })()
